// node tools/shoot.mjs "<query or url>" out.png [--w 1280 --h 720 --frames N --eval "js" --timeout 170 --dpr 1]
// --seq "0,0.2,0.4": after ready, calls window.__seek(t) (or G.step) and writes out-0.png, out-1.png ...
import { createRequire } from 'node:module';
const { chromium } = createRequire('/opt/node-tools/node_modules/')('playwright-core');
const a = process.argv.slice(2), o = {}; const pos = [];
for (let i = 0; i < a.length; i++) a[i].startsWith('--') ? (o[a[i].slice(2)] = a[++i]) : pos.push(a[i]);
let [q = '?shot=1', out = 'shot.png'] = pos;
const url = /^https?:/.test(q) ? q : q.endsWith('.html') || q.includes('.html?') ? `http://127.0.0.1:8123/${q.replace(/^\//, '')}` : `http://127.0.0.1:8123/index.html${q.startsWith('?') ? q : '?' + q}`;
// start our own static server if none is running
import { spawn } from 'node:child_process'; import http from 'node:http';
const ping = () => new Promise(r => http.get('http://127.0.0.1:8123/index.html', x => { x.resume(); r(true); }).on('error', () => r(false)));
let srv = null;
if (!(await ping())) { srv = spawn(process.execPath, [new URL('./serve.mjs', import.meta.url).pathname], { stdio: 'ignore', detached: true }); srv.unref(); for (let i = 0; i < 40 && !(await ping()); i++) await new Promise(r => setTimeout(r, 100)); }
const { browserSlot } = await import('./slots.mjs'); await browserSlot();
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
let code = 0;
try {
  const p = await b.newPage({ viewport: { width: +(o.w ?? 960), height: +(o.h ?? 540) }, deviceScaleFactor: +(o.dpr ?? 1) });
  p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver Message/.test(m.text())) console.log(`[${m.type()}]`, m.text().slice(0, 1500)); });
  p.on('pageerror', e => console.log('[pageerror]', e.stack?.slice(0, 1500)));
  p.on('response', r => { if (r.status() >= 400) console.log('[http]', r.status(), r.url()); });
  const T = +(o.timeout ?? 170) * 1000, t0 = Date.now();
  await p.goto(url, { timeout: T });
  await p.waitForFunction('window.__ready===true', null, { timeout: T, polling: 250 }).catch(() => { console.log('TIMEOUT waiting for __ready'); code = 2; });
  if (o.eval) console.log('eval:', JSON.stringify(await p.evaluate(o.eval)));
  if (o.seq) { const ts = o.seq.split(','); for (let i = 0; i < ts.length; i++) { await p.evaluate(t => window.__seek(+t), ts[i]); await p.screenshot({ path: out.replace(/\.(png|jpg)$/, `-${i}.$1`), timeout: T }); } }
  else await p.screenshot({ path: out, timeout: T });
  console.log(JSON.stringify(await p.evaluate('window.__info||null')), `${((Date.now() - t0) / 1000).toFixed(1)}s`);
} finally { await b.close(); }
process.exit(code);
