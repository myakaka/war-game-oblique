'use strict';
const crypto = require('crypto');

/** 개인정보 없는 로그: IP, Origin, User-Agent, 방 코드 원문, 메시지 내용은 기록하지 않는다.
 *  방은 프로세스마다 바뀌는 솔트로 만든 짧은 해시(rid)로만 구분한다. */
const SALT = crypto.randomBytes(8);
const rid = (code) => crypto.createHash('sha256').update(SALT).update(String(code)).digest('hex').slice(0, 6);

function makeLogger(quiet) {
  return function log(evt, fields = {}) {
    if (quiet) return;
    console.log(JSON.stringify({ ts: new Date().toISOString(), evt, ...fields }));
  };
}
module.exports = { makeLogger, rid };
