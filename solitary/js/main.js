import * as THREE from 'three';
import { createAssets } from './assets.js';
import { detect, store, TIERS } from './quality.js';

const params = new URLSearchParams(location.search);
const shot = params.has('shot');
const only = params.get('only')?.split(',') ?? null;
const $ = id => document.getElementById(id);
const nextFrame = () => new Promise(r => { let k = 0; const f = () => k++ || r(); requestAnimationFrame(f); setTimeout(f, 60); }); // a hidden tab gets no animation frames
const within = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(`${what} took longer than ${ms / 1000} s`)), ms); })]).finally(() => clearTimeout(t)); };

function emitter() {
  const m = new Map();
  return {
    on(n, f) { (m.get(n) ?? m.set(n, []).get(n)).push(f); return () => { const a = m.get(n); a.splice(a.indexOf(f), 1); }; },
    emit(n, d) { for (const f of [...(m.get(n) ?? [])]) { try { f(d); } catch (e) { console.error(`event ${n}`, e); } } },
  };
}

// full-screen message for the few things the game cannot fix itself. Styled through the DOM so a strict CSP cannot blank it.
function panel(title, text, buttons = []) {
  $('sol-panel')?.remove(); const el = document.createElement('div'), css = (e, o) => { Object.assign(e.style, o); return e; }; el.id = 'sol-panel'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-label', title);
  css(el, { position: 'fixed', inset: '0', zIndex: '100', display: 'grid', alignContent: 'end', justifyItems: 'start', gap: '14px', padding: 'clamp(24px,6vw,72px)', background: '#120b07f2', color: '#d9d2c4', font: '400 16px/1.5 system-ui,sans-serif' });
  const h = css(document.createElement('h1'), { margin: '0', font: '600 26px/1.25 system-ui,sans-serif' }), p = css(document.createElement('p'), { margin: '0', maxWidth: '58ch' }), row = css(document.createElement('div'), { display: 'flex', gap: '10px', flexWrap: 'wrap' }); h.textContent = title; p.textContent = text;
  for (const [label, fn] of buttons) { const b = css(document.createElement('button'), { font: 'inherit', padding: '10px 18px', border: '1px solid #d9d2c466', borderRadius: '3px', background: row.children.length ? 'transparent' : '#0f5e63', color: '#fff', cursor: 'pointer' }); b.type = 'button'; b.textContent = label; b.onclick = fn; row.append(b); }
  el.append(h, p, row); document.body.append(el); row.querySelector('button')?.focus(); return el;
}
const reload = () => location.reload();

/* ------------------------------------------------------------------ quality ------------------------ */
// ?q= beats the player's own choice ('solitary.quality'), which beats the automatic one ('solitary.autoq')
const chosen = () => { const q = params.get('q') || store.get('solitary.quality'); return TIERS.includes(q) ? q : null; };
function autoTier(fresh) {
  const old = store.get('solitary.autoq'); if (!fresh && TIERS.includes(old)) return old;
  const g = detect(); store.set('solitary.autoq', g.tier); console.info(`[quality] ${g.tier} (${g.name || 'unnamed GPU'}${g.gflops ? `, ~${g.gflops} GFLOPS` : ''})`); return g.tier;
}
const quality = chosen() ?? (shot ? 'high' : autoTier());

/* ------------------------------------------------------------------ renderer ----------------------- */
const canvas = $('view'); let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: 'high-performance' });
} catch (e) {
  $('loading')?.remove();
  panel('This browser cannot draw Mars', 'Solitary needs WebGL 2 and could not start it. Turn on hardware acceleration in the browser settings, update the graphics driver, or open the game in a current version of Chrome, Edge, Firefox or Safari.', [['Try again', reload]]);
  throw e;
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping; // post.js owns tone mapping
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.debug.checkShaderErrors = shot || params.has('dev'); // reading the link status back would make every compile synchronous

const G = globalThis.G = {
  THREE, renderer, params, shot, dev: params.has('dev') || shot,
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(55, (innerWidth || 16) / (innerHeight || 9), 0.08, 60000),
  quality,
  time: { elapsed: 0, dt: 0, sol: 212, hour: +(params.get('hour') ?? 8), scale: 1, hoursPerSecond: 24 / (20 * 60), frame: 0 },
  sun: { dir: new THREE.Vector3(0.5, 0.6, 0.4).normalize(), light: null, color: new THREE.Color(1, 0.9, 0.78), elevation: 0.6 },
  env: { dust: +(params.get('dust') ?? 0), wind: new THREE.Vector3(2, 0, 0.6), fogUniforms: null },
  events: emitter(), colliders: [], floors: [], interactables: [], paused: false, started: shot, hidden: false, failed: [],
};

/* ------------------------------------------------------------------ loading screen ----------------- */
const loadBar = $('loadbar'), loadMsg = $('loadmsg'); let shown = 0; const part = { files: 0, build: 0, gpu: 0 };
const progress = () => { const v = part.files * .62 + part.build * .23 + part.gpu * .15; if (v > shown) { shown = v; if (loadBar) loadBar.style.transform = `scaleX(${v.toFixed(3)})`; } };
G.assets = createAssets({ renderer, quality, onProgress: (d, t) => { part.files = t ? d / t : 0; progress(); } });

// everything the modules will ask for, with its size in KB (weights the bar). Missing entries still load, only later.
const FILES = [
  ['data/height.bin', 3035], ['data/sites.json', 3], ['data/rocks.bin', 701], ['data/rocks.json', 4], ['data/terrain.json', 1], 
  ['tex/ground_rocks1.webp', 1207], ['tex/ground_c0.webp', 271], ['tex/ground_c2.webp', 255], ['tex/ground_mask.webp', 369], 
  ['tex/ground_macro.webp', 700], ['tex/ground_n0.webp', 915], ['tex/ground_n4.webp', 509], ['tex/ground_c1.webp', 185], ['tex/ground_n1.webp', 624], 
  ['tex/ground_c4.webp', 254], ['tex/ground_rocks0.webp', 1521], ['tex/ground_c3.webp', 227], ['tex/ground_n3.webp', 619], ['tex/ground_n2.webp', 887], 
  ['tex/station_decals.webp', 307], ['tex/station_lm_d.webp', 158], ['tex/station_ext_m.webp', 227], ['tex/station_int_c.webp', 205], 
  ['tex/station_ext_c.webp', 152], ['tex/station_leaf.webp', 34], ['tex/station_solar_c.webp', 43], ['tex/station_detail.webp', 123], 
  ['tex/station_fabric_n.webp', 62], ['tex/station_lm_a.webp', 185], ['tex/station_ext_n.webp', 242], ['tex/station_int_n.webp', 232], 
  ['tex/station_int_m.webp', 284], ['models/station_extra.glb', 180], ['models/station.glb', 2916], ['models/astronaut.glb', 4228], ['models/anims.glb', 1299], 
  ['tex/fx_puff_p.webp', 297], ['tex/fx_streamers.webp', 36], ['tex/fx_billow_n.webp', 325], ['tex/fx_puff_n.webp', 293], 
  ['tex/fx_billow_p.webp', 328], ['tex/fx_noise3d.webp', 125], ['tex/kit_decals.webp', 231], ['tex/kit_detail.webp', 631], ['tex/kit_palette.json', 3], 
  ['models/props_kit.glb', 1623], ['models/rover.glb', 1323], ['models/wayfarer.glb', 554], 
  ['models/oldrover.glb', 1521], 
];

// order matters: later modules may read earlier ones at create time
const MODULES = [
  ['sky', './sky.js', 'createSky', 'Mixing the sky'],
  ['terrain', './terrain.js', 'createTerrain', 'Unpacking Jezero Crater'],
  ['rocks', './rocks.js', 'createRocks', 'Scattering basalt'],
  ['world', './world.js', 'createWorld', 'Pressurising Cairn Station'],
  ['fx', './fx.js', 'createFx', 'Kicking up dust'],
  ['player', './astronaut.js', 'createPlayer', 'Checking suit seals'],
  ['controller', './controller.js', 'createController', 'Calibrating boots'],
  ['rover', './rover.js', 'createRover', 'Charging the rover'],
  ['audio', './audio.js', 'createAudio', 'Listening to the wind'],
  ['inventory', './inventory.js', 'createInventory', 'Counting supplies'],
  ['survival', './survival.js', 'createSurvival', 'Reading vitals'],
  ['missions', './missions.js', 'createMissions', 'Writing the log'],
  ['ui', './ui.js', 'createUI', 'Fogging the visor'],
  ['post', './post.js', 'createPost', 'Focusing the lens'],
];
const NEEDED = ['terrain', 'world', 'player', 'controller', 'survival', 'missions', 'ui']; // the rest only makes it prettier
const live = [], say = s => { if (loadMsg) loadMsg.textContent = s; };

async function boot() {
  const list = MODULES.filter(m => !only || only.includes(m[0]));
  if (!only) G.assets.prefetch(FILES);
  const code = list.map(m => import(m[1]).then(mod => ({ mod }), e => ({ e }))); // fetch and parse side by side, create in order
  for (let i = 0; i < list.length; i++) {
    const [name, path, fn, msg] = list[i]; say(msg); if (!shot) await nextFrame();
    try {
      const { mod, e } = await within(code[i], 60000, path); if (e) throw e;
      const obj = await within(Promise.resolve(mod[fn](G)), 240000, name);
      G[name] = obj; live.push([name, obj]);
    } catch (e) { console.error(`[boot] ${name} failed`, e); G.failed.push(name); G.events.emit('bootError', { name, e }); }
    part.build = (i + 1) / list.length; progress();
  }
  if (!G.sun.light && !G.scene.children.some(o => o.isLight)) { // fallback for isolated tests
    const l = new THREE.DirectionalLight(0xffe6c8, 3); l.position.copy(G.sun.dir).multiplyScalar(100); G.scene.add(l, new THREE.HemisphereLight(0xc9a27c, 0x5a3a26, 1));
  }
  resize();
  const pc = params.get('cam')?.split(',').map(Number);
  if (pc) G.fixedCam = pc;
  G.events.emit('ready');
  if (!shot || params.has('warmup')) try { await warmup(); } catch (e) { console.warn('[boot] warm-up incomplete', e); }
  if (shot) $('loading')?.remove(); else { $('loading')?.classList.add('done'); setTimeout(() => $('loading')?.remove(), 2500); }
  const bad = G.failed.filter(n => NEEDED.includes(n)); if (bad.length && !shot && !only) panel('Part of the station did not come up', `These systems failed to load: ${bad.join(', ')}. Reloading usually fixes it.`, [['Reload', reload], ['Continue anyway', () => { $('sol-panel')?.remove(); G.started ||= bad.includes('ui'); }]]);
  last = 0; G.booted = true; if (!shot) G.events.emit('resume');
  requestAnimationFrame(loop);
}

// Everything the first minutes will draw is compiled and uploaded behind the loading screen, a slice at a time.
// Modules can add their own: return warm({ compile(scene, camera), upload(texture) }) for scenes and materials that are not in G.scene.
async function warmup() {
  say('Warming up the instruments'); const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); let t0 = performance.now();
  const breathe = async (ms = 24) => { if (performance.now() - t0 > ms) { await nextFrame(); t0 = performance.now(); } };
  const compile = async (scene, cam = G.camera) => { const old = renderer.getRenderTarget(); renderer.setRenderTarget(rt); let p; try { p = renderer.compileAsync(scene, cam); } finally { renderer.setRenderTarget(old); } await within(p, 45000, 'shader compile').catch(e => console.warn('[boot]', e.message)); }; // same output colour space as the HDR target
  const upload = async t => { if (!t?.isTexture || t.isRenderTargetTexture || t.isDepthTexture || !(t.version > 0) || !t.image) return; try { renderer.initTexture(t); } catch (e) { console.warn('[boot] texture', t.name, e); } await breathe(); };
  const tex = new Set(); const put = v => { if (v?.isTexture) tex.add(v); else if (Array.isArray(v)) v.forEach(put); };
  G.scene.traverse(o => { for (const m of [].concat(o.material ?? [])) { for (const k in m) put(m[k]); for (const k in m.uniforms ?? {}) put(m.uniforms[k]?.value); } });
  for (const u of Object.values(G.terrain?.uniforms ?? {})) put(u?.value);
  for (const u of Object.values(G.fx?.uniforms ?? {})) put(u?.value);
  let i = 0; for (const t of tex) { await upload(t); part.gpu = .4 * ++i / tex.size; progress(); }
  if (renderer.extensions.has('KHR_parallel_shader_compile')) await compile(G.scene); part.gpu = .7; progress(); // without it this would freeze the page: the frames below compile what is in view
  for (const [name, o] of live) if (typeof o?.warm === 'function') { try { await within(Promise.resolve(o.warm({ compile, upload })), 45000, name + ' warm-up'); } catch (e) { console.warn('[boot]', e); } await breathe(0); }
  part.gpu = .85; progress(); const hour = G.time.hour;
  for (let k = 0; k < 4; k++) { const c = performance.now(); step(1 / 60); part.gpu = .85 + .04 * k; progress(); await nextFrame(); if (performance.now() - c > 6000) break; } // shadow and lens programs, reflection probes, first buffer uploads
  G.time.hour = hour; rt.dispose(); part.gpu = 1; progress(); G.assets.release();
}

/* ------------------------------------------------------------------ size --------------------------- */
const CAP = { low: 1, medium: 1.25, high: 1.5, ultra: 2 }, PIXELS = { low: 1.05e6, medium: 1.7e6, high: 2.5e6, ultra: 6e6 }; // device pixel ratio limit, and a budget so a 4K window does not cost four times a 1080p one
function resize() {
  const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
  const pr = Math.min(devicePixelRatio || 1, CAP[G.quality] ?? 1.5, Math.max(.4, Math.sqrt((PIXELS[G.quality] ?? 2.5e6) / (w * h)))) * (G.resScale ?? 1);
  if (resize.w !== w || resize.h !== h || resize.pr !== pr) { renderer.setPixelRatio(pr); renderer.setSize(w, h, false); }
  resize.w = w; resize.h = h; resize.pr = pr;
  G.camera.aspect = w / h; G.camera.updateProjectionMatrix();
  G.post?.resize?.(w, h, pr); G.events.emit('resize', { w, h, pr });
}
let rz = 0; addEventListener('resize', () => { if (!G.booted) return; clearTimeout(rz); rz = setTimeout(resize, 80); }); // dragging a window edge would rebuild every render target each event
G.resize = resize;

/* ------------------------------------------------------------------ quality changes at run time ---- */
G.autoQuality = () => { store.set('solitary.quality', null); return autoTier(true); }; // for the settings screen
let slowT = 0, lowered = 0, loweredAt = -1e9;
function slower() { // resolution scaling is spent and it still crawls: one tier down, only when the tier was our own pick, at most twice
  const i = TIERS.indexOf(G.quality), now = performance.now(); slowT = 0; if (chosen() || shot || !G.booted || i <= 0 || lowered >= 2 || now - loweredAt < 25e3) return; lowered++; loweredAt = now;
  const q = TIERS[i - 1]; store.set('solitary.autoq', q); G.quality = q; G.resScale = 1; G.events.emit('quality', q); resize(); G.events.emit('resume');
  console.info(`[quality] too slow, now ${q}`); G.events.emit('notice', { text: 'Picture quality lowered to keep things smooth. You can change it in Settings.' });
}
G.events.on('slow', slower);

/* ------------------------------------------------------------------ frame -------------------------- */
let last = 0, postBad = 0; const warm = +(params.get('warm') ?? 6), freeze = params.has('freeze'), showFps = params.has('fps');
function step(dt) {
  G.time.dt = dt; G.time.elapsed += dt; G.time.frame++;
  if (!G.paused && !freeze) {
    G.time.hour += dt * G.time.hoursPerSecond * G.time.scale;
    while (G.time.hour >= 24) { G.time.hour -= 24; G.time.sol++; G.events.emit('sol', G.time.sol); }
  }
  for (const [name, o] of live) {
    if (name === 'post') continue;
    try { o?.update?.(G.paused && name !== 'ui' && name !== 'audio' && name !== 'controller' ? 0 : dt); } catch (e) { if (!o.__err) { o.__err = 1; console.error(`[update] ${name}`, e); } }
  }
  if (G.fixedCam) { const c = G.fixedCam; const gy = G.params.has('camrel') && G.terrain ? G.terrain.height(c[0], c[2]) : 0; const gt = G.params.has('camrel') && G.terrain ? G.terrain.height(c[3], c[5]) : 0; G.camera.position.set(c[0], c[1] + gy, c[2]); G.camera.lookAt(c[3], c[4] + gt, c[5]); if (c[6]) { G.camera.fov = c[6]; G.camera.updateProjectionMatrix(); } G.camera.updateMatrixWorld(); }
  if (G.post && postBad < 5) try { G.post.render(dt); postBad = 0; return; } catch (e) { if (++postBad === 1) console.error('[post] render', e); renderer.setRenderTarget(null); renderer.autoClear = true; if (postBad === 5) renderer.toneMapping = THREE.AgXToneMapping; }
  renderer.render(G.scene, G.camera);
}
G.step = step;

const times = new Float32Array(120), sorted = new Float32Array(120); let tn = 0; G.perf = { ms: 0, p95: 0, cpu: 0 };
function watch(ms, cpu) { // median and 95th percentile of the last 120 frames
  G.perf.cpu += (cpu - G.perf.cpu) * .05; if (ms > 400) return; times[tn++ % 120] = ms; if (tn % 60 || tn < 120) return;
  sorted.set(times); sorted.sort(); G.perf.ms = sorted[60]; G.perf.p95 = sorted[114];
  const spent = (G.post?.stats?.scale ?? 1) <= .66; slowT = sorted[60] > 23 && spent && !G.paused ? slowT + sorted[60] * .06 : 0; if (slowT > 8) slower();
}
let hud = null;
function fps() { // ?fps=1
  if (!hud) { hud = document.createElement('div'); Object.assign(hud.style, { position: 'fixed', right: '8px', top: '8px', zIndex: '90', padding: '4px 8px', background: '#000a', color: '#d7e04a', font: '12px/1.4 ui-monospace,monospace', whiteSpace: 'pre', pointerEvents: 'none' }); document.body.append(hud); }
  if (tn % 20) return; const i = renderer.info.render, p = G.perf; hud.textContent = `${p.ms ? (1000 / p.ms).toFixed(0) : '..'} fps  ${p.ms.toFixed(1)} ms  p95 ${p.p95.toFixed(1)}  cpu ${p.cpu.toFixed(1)}\n${G.quality}  ${renderer.domElement.width}x${renderer.domElement.height}\n${i.calls} calls  ${(i.triangles / 1e3).toFixed(0)}k tris`;
}

let lost = false;
function loop(t) {
  if (lost) return;
  if (G.hidden) { last = 0; requestAnimationFrame(loop); return; }
  const real = last ? t - last : 16.7, dt = shot ? 1 / 30 : Math.min(.05, Math.max(.001, real / 1000)); last = t; const c0 = performance.now();
  step(dt); if (!shot) watch(real, performance.now() - c0); if (showFps) fps();
  if (shot && G.time.frame >= warm) { if (!window.__ready) { window.__ready = true; window.__info = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, textures: renderer.info.memory.textures, geos: renderer.info.memory.geometries, programs: renderer.info.programs.length }; } return; }
  requestAnimationFrame(loop);
}

document.addEventListener('visibilitychange', () => {
  if (shot || !G.booted) return; G.hidden = document.hidden; last = 0; tn = 0; slowT = 0; G.events.emit(G.hidden ? 'suspend' : 'resume');
});

canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault(); if (lost) return; lost = true; console.error('[gl] context lost');
  try { if (G.started) G.survival?.save?.(); } catch { /* nothing to save yet */ }
  const i = TIERS.indexOf(G.quality), again = i > 0 && Date.now() - +(store.get('solitary.lost') ?? 0) < 10 * 60e3; store.set('solitary.lost', String(Date.now())); if (again) { store.set('solitary.quality', null); store.set('solitary.autoq', TIERS[i - 1]); } // twice in ten minutes: too heavy for this card
  G.events.emit('suspend'); document.exitPointerLock?.(); $('loading')?.remove();
  panel('The graphics card dropped out', `The browser lost its connection to the graphics card.${G.started ? ' Your last save is safe.' : ''} Reload to carry on.${again ? ' Picture quality will be one step lower.' : ''}`, [['Reload', reload]]);
});

boot().catch(e => { console.error('[boot]', e); $('loading')?.remove(); panel('The station did not wake up', 'Something went wrong while loading. Check the connection and reload the page.', [['Reload', reload]]); });
