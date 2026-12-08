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
  const SCENARIOS_OK = ['hostomel', 'vuhledar', 'skirmish', 'symmetric'];   // 온라인으로 열어 둔 시나리오 (내 지도 같은 임시 시나리오는 제외). 새 시나리오를 열려면 여기에 추가. 방장이 로비에서 고름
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
    let mark = null;   // 직전 이동을 되돌릴 자리: 이동 직전 상태와 그때까지의 행동 수 (undo 명령이 오면 이 시점으로 복원)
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
        mark = { id: c.id, snap: cloneState(st), actionsLen: actions.length, a };
        a.events.push(...moveUnit(st, c.id, c.dest));
        a.moveSnapshot = cloneState(st);
        const u = getUnit(st, c.id);
        if (u) a.to = { r: u.r, c: u.c };
      } else if (c.type === 'undo') {
        // 보낸 쪽이 직전 이동을 되돌림: 상태를 이동 직전으로 복원하고 그 이동이 만든 행동은 없던 일로 (재생에도 나오지 않음)
        if (!mark) throw new Error('online: nothing to undo');
        for (const k of Object.keys(st)) delete st[k];
        Object.assign(st, cloneState(mark.snap));
        if (cur === mark.a) cur = null;
        actions.length = mark.actionsLen;
        mark = null;
      } else if (c.type === 'attack') {
        mark = null;
        const a = open(c.id);
        a.events.push(...resolveAttack(st, c.id, c.target, rng));
        a.target = { r: c.target.r, c: c.target.c };
        close();   // 공격하면 그 유닛의 행동은 끝
      } else if (c.type === 'scout') {
        mark = null;
        const a = open(c.id);
        a.events.push(...scoutArea(st, c.id, c.center));
        close();
      } else if (c.type === 'finish') {
        const u = getUnit(st, c.id);
        if (!u || u.side !== st.turn) throw new Error('online: not a unit of the side to move');
        if (mark && mark.id !== c.id) mark = null;   // 이동 직후 자동 대기(같은 유닛)만 되돌릴 자리를 유지
        finishUnit(st, c.id);
        if (cur && cur.unitId === c.id) close();
      }
    }
    close();
    return actions;
  }

  /**
   * 새로고침 복귀: 시작부터의 명령 기록(start 제외, 두 진영 것이 섞인 순서 그대로)을 새 판에 조용히 다시 적용한다.
   * 턴 하나 = endTurn 까지의 명령. 끝난 턴은 applyTurn 으로 적용하고 지문(sync)을 비교한 뒤 endTurnFn 으로 턴을 넘긴다.
   * 끝나지 않은 마지막 턴이 내 것이면 그대로 적용하고, 상대 것이면 적용하지 않고 돌려준다 (평소처럼 상대 턴 재생으로 보여 줌).
   * 지문이 어긋나거나 규칙에 어긋나면 예외. 반환: 아직 적용하지 않은 상대 명령 목록
   */
  function replay(st, cmds, rng, mySide, endTurnFn) {
    let chunk = [];
    const body = (list) => list.filter((c) => c.type !== 'sync' && c.type !== 'endTurn');
    for (const c of cmds) {
      if (c.type === 'start' || c.type === 'text' || c.type === 'deploy') continue;
      chunk.push(c);
      if (c.type !== 'endTurn') continue;
      applyTurn(st, body(chunk), rng);
      const theirs = syncOf(chunk);
      if (theirs && theirs !== stateHash(st)) throw new Error('online: desync while restoring');
      endTurnFn(st);
      chunk = [];
      if (st.winner) return [];
    }
    if (!chunk.length) return [];
    if (st.turn === mySide) { applyTurn(st, body(chunk), rng); return []; }
    return chunk;
  }

  /** 내 진영: 방장은 자기가 고른 진영(없거나 잘못되면 시나리오 기본 플레이어 진영), 손님은 반대편 */
  function mySide(role, hostSide) {
    const order = GAME_CONFIG.ROUND_ORDER;
    const h = order.includes(hostSide) ? hostSide : GAME_CONFIG.PLAYER_SIDE;
    return role === 'host' ? h : order.find((s) => s !== h);
  }
  /** 서버 기록(또는 받은 명령)에서 진영별 직접 배치 칸을 뽑음: { 진영: [{r,c}...] } (같은 진영이 여러 번이면 마지막 것) */
  function deployDoneFromLog(cmds) {
    const out = {};
    for (const c of cmds) if (c && c.type === 'deploy' && typeof c.side === 'string' && Array.isArray(c.cells)) out[c.side] = c.cells.map((p) => ({ r: p.r, c: p.c }));
    return out;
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

  /* 새로고침 복귀용: 같은 탭(sessionStorage)에만 방 코드·자리 토큰·자리 번호를 둔다. 탭을 닫으면 사라지고, 방을 나가거나 끝나면 지운다 */
  const SAVE_KEY = 'warOnlineSession';
  const saveSession = () => { try { if (S && S.code && S.token) sessionStorage.setItem(SAVE_KEY, JSON.stringify({ code: S.code, token: S.token, seat: S.seat })); } catch (e) { /* 저장 불가면 복귀만 안 됨 */ } };
  const clearSaved = () => { try { sessionStorage.removeItem(SAVE_KEY); } catch (e) { /* 무시 */ } };
  const loadSaved = () => {
    try {
      const o = JSON.parse(sessionStorage.getItem(SAVE_KEY));
      return o && typeof o.code === 'string' && /^[0-9a-f]{1,64}$/.test(o.token) && (o.seat === 0 || o.seat === 1) ? o : null;
    } catch (e) { return null; }
  };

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
    retryTimer = setTimeout(() => { if (S && !S.ended) connect(() => sendRaw({ t: 'resume', code: S.code, token: S.token, ack: S.ack, full: false, ...(S.phase === 'restoring' ? { ack: 0, full: true } : {}) })); }, wait);
  }

  /** 서버에 닿지 않거나 되돌릴 수 없는 오류: 로비 단계면 로비에 표시, 게임 중이면 알림 후 메뉴로 */
  function fail(errKey) {
    if (S && S.phase === 'restoring') { restoreFail(errKey); return; }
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
        S.code = m.code; S.token = m.token; S.seat = m.seat; S.joined = true; S.peer = 'none'; saveSession();
        lobby.view = 'host'; lobby.draw(); flush(); break;
      case 'joined':
        S.code = m.code; S.token = m.token; S.seat = m.seat; S.joined = true; S.peer = 'present'; saveSession();
        if (!SCENARIOS_OK.includes(m.scenario)) { fail('online.err.scenario'); break; }
        env.loadScenario(m.scenario);
        lobby.view = 'guest'; lobby.draw(); flush(); break;
      case 'resumed':
        if (S.phase === 'restoring') { S.peer = m.peer; S.scenario = m.scenario; S.upTo = m.upTo || 0; S.replay = []; S.ack = 0; restoreIfDone(); break; }
        S.peer = m.peer; setStatus(S.peer === 'away' ? env.t('online.peerLeft') : null); flush(); break;
      case 'peer': onPeer(m.state); break;
      case 'relay': {
        if (m.seq <= S.ack) break;                  // 재접속 때 다시 온 것은 버림
        S.ack = m.seq;
        if (S.phase === 'restoring') { S.replay.push(m.data); restoreIfDone(); break; }
        onCmd(m.data); break;
      }
      case 'ack': break;
      case 'closed': if (S.phase === 'restoring') restoreFail('online.closed'); else if (S.phase === 'playing') fatal(env.t(m.reason === 'host_left' ? 'online.peerGone' : 'online.closed')); else { teardown(); lobby.view = 'entry'; lobby.err = m.reason === 'host_left' ? 'online.peerGone' : 'online.closed'; lobby.draw(); } break;
      case 'error': onError(m); break;
      default: break;
    }
  }

  function onError(m) {
    const code = m.code;
    if (S && S.phase === 'restoring') { restoreFail(['room_unavailable', 'seat_expired', 'resync_needed'].includes(code) ? 'online.restoreFail' : 'online.err.generic'); return; }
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
    if (d.type === 'deploy') {   // 상대의 직접 배치: 판을 만들 때 쓰려고 기억만 함 (화면에 보여 주지 않음)
      S.peerDeploy = { side: d.side, cells: d.cells };
      if (env.peerDeployed) env.peerDeployed();
      return;
    }
    if (d.type === 'text' || d.type === 'start') return;
    inbox.push(d);
    pump();
  }

  function beginGame(d) {
    S.phase = 'playing';
    S.rng = createSeededRng(d.seed);
    S.scenario = d.scenario;
    S.hostSide = d.side;
    S.peerDeploy = null;
    inbox = [];
    lobby.close();
    env.loadScenario(d.scenario);   // 손님은 방장이 고른 시나리오로 맞춤
    env.startGame({ role: S.role, seed: d.seed, side: d.side, act: d.act === undefined ? null : d.act, fire: d.fire });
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

  /** 직접 배치: 내 진영의 칸을 상대에게 보냄 (양쪽이 같은 시작 상태를 만들려면 서로의 배치가 필요) */
  API.sendDeploy = (side, cells) => {
    if (!API.active()) return;
    sendCmd({ type: 'deploy', side, cells: cells.map((p) => ({ r: p.r, c: p.c })) });
  };
  /** 상대가 보낸 배치 { side, cells } 또는 null */
  API.peerDeploy = () => (S && S.peerDeploy) || null;
  /** 새로고침 복귀: 서버 기록에 있던 진영별 배치 */
  API.restoredDone = () => (S && S.restoredDone) || {};
  API.mySide = mySide;
  API.cheat = () => fatal(env.t('online.cheat'));
  API.abort = (key) => restoreFail(key);
  /** 상대 배치를 기다리는 동안의 안내 창 (나가기 가능) */
  API.waitPeerDeploy = () => {
    const T = env.t, E = env.esc;
    env.showOverlay(`<div class="start-card menu-card"><p class="hint" role="status">${E(T('online.waitDeploy'))}</p><div class="btn-row"><button class="link back" id="on-wait-leave">${E(T('online.leave'))}</button></div></div>`, null, 'start');
    env.$('#on-wait-leave').onclick = () => { API.leave(); env.toMenu(); };
  };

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
    else if (kind === 'undo') sendCmd({ type: 'undo' });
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
    clearSaved();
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

  /* ---------- 새로고침 복귀 ---------- */
  API.hasSaved = () => supported() && !!loadSaved();
  API.restoring = () => !!S && !!S.pendingReplay;
  /** 페이지를 다시 열 때 ui.js 가 부름: 저장된 방 코드·토큰으로 같은 자리에 돌아가 서버 기록을 받는다 */
  API.restore = () => {
    const sv = loadSaved();
    if (!sv) return false;
    newSession(sv.seat === 0 ? 'host' : 'guest');
    S.code = sv.code; S.token = sv.token; S.seat = sv.seat; S.joined = true; S.phase = 'restoring'; S.replay = []; S.upTo = null;
    connect(() => { setStatus(env.t('online.restoring')); sendRaw({ t: 'resume', code: S.code, token: S.token, ack: 0, full: true }); });
    return true;
  };
  function restoreFail(key) {
    teardown();
    env.fatal(env.t(key), () => env.toMenu());
  }
  /** 서버가 말한 마지막 번호까지 받았으면 복귀를 마무리 */
  function restoreIfDone() {
    if (!S || S.phase !== 'restoring' || S.upTo === null || S.ack < S.upTo) return;
    const cmds = S.replay; S.replay = [];
    const si = cmds.findIndex((c) => c.type === 'start');
    setStatus(null);
    if (!SCENARIOS_OK.includes(S.scenario)) { restoreFail('online.err.scenario'); return; }
    if (si < 0) {                                    // 아직 시작 전이었음: 대기실로 돌아감
      S.phase = 'lobby';
      env.loadScenario(S.scenario);
      API.openLobby(true);
      return;
    }
    const start = cmds[si];
    if (!SCENARIOS_OK.includes(start.scenario)) { restoreFail('online.err.scenario'); return; }
    S.phase = 'playing'; S.rng = createSeededRng(start.seed); S.scenario = start.scenario; inbox = [];
    S.pendingReplay = cmds.slice(si + 1);
    S.restoredDone = deployDoneFromLog(cmds);
    S.hostSide = start.side;
    env.loadScenario(start.scenario);
    env.startGame({ role: S.role, seed: start.seed, side: start.side, act: start.act === undefined ? null : start.act, fire: start.fire, restored: true });
    if (!S) return;
    if (S.peer === 'gone') { fatal(env.t('online.peerGone')); return; }
    const note = env.t('online.restoredNote');
    setStatus(S.peer === 'away' ? env.t('online.peerLeft') : note);
    if (S.peer !== 'away') setTimeout(() => { if (statusEl && statusEl.textContent === note) setStatus(null); }, 6000);
  }
  /** startBattle 가 새 판을 만든 직후 부름: 기록을 조용히 적용. 판이 끝났으면 true */
  API.replayInto = (st, mySide) => {
    const list = S && S.pendingReplay; if (!list) return false;
    S.pendingReplay = null;
    try { inbox = replay(st, list, S.rng, mySide, endTurn); }
    catch (e) { console.error(e); setTimeout(() => fatal(env.t('online.desync')), 0); }
    return !!st.winner;
  };

  /* ---------- 로비 화면 (시작 메뉴의 "온라인 대전") ---------- */
  const lobby = { view: 'entry', err: null, draw: () => {}, close: () => {} };
  const fmtCode = (c) => (c || '').replace(/(.{5})(?=.)/g, '$1-');

  API.openLobby = (keep) => {
    if (!keep) teardown();
    lobby.view = keep ? (S.role === 'host' ? 'host' : 'guest') : 'entry'; lobby.err = null;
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
        if (!S.pick) S.pick = { scenario: SCENARIOS_OK.includes(GAME_CONFIG.SCENARIO_ID) ? GAME_CONFIG.SCENARIO_ID : SCENARIOS_OK[0], side: GAME_CONFIG.PLAYER_SIDE };
        const pk = S.pick;
        const scenOpts = SCENARIOS_OK.map((id) => `<option value="${id}"${id === pk.scenario ? ' selected' : ''}>${E(env.scenarioNameOf(id))}</option>`).join('');
        const sideBtns = env.sideList().map((s) => `<button type="button" data-side="${s.id}" class="${s.id === pk.side ? 'primary' : ''}" aria-pressed="${s.id === pk.side}">${E(s.name)} · ${E(T('online.role.' + s.role))}</button>`).join('');
        body = `<div class="set-row" style="margin:6px 0"><label for="on-scen" class="set-lbl">${E(T('online.pickScenario'))}</label><select id="on-scen" aria-label="${E(T('online.pickScenario'))}">${scenOpts}</select></div>
          <div style="margin:6px 0"><div class="hint" style="margin:0 0 4px">${E(T('online.pickSide'))}</div><div class="btn-row" role="group" aria-label="${E(T('online.pickSide'))}">${sideBtns}</div></div>
          <p class="hint">${E(T(there ? 'online.peerJoined' : 'online.waitPeer'))}</p>
          <div style="text-align:center;margin:12px 0"><div class="hint" style="margin:0">${E(T('online.yourCode'))}</div>
            <output id="on-mycode" style="display:block;font:700 26px ui-monospace,monospace;letter-spacing:3px;color:#ffd166;user-select:all" aria-live="polite">${E(fmtCode(S && S.code))}</output></div>
          <p class="hint">${E(T('online.hostNote'))}</p>
          <div class="btn-row"><button class="primary" id="on-start"${there ? '' : ' disabled'}>${E(T('online.start'))}</button></div>`;
      } else {
        body = `<p class="hint" role="status">${E(T('online.waitHost'))}</p>`;   // 시나리오와 진영은 방장이 시작할 때 정함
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
      if ($('#on-scen')) $('#on-scen').onchange = (e) => { env.loadScenario(e.target.value); S.pick = { scenario: e.target.value, side: GAME_CONFIG.PLAYER_SIDE }; draw('#on-scen'); };   // 시나리오를 바꾸면 진영은 그 시나리오의 기본값으로
      for (const b of document.querySelectorAll('[data-side]')) b.onclick = () => { S.pick.side = b.dataset.side; draw('[data-side="' + b.dataset.side + '"]'); };
      const f = focus && $(focus);
      (f || $('#on-code') || $('#on-start') || $('#on-back')).focus();
    }
  };

  function newSession(role) {
    S = { role, code: null, token: null, seat: -1, joined: false, peer: 'none', phase: 'lobby', ack: 0, outbox: [], rng: null, ended: false };
    inbox = []; retry = 0;
  }
  function doCreate() {
    const cur = SCENARIOS_OK.includes(GAME_CONFIG.SCENARIO_ID) ? GAME_CONFIG.SCENARIO_ID : SCENARIOS_OK[0];
    env.loadScenario(cur);
    teardown(); newSession('host'); lobby.err = null;
    S.pick = { scenario: cur, side: GAME_CONFIG.PLAYER_SIDE };   // 방장이 로비에서 바꿀 수 있음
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
    const pk = S.pick || { scenario: GAME_CONFIG.SCENARIO_ID, side: GAME_CONFIG.PLAYER_SIDE };
    const msg = { type: 'start', seed, scenario: pk.scenario, side: pk.side, act: set.act };
    if (set.fire) msg.fire = set.fire;
    sendCmd(msg);
    beginGame(msg);
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports.Online = { stateHash, applyTurn, syncOf, replay, mySide, deployDoneFromLog }; }
  return Object.assign(API, { stateHash, applyTurn, syncOf, replay, deployDoneFromLog });
})();
