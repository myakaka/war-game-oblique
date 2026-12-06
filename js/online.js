'use strict';
/* =====================================================================
   온라인 대전 (명령 릴레이 + 시드 공유 락스텝)
   - 서버(server/)는 규칙을 판정하지 않고 명령만 상대에게 전달한다. 양쪽 브라우저가 같은 엔진으로 같은 명령을 같은 순서로 적용한다.
   - 주사위: 방장이 시드를 만들어 start 로 보내고, 양쪽이 createSeededRng(seed) 한 스트림을 resolveAttack 에서만 쓴다.
   - 상대 턴은 컴퓨터 상대와 같은 방식으로 재생한다: 상대가 턴을 끝내면 명령을 한꺼번에 받아 엔진에 적용하고,
     aiTakeTurn 이 돌려주는 것과 같은 모양의 "행동 목록"으로 바꿔 ui.js 의 runAiTurn 이 연출한다 (안개 필터, 연출 그대로).
   - 이 파일은 DOM 없이 로드된다 (Node 테스트용). 화면과 연결하는 함수는 ui.js 가 bind 로 넘겨 준다.
   - 첫 범위: 고정 배치 시나리오(배치 단계 없음). 직접 배치(deploy)·실시간 재생은 다음 범위.
   ===================================================================== */
const Online = (() => {
  const SCENARIOS_OK = ['skirmish'];        // 온라인으로 열어 둔 시나리오 (고정 배치)
  const rulesVersion = () => String(GAME_CONFIG.RULES_VERSION);

  /* ---------- 순수 로직 (Node 에서도 테스트) ---------- */
  /** 판 상태 지문: 양쪽이 같은 판이면 같은 값. 안개·기억·화면용 값은 제외하고 판정에 쓰이는 값만 */
  function stateHash(state) {
    const us = state.units.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((u) => [u.id, u.type, u.r, u.c, u.hp, u.moved ? 1 : 0, u.acted ? 1 : 0, u.suppressed || 0, u.exposed ? 1 : 0]);
    const raw = JSON.stringify([state.round, state.turn, state.winner || null, us, state.objectives.map((o) => [o.id, o.owner || null]), (state.pending || []).length]);
    let h1 = 0x811c9dc5, h2 = 0x9747b28c;
    for (let i = 0; i < raw.length; i++) {
      const c = raw.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ c, 0x85ebca6b) >>> 0; h2 = (h2 ^ (h2 >>> 13)) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  }

  /**
   * 상대가 한 턴 동안 보낸 명령을 엔진에 적용하고, aiTakeTurn 과 같은 모양의 행동 목록으로 돌려준다.
   * 행동 하나 = 유닛 하나의 이동/공격/정찰 (+ 대기). 명령이 규칙에 어긋나면 엔진이 예외를 던진다 (호출한 쪽이 판을 중단).
   * st 는 그대로 바뀐다 (상태는 여기서 확정). rng 는 양쪽이 공유하는 주사위 스트림.
   */
  function applyTurn(st, cmds, rng) {
    const actions = [];
    let cur = null;
    const close = () => { if (cur) { cur.snapshot = cloneState(st); actions.push(cur); cur = null; } };
    const open = (id) => {
      if (cur && cur.unitId !== id) close();
      if (!cur) {
        const u = getUnit(st, id);
        if (!u || u.side !== st.turn) throw new Error('online: not a unit of the side to move');
        cur = { unitId: id, side: u.side, unitType: u.type, from: { r: u.r, c: u.c }, to: { r: u.r, c: u.c }, target: null, events: [], moveSnapshot: null, snapshot: null };
      }
      return cur;
    };
    for (const c of cmds) {
      if (st.winner) break;
      if (c.type === 'move') {
        const a = open(c.id);
        a.events.push(...moveUnit(st, c.id, c.dest));
        a.moveSnapshot = cloneState(st);
        const u = getUnit(st, c.id);
        if (u) a.to = { r: u.r, c: u.c };
      } else if (c.type === 'attack') {
        const a = open(c.id);
        a.events.push(...resolveAttack(st, c.id, c.target, rng));
        a.target = { r: c.target.r, c: c.target.c };
        close();   // 공격하면 그 유닛의 행동은 끝
      } else if (c.type === 'scout') {
        const a = open(c.id);
        a.events.push(...scoutArea(st, c.id, c.center));
        close();
      } else if (c.type === 'finish') {
        const u = getUnit(st, c.id);
        if (!u || u.side !== st.turn) throw new Error('online: not a unit of the side to move');
        finishUnit(st, c.id);
        if (cur && cur.unitId === c.id) close();
      }
    }
    close();
    return actions;
  }

  /** 가진 명령 목록에서 상태 지문(sync)을 뽑음. 없으면 null */
  const syncOf = (cmds) => { const s = cmds.filter((c) => c.type === 'sync').pop(); return s ? s.hash : null; };

  /* ---------- 세션과 네트워크 (브라우저 전용) ---------- */
  let env = null;               // ui.js 가 넘겨 주는 함수 모음 (bind)
  let S = null;                 // 현재 세션
  let ws = null, retry = 0, retryTimer = null, opened = false;
  let inbox = [];               // 받은 명령 (상대 턴 재생 대기)
  let waiter = null;            // nextTurn 이 기다리는 중이면 { st, resolve }
  let statusEl = null;
  const API = {};

  const wsUrl = () => (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  const supported = () => typeof WebSocket !== 'undefined' && typeof location !== 'undefined' && /^https?:$/.test(location.protocol);

  function setStatus(text) {
    if (typeof document === 'undefined') return;
    if (!text) { if (statusEl) { statusEl.remove(); statusEl = null; } return; }
    if (!statusEl) {
      statusEl = document.createElement('div');
      statusEl.setAttribute('role', 'status');
      statusEl.setAttribute('aria-live', 'polite');
      statusEl.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:60;background:#1b2028;color:#ffd166;border:1px solid #3a414b;border-radius:6px;padding:6px 14px;font-size:14px;white-space:nowrap;max-width:92vw;overflow:hidden;text-overflow:ellipsis';
      document.body.appendChild(statusEl);
    }
    statusEl.textContent = text;
  }

  function sendRaw(o) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; }
  /** 게임 명령 전송. 연결이 잠깐 끊긴 동안은 대기열에 두었다가 재접속하면 보냄 */
  function sendCmd(data) {
    if (!S) return;
    S.outbox.push(data);
    flush();
  }
  function flush() { while (S && S.outbox.length && S.joined && sendRaw({ t: 'relay', data: S.outbox[0] })) S.outbox.shift(); }

  function connect(first) {
    clearTimeout(retryTimer);
    opened = false;
    let sock;
    try { sock = new WebSocket(wsUrl()); } catch (e) { fail('online.err.noServer'); return; }
    ws = sock;
    sock.onopen = () => { opened = true; retry = 0; if (S) setStatus(null); first(); };
    sock.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } onMessage(m); };
    sock.onclose = (ev) => {
      if (sock !== ws) return;
      if (!S || S.ended) return;
      if (ev.code === 4000) return;                  // 다른 연결로 교체됨
      const inRoom = S.joined && S.phase !== 'over';
      // 방에 들어간 뒤의 끊김은 같은 자리로 재접속을 시도 (서버가 60초 동안 자리를 비워 둠). 처음부터 닿지 않으면 바로 실패
      if (inRoom && retry < 9) { setStatus(env.t('online.connLost')); scheduleRetry(); return; }
      if (!opened || inRoom) fail('online.err.noServer');
    };
  }
  function scheduleRetry() {
    const wait = Math.min(1000 * 2 ** retry++, 8000);
    retryTimer = setTimeout(() => { if (S && !S.ended) connect(() => sendRaw({ t: 'resume', code: S.code, token: S.token, ack: S.ack })); }, wait);
  }

  /** 서버에 닿지 않거나 되돌릴 수 없는 오류: 로비 단계면 로비에 표시, 게임 중이면 알림 후 메뉴로 */
  function fail(errKey) {
    const inGame = S && S.phase === 'playing';
    if (inGame) { fatal(env.t(errKey)); return; }
    if (S && S.joined) sendRaw({ t: 'leave' });
    teardown();
    lobby.view = 'entry'; lobby.err = errKey; lobby.draw();
  }
  function fatal(text) {
    if (waiter) { const w = waiter; waiter = null; w.resolve(null); }
    if (S) { S.phase = 'over'; }
    setStatus(null);
    env.fatal(text, () => { API.leave(); env.toMenu(); });
  }

  function onMessage(m) {
    if (!S) return;                                  // 이미 나간 세션에 늦게 도착한 메시지
    switch (m.t) {
      case 'created':
        S.code = m.code; S.token = m.token; S.seat = m.seat; S.joined = true; S.peer = 'none';
        lobby.view = 'host'; lobby.draw(); flush(); break;
      case 'joined':
        S.code = m.code; S.token = m.token; S.seat = m.seat; S.joined = true; S.peer = 'present';
        if (!SCENARIOS_OK.includes(m.scenario)) { fail('online.err.scenario'); break; }
        env.loadScenario(m.scenario);
        lobby.view = 'guest'; lobby.draw(); flush(); break;
      case 'resumed':
        S.peer = m.peer; setStatus(S.peer === 'away' ? env.t('online.peerLeft') : null); flush(); break;
      case 'peer': onPeer(m.state); break;
      case 'relay': {
        if (m.seq <= S.ack) break;                  // 재접속 때 다시 온 것은 버림
        S.ack = m.seq;
        onCmd(m.data); break;
      }
      case 'ack': break;
      case 'closed': if (S.phase === 'playing') fatal(env.t(m.reason === 'host_left' ? 'online.peerGone' : 'online.closed')); else { teardown(); lobby.view = 'entry'; lobby.err = m.reason === 'host_left' ? 'online.peerGone' : 'online.closed'; lobby.draw(); } break;
      case 'error': onError(m); break;
      default: break;
    }
  }

  function onError(m) {
    const code = m.code;
    if (code === 'no_peer' || code === 'not_in_room') return;
    if (S && S.phase === 'playing' && ['room_unavailable', 'seat_expired', 'resync_needed'].includes(code)) { fatal(env.t('online.peerGone')); return; }
    if (!S || S.phase !== 'playing') {
      const known = ['room_unavailable', 'version_mismatch', 'server_full', 'server_busy', 'rate_limited'];
      teardown(); lobby.view = 'entry'; lobby.err = known.includes(code) ? 'online.err.' + (code === 'server_busy' ? 'server_full' : code) : 'online.err.generic'; lobby.draw(); return;
    }
    if (code === 'bad_command') fatal(env.t('online.cheat'));
  }

  function onPeer(state) {
    S.peer = state === 'joined' || state === 'back' ? 'present' : state === 'left' ? 'away' : 'gone';
    if (S.phase === 'lobby') {
      if (state === 'gone' || state === 'left') { /* 입장만 하고 나간 손님: 방장 로비가 다시 대기 상태가 됨 */ }
      lobby.draw();
      return;
    }
    if (S.phase !== 'playing') return;
    if (state === 'left') setStatus(env.t('online.peerLeft'));
    else if (state === 'back' || state === 'joined') setStatus(null);
    else if (state === 'gone') fatal(env.t('online.peerGone'));
  }

  function onCmd(d) {
    if (S.phase === 'lobby' && d.type === 'start' && S.role === 'guest') { beginGame(d); return; }
    if (S.phase !== 'playing') return;
    if (d.type === 'text' || d.type === 'start' || d.type === 'deploy') return;
    inbox.push(d);
    pump();
  }

  function beginGame(d) {
    S.phase = 'playing';
    S.rng = createSeededRng(d.seed);
    S.scenario = d.scenario;
    inbox = [];
    lobby.close();
    env.startGame({ role: S.role, seed: d.seed, act: d.act === undefined ? null : d.act, fire: d.fire });
  }

  /** nextTurn 대기 중이면 상대가 턴을 끝냈는지 보고 적용 */
  function pump() {
    if (!waiter) return;
    const end = inbox.findIndex((c) => c.type === 'endTurn');
    if (end < 0) return;
    const cmds = inbox.splice(0, end + 1);
    const w = waiter; waiter = null;
    let actions;
    try { actions = applyTurn(w.st, cmds.filter((c) => c.type !== 'sync' && c.type !== 'endTurn'), S.rng); }
    catch (e) { console.error(e); fatal(env.t('online.cheat')); w.resolve(null); return; }
    const theirs = syncOf(cmds);
    if (theirs && theirs !== stateHash(w.st)) { fatal(env.t('online.desync')); w.resolve(null); return; }   // 턴이 끝난 시점의 판이 서로 다름
    w.resolve(actions);
  }

  /* ---------- ui.js 가 부르는 함수 ---------- */
  API.supported = supported;
  API.scenarios = () => SCENARIOS_OK.slice();
  API.active = () => !!S && S.phase === 'playing';
  /** 주사위 스트림: 온라인이면 공유 시드 스트림, 아니면 Math.random (기존 동작) */
  API.dice = () => (S && S.phase === 'playing' && S.rng ? S.rng : Math.random);

  /** 내 행동 뒤 호출: 명령을 상대에게 보냄. 이동 뒤 자동 대기(화면 로직)가 걸렸으면 finish 도 함께 보냄 */
  API.local = (kind, st, a) => {
    if (!API.active()) return;
    if (kind === 'move') {
      sendCmd({ type: 'move', id: a.id, dest: { r: a.dest.r, c: a.dest.c } });
      const u = getUnit(st, a.id);
      if (u && u.moved && u.acted) sendCmd({ type: 'finish', id: a.id });
    } else if (kind === 'attack') sendCmd({ type: 'attack', id: a.id, target: { r: a.target.r, c: a.target.c } });
    else if (kind === 'scout') sendCmd({ type: 'scout', id: a.id, center: { r: a.center.r, c: a.center.c } });
    else if (kind === 'finish') sendCmd({ type: 'finish', id: a.id });
    if (kind !== 'endTurn' && st.winner) { sendCmd({ type: 'sync', hash: stateHash(st), round: st.round }); sendCmd({ type: 'endTurn' }); }   // 판이 끝났음을 알림
  };
  /** 턴 종료 직전 호출: 지문(sync)과 endTurn 을 보냄 */
  API.endTurn = (st) => {
    if (!API.active()) return;
    sendCmd({ type: 'sync', hash: stateHash(st), round: st.round });
    sendCmd({ type: 'endTurn' });
  };
  /** 상대 턴: 상대가 턴을 끝낼 때까지 기다렸다가 행동 목록으로 돌려줌 (중단되면 null) */
  API.nextTurn = (st) => new Promise((resolve) => {
    if (!API.active()) { resolve(null); return; }
    waiter = { st, resolve };
    setStatus(env.t('online.opponentTurn'));
    pump();
    if (!waiter) setStatus(null);
  }).then((r) => { if (r) setStatus(S && S.peer === 'away' ? env.t('online.peerLeft') : null); return r; });

  API.leave = () => {
    if (waiter) { const w = waiter; waiter = null; w.resolve(null); }
    const said = !!(S && S.joined) && sendRaw({ t: 'leave' });
    teardown(said);
  };
  /** delayClose: 나간다는 메시지를 막 보냈으면 서버가 읽을 시간을 조금 주고 닫음 (보내기와 닫기가 뒤바뀌어 도착하는 환경 방어) */
  function teardown(delayClose = false) {
    clearTimeout(retryTimer);
    if (S) S.ended = true;
    const sock = ws; ws = null;
    if (sock) {
      const close = () => { try { sock.close(1000); } catch (e) { /* 무시 */ } };
      if (delayClose) setTimeout(close, 250); else close();
    }
    S = null; inbox = []; waiter = null;
    setStatus(null);
  }
  API.bind = (e) => { env = e; };

  /* ---------- 로비 화면 (시작 메뉴의 "온라인 대전") ---------- */
  const lobby = { view: 'entry', err: null, draw: () => {}, close: () => {} };
  const fmtCode = (c) => (c || '').replace(/(.{5})(?=.)/g, '$1-');

  API.openLobby = () => {
    teardown();
    lobby.view = 'entry'; lobby.err = null;
    lobby.close = () => env.hideOverlay();
    lobby.draw = () => draw();
    draw();
    function draw(focus) {
      const T = env.t, E = env.esc;
      let body = '';
      if (lobby.view === 'entry') {
        const ok = supported();
        body = `<p class="hint" role="status">${E(ok ? T('online.intro') : T('online.unsupported'))}</p>
          ${lobby.err ? `<p class="hint" role="alert" style="color:#ff8a80">${E(T(lobby.err))}</p>` : ''}
          <nav class="menu-list"><button class="menu-item primary" id="on-create"${ok ? '' : ' disabled'}><span class="mt"><span class="t tx">${E(T('online.create'))}</span><span class="d tx">${E(T('online.createDesc'))}</span></span></button></nav>
          <div style="display:flex;gap:8px;margin:14px 0 4px;align-items:center;flex-wrap:wrap">
            <label for="on-code" class="hint" style="margin:0">${E(T('online.codeLabel'))}</label>
            <input id="on-code" autocomplete="off" spellcheck="false" maxlength="24" placeholder="${E(T('online.codePh'))}" aria-label="${E(T('online.codeLabel'))}" style="flex:1;min-width:160px;background:#0e1013;color:#e6e6e6;border:1px solid #3a414b;border-radius:4px;padding:8px;font:inherit;letter-spacing:2px;text-transform:uppercase"${ok ? '' : ' disabled'}>
            <button id="on-join"${ok ? '' : ' disabled'}>${E(T('online.join'))}</button></div>`;
      } else if (lobby.view === 'host') {
        const there = S && S.peer === 'present';
        body = `<p class="hint">${E(T('online.scenarioLine', { name: env.scenarioName() }))}</p>
          <p class="hint">${E(T(there ? 'online.peerJoined' : 'online.waitPeer'))}</p>
          <div style="text-align:center;margin:12px 0"><div class="hint" style="margin:0">${E(T('online.yourCode'))}</div>
            <output id="on-mycode" style="display:block;font:700 26px ui-monospace,monospace;letter-spacing:3px;color:#ffd166;user-select:all" aria-live="polite">${E(fmtCode(S && S.code))}</output></div>
          <p class="hint">${E(T('online.hostNote'))}</p>
          <div class="btn-row"><button class="primary" id="on-start"${there ? '' : ' disabled'}>${E(T('online.start'))}</button></div>`;
      } else {
        body = `<p class="hint">${E(T('online.scenarioLine', { name: env.scenarioName() }))}</p>
          <p class="hint" role="status">${E(T('online.waitHost'))}</p>`;
      }
      env.showOverlay(`<div class="start-card menu-card"><div class="menu-head"><h1 class="start-title">${E(T('online.title'))}</h1></div>
        ${body}
        <div class="btn-row" style="margin-top:12px"><button class="link back" id="on-back">${E(T(lobby.view === 'entry' ? 'btn.backShort' : 'online.leave'))}</button></div></div>`, () => draw(), 'start');
      const $ = env.$;
      $('#on-back').onclick = () => { API.leave(); env.toMenu(); };
      if ($('#on-create')) $('#on-create').onclick = () => doCreate();
      if ($('#on-join')) $('#on-join').onclick = () => doJoin($('#on-code').value);
      if ($('#on-code')) $('#on-code').onkeydown = (e) => { if (e.key === 'Enter') doJoin(e.target.value); };
      if ($('#on-start')) $('#on-start').onclick = () => doStart();
      const f = focus && $(focus);
      (f || $('#on-code') || $('#on-start') || $('#on-back')).focus();
    }
  };

  function newSession(role) {
    S = { role, code: null, token: null, seat: -1, joined: false, peer: 'none', phase: 'lobby', ack: 0, outbox: [], rng: null, ended: false };
    inbox = []; retry = 0;
  }
  function doCreate() {
    env.loadScenario(SCENARIOS_OK[0]);
    teardown(); newSession('host'); lobby.err = null;
    connect(() => sendRaw({ t: 'create', rulesVersion: rulesVersion(), scenario: GAME_CONFIG.SCENARIO_ID }));
  }
  function doJoin(raw) {
    const code = String(raw || '').toUpperCase().replace(/[\s-]/g, '');
    if (code.length < 8) { lobby.err = 'online.err.bad_code'; lobby.draw('#on-code'); return; }
    teardown(); newSession('guest'); lobby.err = null;
    connect(() => sendRaw({ t: 'join', code, rulesVersion: rulesVersion() }));
  }
  function doStart() {
    if (!S || S.role !== 'host' || S.peer !== 'present') return;
    const seed = (typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(1))[0] : Math.floor(Math.random() * 0x100000000)) >>> 0;
    const set = env.hostSettings();
    const msg = { type: 'start', seed, scenario: GAME_CONFIG.SCENARIO_ID, act: set.act };
    if (set.fire) msg.fire = set.fire;
    sendCmd(msg);
    beginGame(msg);
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports.Online = { stateHash, applyTurn, syncOf }; }
  return Object.assign(API, { stateHash, applyTurn, syncOf });
})();
