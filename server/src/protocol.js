'use strict';
/**
 * 메시지 검증. 서버는 게임 규칙을 판정하지 않지만, 형식이 맞지 않거나 모르는 명령은 중계하지 않는다.
 * 허용 명령은 아래 CMDS 한 곳에만 모은다. 게임에 새 행동이 생기면 여기에 한 줄 추가한다.
 * 검증을 통과한 값은 알려진 필드만 새 객체로 복사해서 중계한다 (여분의 필드는 버림).
 */
const ID_RE = /^[A-Za-z0-9]{1,12}$/;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // I, L, O, 0, 1 제외 (혼동 방지)

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isStr = (v, max, re) => typeof v === 'string' && v.length >= 1 && v.length <= max && (!re || re.test(v));
const pos = (p) => (p && typeof p === 'object' && isInt(p.r, 0, 63) && isInt(p.c, 0, 63) ? { r: p.r, c: p.c } : null);
const SAFE_NAME = /^[A-Za-z0-9._-]{1,32}$/;

const optLimit = (v) => (v === null ? null : isInt(v, 1, 99) ? v : undefined);
/** 행동 한도 { def, att } (각 값은 1~99 또는 null) 또는 null(제한 없음). 형식이 틀리면 undefined */
function actLimits(a) {
  if (a === null) return null;
  if (!a || typeof a !== 'object' || Array.isArray(a)) return undefined;
  const def = optLimit(a.def), att = optLimit(a.att);
  return def === undefined || att === undefined ? undefined : { def, att };
}
/** 화력 설정 { 병종: { 항목: 정수 } }. 병종 8개, 항목 8개, 값 0~99 까지 */
function fireOv(f) {
  if (!f || typeof f !== 'object' || Array.isArray(f)) return null;
  const types = Object.keys(f);
  if (types.length > 8) return null;
  const out = {};
  for (const ty of types) {
    const o = f[ty];
    if (!SAFE_NAME.test(ty) || !o || typeof o !== 'object' || Array.isArray(o)) return null;
    const keys = Object.keys(o);
    if (keys.length > 8) return null;
    out[ty] = {};
    for (const k of keys) { if (!SAFE_NAME.test(k) || !isInt(o[k], 0, 99)) return null; out[ty][k] = o[k]; }
  }
  return out;
}

/** 명령별 검증기: 통과하면 정리된 객체, 아니면 null */
const CMDS = {
  // 판 시작: 시드와 시나리오, 그리고 방장의 설정(행동 한도 act, 화력 fire)을 손님이 그대로 쓰도록 함께 보낸다
  start: (d) => {
    if (!isInt(d.seed, 0, 0xffffffff) || !isStr(d.scenario, 32, SAFE_NAME)) return null;
    const out = { seed: d.seed, scenario: d.scenario };
    if (d.side !== undefined) { if (!isStr(d.side, 12, ID_RE)) return null; out.side = d.side; }   // 방장이 고른 진영 (손님은 반대편)
    if (d.act !== undefined) { const a = actLimits(d.act); if (a === undefined) return null; out.act = a; }
    if (d.fire !== undefined) { const f = fireOv(d.fire); if (!f) return null; out.fire = f; }
    return out;
  },
  deploy: (d) => {   // 배치 확정: 칸 좌표 목록
    if (!Array.isArray(d.cells) || d.cells.length > 80 || !isStr(d.side, 12, ID_RE)) return null;   // side = 보낸 사람의 진영 (새로고침 복귀 때 누구 배치인지 알기 위해)
    const cells = d.cells.map(pos);
    return cells.every(Boolean) ? { side: d.side, cells } : null;
  },
  move: (d) => { const dest = pos(d.dest); return isStr(d.id, 12, ID_RE) && dest ? { id: d.id, dest } : null; },
  attack: (d) => { const target = pos(d.target); return isStr(d.id, 12, ID_RE) && target ? { id: d.id, target } : null; },
  scout: (d) => { const center = pos(d.center); return isStr(d.id, 12, ID_RE) && center ? { id: d.id, center } : null; },
  finish: (d) => (isStr(d.id, 12, ID_RE) ? { id: d.id } : null),
  undo: () => ({}),      // 직전 이동 되돌리기 (보낸 쪽이 이동 직후에만 보냄. 받는 쪽 적용은 js/online.js applyTurn)
  endTurn: () => ({}),
  sync: (d) => (isStr(d.hash, 64, /^[0-9a-f]+$/) && isInt(d.round, 0, 9999) ? { hash: d.hash, round: d.round } : null),   // 상태 해시 비교용 (선택)
  text: (d) => (typeof d.text === 'string' && d.text.length >= 1 && d.text.length <= 200 ? { text: d.text } : null),         // 테스트 페이지용
};

/** 릴레이할 data 검증. 반환: 정리된 data 또는 null */
function validateRelay(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.type !== 'string') return null;
  const f = Object.prototype.hasOwnProperty.call(CMDS, data.type) ? CMDS[data.type] : null;
  if (!f) return null;
  const clean = f(data);
  return clean ? { type: data.type, ...clean } : null;
}

const metaOk = (m) => isStr(m, 32, SAFE_NAME);

/** 클라이언트 → 서버 최상위 메시지 검증. 반환: { msg } 또는 { error } */
function parseClient(raw) {
  let m;
  try { m = JSON.parse(raw); } catch (e) { return { error: 'bad_json' }; }
  if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.t !== 'string') return { error: 'bad_message' };
  switch (m.t) {
    case 'create': return metaOk(m.rulesVersion) && metaOk(m.scenario) ? { msg: { t: 'create', rulesVersion: m.rulesVersion, scenario: m.scenario } } : { error: 'bad_message' };
    case 'join': return normalizeCode(m.code) && metaOk(m.rulesVersion) ? { msg: { t: 'join', code: normalizeCode(m.code), rulesVersion: m.rulesVersion } } : { error: 'bad_message' };
    case 'resume': return normalizeCode(m.code) && isStr(m.token, 64, /^[0-9a-f]+$/) && isInt(m.ack, 0, 1e9) && (m.full === undefined || typeof m.full === 'boolean')
      ? { msg: { t: 'resume', code: normalizeCode(m.code), token: m.token, ack: m.ack, full: m.full === true } } : { error: 'bad_message' };
    case 'relay': { const data = validateRelay(m.data); return data ? { msg: { t: 'relay', data } } : { error: 'bad_command' }; }
    case 'leave': return { msg: { t: 'leave' } };
    case 'ping': return { msg: { t: 'ping' } };
    default: return { error: 'bad_message' };
  }
}

/** 사용자가 입력한 코드 정리: 대문자, 공백·하이픈 제거, 허용 문자만 */
function normalizeCode(v) {
  if (typeof v !== 'string' || v.length > 40) return null;
  const s = v.toUpperCase().replace(/[\s-]/g, '');
  return s.length >= 8 && s.length <= 16 && [...s].every((ch) => CODE_ALPHABET.includes(ch)) ? s : null;
}

module.exports = { parseClient, validateRelay, normalizeCode, CODE_ALPHABET, CMDS };
