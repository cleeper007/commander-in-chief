import * as THREE from 'three';
import { createAssets } from './assets.js';

const params = new URLSearchParams(location.search);
const shot = params.has('shot');
const only = params.get('only')?.split(',') ?? null;

function emitter() {
  const m = new Map();
  return {
    on(n, f) { (m.get(n) ?? m.set(n, []).get(n)).push(f); return () => { const a = m.get(n); a.splice(a.indexOf(f), 1); }; },
    emit(n, d) { for (const f of [...(m.get(n) ?? [])]) { try { f(d); } catch (e) { console.error(`event ${n}`, e); } } },
  };
}

function pickQuality() {
  const q = params.get('q') || (() => { try { return localStorage.getItem('solitary.quality'); } catch { return null; } })();
  if (['low', 'medium', 'high', 'ultra'].includes(q)) return q;
  if (matchMedia('(pointer:coarse)').matches) return 'low';
  return 'high';
}

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping; // post.js owns tone mapping
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const G = globalThis.G = {
  THREE, renderer, params, shot, dev: params.has('dev') || shot,
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.08, 60000),
  quality: pickQuality(),
  time: { elapsed: 0, dt: 0, sol: 212, hour: +(params.get('hour') ?? 8), scale: 1, hoursPerSecond: 24 / (20 * 60), frame: 0 },
  sun: { dir: new THREE.Vector3(0.5, 0.6, 0.4).normalize(), light: null, color: new THREE.Color(1, 0.9, 0.78), elevation: 0.6 },
  env: { dust: +(params.get('dust') ?? 0), wind: new THREE.Vector3(2, 0, 0.6), fogUniforms: null },
  events: emitter(), colliders: [], floors: [], interactables: [], paused: false, started: shot,
};
const loadBar = document.getElementById('loadbar'), loadMsg = document.getElementById('loadmsg');
G.assets = createAssets({ renderer, onProgress: (d, t) => { if (loadBar) loadBar.style.transform = `scaleX(${t ? d / t : 0})`; } });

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
const live = [];

async function boot() {
  for (const [name, path, fn, msg] of MODULES) {
    if (only && !only.includes(name)) continue;
    if (loadMsg) loadMsg.textContent = msg;
    try {
      const head = G.dev ? await fetch(new URL(path, import.meta.url), { method: 'HEAD' }) : null;
      if (head && !head.ok) { console.warn(`[boot] ${name} missing`); continue; }
      const mod = await import(path);
      const obj = await mod[fn](G);
      G[name] = obj; live.push([name, obj]);
    } catch (e) { console.error(`[boot] ${name} failed`, e); if (!G.dev) G.events.emit('bootError', { name, e }); }
  }
  if (!G.sun.light && !G.scene.children.some(o => o.isLight)) { // fallback for isolated tests
    const l = new THREE.DirectionalLight(0xffe6c8, 3); l.position.copy(G.sun.dir).multiplyScalar(100); G.scene.add(l, new THREE.HemisphereLight(0xc9a27c, 0x5a3a26, 1));
  }
  resize();
  const pc = params.get('cam')?.split(',').map(Number);
  if (pc) G.fixedCam = pc;
  G.events.emit('ready');
  if (shot) document.getElementById('loading')?.remove(); else document.getElementById('loading')?.classList.add('done');
  requestAnimationFrame(loop);
}

function resize() {
  const w = innerWidth, h = innerHeight;
  const pr = Math.min(devicePixelRatio, { low: 1, medium: 1.25, high: 1.5, ultra: 2 }[G.quality]) * (G.resScale ?? 1);
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  G.camera.aspect = w / h; G.camera.updateProjectionMatrix();
  G.post?.resize?.(w, h, pr); G.events.emit('resize', { w, h, pr });
}
addEventListener('resize', resize);
G.resize = resize;

let last = 0; const warm = +(params.get('warm') ?? 6);
function step(dt) {
  G.time.dt = dt; G.time.elapsed += dt; G.time.frame++;
  if (!G.paused && !params.has('freeze')) {
    G.time.hour += dt * G.time.hoursPerSecond * G.time.scale;
    while (G.time.hour >= 24) { G.time.hour -= 24; G.time.sol++; G.events.emit('sol', G.time.sol); }
  }
  for (const [name, o] of live) {
    if (name === 'post') continue;
    try { o?.update?.(G.paused && name !== 'ui' && name !== 'audio' && name !== 'controller' ? 0 : dt); } catch (e) { if (!o.__err) { o.__err = 1; console.error(`[update] ${name}`, e); } }
  }
  if (G.fixedCam) { const c = G.fixedCam; const gy = G.params.has('camrel') && G.terrain ? G.terrain.height(c[0], c[2]) : 0; const gt = G.params.has('camrel') && G.terrain ? G.terrain.height(c[3], c[5]) : 0; G.camera.position.set(c[0], c[1] + gy, c[2]); G.camera.lookAt(c[3], c[4] + gt, c[5]); if (c[6]) { G.camera.fov = c[6]; G.camera.updateProjectionMatrix(); } G.camera.updateMatrixWorld(); }
  if (G.post) G.post.render(dt); else renderer.render(G.scene, G.camera);
}
G.step = step;
function loop(t) {
  const dt = shot ? 1 / 30 : Math.min(0.05, (t - last) / 1000 || 0.016); last = t;
  step(dt);
  if (shot && G.time.frame >= warm) { if (!window.__ready) { window.__ready = true; window.__info = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, textures: renderer.info.memory.textures, geos: renderer.info.memory.geometries, programs: renderer.info.programs.length }; } return; }
  requestAnimationFrame(loop);
}
boot();
