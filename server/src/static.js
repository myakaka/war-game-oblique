'use strict';
const fs = require('fs');
const path = require('path');

/** 게임 저장소에서 내보낼 최상위 항목 (화이트리스트). .git, tools, docs, server, CLAUDE.md 등은 절대 나가지 않는다 */
const ALLOWED_TOP = new Set(['index.html', 'js', 'css', 'assets', 'sound']);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.gif': 'image/gif', '.ico': 'image/x-icon', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
const COMMON = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin' };
const TEST_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' ws: wss:; base-uri 'none'; form-action 'none'";

function fail(res, code, msg) { res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', ...COMMON }); res.end(msg); }

/** 파일 하나를 보낸다 (ETag/304, 단일 Range 지원: 브라우저 오디오가 Range 를 쓴다). 항상 no-cache: 개발 중 새 버전이 바로 반영되도록 */
function sendFile(req, res, file, st, extra = {}) {
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const etag = `W/"${st.size}-${Math.floor(st.mtimeMs)}"`;
  const headers = { 'Content-Type': type, 'Cache-Control': 'no-cache', ETag: etag, 'Last-Modified': st.mtime.toUTCString(), 'Accept-Ranges': 'bytes', ...COMMON, ...extra };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return; }
  let start = 0, end = st.size - 1, code = 200;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2])) {
    if (m[1] === '') { start = Math.max(0, st.size - parseInt(m[2], 10)); }
    else { start = parseInt(m[1], 10); if (m[2]) end = Math.min(end, parseInt(m[2], 10)); }
    if (!(start <= end) || start >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}`, ...COMMON }); res.end(); return; }
    code = 206; headers['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
  }
  headers['Content-Length'] = end - start + 1;
  res.writeHead(code, headers);
  if (req.method === 'HEAD' || st.size === 0) { res.end(); return; }
  const rs = fs.createReadStream(file, { start, end });
  rs.on('error', () => res.destroy());
  rs.pipe(res);
}

function makeStaticHandler(cfg) {
  const root = path.resolve(cfg.gameRoot);
  const pub = path.resolve(cfg.publicDir);
  return function handle(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Method Not Allowed');
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { return fail(res, 400, 'Bad Request'); }
    if (pathname.includes('\0') || pathname.includes('\\')) return fail(res, 400, 'Bad Request');
    if (pathname === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store', ...COMMON }); res.end(req.method === 'HEAD' ? undefined : 'ok'); return; }
    // 온라인 연결 테스트 페이지 (게임 저장소 밖의 server/public 에서만)
    if (pathname === '/online-test' || pathname === '/online-test.js' || pathname === '/online-test.css') {
      const name = pathname === '/online-test' ? 'online-test.html' : pathname.slice(1);
      const f = path.join(pub, name);
      return fs.stat(f, (err, st) => (err || !st.isFile() ? fail(res, 404, 'Not Found') : sendFile(req, res, f, st, name.endsWith('.html') ? { 'Content-Security-Policy': TEST_CSP } : {})));
    }
    if (pathname === '/') pathname = '/index.html';
    const parts = pathname.split('/').filter(Boolean);
    if (!parts.length || !ALLOWED_TOP.has(parts[0]) || parts.some((p) => p === '..' || p === '.' || p.startsWith('.'))) return fail(res, 404, 'Not Found');
    const file = path.resolve(root, ...parts);
    if (file !== root && !file.startsWith(root + path.sep)) return fail(res, 404, 'Not Found');
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return fail(res, 404, 'Not Found');
      // 심볼릭 링크로 저장소 밖을 가리키는 경우 차단
      fs.realpath(file, (e2, real) => (e2 || (real !== root && !real.startsWith(fs.realpathSync(root) + path.sep)) ? fail(res, 404, 'Not Found') : sendFile(req, res, file, st)));
    });
  };
}
module.exports = { makeStaticHandler, ALLOWED_TOP };
