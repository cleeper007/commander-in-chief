// node tools/fx/ingame.mjs [query] : boots the real game, clicks like a player, reports audio worker, long tasks and output level per scenario
import { createRequire } from 'node:module';
const { chromium } = createRequire('/opt/node-tools/node_modules/')('playwright-core'); const q = process.argv[2]?.startsWith('?') ? process.argv[2] : '?q=low';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
try {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } }); p.setDefaultTimeout(150000);
  p.on('console', m => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(`[${m.type()}]`, m.text().slice(0, 500))); p.on('pageerror', e => console.log('[pageerror]', e.stack?.slice(0, 800)));
  p.on('worker', w => console.log('worker started', w.url().split('/').pop()));
  await p.goto(`http://127.0.0.1:8123/index.html${q}`); await p.waitForFunction('window.G&&G.audio&&G.time.frame>3');
  console.log('before click', await p.evaluate(() => G.audio.context?.state ?? 'no context'));
  if (!process.argv.includes('--draw')) await p.evaluate(() => { G.post = { render() {} }; }); // software GL is too slow to judge sound with drawing on
  await p.evaluate(() => { window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) __lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); window.__log = []; const P = G.audio.play; window.__un = {}; });
  const lv = async (n, s = 3000) => { const r = await p.evaluate(async s => { const A = G.audio, c = A.context, n = A.nodes, a = window.__an ??= (() => { const x = c.createAnalyser(); x.fftSize = 32768; (n.out ?? n.master ?? n.limiter).connect(x); return x; })(); let pk = 0, e = 0, k = 0; const d = new Float32Array(32768), t = performance.now(), f0 = G.time.frame; while (performance.now() - t < s) { await new Promise(r => setTimeout(r, 600)); a.getFloatTimeDomainData(d); for (const v of d) { pk = Math.max(pk, Math.abs(v)); e += v * v; } k += d.length; } return { peak: +pk.toFixed(3), rms: +(10 * Math.log10(e / k + 1e-12)).toFixed(1), fps: +((G.time.frame - f0) / s * 1000).toFixed(1), mood: A.mood, state: c.state }; }, s); console.log(n.padEnd(14), JSON.stringify(r)); };
  await p.mouse.click(5, 5); await p.waitForTimeout(500); console.log('after click', await p.evaluate(() => G.audio.context?.state)); await lv('title', 6000);
  const btn = re => p.evaluate(r => { const x = [...document.querySelectorAll('#ui button')].filter(b => b.offsetParent).find(b => new RegExp(r, 'i').test(b.textContent)); x?.click(); return !!x; }, re);
  console.log('new game', await btn('new game'), await (await p.waitForTimeout(1500), btn('survivor'))); await lv('intro', 9000);
  await p.evaluate(() => { G.events.emit('skipCinematic'); }); await p.keyboard.press('Escape'); await p.waitForTimeout(1500);
  console.log(await p.evaluate(() => JSON.stringify({ started: G.started, paused: G.paused, cine: G.cinematic ?? G.missions?.cinematic, mode: G.controller?.mode })));
  for (const s of ['sand', 'gravel', 'rock', 'metal']) { await p.evaluate(s => { window.__iv = setInterval(() => G.events.emit('footstep', { foot: 'l', surface: s, strength: 1, speed: 1.5, pos: G.player.pos }), 600); }, s); await lv('steps ' + s, 2400); await p.evaluate(() => clearInterval(__iv)); }
  await p.evaluate(() => { G.audio.play('door'); G.audio.play('airlock_clunk'); G.audio.play('airlock_hiss'); }); await lv('doors', 2400);
  await p.evaluate(() => { G.audio.loop('rover', true); G.audio.set('roverSpeed', 5); G.audio.set('roverLoad', .7); }); await lv('rover', 3000); await p.evaluate(() => G.audio.loop('rover', false));
  await p.evaluate(() => { G.env.dust = 1; }); await lv('dust', 4000);
  const lt = await p.evaluate('__lt'); lt.sort((a, b) => b[1] - a[1]); console.log('longtasks', lt.length, 'worst', JSON.stringify(lt.slice(0, 8)));
  console.log('fx/audio stats', JSON.stringify(await p.evaluate(() => G.audio.stats ?? null)));
} finally { await b.close(); }
