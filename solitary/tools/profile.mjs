// node tools/profile.mjs "?shot=1&hour=9&q=high" [frames]  -> triangles and draw calls per pass and per object, averaged over frames
import { createRequire } from 'node:module';
import { browserSlot } from './slots.mjs'; await browserSlot();
const { chromium } = createRequire('/opt/node-tools/node_modules/')('playwright-core');
const q = process.argv[2] ?? '?shot=1&hour=9', N = +(process.argv[3] ?? 12);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
try {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } });
  p.on('pageerror', e => console.log('[pageerror]', e.stack?.slice(0, 500)));
  if (!process.argv.includes('--draw')) await p.addInitScript(() => { for (const n of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) WebGL2RenderingContext.prototype[n] = () => {}; }); // count only, no pixels
  await p.goto(`http://127.0.0.1:8123/index.html${q}`, { timeout: 170000 }); await p.waitForFunction('window.__ready===true', null, { timeout: 170000, polling: 250 });
  const r = await p.evaluate(N => {
    const G = window.G, R = G.renderer, rb = R.renderBufferDirect, up = R.info.update, T = {}; let who = null;
    const nm = o => { let s = o.name, x = o; while (!s && x.parent) { x = x.parent; s = x.name; } return s || o.type; };
    R.renderBufferDirect = function (cam, sc, geo, mat, obj, grp) { who = [cam.isOrthographicCamera ? (cam.userData.cascade !== undefined ? 'sun' + cam.userData.cascade : cam.right > 1 ? 'ortho' : 'ortho') : cam === G.camera ? 'main' : cam.isPerspectiveCamera ? 'spot/probe' : 'post', nm(obj)]; rb.apply(this, arguments); };
    R.info.update = function (c, m, i) { const t0 = R.info.render.triangles; up.apply(this, arguments); const dt = R.info.render.triangles - t0; for (const k of [who[0], who[0] + ' / ' + who[1]]) { const e = T[k] ??= [0, 0]; e[0]++; e[1] += dt; } };
    G.sky.shadows.everyFrame = false; const per = []; for (let k = 0; k < N; k++) { if (window.__orbit) window.__orbit(k); G.step(1 / 30); per.push([R.info.render.calls, Math.round(R.info.render.triangles / 1000)]); }
    return { per, T };
  }, N);
  const avg = i => r.per.reduce((a, x) => a + x[i], 0) / N, mx = i => Math.max(...r.per.map(x => x[i]));
  console.log(`avg ${avg(0).toFixed(0)} calls ${avg(1).toFixed(0)}k tris | worst ${mx(0)} calls ${mx(1)}k`, JSON.stringify(r.per));
  for (const [k, [c, t]] of Object.entries(r.T).sort((a, b) => b[1][1] - a[1][1]).filter(e => e[1][1] / N > 4000 || e[1][0] / N > 6 || !e[0].includes('/'))) console.log(k.padEnd(44), (c / N).toFixed(1).padStart(7), 'calls', (t / N / 1000).toFixed(1).padStart(9), 'k tris');
} finally { await b.close(); }
