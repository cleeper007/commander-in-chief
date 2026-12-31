import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(process.argv[2] ?? new URL('..', import.meta.url).pathname), port = +(process.argv[3] ?? 8123);
const T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
let seen = Date.now(); setInterval(() => { if (Date.now() - seen > 15 * 60e3) process.exit(0); }, 30e3); // stops itself after 15 idle minutes
http.createServer((q, r) => { seen = Date.now(); let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(root)) { r.writeHead(403).end(); return; } if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': T[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); q.method === 'HEAD' ? r.end() : fs.createReadStream(f).pipe(r); }).on('error', () => process.exit(0)).listen(port, '127.0.0.1');
