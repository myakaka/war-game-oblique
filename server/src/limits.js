'use strict';

/** 토큰 버킷: 초당 rate 개 채워지고 최대 burst 개 */
class Bucket {
  constructor(rate, burst) { this.rate = rate; this.burst = burst; this.tokens = burst; this.t = Date.now(); }
  take() {
    const now = Date.now();
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.t) / 1000) * this.rate);
    this.t = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/** IP 별 제한 (메모리에만 보관, 로그에 남기지 않음). 일정 시간 지난 항목은 purge 로 비움 */
class IpLimits {
  constructor(cfg) { this.cfg = cfg; this.conns = new Map(); this.events = new Map(); this.fails = new Map(); }

  /** 현재 열린 연결 수 증가 (한도 초과면 false) */
  openConn(ip) {
    const n = this.conns.get(ip) || 0;
    if (n >= this.cfg.maxConnsPerIp) return false;
    this.conns.set(ip, n + 1);
    return true;
  }
  closeConn(ip) {
    const n = (this.conns.get(ip) || 0) - 1;
    if (n <= 0) this.conns.delete(ip); else this.conns.set(ip, n);
  }
  /** 최근 1분 안의 kind(connect|create) 횟수가 limit 이하면 기록하고 true */
  hit(ip, kind, limit) {
    const key = kind + '|' + ip, now = Date.now();
    const arr = (this.events.get(key) || []).filter((t) => now - t < 60000);
    if (arr.length >= limit) { this.events.set(key, arr); return false; }
    arr.push(now);
    this.events.set(key, arr);
    return true;
  }
  /** 입장 실패 기록. 한도를 넘으면 창이 끝날 때까지 입장 차단 */
  joinBlocked(ip) {
    const now = Date.now();
    const arr = (this.fails.get(ip) || []).filter((t) => now - t < this.cfg.joinFailWindowMs);
    this.fails.set(ip, arr);
    return arr.length >= this.cfg.joinFailLimit;
  }
  joinFailed(ip) {
    const arr = this.fails.get(ip) || [];
    arr.push(Date.now());
    this.fails.set(ip, arr);
  }
  purge() {
    const now = Date.now();
    for (const [k, arr] of this.events) { const a = arr.filter((t) => now - t < 60000); if (a.length) this.events.set(k, a); else this.events.delete(k); }
    for (const [k, arr] of this.fails) { const a = arr.filter((t) => now - t < this.cfg.joinFailWindowMs); if (a.length) this.fails.set(k, a); else this.fails.delete(k); }
  }
}
module.exports = { Bucket, IpLimits };
