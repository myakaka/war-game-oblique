'use strict';
const http = require('http');
const { WebSocketServer } = require('ws');
const loadConfig = require('./config');
const { makeLogger } = require('./log');
const { Bucket, IpLimits } = require('./limits');
const { Rooms, send } = require('./rooms');
const { parseClient } = require('./protocol');
const { makeStaticHandler } = require('./static');

function createApp(over = {}) {
  const cfg = loadConfig(over);
  const log = makeLogger(cfg.quiet);
  const limits = new IpLimits(cfg);
  const rooms = new Rooms(cfg, log);
  let totalConns = 0;

  const server = http.createServer(makeStaticHandler(cfg));
  server.headersTimeout = 15000; server.requestTimeout = 30000; server.keepAliveTimeout = 5000;
  // maxPayload: 이보다 큰 메시지는 ws 가 연결을 1009 로 닫는다. 압축은 끈다 (압축 폭탄 방지)
  const wss = new WebSocketServer({ noServer: true, maxPayload: cfg.maxMsgBytes, perMessageDeflate: false });

  const ipOf = (req) => (cfg.trustProxy && req.headers['x-forwarded-for'] ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress) || 'unknown';
  const reject = (socket, code, text) => { socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); socket.destroy(); };

  /** Origin 확인: 같은 호스트(Origin 의 host == Host 헤더)이거나 허용 목록에 있어야 한다. Origin 이 없으면(브라우저가 아님) 거부 */
  function originOk(req) {
    const o = req.headers.origin;
    if (!o) return false;
    if (cfg.allowedOrigins.includes(o)) return true;
    try { return new URL(o).host === req.headers.host; } catch (e) { return false; }
  }

  server.on('upgrade', (req, socket) => {
    let pathname = '';
    try { pathname = new URL(req.url, 'http://x').pathname; } catch (e) { /* 아래에서 거부 */ }
    if (pathname !== '/ws') return reject(socket, 404, 'Not Found');
    if (!originOk(req)) { log('reject', { why: 'origin' }); return reject(socket, 403, 'Forbidden'); }
    const ip = ipOf(req);
    if (totalConns >= cfg.maxConns) { log('reject', { why: 'max_conns' }); return reject(socket, 503, 'Service Unavailable'); }
    if (!limits.hit(ip, 'connect', cfg.connPerMin)) { log('reject', { why: 'conn_rate' }); return reject(socket, 429, 'Too Many Requests'); }
    if (!limits.openConn(ip)) { log('reject', { why: 'ip_conns' }); return reject(socket, 429, 'Too Many Requests'); }
    wss.handleUpgrade(req, socket, req.headers, (ws) => { ws.ctx = { ip, room: null, seat: -1, bucket: new Bucket(cfg.msgPerSec, cfg.msgBurst), violations: 0, hello: false }; wss.emit('connection', ws); });
    socket.on('close', () => limits.closeConn(ip));
  });

  wss.on('connection', (ws) => {
    totalConns++;
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    const helloTimer = setTimeout(() => { if (!ws.ctx.hello) ws.close(4408, 'hello timeout'); }, cfg.helloTimeoutMs);
    const violation = (code) => {
      send(ws, { t: 'error', code });
      if (++ws.ctx.violations >= cfg.maxViolations) ws.close(4400, 'too many errors');
    };

    ws.on('message', (data, isBinary) => {
      if (isBinary) return violation('bad_message');
      if (!ws.ctx.bucket.take()) { send(ws, { t: 'error', code: 'rate_limited' }); if (++ws.ctx.violations >= cfg.maxViolations) ws.close(4429, 'rate limited'); return; }
      const { msg, error } = parseClient(data.toString('utf8'));
      if (error) return violation(error);
      const ip = ws.ctx.ip;
      let r = {};
      if (msg.t === 'ping') return send(ws, { t: 'pong' });
      if (msg.t === 'relay') r = rooms.relay(ws, msg.data);
      else if (msg.t === 'leave') r = rooms.leave(ws);
      else {
        if (ws.ctx.room) return violation('already_in_room');
        if (msg.t === 'create') {
          if (!limits.hit(ip, 'create', cfg.createPerMin)) r = { error: 'rate_limited' };
          else r = rooms.create(ws, { rulesVersion: msg.rulesVersion, scenario: msg.scenario });
        } else {   // join, resume: 코드 대입 공격 방지
          if (limits.joinBlocked(ip)) r = { error: 'rate_limited' };
          else {
            r = msg.t === 'join' ? rooms.join(ws, msg.code, msg.rulesVersion) : rooms.resume(ws, msg.code, msg.token, msg.ack, msg.full);
            if (r.fail) limits.joinFailed(ip);
          }
        }
        if (!r.error) { ws.ctx.hello = true; clearTimeout(helloTimer); }
      }
      if (r.error) { send(ws, { t: 'error', code: r.error, ...(r.meta ? { meta: r.meta } : {}) }); if (r.error !== 'no_peer' && r.error !== 'version_mismatch') violation(r.error); }
    });

    ws.on('close', () => { totalConns--; clearTimeout(helloTimer); rooms.detach(ws); });
    ws.on('error', () => { /* close 가 이어서 호출됨. 내용은 기록하지 않음 */ });
  });

  const timers = [
    setInterval(() => rooms.sweep(), cfg.sweepMs),
    setInterval(() => limits.purge(), 60000),
    setInterval(() => { for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; try { ws.ping(); } catch (e) { /* 무시 */ } } }, cfg.pingMs),
  ];
  timers.forEach((t) => t.unref());

  function listen() { return new Promise((resolve) => server.listen(cfg.port, cfg.host, () => resolve(server.address()))); }
  function close() {
    timers.forEach(clearInterval);
    for (const ws of wss.clients) ws.terminate();
    return new Promise((resolve) => server.close(() => resolve()));
  }
  return { cfg, server, wss, rooms, listen, close, log };
}

if (require.main === module) {
  const app = createApp();
  app.listen().then((a) => app.log('listening', { port: a.port }));
  const stop = () => { app.log('shutdown'); app.close().then(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
module.exports = { createApp };
