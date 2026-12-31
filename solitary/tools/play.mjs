// node tools/play.mjs [root dir] outPrefix : boots the real (non-shot) game, clicks New game, walks around, logs errors
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
const { chromium } = createRequire('/opt/node-tools/node_modules/')('playwright-core');
const [root, out, q = 'q=low'] = process.argv.slice(2), port = 8200 + process.pid % 700;
const srv = spawn(process.execPath, [new URL('./serve.mjs', import.meta.url).pathname, root, port], { stdio: 'ignore' }); await new Promise(r => setTimeout(r, 400));
const { browserSlot } = await import('./slots.mjs'); await browserSlot();
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const t0 = Date.now(), el = () => ((Date.now() - t0) / 1000).toFixed(1);
try {
  const p = await b.newPage({ viewport: { width: 800, height: 450 } }); p.setDefaultTimeout(60000);
  p.on('console', m => m.type() === 'error' && console.log('[err]', m.text().slice(0, 600))); p.on('pageerror', e => console.log('[pageerror]', e.stack?.slice(0, 800))); p.on('response', r => r.status() >= 400 && console.log('[http]', r.status(), r.url()));
  await p.goto(`http://127.0.0.1:${port}/index.html?${q}`); await p.waitForFunction('window.G&&G.time.frame>3', null, { timeout: 90000 }); console.log('booted', el());
  await p.screenshot({ path: out + '-title.png' });
  console.log('buttons', await p.evaluate(() => [...document.querySelectorAll('#ui button')].filter(b => b.offsetParent).map(b => b.textContent.trim()).slice(0, 14)));
  for (const re of ['new game','survivor']) { await p.evaluate(r => [...document.querySelectorAll('#ui button')].filter(b => b.offsetParent).find(b => new RegExp(r,'i').test(b.textContent))?.click(), re); await p.waitForTimeout(1500); } await p.waitForTimeout(9000); await p.screenshot({ path: out + '-new.png' });
  console.log('buttons', await p.evaluate(() => [...document.querySelectorAll('#ui button')].filter(b => b.offsetParent).map(b => b.textContent.trim()).slice(0, 14)));
  console.log(el(), await p.evaluate(() => JSON.stringify({ started: G.started, paused: G.paused, frame: G.time.frame, pos: G.player?.pos, obj: G.missions?.objective?.()?.text })));
} finally { await b.close(); srv.kill(); }
