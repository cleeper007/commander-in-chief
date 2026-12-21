// Headless capture driver: serves the game, records a CDP screencast to
// frames/, and runs a scripted session from a steps file.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ROOT = '/Users/carsonleeper/commander-in-chief';
const OUT = process.argv[2];
const STEPS = (await import(path.resolve(process.argv[3]))).default;
fs.mkdirSync(path.join(OUT, 'frames'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const W = 1280, H = 720, DSF = 1.5;

const mime = { '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.m4a': 'audio/mp4' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.resolve(ROOT, p === '/' ? 'index.html' : p.replace(/^\/+/, ''));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404).end(); return; }
  res.setHeader('content-type', mime[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cic-trailer-'));
const child = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--mute-audio', '--no-first-run', '--autoplay-policy=no-user-gesture-required',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const delay = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, label, t = 20000) {
  const end = Date.now() + t;
  while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await delay(60); }
  throw new Error('timeout ' + label);
}
const ap = path.join(profile, 'DevToolsActivePort');
await waitFor(() => fs.existsSync(ap), 'port');
const dport = Number(fs.readFileSync(ap, 'utf8').split('\n')[0]);
const page = await waitFor(async () => (await (await fetch(`http://127.0.0.1:${dport}/json/list`)).json()).find(p => p.type === 'page'), 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pending = new Map(); const log = [];
let recording = false, fcount = 0;
const index = [];
ws.addEventListener('message', ev => {
  const m = JSON.parse(String(ev.data));
  if (m.method === 'Page.screencastFrame') {
    const { data, sessionId, metadata } = m.params;
    send('Page.screencastFrameAck', { sessionId });
    if (recording) {
      const name = `f${String(++fcount).padStart(6, '0')}.jpg`;
      fs.writeFileSync(path.join(OUT, 'frames', name), Buffer.from(data, 'base64'));
      index.push([name, metadata.timestamp]);
    }
    return;
  }
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
});
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expr) => {
  const r = await send('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression: expr });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const marks = [];
const t0 = () => index.length ? index[index.length - 1][1] : 0;
const api = {
  js, delay, send, waitFor,
  mark: (label) => { marks.push([label, Date.now() / 1000]); console.log('MARK', label); },
  shot: async (name) => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, 'shots', name + '.png'), Buffer.from(s.data, 'base64')); },
  rec: async (on) => {
    if (on && !recording) { recording = true; await send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 }); }
    if (!on && recording) { await send('Page.stopScreencast'); recording = false; }
  },
  click: async (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'missing'; e.click(); return 'ok'})()`),
  mouse: async (x, y, type = 'mouseMoved') => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }),
  wheel: async (x, y, dy) => send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy }),
};
try {
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DSF, mobile: false, screenWidth: W, screenHeight: H });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.clear()}catch(e){}; window.__errs=[]; addEventListener('error',e=>__errs.push(String(e.error||e.message)));` });
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
  await waitFor(() => js('document.readyState==="complete" && typeof Game==="object"'), 'boot');
  await delay(800);
  await STEPS(api);
} catch (e) { console.error('STEP ERROR', e); }
finally {
  await api.rec(false).catch(() => {});
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ index, marks }, null, 1));
  try { console.log('errors', await js('window.__errs')); } catch {}
  ws.close(); child.kill(); server.close();
  process.exit(0);
}
