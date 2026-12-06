'use strict';
/* 최소 테스트 클라이언트: 방 만들기/입장/메시지 주고받기/재접속. 서버가 보낸 내용은 textContent 로만 표시한다. */
(function () {
  const $ = (id) => document.getElementById(id);
  const KEY = 'onlineTestSession';   // sessionStorage: 탭마다 따로 (탭 두 개 테스트용)
  let ws = null, session = null, ack = 0, retry = 0, retryTimer = null, wantOpen = false;

  const logEl = $('log');
  function log(s) {
    const t = new Date().toLocaleTimeString();
    logEl.textContent += `[${t}] ${s}\n`;
    logEl.scrollTop = logEl.scrollHeight;
  }
  const setStatus = (s) => { $('status').textContent = s; };
  function ui() {
    const inRoom = !!session, open = !!ws && ws.readyState === 1;
    for (const id of ['text', 'send', 'cmd-move', 'cmd-end', 'cmd-bad']) $(id).disabled = !(inRoom && open);
    $('create').disabled = inRoom; $('join').disabled = inRoom; $('leave').disabled = !inRoom; $('drop').disabled = !(inRoom && open);
    $('resume').disabled = !(inRoom && !open);
    $('mycode').textContent = session ? session.code : '-';
    $('myseat').textContent = session ? (session.seat === 0 ? '방장(0)' : '손님(1)') : '-';
  }
  const save = () => { if (session) sessionStorage.setItem(KEY, JSON.stringify(session)); else sessionStorage.removeItem(KEY); };

  function connect(first) {
    clearTimeout(retryTimer);
    wantOpen = true;
    const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
    setStatus('연결 중...');
    ws = new WebSocket(url);
    ws.onopen = () => { retry = 0; setStatus('연결됨'); first(); ui(); };
    ws.onmessage = (ev) => onMessage(JSON.parse(ev.data));
    ws.onclose = (ev) => {
      setStatus('끊김' + (ev.code ? ` (코드 ${ev.code})` : ''));
      ui();
      if (wantOpen && session && ev.code !== 4000 && ev.code !== 1000) scheduleRetry();   // 비정상 종료면 같은 자리로 자동 재접속
    };
  }
  function scheduleRetry() {
    const wait = Math.min(1000 * 2 ** retry++, 8000);
    log(`${wait / 1000}초 뒤 재접속 시도`);
    retryTimer = setTimeout(() => connect(sendResume), wait);
  }
  const sendRaw = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
  const sendResume = () => sendRaw({ t: 'resume', code: session.code, token: session.token, ack });

  function onMessage(m) {
    switch (m.t) {
      case 'created': session = { code: m.code, token: m.token, seat: m.seat }; ack = 0; save(); log(`방 생성됨: ${m.code}`); $('peer').textContent = '대기 중'; break;
      case 'joined': session = { code: m.code, token: m.token, seat: m.seat }; ack = 0; save(); log(`입장함: ${m.code}`); $('peer').textContent = '있음'; break;
      case 'resumed': log(`같은 자리로 복귀 (상대: ${m.peer})`); $('peer').textContent = m.peer === 'present' ? '있음' : m.peer === 'none' ? '대기 중' : '끊김'; break;
      case 'peer': {
        const map = { joined: '상대가 입장함', left: '상대 연결이 끊김 (복귀 대기)', back: '상대가 복귀함', gone: '상대가 나감 (복귀 시간 지남)' };
        log(map[m.state] || m.state);
        $('peer').textContent = m.state === 'joined' || m.state === 'back' ? '있음' : m.state === 'left' ? '끊김(대기)' : '나감';
        break;
      }
      case 'relay': ack = Math.max(ack, m.seq); log(`◀ #${m.seq} ${JSON.stringify(m.data)}`); break;
      case 'ack': log(`  (#${m.seq} 전달됨)`); break;
      case 'closed': log(`방이 닫힘: ${m.reason === 'host_left' ? '방장이 나감' : m.reason}`); end(); break;
      case 'error': log(`⚠ 오류: ${m.code}${m.meta ? ' ' + JSON.stringify(m.meta) : ''}`); if (['room_unavailable', 'seat_expired', 'resync_needed'].includes(m.code) && session) end(); break;
      case 'pong': break;
      default: log('알 수 없는 메시지');
    }
    ui();
  }
  function end() {
    wantOpen = false; clearTimeout(retryTimer);
    session = null; save(); ack = 0;
    if (ws) { try { ws.close(1000); } catch (e) { /* 무시 */ } }
    $('peer').textContent = '-'; ui();
  }
  function relay(data) { sendRaw({ t: 'relay', data }); log(`▶ ${JSON.stringify(data)}`); }

  $('create').onclick = () => connect(() => sendRaw({ t: 'create', rulesVersion: $('ver').value.trim(), scenario: $('scn').value.trim() }));
  $('join').onclick = () => { const code = $('code').value; connect(() => sendRaw({ t: 'join', code, rulesVersion: $('ver').value.trim() })); };
  $('resume').onclick = () => { retry = 0; connect(sendResume); };
  $('leave').onclick = () => { sendRaw({ t: 'leave' }); log('나감'); end(); };
  $('drop').onclick = () => { wantOpen = false; clearTimeout(retryTimer); log('연결만 끊음 (토큰 유지 → "재접속" 버튼)'); ws.close(1000); };
  $('send').onclick = () => { const v = $('text').value; if (v) { relay({ type: 'text', text: v }); $('text').value = ''; } };
  $('text').onkeydown = (e) => { if (e.key === 'Enter') $('send').click(); };
  $('cmd-move').onclick = () => relay({ type: 'move', id: 'D1', dest: { r: 3, c: 4 } });
  $('cmd-end').onclick = () => relay({ type: 'endTurn' });
  $('cmd-bad').onclick = () => relay({ type: 'hackTheServer', x: 1 });
  setInterval(() => { if (ws && ws.readyState === 1) sendRaw({ t: 'ping' }); }, 25000);

  // 새로고침해도 같은 자리로 복귀
  try { session = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { session = null; }
  if (session) { log(`이전 세션 발견: ${session.code} → 재접속`); connect(sendResume); }
  ui();
})();
