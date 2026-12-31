// SOLITARY terrain: real Jezero elevation (HiRISE + CTX) drawn as one instanced CDLOD draw call.
// height(x,z) on the CPU evaluates exactly the same function as the vertex shader.
import * as THREE from 'three';
import { createGroundMaterial } from './terrain_material.js';

const PATCH = 16 * 0.125, LEAF = 0.125, GRIDS = { low: 8, medium: 12, high: 16, ultra: 16 }, LEVELS = 13, OUTER = 40960, INST_W = 256, INST_H = 32, MAXI = INST_W * INST_H;
const DN = 512, DTILE = 32;                        // sub-grid relief texture, 6.25 cm per texel
const sstep = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

// ---------------------------------------------------------------- tiny deterministic periodic noise
function makeNoise(seed) {
  const P = new Float32Array(65536); let s = seed >>> 0 || 1;
  for (let i = 0; i < 65536; i++) { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; const t = Math.imul(s ^ (s >>> 13), 3266489917); P[i] = ((t ^ (t >>> 16)) >>> 0) / 4294967295; }
  const at = (x, y, p) => P[(((((x % p) + p) % p) * 127 + (((y % p) + p) % p) * 311 + p * 17) & 65535)];
  const f = (x, y, p) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * u * (u * (u * 6 - 15) + 10), b = v * v * v * (v * (v * 6 - 15) + 10); return (at(i, j, p) * (1 - a) + at(i + 1, j, p) * a) * (1 - b) + (at(i, j + 1, p) * (1 - a) + at(i + 1, j + 1, p) * a) * b * 1; };
  f.at = at; return f;
}

// sub-grid relief, metres. r: soil undulation, g: wind ripples, b: broken bedrock pavement
function buildDetail() {
  const d = new Float32Array(DN * DN * 4), N = makeNoise(91), M = makeNoise(17);
  const plates = (u, v, per) => { // worley cells -> tilted slabs with cracks
    const x = u * per, y = v * per, i = Math.floor(x), j = Math.floor(y); let f1 = 9, f2 = 9, id = 0, cx = 0, cy = 0;
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
      const px = i + a + N.at(i + a, j + b, per) * .9, py = j + b + M.at(i + a, j + b, per) * .9, q = Math.hypot((px - x), (py - y) * 1.35);
      if (q < f1) { f2 = f1; f1 = q; id = M.at(i + a + 3, j + b + 5, per); cx = x - px; cy = y - py; } else if (q < f2) f2 = q;
    }
    return { e: f2 - f1, id, cx, cy };
  };
  for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) {
    const u = i / DN, v = j / DN, k = (j * DN + i) * 4;
    let s = 0, a = .055, p = 4; for (let o = 0; o < 6; o++) { s += a * (N(u * p, v * p, p) - .5) * 2; p *= 2; a *= .56; }
    const lump = N(u * 40, v * 40, 40) * N(u * 23, v * 23, 23); s += Math.max(0, lump - .42) * .10;
    d[k] = s;
    // ripples, 2.9 m wavelength, crests roughly N-S, asymmetrical, sinuous, forking
    const w = (M(u * 3, v * 3, 3) - .5) * 2.0 + (M(u * 7, v * 7, 7) - .5) * .85 + (M(u * 15, v * 15, 15) - .5) * .22;
    let ph = u * 11 + w, fr = ph - Math.floor(ph); const pk = .64;
    let c = fr < pk ? fr / pk : (1 - fr) / (1 - pk); c = c * c * (1.6 - .6 * c);
    const am = .45 + .75 * N(u * 9, v * 6, 9);
    const w2 = (N(u * 5, v * 5, 5) - .5) * 2.4 + (N(u * 13, v * 13, 13) - .5) * .8, ph2 = u * 9 + v * 27 + w2, f2 = ph2 - Math.floor(ph2);
    const c2 = Math.pow(.5 + .5 * Math.sin(f2 * 6.2832), 1.4);
    d[k + 1] = (c * .15 * am - .05) + c2 * .022 * (1 - c * .6);
    const A = plates(u, v, 16), B = plates(u, v, 41);
    const we = .06 + .16 * N(u * 31, v * 31, 31);
    d[k + 2] = (A.id - .45) * .15 + (A.cx * (A.id - .5) + A.cy * (B.id - .5)) * .09 - .085 * (1 - sstep(we * .3, we + .06, A.e)) + (B.id - .5) * .03 * sstep(.35, .6, A.id) - .014 * (1 - sstep(0, .1, B.e)) + (N(u * 128, v * 128, 128) - .5) * .012;
    d[k + 3] = N(u * 5, v * 5, 5) * .5 + N(u * 17, v * 17, 17) * .3 + N(u * 61, v * 61, 61) * .2;
  }
  return d;
}

export async function createTerrain(G) {
  const A = G.assets, meta = await A.json('data/terrain.json');
  let raw = new Uint8Array(await A.inflate('data/height.bin'));
  const sites = await A.json('data/sites.json').catch(() => ({}));

  // ---------------------------------------------------------------- unpack
  const L = meta.layers.map(l => {
    const n = l.n, m = n * n, H = new Uint16Array(m), lo = l.offset, hi = l.offset + m;
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
      const z = raw[lo + k] | (raw[hi + k] << 8), r = (z >>> 1) ^ -(z & 1);
      H[k] = r + (i ? H[k - 1] : 0) + (j ? H[k - n] : 0) - (i && j ? H[k - n - 1] : 0);
    }
    return { ...l, H };
  });
  raw = null; await yieldNow();
  const [Li, Lm, Lf] = L, W = Li.n, HH = Li.n + Lm.n;
  const mask = await loadMasks(G, W, HH, L);
  const atlas = new Uint8Array(W * HH * 4);
  const put = (l, ox, oy) => { l.ox = ox; l.oy = oy; for (let j = 0; j < l.n; j++) { let o = ((oy + j) * W + ox) * 4; for (let i = 0, k = j * l.n; i < l.n; i++, k++, o += 4) { const h = l.H[k]; atlas[o] = h & 255; atlas[o + 1] = h >> 8; } } };
  put(Li, 0, 0); put(Lm, 0, Li.n); put(Lf, Lm.n, Li.n);
  for (let j = 0; j < Li.n; j++) for (let i = 0; i < Li.n; i++) { const o = (j * W + i) * 4; atlas[o + 2] = mask.data[o + 1]; atlas[o + 3] = mask.data[o + 2]; }
  const T = (data, w, h, fmt, type, o = {}) => { const t = new THREE.DataTexture(data, w, h, fmt, type); t.minFilter = t.magFilter = THREE.NearestFilter; t.flipY = false; t.unpackAlignment = 1; Object.assign(t, o); t.needsUpdate = true; return t; };
  const heightTex = T(atlas, W, HH, THREE.RGBAFormat, THREE.UnsignedByteType, { onUpdate: t => { t.image.data = null; } }); await yieldNow();

  const det = buildDetail();
  const half = new Uint16Array(det.length); for (let i = 0; i < det.length; i++) half[i] = THREE.DataUtils.toHalfFloat(det[i]);
  for (let i = 0; i < det.length; i++) det[i] = THREE.DataUtils.fromHalfFloat(half[i]);
  const detailTex = T(half, DN, DN, THREE.RGBAFormat, THREE.HalfFloatType, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4 });

  // ---------------------------------------------------------------- CPU height, mirrors SOL_HEIGHT in terrain_material.js
  const w4 = new Float64Array(8);
  function layerH(l, x, z) {
    const n = l.n, fx = (x + l.half) / l.step, fz = (z + l.half) / l.step, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, H = l.H;
    w4[0] = u * (-.5 + u * (1 - .5 * u)); w4[1] = 1 + u * u * (1.5 * u - 2.5); w4[2] = u * (.5 + u * (2 - 1.5 * u)); w4[3] = u * u * (.5 * u - .5);
    w4[4] = v * (-.5 + v * (1 - .5 * v)); w4[5] = 1 + v * v * (1.5 * v - 2.5); w4[6] = v * (.5 + v * (2 - 1.5 * v)); w4[7] = v * v * (.5 * v - .5);
    let s = 0;
    for (let b = 0; b < 4; b++) { const r = Math.min(n - 1, Math.max(0, j + b - 1)) * n; let t = 0; for (let a = 0; a < 4; a++) t += H[r + Math.min(n - 1, Math.max(0, i + a - 1))] * w4[a]; s += t * w4[4 + b]; }
    return l.base + s * l.q;
  }
  function base(x, z) { const m = Math.max(Math.abs(x), Math.abs(z)); return layerH(m < Li.half ? Li : m < Lm.half ? Lm : Lf, x, z); }
  function maskAt(x, z, c) { // bilinear, inner square only. c: 0 albedo 1 sand 2 rock 3 dust
    const fx = Math.min(W - 1.001, Math.max(0, (x + Li.half) / Li.step)), fz = Math.min(W - 1.001, Math.max(0, (z + Li.half) / Li.step)), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = (j * W + i) * 4 + c, D = mask.data;
    return ((D[o] * (1 - u) + D[o + 4] * u) * (1 - v) + (D[o + W * 4] * (1 - u) + D[o + W * 4 + 4] * u) * v) / 255;
  }
  function detSample(x, z, c) {
    const fx = x * (DN / DTILE), fz = z * (DN / DTILE), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, m = DN - 1;
    const a = (j & m) * DN, b = ((j + 1) & m) * DN, p = i & m, q = (i + 1) & m;
    return (det[(a + p) * 4 + c] * (1 - u) + det[(a + q) * 4 + c] * u) * (1 - v) + (det[(b + p) * 4 + c] * (1 - u) + det[(b + q) * 4 + c] * u) * v;
  }
  const padS = meta.pads.station, padL = meta.pads.landing;
  const padF = (x, z) => sstep(30, 60, Math.hypot(x - padS[0], z - padS[1])) * sstep(11, 24, Math.hypot(x - padL[0], z - padL[1]));
  function detail(x, z) {
    if (Math.max(Math.abs(x), Math.abs(z)) >= Li.half - 4) return 0;
    const s = maskAt(x, z, 1), r = maskAt(x, z, 2), p = padF(x, z);
    const soil = detSample(x, z, 0) * .7 + detSample(x * .33 + z * .19 + 7, z * .33 - x * .19 + 3, 0) * 1.0;
    return soil * (.16 + .84 * p) * (1 - .5 * s) + p * (s * detSample(x, z, 1) + r * (1 - s) * detSample(x, z, 2) * 1.6);
  }
  const height = (x, z) => base(x, z) + detail(x, z);
  // pebble lag patches, same expression as the gravel layer in the ground shader
  const gravel = (x, z) => sstep(.42, .60, detSample(x * .33 + z * .19 + 7, z * .33 - x * .19 + 3, 3) + (detSample(x, z, 3) - .5) * .55 + (.5 - maskAt(x, z, 3)) * .25);
  function normal(x, z, out = new THREE.Vector3(), e = .25) { return out.set(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize(); }
  const slope = (x, z) => { const e = 1; return Math.atan(Math.hypot(base(x + e, z) - base(x - e, z), base(x, z + e) - base(x, z - e)) / (2 * e)); };
  function surface(x, z) {
    if (Math.hypot(x - padS[0], z - padS[1]) < 30 || Math.hypot(x - padL[0], z - padL[1]) < 12) return 'pad';
    const s = maskAt(x, z, 1), r = maskAt(x, z, 2); return r > .5 && r > s ? 'bedrock' : s > .42 ? 'sand' : 'gravel';
  }

  // ---------------------------------------------------------------- quadtree LOD
  const R = { low: 4.1, medium: 4.1, high: 4.4, ultra: 7.0 }; let lodR = R[G.quality] ?? 4.4;
  const ranges = new Float32Array(16), rangesS = new Float32Array(16); let act = ranges;
  const setRanges = () => { for (let k = 0; k < 16; k++) ranges[k] = PATCH * (1 << k) * lodR * (k < 7 ? 1 : 1 + Math.min(.8, (k - 6) * .2)), rangesS[k] = PATCH * (1 << k) * 4.1; }; setRanges();
  const instData = new Float32Array(MAXI * 4), instTex = T(instData, INST_W, INST_H, THREE.RGBAFormat, THREE.FloatType);
  const yb = new Map();
  function bounds(lv, ix, iz) { // y range for a node, cached
    if (lv < 5) { const s = 5 - lv; return bounds(5, ix >> s, iz >> s); }
    const key = lv * 4e9 + (ix + 32768) * 65536 + (iz + 32768); let b = yb.get(key); if (b) return b;
    const S = PATCH * (1 << lv), n = 16, x0 = ix * S, z0 = iz * S; let lo = 1e9, hi = -1e9;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const h = base(x0 + S * i / n, z0 + S * j / n); if (h < lo) lo = h; if (h > hi) hi = h; }
    const m = .4 + (hi - lo) * .12; b = [lo - m, hi + m]; yb.set(key, b); return b;
  }
  const cam = new THREE.Vector3(), camU = new THREE.Vector4(); let camH = 0, count = 0;
  const pl = new Float64Array(24);
  function vis(x0, y0, z0, x1, y1, z1) { for (let p = 0; p < 24; p += 4) if (pl[p] * (pl[p] > 0 ? x1 : x0) + pl[p + 1] * (pl[p + 1] > 0 ? y1 : y0) + pl[p + 2] * (pl[p + 2] > 0 ? z1 : z0) + pl[p + 3] < 0) return false; return true; }
  let cursor = 0;
  function walk(lv, ix, iz, minL) {
    const S = PATCH * (1 << lv), x0 = ix * S, z0 = iz * S;
    if (x0 >= OUTER || z0 >= OUTER || x0 + S <= -OUTER || z0 + S <= -OUTER) return;
    const b = bounds(lv, ix, iz); if (!vis(x0, b[0], z0, x0 + S, b[1], z0 + S)) return;
    const dx = Math.max(x0 - cam.x, 0, cam.x - x0 - S), dz = Math.max(z0 - cam.z, 0, cam.z - z0 - S), d = Math.sqrt(dx * dx + dz * dz + camH * camH);
    if (lv > minL && d < act[lv - 1] || S > 8192) { const a = ix * 2, c = iz * 2; walk(lv - 1, a, c, minL); walk(lv - 1, a + 1, c, minL); walk(lv - 1, a, c + 1, minL); walk(lv - 1, a + 1, c + 1, minL); return; }
    if (cursor >= MAXI) return;
    const o = cursor++ * 4; instData[o] = x0; instData[o + 1] = z0; instData[o + 2] = S / grid; instData[o + 3] = lv;
  }
  const fr = new THREE.Frustum(), pm = new THREE.Matrix4();
  function select(viewCam, shadow) {
    pm.multiplyMatrices(viewCam.projectionMatrix, viewCam.matrixWorldInverse); fr.setFromProjectionMatrix(pm, viewCam.coordinateSystem, viewCam.reversedDepth);
    fr.planes.forEach((p, i) => { pl[i * 4] = p.normal.x; pl[i * 4 + 1] = p.normal.y; pl[i * 4 + 2] = p.normal.z; pl[i * 4 + 3] = p.constant; });
    // coarse cascades cannot resolve fine triangles, do not pay for them
    const tex = shadow ? (viewCam.right - viewCam.left) / 2048 : 0, minL = !shadow ? 0 : tex < .02 ? 1 : tex < .1 ? 2 : tex < .6 ? 3 : 6; act = shadow ? rangesS : ranges;
    const start = cursor; for (const a of [-1, 0]) for (const b of [-1, 0]) walk(15, a, b, minL);
    return start;
  }
  function begin(camera) { // once per render() call: fix the LOD centre from the main camera
    const f = G.renderer.info.render.frame;
    cam.setFromMatrixPosition(camera.matrixWorld);
    camH = Math.max(0, cam.y - base(cam.x, cam.z)) * .7; camU.set(cam.x, cam.y, cam.z, camH);
    if (begin.f !== f || cursor > MAXI * .6) { begin.f = f; cursor = 0; }
  }

  let sf = -1;
  const geo = new THREE.InstancedBufferGeometry(); let grid = 16;
  function setGrid(n) {
    grid = n; const verts = new Float32Array((n + 1) ** 2 * 3), idx = [];
    for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++) { verts[k++] = i; verts[k++] = 0; verts[k++] = j; }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
    geo.dispose(); geo.setAttribute('position', new THREE.BufferAttribute(verts, 3)); geo.setIndex(idx); geo.instanceCount = 1;
  }
  setGrid(GRIDS[G.quality] ?? 16);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

  const uniforms = {
    uInst: { value: instTex }, uHeight: { value: heightTex }, uDetail: { value: detailTex }, uInstOff: { value: 0 }, uCamT: { value: camU }, uRanges: { value: ranges, shadow: rangesS },
    uL0: { value: new THREE.Vector4(Li.base, Li.q, Li.half, Li.step) }, uL1: { value: new THREE.Vector4(Lm.base, Lm.q, Lm.half, Lm.step) }, uL2: { value: new THREE.Vector4(Lf.base, Lf.q, Lf.half, Lf.step) },
    uPads: { value: new THREE.Vector4(padS[0], padS[1], padL[0], padL[1]) }, uSunT: { value: G.sun.dir }, uTime: { value: 0 },
  };
  const mat = await createGroundMaterial(G, { uniforms, W, HH, L, mask, T, base });
  const mesh = new THREE.Mesh(geo, mat.surface); mesh.customDepthMaterial = mat.depth; mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'terrain'; mesh.matrixAutoUpdate = false;
  const flush = (start, m) => { geo.instanceCount = Math.max(cursor - start, 0); count = geo.instanceCount; uniforms.uInstOff.value = start; instTex.needsUpdate = true; m.uniformsNeedUpdate = true; };
  mesh.onBeforeRender = (r, s, c) => { begin(c); flush(select(c, false), mat.surface); T_.stats.nodes = count; T_.stats.tris = count * grid * grid * 2; };
  mesh.onBeforeShadow = (r, o, c, sc) => { begin(c); flush(select(sc, true), mat.depth); if (sf !== r.info.render.frame) { sf = r.info.render.frame; T_.stats.shadow = []; } T_.stats.shadow.push(count * grid * grid * 2); };
  G.scene.add(mesh);
  G.events.on('quality', q => { lodR = R[q] ?? 4.4; setRanges(); setGrid(GRIDS[q] ?? 16); mat.setQuality?.(q); });

  const T_ = {
    mesh, meta, sites, height, normal, slope, surface, gravel, baseHeight: base, sand: (x, z) => maskAt(x, z, 1), rockiness: (x, z) => maskAt(x, z, 2), albedo: (x, z) => maskAt(x, z, 0), dust: (x, z) => maskAt(x, z, 3), padFactor: padF,
    uniforms, stats: {}, radius: 1900, ranges, material: mat.surface,
    addTrack: (x, z, dx, dz, kind) => mat.tracks?.add(x, z, dx, dz, kind),
    raycast(o, d, max = 500) { let t = 0; for (let i = 0; i < 200 && t < max; i++) { const h = o.y + d.y * t - height(o.x + d.x * t, o.z + d.z * t); if (h < .02) return t; t += Math.max(.1, h * .5); } return -1; },
    update(dt) { uniforms.uTime.value += dt; mat.update?.(dt); },
  };
  return T_;
}

const yieldNow = () => new Promise(r => setTimeout(r, 0));
async function loadMasks(G, W, HH, L) { // RGBA atlas in the same layout as heights: albedo, sand, rock, dust
  const data = new Uint8Array(W * HH * 4);
  const grab = async (path) => { const t = await G.assets.tex(path, { mips: false, flipY: false }), im = t.image, c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, im.width, im.height); c.width = c.height = 0; await yieldNow(); return d; };
  const [al, mk] = await Promise.all([grab('tex/ground_macro.webp'), grab('tex/ground_mask.webp')]);
  for (let j = 0; j < HH; j++) for (let i = 0; i < W; i++) {
    const o = (j * W + i) * 4;
    data[o] = al.data[(j * al.width + i) * 4];
    const u = Math.min(mk.width - 1.001, i * (mk.width - 1) / (W - 1)), v = Math.min(mk.height - 1.001, j * (mk.height - 1) / (HH - 1)), a = u | 0, b = v | 0, fu = u - a, fv = v - b, p = (b * mk.width + a) * 4, q = p + mk.width * 4;
    for (let c = 0; c < 3; c++) data[o + 1 + c] = (mk.data[p + c] * (1 - fu) + mk.data[p + 4 + c] * fu) * (1 - fv) + (mk.data[q + c] * (1 - fu) + mk.data[q + 4 + c] * fu) * fv + .5;
  }
  return { data, W, HH };
}
