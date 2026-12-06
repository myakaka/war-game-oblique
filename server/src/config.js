'use strict';
const path = require('path');

const int = (k, d) => { const v = parseInt(process.env[k], 10); return Number.isFinite(v) ? v : d; };
const list = (k) => (process.env[k] || '').split(',').map((s) => s.trim()).filter(Boolean);

/** 환경변수로 조정 가능한 설정. over 는 테스트용 덮어쓰기 */
module.exports = function loadConfig(over = {}) {
  return {
    port: int('PORT', 8090),
    host: process.env.HOST || '0.0.0.0',               // 컨테이너 안에서는 0.0.0.0, 바깥 노출은 compose 의 포트 바인딩이 제한
    gameRoot: process.env.GAME_ROOT || path.resolve(__dirname, '../..'),
    publicDir: process.env.PUBLIC_DIR || path.resolve(__dirname, '../public'),
    allowedOrigins: list('ALLOWED_ORIGINS'),           // 같은 호스트(Origin 의 host == Host 헤더)는 항상 허용. 추가로 허용할 Origin 목록
    trustProxy: process.env.TRUST_PROXY === '1',       // 프록시(Funnel 등) 뒤에서만 켠다. X-Forwarded-For 를 제한용 IP 로 사용
    // 용량
    maxRooms: int('MAX_ROOMS', 50),
    maxConns: int('MAX_CONNS', 200),
    maxConnsPerIp: int('MAX_CONNS_PER_IP', 6),
    // 속도 제한
    connPerMin: int('CONN_PER_MIN', 30),               // IP 당 분당 WebSocket 연결 시도
    createPerMin: int('CREATE_PER_MIN', 6),            // IP 당 분당 방 만들기
    joinFailLimit: int('JOIN_FAIL_LIMIT', 10),         // IP 당 입장 실패 허용 횟수 (코드 대입 공격 방지)
    joinFailWindowMs: int('JOIN_FAIL_WINDOW_MS', 600000),
    msgPerSec: int('MSG_PER_SEC', 10),                 // 연결당 초당 메시지 (토큰 버킷)
    msgBurst: int('MSG_BURST', 30),
    maxMsgBytes: int('MAX_MSG_BYTES', 4096),
    maxViolations: int('MAX_VIOLATIONS', 8),           // 형식 오류 누적 시 연결 종료
    helloTimeoutMs: int('HELLO_TIMEOUT_MS', 10000),    // 연결 후 create/join/resume 을 보내야 하는 시간
    // 방 수명
    graceMs: int('GRACE_MS', 60000),                   // 끊긴 뒤 같은 자리로 복귀할 수 있는 시간
    emptyTtlMs: int('EMPTY_TTL_MS', 300000),           // 접속자가 없는 방을 정리하기까지
    idleWaitMs: int('IDLE_WAIT_MS', 1800000),          // 방장만 기다리는 방의 최대 대기
    maxRoomAgeMs: int('MAX_ROOM_AGE_MS', 6 * 3600000),
    sweepMs: int('SWEEP_MS', 5000),
    pingMs: int('PING_MS', 20000),
    logMax: int('LOG_MAX', 3000),                      // 재접속 때 되돌려 줄 메시지 기록 개수
    codeLength: int('CODE_LENGTH', 10),
    quiet: process.env.QUIET === '1',
    ...over,
  };
};
