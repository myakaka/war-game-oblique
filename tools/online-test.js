/**
 * 온라인 대전 락스텝 검사: node tools/online-test.js  (node:test 만 사용)
 * 엔진을 두 번 따로 올려서(= 브라우저 두 개) 한쪽이 화면(ui.js)처럼 합법 행동을 무작위로 하고,
 * 다른 쪽이 그 명령만 받아 Online.applyTurn 으로 따라간다. 주사위는 같은 시드의 스트림 하나를 양쪽이 공유한다.
 * 매 턴이 끝날 때 두 판이 완전히 같은지(상태 전체 + 지문) 확인한다.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const loadEngine = require('./load-engine');

const rngOf = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** 클라이언트 하나 = 엔진 컨텍스트 하나 */
function client(scenarioId, seed, done = null) {
  const c = loadEngine({ quiet: true });
  const E = c.E;
  E.loadScenario(scenarioId);
  const st = E.createInitialState(done);   // done = 진영별 직접 배치 (온라인: 양쪽이 deploy 명령으로 주고받은 것)
  st.actLimits = null;
  E.startTurn(st);
  return { E, st, dice: E.createSeededRng(seed), Online: c.run('Online'), run: c.run };
}

/** 직접 배치 흉내: 배치 구역이 있는 진영마다 규칙에 맞는 무작위 칸 (ui.js 배치 화면이 만드는 것과 같은 모양) */
function randomDeploy(scenarioId, rnd) {
  const c = loadEngine({ quiet: true });
  c.E.loadScenario(scenarioId);
  const C = c.run('GAME_CONFIG'), canAt = c.run('canDeployAt'), N = c.run('N');
  const done = {};
  for (const side of C.ROUND_ORDER) {
    if (!C.DEPLOY_ZONES[side] || !C.DEPLOYMENT[side].length) continue;
    const used = new Set(), cells = [];
    for (const d of C.DEPLOYMENT[side]) {
      const opts = [];
      for (let r = 0; r < N; r++) for (let q = 0; q < N; q++) if (canAt(side, d.type, r, q) && !used.has(r * N + q)) opts.push({ r, c: q });
      const p = opts[Math.floor(rnd() * opts.length)];
      used.add(p.r * N + p.c); cells.push(p);
    }
    done[side] = cells;
  }
  return done;
}
const Online0 = () => loadEngine({ quiet: true }).run('Online');
const viaWire = (o) => JSON.parse(JSON.stringify(o));   // 네트워크를 지난 것처럼

/** 화면의 내 턴을 흉내냄: 이동 → (공격할 대상이 없으면 자동 대기) → 공격/대기. 한 일을 명령으로 돌려줌 */
let undone = 0;   // 전체 시험에서 실행 취소가 실제로 일어난 횟수
function playTurn(me, rnd) {
  const { E, st } = me;
  const cmds = [];
  const find = (id) => st.units.find((u) => u.id === id);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const ids = st.units.filter((u) => u.side === st.turn).map((u) => u.id).sort(() => rnd() - 0.5);
  for (const id of ids) {
    if (st.winner) break;
    let u = find(id);
    if (!u || u.acted) continue;
    if (E.canUnitMove(st, u) && rnd() < 0.8) {
      const reach = E.getReachableTiles(st, id);
      if (reach.length) {
        const d = pick(reach);
        const snap = JSON.parse(JSON.stringify(st));   // ui.js playerMove 의 실행 취소용 이동 전 복제
        E.moveUnit(st, id, { r: d.r, c: d.c });
        cmds.push({ type: 'move', id, dest: { r: d.r, c: d.c } });
        u = find(id);
        if (u && !st.winner && E.getAttackableTiles(st, id).length === 0) { E.finishUnit(st, id); cmds.push({ type: 'finish', id }); }   // ui.js playerMove 의 자동 대기
        if (!st.winner && rnd() < 0.3) {   // 실행 취소 (ui.js undoMove): 이동 전 상태로 복원하고 undo 명령을 보냄. 그 유닛은 아직 행동하지 않은 상태로 이어서 다시 행동
          for (const k of Object.keys(st)) delete st[k];
          Object.assign(st, snap);
          cmds.push({ type: 'undo' });
          undone++;
        }
      }
    }
    u = find(id);
    if (!u || st.winner) continue;
    if (!u.acted && E.canUnitAttack(st, u)) {
      const tg = E.getAttackableTiles(st, id);
      if (tg.length && rnd() < 0.85) {
        const tp = pick(tg);
        E.resolveAttack(st, id, { r: tp.r, c: tp.c }, me.dice);
        cmds.push({ type: 'attack', id, target: { r: tp.r, c: tp.c } });
        continue;
      }
    }
    if (!u.acted && rnd() < 0.5) {   // 대기 버튼
      if (E.canUnitScout(st, u) && rnd() < 0.5) {
        const sc = E.getScoutTargets(st, id);
        if (sc && sc.length) { const c0 = pick(sc); E.scoutArea(st, id, { r: c0.r, c: c0.c }); cmds.push({ type: 'scout', id, center: { r: c0.r, c: c0.c } }); continue; }
      }
      E.finishUnit(st, id); cmds.push({ type: 'finish', id });
    }
  }
  return cmds;
}

/** 한 판을 끝까지(또는 maxTurns) 진행. 턴마다 한쪽은 직접 행동, 다른 쪽은 명령으로 따라감 */
function lockstep(scenarioId, seed, maxTurns = 60) {
  const done = randomDeploy(scenarioId, rngOf(seed ^ 0xd391));   // 양쪽 직접 배치 (있는 시나리오만)
  const A = client(scenarioId, seed, viaWire(done)), B = client(scenarioId, seed, viaWire(done));
  const rnd = rngOf(seed ^ 0x5eed);
  assert.equal(JSON.stringify(A.st), JSON.stringify(B.st), '시작 상태가 같아야 함');
  let attacks = 0, turns = 0;
  for (; turns < maxTurns && !A.st.winner; turns++) {
    // 같은 턴의 주인은 양쪽 모두 st.turn. 짝수 턴은 A 가 직접, 홀수 턴은 B 가 직접 (진영과 무관하게 번갈아 "내 쪽"을 바꿔 봄)
    const [mover, follower] = turns % 2 === 0 ? [A, B] : [B, A];
    const cmds = playTurn(mover, rnd);
    attacks += cmds.filter((c) => c.type === 'attack').length;
    const hashBefore = mover.Online.stateHash(mover.st);
    const wire = JSON.parse(JSON.stringify([...cmds, { type: 'sync', hash: hashBefore, round: mover.st.round }, { type: 'endTurn' }]));   // 네트워크를 지난 것처럼
    mover.E.endTurn(mover.st);
    // 받는 쪽
    const body = wire.filter((c) => c.type !== 'sync' && c.type !== 'endTurn');
    const actions = follower.Online.applyTurn(follower.st, body, follower.dice);
    assert.equal(follower.Online.syncOf(wire), follower.Online.stateHash(follower.st), `턴 ${turns}: 턴 종료 직전 지문이 같아야 함 (${scenarioId}, seed ${seed})`);
    for (const a of actions) {   // ui.js runAiTurn 이 읽는 필드
      assert.ok(a.unitId && a.from && a.to && Array.isArray(a.events) && a.snapshot && typeof a.snapshot === 'object', '행동 기록 형식');
      if (a.moveSnapshot) assert.ok(a.events.some((e) => e.type === 'move'));
    }
    if (!follower.st.winner) follower.E.endTurn(follower.st);
    assert.equal(JSON.stringify(follower.st), JSON.stringify(mover.st), `턴 ${turns}: 두 판이 완전히 같아야 함 (${scenarioId}, seed ${seed})`);
  }
  return { turns, attacks, winner: A.st.winner };
}

const SCENARIOS = loadEngine({ quiet: true }).E.listScenarios().map((s) => s.id);

for (const id of SCENARIOS) {
  test(`락스텝: ${id} (시드 3개) 양쪽 판이 매 턴 같음`, () => {
    let attacks = 0;
    for (const seed of [11, 4242, 987654]) attacks += lockstep(id, seed).attacks;
    assert.ok(attacks > 0, '공격과 주사위가 한 번도 안 나오면 검사 의미가 없음');
  });
}

/** 서버 기록(두 진영의 명령이 섞인 순서)으로 새 판을 다시 만들 수 있는지: 새로고침 복귀 */
function restoreCheck(scenarioId, seed, maxTurns = 24) {
  const done = randomDeploy(scenarioId, rngOf(seed ^ 0xd391));
  const A = client(scenarioId, seed, viaWire(done)), B = client(scenarioId, seed, viaWire(done));
  const rnd = rngOf(seed ^ 0xbeef);
  const log = Object.entries(done).map(([side, cells]) => ({ type: 'deploy', side, cells }));   // 서버가 보관하는 기록과 같은 모양 (네트워크를 지난 JSON). 배치 명령도 기록에 들어 있음
  const fresh = () => client(scenarioId, seed, Online0().deployDoneFromLog(viaWire(log)));   // 새로고침한 브라우저: 기록의 배치 + 같은 시드의 주사위
  let checks = 0, partialOwn = 0, partialPeer = 0;
  for (let turn = 0; turn < maxTurns && !A.st.winner; turn++) {
    const [mover, follower] = turn % 2 === 0 ? [A, B] : [B, A];
    const side = mover.st.turn, other = mover.run('GAME_CONFIG.ROUND_ORDER').find((x) => x !== side);   // other = 상대 진영
    const before = JSON.stringify(follower.st);
    const cmds = JSON.parse(JSON.stringify(playTurn(mover, rnd)));
    // (1) 내 턴 한가운데에서 새로고침: 이미 보낸 명령까지 내 판에 다시 적용돼야 함
    const R1 = fresh();
    const rest1 = R1.Online.replay(R1.st, JSON.parse(JSON.stringify(log.concat(cmds))), R1.dice, side, R1.E.endTurn);
    assert.equal(JSON.stringify(rest1), '[]', `내 턴 중간: 남는 명령 없음 (턴 ${turn}, side ${side}, R1.turn ${R1.st.turn}, cmds ${cmds.length}, log ${log.length})`);
    assert.equal(JSON.stringify(R1.st), JSON.stringify(mover.st), `턴 ${turn}: 내 턴 중간 복귀 (${scenarioId})`);
    if (cmds.length) partialOwn++;
    // (2) 같은 시점을 상대 눈으로: 상대 턴 중간이면 적용하지 않고 돌려줌 (평소처럼 재생하도록)
    const R2 = fresh();
    const rest2 = R2.Online.replay(R2.st, JSON.parse(JSON.stringify(log.concat(cmds))), R2.dice, other, R2.E.endTurn);
    assert.equal(JSON.stringify(rest2), JSON.stringify(cmds), '상대 턴 중간: 명령을 그대로 돌려줌');
    assert.equal(JSON.stringify(R2.st), before, '상대 턴 중간: 판은 그 턴 시작 그대로');
    if (cmds.length) partialPeer++;
    // 턴을 마무리해서 기록에 넣고 상대에게 전달
    const wire = [...cmds, { type: 'sync', hash: mover.Online.stateHash(mover.st), round: mover.st.round }, { type: 'endTurn' }];
    mover.E.endTurn(mover.st);
    follower.Online.applyTurn(follower.st, cmds, follower.dice);
    if (!follower.st.winner) follower.E.endTurn(follower.st);
    log.push(...wire);
    // (3) 턴이 끝난 시점에서 새로고침 (양쪽 입장)
    for (const mine of [side, other]) {
      const R = fresh();
      const rest = R.Online.replay(R.st, JSON.parse(JSON.stringify(log)), R.dice, mine, R.E.endTurn);
      assert.equal(JSON.stringify(rest), '[]');
      assert.equal(JSON.stringify(R.st), JSON.stringify(mover.st), `턴 ${turn}: 턴 끝 복귀 (${scenarioId})`);
      checks++;
    }
  }
  return { checks, partialOwn, partialPeer, log };
}

for (const id of SCENARIOS) {
  test(`새로고침 복귀: ${id} 기록으로 다시 만든 판이 원래 판과 완전히 같음`, () => {
    const r1 = restoreCheck(id, 31337);
    const r2 = restoreCheck(id, 7);
    assert.ok(r1.checks + r2.checks > 0);
    assert.ok(r1.partialOwn + r2.partialOwn > 0, '턴 중간 복귀가 한 번은 검사돼야 함');
  });
}

test('새로고침 복귀: 기록의 지문이 다르면 예외 (어긋난 판을 조용히 이어 가지 않음)', () => {
  const { log } = restoreCheck('skirmish', 99, 6);
  const bad = JSON.parse(JSON.stringify(log));
  const sy = bad.find((c) => c.type === 'sync');
  sy.hash = sy.hash === '0'.repeat(16) ? '1'.repeat(16) : '0'.repeat(16);
  const R = client('skirmish', 99, Online0().deployDoneFromLog(bad));   // 기록의 배치로 시작 상태를 만들어야 같은 판
  assert.throws(() => R.Online.replay(R.st, bad, R.dice, R.st.turn, R.E.endTurn), /desync/);
});

test('주사위 스트림을 따로 쓰면(공유 안 하면) 판이 어긋남 → 검사가 실제로 잡아냄', () => {
  const A = client('skirmish', 5), B = client('skirmish', 6);   // 시드가 다름
  const rnd = rngOf(1);
  let diverged = false;
  for (let i = 0; i < 40 && !diverged && !A.st.winner; i++) {
    const [m, f] = i % 2 === 0 ? [A, B] : [B, A];
    const cmds = playTurn(m, rnd);
    m.E.endTurn(m.st);
    try { f.Online.applyTurn(f.st, cmds, f.dice); if (!f.st.winner) f.E.endTurn(f.st); } catch (e) { diverged = true; break; }
    if (JSON.stringify(f.st) !== JSON.stringify(m.st)) diverged = true;
  }
  assert.ok(diverged);
});

test('규칙에 어긋나는 명령은 예외 (상대 유닛 조작, 갈 수 없는 칸, 있는 유닛이 아님)', () => {
  const me = client('skirmish', 1), peer = client('skirmish', 1);
  const mine = peer.st.units.find((u) => u.side === peer.st.turn);
  const theirs = peer.st.units.find((u) => u.side !== peer.st.turn);
  assert.throws(() => peer.Online.applyTurn(peer.st, [{ type: 'move', id: theirs.id, dest: { r: 0, c: 0 } }], peer.dice));   // 내 턴이 아닌 쪽 유닛
  assert.throws(() => peer.Online.applyTurn(peer.st, [{ type: 'move', id: mine.id, dest: { r: 99, c: 99 } }], peer.dice));  // 갈 수 없는 칸
  assert.throws(() => peer.Online.applyTurn(peer.st, [{ type: 'attack', id: 'Z99', target: { r: 0, c: 0 } }], peer.dice)); // 없는 유닛
  assert.throws(() => peer.Online.applyTurn(peer.st, [{ type: 'finish', id: theirs.id }], peer.dice));
  void me;
});

test('상태 지문: 같은 판은 같고, 한 칸만 달라도 다름', () => {
  const a = client('skirmish', 1), b = client('skirmish', 1);
  assert.equal(a.Online.stateHash(a.st), b.Online.stateHash(b.st));
  assert.match(a.Online.stateHash(a.st), /^[0-9a-f]{16}$/);   // 서버의 sync 검증 형식
  b.st.units[0].c += 1;
  assert.notEqual(a.Online.stateHash(a.st), b.Online.stateHash(b.st));
});

test('온라인 모듈은 DOM 없이 로드되고 오프라인 기본 동작(Math.random)을 바꾸지 않음', () => {
  const c = loadEngine({ quiet: true });
  const O = c.run('Online');
  assert.equal(c.run('Online.dice() === Math.random'), true);   // 세션이 없으면 기존 주사위 (같은 컨텍스트 안에서 비교)
  assert.equal(O.active(), false);
  assert.equal(O.supported(), false);    // Node 에는 WebSocket/location 이 없음
});

test('실행 취소(undo): 이동 뒤 undo 면 상태가 이동 전과 완전히 같고 그 이동은 행동 기록에도 없음, 이동이 없으면 거부', () => {
  const peer = client('skirmish', 5);
  const st = peer.st, E = peer.E;
  const u = st.units.find((x) => x.side === st.turn && E.canUnitMove(st, x) && E.getReachableTiles(st, x.id).length);
  const d = E.getReachableTiles(st, u.id)[0];
  const before = JSON.stringify(st);
  // 이동 → (자동 대기) → undo : 아무 일도 없었던 것과 같음
  let actions = peer.Online.applyTurn(st, [{ type: 'move', id: u.id, dest: { r: d.r, c: d.c } }, { type: 'finish', id: u.id }, { type: 'undo' }], peer.dice);
  assert.equal(JSON.stringify(st), before);
  assert.equal(actions.length, 0, '되돌린 이동은 재생되지 않음 (상대가 본 적도 없음)');
  // 같은 유닛이 되돌린 뒤 다른 칸으로 다시 이동하는 것도 가능
  const d2 = E.getReachableTiles(st, u.id).slice(-1)[0];
  actions = peer.Online.applyTurn(st, [{ type: 'move', id: u.id, dest: { r: d.r, c: d.c } }, { type: 'undo' }, { type: 'move', id: u.id, dest: { r: d2.r, c: d2.c } }], peer.dice);
  assert.equal(actions.length, 1);
  assert.equal(JSON.stringify(actions[0].to), JSON.stringify({ r: d2.r, c: d2.c }));
  assert.equal(JSON.stringify([st.units.find((x) => x.id === u.id).r, st.units.find((x) => x.id === u.id).c]), JSON.stringify([d2.r, d2.c]));
  // 이동 없이 undo, 또는 다른 행동(사격·정찰) 뒤 undo 는 거부
  const fresh = client('skirmish', 5);
  assert.throws(() => fresh.Online.applyTurn(fresh.st, [{ type: 'undo' }], fresh.dice));
  const f2 = client('skirmish', 5);
  const w = f2.st.units.find((x) => x.side === f2.st.turn && f2.E.canUnitMove(f2.st, x));
  assert.throws(() => f2.Online.applyTurn(f2.st, [{ type: 'move', id: w.id, dest: f2.E.getReachableTiles(f2.st, w.id)[0] }, { type: 'finish', id: 'NOPE' }, { type: 'undo' }], f2.dice));
  const f3 = client('skirmish', 5);
  const w3 = f3.st.units.find((x) => x.side === f3.st.turn && f3.E.canUnitMove(f3.st, x));
  const r3 = f3.E.getReachableTiles(f3.st, w3.id)[0];
  assert.throws(() => f3.Online.applyTurn(f3.st, [{ type: 'move', id: w3.id, dest: { r: r3.r, c: r3.c } }, { type: 'finish', id: w3.id }, { type: 'undo' }, { type: 'undo' }], f3.dice), /nothing to undo/);   // 한 번만
});

test('실행 취소가 섞인 판도 양쪽이 같고(락스텝·복귀) 실제로 undo 가 쓰임', () => {
  assert.ok(undone > 0, '시험 중 실행 취소가 한 번도 안 나오면 검사 의미가 없음');
});

test('내 진영 정하기: 방장은 고른 진영(잘못되면 기본), 손님은 반대편. 배치 기록에서 진영별 칸 복원', () => {
  for (const id of ['hostomel', 'vuhledar', 'skirmish', 'symmetric']) {
    const c = loadEngine({ quiet: true }); c.E.loadScenario(id);
    const O = c.run('Online'), order = c.run('GAME_CONFIG.ROUND_ORDER'), def = c.run('GAME_CONFIG.PLAYER_SIDE');
    for (const h of order) { assert.equal(O.mySide('host', h), h); assert.notEqual(O.mySide('guest', h), h); assert.ok(order.includes(O.mySide('guest', h))); }
    assert.equal(O.mySide('host', undefined), def); assert.equal(O.mySide('host', 'zzz'), def);
    assert.notEqual(O.mySide('guest', undefined), def);
  }
  const O = loadEngine({ quiet: true }).run('Online');
  const log = [{ type: 'start' }, { type: 'deploy', side: 'ua', cells: [{ r: 1, c: 2 }] }, { type: 'move' }, { type: 'deploy', side: 'ru', cells: [{ r: 3, c: 4 }] }, { type: 'deploy', cells: [] }];
  assert.equal(JSON.stringify(O.deployDoneFromLog(log)), JSON.stringify({ ua: [{ r: 1, c: 2 }], ru: [{ r: 3, c: 4 }] }));
});

test('직접 배치가 있는 시나리오: 서로 받은 배치로 만든 시작 상태가 양쪽 같고, 배치가 없는 진영은 기본 위치', () => {
  for (const id of ['hostomel', 'vuhledar', 'skirmish', 'symmetric']) {
    const done = randomDeploy(id, rngOf(77));
    const a = client(id, 5, viaWire(done)), b = client(id, 5, viaWire(done));
    assert.equal(JSON.stringify(a.st), JSON.stringify(b.st), id);
    const sides = Object.keys(done);
    assert.ok(sides.length >= 1, `${id}: 직접 배치 구역이 있는 진영이 있어야 함`);
    const base = client(id, 5);
    for (const side of a.run('GAME_CONFIG.ROUND_ORDER')) {
      const pa = a.st.units.filter((u) => u.side === side).map((u) => [u.r, u.c]), pb = base.st.units.filter((u) => u.side === side).map((u) => [u.r, u.c]);
      if (!sides.includes(side)) assert.equal(JSON.stringify(pa), JSON.stringify(pb), `${id} ${side}: 배치 없는 진영은 기본 위치`);
    }
  }
});
