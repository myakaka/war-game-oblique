'use strict';
const crypto = require('crypto');
const { CODE_ALPHABET } = require('./protocol');
const { rid } = require('./log');

const send = (ws, obj) => {
  if (!ws || ws.readyState !== 1) return;
  if (ws.bufferedAmount > 1 << 20) { ws.terminate(); return; }   // 받지 못하고 쌓이는 연결은 끊는다
  ws.send(JSON.stringify(obj));
};
const sameToken = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

/**
 * 방 관리. 방 = 최대 2자리(0 방장, 1 손님). 서버는 검증된 행동 메시지를 상대 자리로 전달만 한다.
 * 모든 중계 메시지는 방 안에서 번호(seq)를 받고 기록(log)에 남아서, 재접속한 쪽이 놓친 것을 받는다.
 */
class Rooms {
  constructor(cfg, log) { this.cfg = cfg; this.log = log; this.rooms = new Map(); }

  newCode() {
    for (let tries = 0; tries < 20; tries++) {
      let code = '';
      for (let i = 0; i < this.cfg.codeLength; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];   // CSPRNG, 편향 없음
      if (!this.rooms.has(code)) return code;
    }
    return null;
  }

  create(ws, meta) {
    if (this.rooms.size >= this.cfg.maxRooms) return { error: 'server_full' };
    const code = this.newCode();
    if (!code) return { error: 'server_busy' };
    const now = Date.now();
    const room = { code, meta, createdAt: now, lastActivity: now, emptySince: null, seq: 0, logBase: 1, log: [], seats: [this.newSeat(), null] };
    this.rooms.set(code, room);
    this.attach(room, 0, ws);
    this.log('room_created', { rid: rid(code), rooms: this.rooms.size });
    send(ws, { t: 'created', code, token: room.seats[0].token, seat: 0, graceMs: this.cfg.graceMs });
    return {};
  }

  join(ws, code, rulesVersion) {
    const room = this.rooms.get(code);
    if (!room || room.seats[1]) return { error: 'room_unavailable', fail: true };   // 없는 방과 가득 찬 방을 구분하지 않는다
    if (room.meta.rulesVersion !== rulesVersion) return { error: 'version_mismatch', meta: { rulesVersion: room.meta.rulesVersion } };
    room.seats[1] = this.newSeat();
    this.attach(room, 1, ws);
    this.log('room_joined', { rid: rid(code) });
    send(ws, { t: 'joined', code, token: room.seats[1].token, seat: 1, scenario: room.meta.scenario, graceMs: this.cfg.graceMs });
    send(room.seats[0].ws, { t: 'peer', state: 'joined' });
    return {};
  }

  /** full=true: 새로고침 뒤 복귀. 내가 보낸 명령도 mine 표시로 함께 돌려줘서 클라이언트가 판을 처음부터 다시 만들 수 있게 한다 */
  resume(ws, code, token, ack, full) {
    const room = this.rooms.get(code);
    if (!room) return { error: 'room_unavailable', fail: true };
    const seat = room.seats.findIndex((s) => s && sameToken(s.token, token));
    if (seat < 0) return { error: 'room_unavailable', fail: true };
    const s = room.seats[seat];
    if (s.gone) return { error: 'seat_expired' };
    if (ack + 1 < room.logBase) return { error: 'resync_needed' };    // 기록이 잘려 나가 이어 받을 수 없음
    if (s.ws && s.ws !== ws) { s.ws.ctx.replaced = true; s.ws.close(4000, 'replaced'); }   // 같은 자리의 이전 연결은 닫는다
    this.attach(room, seat, ws);
    const other = room.seats[1 - seat];
    send(ws, { t: 'resumed', seat, scenario: room.meta.scenario, peer: other ? (other.ws ? 'present' : other.gone ? 'gone' : 'away') : 'none', upTo: room.log.length ? room.log[room.log.length - 1].seq : 0 });   // upTo: 이어서 보내는 기록의 마지막 번호 (여기까지 받으면 복귀 끝)
    for (const e of room.log) {   // 놓친 메시지 (full 이면 내 것도)
      if (e.seq <= ack || (e.from === seat && !full)) continue;
      send(ws, e.from === seat ? { t: 'relay', seq: e.seq, data: e.data, mine: true } : { t: 'relay', seq: e.seq, data: e.data });
    }
    if (other) send(other.ws, { t: 'peer', state: 'back' });
    this.log('room_resumed', { rid: rid(code) });
    return {};
  }

  relay(ws, data) {
    const { room, seat } = ws.ctx;
    if (!room) return { error: 'not_in_room' };
    const other = room.seats[1 - seat];
    if (!other) return { error: 'no_peer' };
    room.lastActivity = Date.now();
    const seq = ++room.seq;
    room.log.push({ seq, from: seat, data });
    if (room.log.length > this.cfg.logMax) { room.log.shift(); room.logBase = room.log[0].seq; }
    send(ws, { t: 'ack', seq });          // 보낸 쪽에게 번호 확인
    send(other.ws, { t: 'relay', seq, data });
    return {};
  }

  /** 일부러 나감. 손님이면 자리를 비워서 코드로 다시 입장할 수 있게 하고(재접속 기록은 비움), 방장이면 방을 닫는다 */
  leave(ws) {
    const { room, seat } = ws.ctx;
    if (!room) return { error: 'not_in_room' };
    if (seat === 0) { this.destroy(room.code, 'host_left'); return {}; }
    const host = room.seats[0];
    room.seats[1] = null;
    room.log = []; room.logBase = room.seq + 1;      // 다음 손님이 이전 손님의 메시지를 받지 않도록
    ws.ctx.room = null; ws.ctx.seat = -1;
    if (host) send(host.ws, { t: 'peer', state: 'gone' });
    if (!room.seats.some((x) => x && x.ws)) room.emptySince = Date.now();
    this.log('seat_left', { rid: rid(room.code) });
    return {};
  }

  /** 연결이 끊김 (정상 종료 포함). 유예 시간 안에 resume 하면 같은 자리로 복귀 */
  detach(ws) {
    const { room, seat } = ws.ctx || {};
    if (!room || room.seats[seat] == null || room.seats[seat].ws !== ws) return;
    const s = room.seats[seat];
    s.ws = null; s.droppedAt = Date.now();
    const other = room.seats[1 - seat];
    if (other) send(other.ws, { t: 'peer', state: 'left', graceMs: this.cfg.graceMs });
    if (!room.seats.some((x) => x && x.ws)) room.emptySince = Date.now();
    this.log('seat_dropped', { rid: rid(room.code) });
  }

  /** 주기 점검: 유예 만료, 빈 방/오래된 방 정리 */
  sweep() {
    const now = Date.now(), C = this.cfg;
    for (const [code, room] of this.rooms) {
      room.seats.forEach((s, i) => {
        if (s && !s.ws && !s.gone && now - s.droppedAt >= C.graceMs) {
          s.gone = true;
          const other = room.seats[1 - i];
          if (other) send(other.ws, { t: 'peer', state: 'gone' });
          this.log('seat_expired', { rid: rid(code) });
        }
      });
      const connected = room.seats.some((s) => s && s.ws);
      let why = null;
      if (now - room.createdAt > C.maxRoomAgeMs) why = 'max_age';
      else if (!connected && room.emptySince && now - room.emptySince >= C.emptyTtlMs) why = 'empty';
      else if (connected && !room.seats[1] && now - room.lastActivity > C.idleWaitMs) why = 'idle_wait';
      if (why) this.destroy(code, why);
    }
  }

  destroy(code, why) {
    const room = this.rooms.get(code);
    if (!room) return;
    for (const s of room.seats) if (s && s.ws) { send(s.ws, { t: 'closed', reason: why }); s.ws.ctx.room = null; s.ws.close(1000, 'room closed'); }
    this.rooms.delete(code);
    this.log('room_closed', { rid: rid(code), why, rooms: this.rooms.size });
  }

  newSeat() { return { token: crypto.randomBytes(16).toString('hex'), ws: null, droppedAt: 0, gone: false }; }
  attach(room, seat, ws) {
    const s = room.seats[seat];
    s.ws = ws; s.droppedAt = 0;
    room.emptySince = null; room.lastActivity = Date.now();
    ws.ctx.room = room; ws.ctx.seat = seat;
  }
}
module.exports = { Rooms, send };
