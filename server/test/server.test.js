'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const WebSocket = require('ws');
const { createApp } = require('../src/index');

let app, port, base;
const ROOT = path.resolve(__dirname, '../..');

before(async () => {
  app = createApp({ port: 0, host: '127.0.0.1', quiet: true, gameRoot: ROOT, publicDir: path.resolve(__dirname, '../public'),
    graceMs: 600, emptyTtlMs: 900, sweepMs: 100, idleWaitMs: 60000, helloTimeoutMs: 800, maxRooms: 100, createPerMin: 100, connPerMin: 1000, maxConnsPerIp: 50, joinFailLimit: 100 });
  port = (await app.listen()).port; base = `http://127.0.0.1:${port}`;
});
after(() => app.close());

const get = (p, headers = {}) => new Promise((resolve, reject) => {
  http.get(base + p, { headers }, (res) => { const bufs = []; res.on('data', (d) => bufs.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(bufs) })); }).on('error', reject);
});

/** 테스트용 클라이언트: 받은 메시지를 큐에 쌓고 조건을 기다린다 */
function client(origin = base) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: origin ? { Origin: origin } : {} });
    const c = { ws, msgs: [], closed: null };
    ws.on('message', (d) => c.msgs.push(JSON.parse(d.toString())));
    ws.on('close', (code) => { c.closed = code; });
    ws.on('open', () => resolve(c));
    ws.on('error', reject);
    ws.on('unexpected-response', (req, res) => reject(Object.assign(new Error('http ' + res.statusCode), { status: res.statusCode })));
  });
}
const send = (c, o) => c.ws.send(JSON.stringify(o));
const until = async (fn, ms = 2000) => { const t = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 15)); } };
const next = (c, t, from = 0) => until(() => c.msgs.slice(from).find((m) => m.t === t));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function makeRoom(ver = 'v1') {
  const a = await client(); send(a, { t: 'create', rulesVersion: ver, scenario: 'demo' });
  const created = await next(a, 'created');
  const b = await client(); send(b, { t: 'join', code: created.code, rulesVersion: ver });
  const joined = await next(b, 'joined');
  await next(a, 'peer');
  return { a, b, created, joined };
}

test('정적: index.html 과 허용 폴더만 제공, 그 밖은 404', async () => {
  assert.equal((await get('/')).status, 200);
  assert.match((await get('/')).headers['content-type'], /text\/html/);
  assert.equal((await get('/js/engine.js')).status, 200);
  assert.equal((await get('/healthz')).body.toString(), 'ok');
  for (const p of ['/.git/config', '/CLAUDE.md', '/prompt.txt', '/server/src/index.js', '/tools/test.js', '/docs/rules.md', '/server/package.json', '/js/../CLAUDE.md', '/%2e%2e/etc/passwd', '/js/%2e%2e/CLAUDE.md', '/assets/../server/src/index.js', '/..%2fCLAUDE.md', '/js/.hidden'])
    assert.equal((await get(p)).status, 404, p);
  assert.equal((await get('/js/engine.js', { Range: 'bytes=0-9' })).status, 206);
  const t = await get('/online-test'); assert.equal(t.status, 200); assert.ok(t.headers['content-security-policy']);
  const r = await new Promise((resolve) => { const q = http.request(base + '/', { method: 'POST' }, resolve); q.end(); });
  assert.equal(r.statusCode, 405);
});

test('방 만들기 → 코드 형식 → 입장 → 양방향 릴레이', async () => {
  const { a, b, created } = await makeRoom();
  assert.match(created.code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/);   // 혼동 문자(I L O 0 1) 없음, 10자리
  send(a, { t: 'relay', data: { type: 'move', id: 'D3', dest: { r: 2, c: 5 }, evil: 'x' } });
  const got = await next(b, 'relay');
  assert.deepEqual(got.data, { type: 'move', id: 'D3', dest: { r: 2, c: 5 } });   // 여분 필드는 버려짐
  send(b, { t: 'relay', data: { type: 'text', text: '안녕' } });
  assert.equal((await next(a, 'relay')).data.text, '안녕');
  a.ws.close(); b.ws.close();
});

test('실행 취소 명령(undo)은 그대로 중계, 여분 필드는 버려짐', async () => {
  const { a, b } = await makeRoom();
  send(a, { t: 'relay', data: { type: 'undo', evil: 'x' } });
  assert.deepEqual((await next(b, 'relay')).data, { type: 'undo' });
  a.ws.close(); b.ws.close();
});

test('진영 선택(start.side)과 직접 배치(deploy.side + cells): 검증 후 중계, 잘못된 값은 거부', async () => {
  const { a, b } = await makeRoom();
  send(a, { t: 'relay', data: { type: 'start', seed: 5, scenario: 'vuhledar', side: 'ru', extra: 1 } });
  assert.deepEqual((await next(b, 'relay')).data, { type: 'start', seed: 5, scenario: 'vuhledar', side: 'ru' });
  send(b, { t: 'relay', data: { type: 'deploy', side: 'ua', cells: [{ r: 9, c: 2 }, { r: 10, c: 3 }], evil: 1 } });
  assert.deepEqual((await next(a, 'relay')).data, { type: 'deploy', side: 'ua', cells: [{ r: 9, c: 2 }, { r: 10, c: 3 }] });
  const n0 = a.msgs.length;
  for (const data of [{ type: 'deploy', cells: [{ r: 1, c: 1 }] }, { type: 'deploy', side: 'bad side!', cells: [] }, { type: 'deploy', side: 'ua', cells: [{ r: -1, c: 0 }] }, { type: 'start', seed: 5, scenario: 'vuhledar', side: 'x;y' }]) send(b, { t: 'relay', data });
  await wait(150);
  assert.equal(a.msgs.filter((m) => m.t === 'relay').length, a.msgs.slice(0, n0).filter((m) => m.t === 'relay').length, '잘못된 배치·진영은 중계되지 않음');
  a.ws.close(); b.ws.close();
});

test('세 번째 입장은 거부, 없는 코드와 구분되지 않음', async () => {
  const { a, b, created } = await makeRoom();
  const c = await client(); send(c, { t: 'join', code: created.code, rulesVersion: 'v1' });
  const e1 = await next(c, 'error');
  const d = await client(); send(d, { t: 'join', code: 'AAAAAAAAAA', rulesVersion: 'v1' });
  const e2 = await next(d, 'error');
  assert.equal(e1.code, 'room_unavailable'); assert.equal(e2.code, 'room_unavailable');
  for (const x of [a, b, c, d]) x.ws.close();
});

test('규칙 버전이 다르면 입장 거부', async () => {
  const a = await client(); send(a, { t: 'create', rulesVersion: 'v1', scenario: 'demo' });
  const { code } = await next(a, 'created');
  const b = await client(); send(b, { t: 'join', code, rulesVersion: 'v2' });
  assert.equal((await next(b, 'error')).code, 'version_mismatch');
  a.ws.close(); b.ws.close();
});

test('Origin 이 다르거나 없으면 WebSocket 거부', async () => {
  await assert.rejects(client('http://evil.example'), (e) => e.status === 403);
  await assert.rejects(client(null), (e) => e.status === 403);
  const ok = await client('http://127.0.0.1:' + port); ok.ws.close();
});

test('입력 검증: 모르는 명령, 잘못된 좌표/ID, 잘못된 JSON 은 중계하지 않음', async () => {
  const { a, b } = await makeRoom();
  const n0 = b.msgs.length;
  for (const data of [{ type: 'hack' }, { type: 'move', id: 'D1; DROP', dest: { r: 1, c: 1 } }, { type: 'move', id: 'D1', dest: { r: -1, c: 1 } }, { type: 'move', id: 'D1', dest: { r: 1.5, c: 1 } },
    { type: 'attack', id: 'D1' }, { type: 'text', text: 'x'.repeat(201) }, { type: '__proto__' }, { type: 'constructor' }, [], 'str', null]) {
    send(a, { t: 'relay', data });
  }
  a.ws.send('{bad json'); a.ws.send(Buffer.from([1, 2, 3]));
  await wait(150);
  assert.equal(b.msgs.filter((m) => m.t === 'relay').length, 0);   // 상대에게 중계된 것은 없다
  assert.ok(a.msgs.filter((m) => m.t === 'error').length >= 8);
  a.ws.close(); b.ws.close();
});

test('메시지 크기 제한: 4KB 초과면 연결 종료', async () => {
  const { a, b } = await makeRoom();
  a.ws.send(JSON.stringify({ t: 'relay', data: { type: 'text', text: 'x'.repeat(5000) } }));
  await until(() => a.closed !== null);
  assert.equal(a.closed, 1009);
  b.ws.close();
});

test('메시지 속도 제한: 폭주하면 거부 후 종료', async () => {
  const { a, b } = await makeRoom();
  for (let i = 0; i < 80; i++) send(a, { t: 'ping' });
  await until(() => a.msgs.some((m) => m.code === 'rate_limited'));
  await until(() => a.closed !== null);
  b.ws.close();
});

test('재접속 복귀 (실제 시나리오)', async () => {
  const a = await client(); send(a, { t: 'create', rulesVersion: 'v1', scenario: 'demo' });
  const { code } = await next(a, 'created');
  const b = await client(); send(b, { t: 'join', code, rulesVersion: 'v1' });
  const joined = await next(b, 'joined');
  send(a, { t: 'relay', data: { type: 'text', text: 'one' } });
  const r1 = await next(b, 'relay');
  const mark = a.msgs.length;
  b.ws.terminate();
  assert.equal((await next(a, 'peer', mark)).state, 'left');
  send(a, { t: 'relay', data: { type: 'endTurn' } });
  send(a, { t: 'relay', data: { type: 'text', text: 'two' } });
  await wait(100);
  const b2 = await client();
  send(b2, { t: 'resume', code, token: joined.token, ack: r1.seq });
  const res = await next(b2, 'resumed'); assert.equal(res.seat, 1);
  await until(() => b2.msgs.filter((m) => m.t === 'relay').length === 2);
  assert.deepEqual(b2.msgs.filter((m) => m.t === 'relay').map((m) => m.data.type), ['endTurn', 'text']);   // 놓친 것만, 순서대로
  assert.equal((await until(() => a.msgs.filter((m) => m.t === 'peer').pop().state === 'back' && 1)), 1);
  // 틀린 토큰은 거부
  const evil = await client(); send(evil, { t: 'resume', code, token: 'ab'.repeat(16), ack: 0 });
  assert.equal((await next(evil, 'error')).code, 'room_unavailable');
  for (const x of [a, b2, evil]) x.ws.close();
});

test('새로고침 복귀 (full): 내가 보낸 것도 mine 표시로 순서대로 돌려받음', async () => {
  const a = await client(); send(a, { t: 'create', rulesVersion: 'v1', scenario: 'demo' });
  const { code, token } = await next(a, 'created');
  const b = await client(); send(b, { t: 'join', code, rulesVersion: 'v1' });
  await next(b, 'joined');
  send(a, { t: 'relay', data: { type: 'text', text: 'one' } });
  await next(b, 'relay');
  send(b, { t: 'relay', data: { type: 'text', text: 'two' } });
  await next(a, 'relay');
  send(a, { t: 'relay', data: { type: 'text', text: 'three' } });
  await next(b, 'relay');
  a.ws.terminate();                                   // 방장이 새로고침
  await wait(100);
  const a2 = await client();
  send(a2, { t: 'resume', code, token, ack: 0, full: true });
  assert.equal((await next(a2, 'resumed')).upTo, 3);   // 기록의 마지막 번호
  await until(() => a2.msgs.filter((m) => m.t === 'relay').length === 3);
  const got = a2.msgs.filter((m) => m.t === 'relay');
  assert.deepEqual(got.map((m) => m.data.text), ['one', 'two', 'three']);
  assert.deepEqual(got.map((m) => !!m.mine), [true, false, true]);
  // full 이 아니면 내 것은 오지 않음 (기존 동작)
  const a3 = await client(); send(a3, { t: 'resume', code, token, ack: 0 });
  await next(a3, 'resumed');
  await until(() => a3.msgs.filter((m) => m.t === 'relay').length === 1);
  assert.deepEqual(a3.msgs.filter((m) => m.t === 'relay').map((m) => m.data.text), ['two']);
  // full 값이 불리언이 아니면 형식 오류
  const a4 = await client(); send(a4, { t: 'resume', code, token, ack: 0, full: 'yes' });
  assert.equal((await next(a4, 'error')).code, 'bad_message');
  for (const x of [a2, a3, a4, b]) x.ws.close();
});

test('유예 시간이 지나면 자리 만료, 방은 비면 정리됨', async () => {
  const a = await client(); send(a, { t: 'create', rulesVersion: 'v1', scenario: 'demo' });
  const created = await next(a, 'created');
  const b = await client(); send(b, { t: 'join', code: created.code, rulesVersion: 'v1' });
  const joined = await next(b, 'joined');
  b.ws.terminate();
  await until(() => a.msgs.some((m) => m.t === 'peer' && m.state === 'gone'), 3000);   // graceMs=600
  const b2 = await client(); send(b2, { t: 'resume', code: created.code, token: joined.token, ack: 0 });
  assert.equal((await next(b2, 'error')).code, 'seat_expired');
  a.ws.terminate(); b2.ws.close();
  await until(() => !app.rooms.rooms.has(created.code), 4000);   // emptyTtl=900
});

test('방 개수 제한 (별도 서버, 최대 3개)', async () => {
  const small = createApp({ port: 0, host: '127.0.0.1', quiet: true, gameRoot: ROOT, maxRooms: 3, createPerMin: 100, connPerMin: 1000, maxConnsPerIp: 50 });
  const p = (await small.listen()).port;
  const cs = [];
  for (let i = 0; i < 6; i++) {
    const ws = new WebSocket(`ws://127.0.0.1:${p}/ws`, { headers: { Origin: `http://127.0.0.1:${p}` } });
    const c = { ws, msgs: [] }; ws.on('message', (d) => c.msgs.push(JSON.parse(d.toString())));
    await new Promise((r) => ws.on('open', r));
    send(c, { t: 'create', rulesVersion: 'v1', scenario: 'demo' }); cs.push(c);
  }
  await wait(300);
  assert.equal(small.rooms.rooms.size, 3);
  assert.equal(cs.filter((c) => c.msgs.some((m) => m.code === 'server_full')).length, 3);
  await small.close();
});

test('입장 코드 대입 시도 제한 (별도 서버: 실패 5회 후 차단)', async () => {
  const solo = createApp({ port: 0, host: '127.0.0.1', quiet: true, gameRoot: ROOT, joinFailLimit: 5, connPerMin: 1000, maxConnsPerIp: 50 });
  const p = (await solo.listen()).port;
  const mk = () => new Promise((res) => { const ws = new WebSocket(`ws://127.0.0.1:${p}/ws`, { headers: { Origin: `http://127.0.0.1:${p}` } }); const c = { ws, msgs: [] }; ws.on('message', (d) => c.msgs.push(JSON.parse(d.toString()))); ws.on('open', () => res(c)); });
  const c = await mk();
  for (let i = 0; i < 5; i++) send(c, { t: 'join', code: 'BBBBBBBBB' + 'ABCDE'[i], rulesVersion: 'v1' });
  await wait(200);
  const c2 = await mk(); send(c2, { t: 'join', code: 'CCCCCCCCCC', rulesVersion: 'v1' });
  assert.equal((await next(c2, 'error')).code, 'rate_limited');
  await solo.close();
});

test('hello 시간 초과: 아무 것도 안 보내면 종료', async () => {
  const c = await client();
  await until(() => c.closed === 4408, 2000);
});

test('나가기: 손님이 나가면 자리가 비어 같은 코드로 다시 입장 가능, 이전 토큰은 무효', async () => {
  const { a, b, created, joined } = await makeRoom();
  send(a, { t: 'relay', data: { type: 'text', text: 'old' } }); await next(b, 'relay');
  const mark = a.msgs.length;
  send(b, { t: 'leave' });
  assert.equal((await next(a, 'peer', mark)).state, 'gone');
  const c = await client(); send(c, { t: 'join', code: created.code, rulesVersion: 'v1' });
  await next(c, 'joined');
  await wait(100);
  assert.equal(c.msgs.filter((m) => m.t === 'relay').length, 0);          // 새 손님은 이전 대화를 받지 않는다
  const d = await client(); send(d, { t: 'resume', code: created.code, token: joined.token, ack: 0 });
  assert.equal((await next(d, 'error')).code, 'room_unavailable');          // 나간 손님의 토큰은 무효
  send(a, { t: 'relay', data: { type: 'text', text: 'new' } });
  assert.equal((await next(c, 'relay')).data.text, 'new');
  for (const x of [a, b, c, d]) x.ws.close();
});

test('나가기: 방장이 나가면 방이 닫히고 손님에게 알림', async () => {
  const { a, b, created } = await makeRoom();
  send(a, { t: 'leave' });
  assert.equal((await next(b, 'closed')).reason, 'host_left');
  await until(() => !app.rooms.rooms.has(created.code));
  const c = await client(); send(c, { t: 'join', code: created.code, rulesVersion: 'v1' });
  assert.equal((await next(c, 'error')).code, 'room_unavailable');
  c.ws.close();
});

test('나가기: 방에 없으면 오류', async () => {
  const c = await client(); send(c, { t: 'leave' });
  assert.equal((await next(c, 'error')).code, 'not_in_room');
  c.ws.close();
});

test('start: 방장 설정(act, fire)을 검증해서 중계, 잘못된 형식은 거부', async () => {
  const { a, b } = await makeRoom();
  send(a, { t: 'relay', data: { type: 'start', seed: 123456, scenario: 'skirmish', act: { def: 4, att: null }, fire: { mortar: { range: 4, cooldown: 1 } }, extra: 'x' } });
  const got = await next(b, 'relay');
  assert.deepEqual(got.data, { type: 'start', seed: 123456, scenario: 'skirmish', act: { def: 4, att: null }, fire: { mortar: { range: 4, cooldown: 1 } } });
  send(a, { t: 'relay', data: { type: 'start', seed: 1, scenario: 'skirmish', act: null } });
  assert.equal((await until(() => b.msgs.filter((m) => m.t === 'relay')[1])).data.act, null);
  const n = b.msgs.filter((m) => m.t === 'relay').length;
  for (const bad of [{ act: { def: 0, att: 1 } }, { act: 'x' }, { act: { def: 1 } }, { fire: { mortar: { range: -1 } } }, { fire: { 'a b': { x: 1 } } }, { fire: [] }, { seed: -1 }, { seed: 1.5 }])
    send(a, { t: 'relay', data: { type: 'start', seed: 1, scenario: 'skirmish', ...bad } });
  send(a, { t: 'relay', data: { type: 'start', seed: 2, scenario: 'bad scenario!' } });
  await wait(200);
  assert.equal(b.msgs.filter((m) => m.t === 'relay').length, n);
  a.ws.close(); b.ws.close();
});
