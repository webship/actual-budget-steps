#!/usr/bin/env node
'use strict';

// The test site of the pack: the budgeting app's own sync server (@actual-app/sync-server, from npm), behind a small
// front of our own that serves the app's web files itself.
//
// Why the front: the sync server limits every address to 500 requests a minute (it is meant for people). One load
// of the app asks for some 200 files, so a test suite that opens the app in a new browser for every scenario is
// refused after a few scenarios ("429 Too Many Requests"). The front serves the app's files (the @actual-app/web
// build the server would serve, with the same security headers) and passes everything else to the server
// unchanged: the sign-in, the budget files, the sync. The server's own limits on signing in stay as they are.
//
// Settings (environment):
//   PORT              the front's port (5006); HOST its address (0.0.0.0)
//   SERVER_PORT       the sync server's own port, on 127.0.0.1 only (5007)
//   ACTUAL_DATA_DIR   the server's data folder (./data beside this file)

const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const PORT = Number(process.env.PORT || 5006);
const HOST = process.env.HOST || '0.0.0.0';
const SERVER_PORT = Number(process.env.SERVER_PORT || 5007);
const DATA_DIR = process.env.ACTUAL_DATA_DIR || path.join(__dirname, 'data');
const WEB_ROOT = path.join(path.dirname(require.resolve('@actual-app/web/package.json')), 'build');
const SERVER_BIN = path.join(path.dirname(require.resolve('@actual-app/sync-server/package.json')), 'build', 'bin', 'actual-server.js');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.map': 'application/json', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.gif': 'image/gif',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml', '.webmanifest': 'application/manifest+json',
};
// The headers the sync server sends with its own files (production mode).
const SECURITY = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Content-Security-Policy': "default-src 'self' blob:; img-src 'self' blob: data:; script-src 'self' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src http: https:",
};

fs.mkdirSync(DATA_DIR, { recursive: true });
const server = spawn(process.execPath, [SERVER_BIN], {
  env: { ...process.env, ACTUAL_PORT: String(SERVER_PORT), ACTUAL_HOSTNAME: '127.0.0.1', ACTUAL_DATA_DIR: DATA_DIR },
  stdio: ['ignore', 'inherit', 'inherit'],
});
server.on('exit', (code) => { console.error(`The sync server stopped (${code}).`); process.exit(code || 1); });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.kill('SIGTERM'); process.exit(0); });

/** The app's file a request asks for, or null (a page address, or a server route). */
function webFile(url) {
  let p;
  try { p = decodeURIComponent(new URL(url, 'http://x').pathname); } catch { return null; }
  if (p === '/' || p.endsWith('/')) return null;
  const file = path.join(WEB_ROOT, p);
  if (!file.startsWith(WEB_ROOT + path.sep)) return null;
  try { return fs.statSync(file).isFile() ? file : null; } catch { return null; }
}

http.createServer((req, res) => {
  const file = (req.method === 'GET' || req.method === 'HEAD') ? webFile(req.url) : null;
  if (file) {
    const stat = fs.statSync(file);
    res.writeHead(200, { ...SECURITY, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': 'public, max-age=0' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
    return;
  }
  const upstream = http.request({ host: '127.0.0.1', port: SERVER_PORT, method: req.method, path: req.url, headers: req.headers }, (answer) => {
    res.writeHead(answer.statusCode, answer.headers);
    answer.pipe(res);
  });
  upstream.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain' }); res.end('The sync server does not answer yet.'); });
  req.pipe(upstream);
}).listen(PORT, HOST, () => console.log(`The budget app at http://${HOST}:${PORT} (its sync server on 127.0.0.1:${SERVER_PORT}, data in ${DATA_DIR}).`));
