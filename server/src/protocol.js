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

/** 명령별 검증기: 통과하면 정리된 객체, 아니면 null */
const CMDS = {
  start: (d) => (isInt(d.seed, 0, 0xffffffff) && isStr(d.scenario, 32, SAFE_NAME) ? { seed: d.seed, scenario: d.scenario } : null),
  deploy: (d) => {   // 배치 확정: 칸 좌표 목록
    if (!Array.isArray(d.cells) || d.cells.length > 80) return null;
    const cells = d.cells.map(pos);
    return cells.every(Boolean) ? { cells } : null;
  },
  move: (d) => { const dest = pos(d.dest); return isStr(d.id, 12, ID_RE) && dest ? { id: d.id, dest } : null; },
  attack: (d) => { const target = pos(d.target); return isStr(d.id, 12, ID_RE) && target ? { id: d.id, target } : null; },
  scout: (d) => { const center = pos(d.center); return isStr(d.id, 12, ID_RE) && center ? { id: d.id, center } : null; },
  finish: (d) => (isStr(d.id, 12, ID_RE) ? { id: d.id } : null),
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
    case 'resume': return normalizeCode(m.code) && isStr(m.token, 64, /^[0-9a-f]+$/) && isInt(m.ack, 0, 1e9)
      ? { msg: { t: 'resume', code: normalizeCode(m.code), token: m.token, ack: m.ack } } : { error: 'bad_message' };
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
