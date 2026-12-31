// SOLITARY rocks: scanned stones instanced from pebble to outcrop, deterministic per cell, following the terrain masks.
import * as THREE from 'three';

const PAL = `vec3 rockTone(float t) { vec3 c = mix(vec3(0.265, 0.172, 0.108), vec3(0.330, 0.232, 0.152), smoothstep(0.0, 0.5, t));
  c = mix(c, mix(vec3(0.112, 0.119, 0.121), vec3(0.142, 0.146, 0.143), smoothstep(0.62, 0.84, t)), smoothstep(0.42, 0.50, t)); return mix(c, vec3(0.370, 0.292, 0.205), smoothstep(0.86, 0.93, t)); }`;
const VPARS = /* glsl */`
attribute vec4 iA, iB, iC; attribute vec3 aUv;
varying vec3 vRW, vRUv; varying vec4 vRK; varying float vRH; varying vec3 vRN;
uniform vec3 uCamR; uniform float uShrink;
vec3 qr(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec4 iq() { return vec4(iB.xyz, sqrt(max(0.0, 1.0 - dot(iB.xyz, iB.xyz)))); }
float iScale() { return iA.w * uShrink * (1.0 - smoothstep(0.80, 1.0, distance(iA.xyz, uCamR) / iC.w)); }
`;
const FPARS = /* glsl */`
varying vec3 vRW, vRUv; varying vec4 vRK; varying float vRH; varying vec3 vRN;
uniform mediump sampler2DArray uRock, uGC; uniform float uFr; vec3 rN; float rAO, rRough;
${PAL}
vec3 rockShade() {
  #ifdef DRIFT
    float ed = vRUv.x, hs = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFr);
    vec3 sc = mix(texture(uGC, vec3(vRW.xz / 3.6, 1.0)).rgb, texture(uGC, vec3(vRW.xz / 2.1, 0.0)).rgb, 0.7);
    if (smoothstep(0.0, 0.9, ed) + (dot(sc, vec3(1.2)) - 0.62) * 0.6 < hs) discard;
    rN = normalize(vRN); rAO = 1.0; rRough = 0.95; return sc * 1.12;
  #endif
  vec3 n = normalize(vRN); vec4 t = texture(uRock, vRUv);
  #ifdef ROCK_NRM
    vec3 q0 = dFdx(vRW), q1 = dFdy(vRW); vec2 s0 = dFdx(vRUv.xy), s1 = dFdy(vRUv.xy);
    vec3 q1p = cross(q1, n), q0p = cross(n, q0); vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y; float det = max(dot(T, T), dot(B, B)); float k = det == 0.0 ? 0.0 : inversesqrt(det);
    vec2 m = t.rg * 2.0 - 1.0; n = normalize(T * (m.x * k) - B * (m.y * k) + n * sqrt(max(1.0 - dot(m, m), 0.05)));
  #endif
  float lum = pow(t.b, 1.6) / 0.45, tone = fract(vRK.x), dust = floor(vRK.x) / 31.0, size = vRK.y;
  vec3 c = rockTone(tone) * mix(1.0, lum, 0.85);
  #ifdef ROCK_NRM
    vec3 b = pow(abs(n), vec3(6.0)); b /= b.x + b.y + b.z; const float S = 0.62;
    float md = texture(uGC, vec3(vRW.zy * S, 3.0)).g * b.x + texture(uGC, vec3(vRW.xz * S, 3.0)).g * b.y + texture(uGC, vec3(vRW.xy * S, 3.0)).g * b.z;
    c *= mix(1.0, clamp(md / 0.235, 0.4, 1.8), 0.55 * smoothstep(0.25, 1.0, size));
    float lay = sin((vRW.y + sin(vRW.x * 0.21) * 0.3 + sin(vRW.z * 0.17) * 0.3) * 5.0) * 0.5 + sin(vRW.y * 13.0) * 0.3; c *= 1.0 + 0.13 * lay * smoothstep(3.0, 6.0, size);
  #endif
  // airfall dust on up-facing faces, soil climbing the base
  float nz = t.b - 0.55; vec3 soil = vec3(0.315, 0.198, 0.119) * (0.92 + nz * 0.5);
  float up = smoothstep(0.30, 0.95, n.y + nz * 0.7) * dust; c = mix(c, soil, up * 0.85);
  float base = 1.0 - smoothstep(0.0, 0.05 * size + 0.006, vRH + nz * 0.10 * size); c = mix(c, soil * 0.92, base * 0.9);
  rAO = mix(0.42, 1.0, smoothstep(-0.02 * size, 0.24 * size, vRH + 0.12 * size * max(n.y, 0.0))); rRough = mix(0.80, 0.96, max(up, base)); rN = n; return c;
}
`;

export async function createRocks(G) {
  const T = G.terrain, A = G.assets, Q = { low: 0, medium: 1, high: 2, ultra: 3 }[G.quality] ?? 2;
  const meta = await A.json('data/rocks.json'), raw = await A.inflate('data/rocks.bin');
  const tex = await loadAtlas(G);
  const uFr = { value: 0 }, uCam = { value: new THREE.Vector3() };
  const types = meta.types.map(t => ({ ...t, geos: t.lods.map(l => readGeo(raw, l, t)) })), byName = Object.fromEntries(types.map((t, i) => [t.name, i]));

  // ---------------------------------------------------------------- materials
  function material(nrm, depth, sandy) {
    const m = depth ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }) : new THREE.MeshStandardMaterial({ metalness: 0, roughness: 1 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uCamR: uCam, uFr, uShrink: { value: depth ? .97 : 1 }, uRock: { value: tex }, uGC: { value: T.uniforms.uGC.value } });
      s.vertexShader = s.vertexShader.replace('void main() {', VPARS + 'void main() {\n vec4 iQ = iq(); float iS = iScale();')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = qr(iQ, normal);')
        .replace('#include <begin_vertex>', 'vec3 transformed = iA.xyz + qr(iQ, position * iS' + (depth ? ' * iC.xyz' : '') + ');' + (depth ? '' : `
          vRW = transformed; vRN = objectNormal; vRUv = aUv; vRK = vec4(iC.x, iA.w, 0.0, 0.0); vec3 gn = vec3(iC.y, sqrt(max(0.0, 1.0 - iC.y * iC.y - iC.z * iC.z)), iC.z); vRH = dot(transformed - vec3(iA.x, iB.w, iA.z), gn);`));
      if (depth) return;
      s.fragmentShader = (nrm ? '#define ROCK_NRM\n' : '') + (sandy ? '#define DRIFT\n' : '') + s.fragmentShader.replace('void main() {', FPARS + 'void main() {')
        .replace('#include <map_fragment>', 'diffuseColor.rgb = rockShade();').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rRough;')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize((viewMatrix * vec4(rN, 0.0)).xyz); vec3 nonPerturbedNormal = normal;').replace('#include <normal_fragment_maps>', '')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.roughness = roughnessFactor; material.specularColor = vec3(0.022); material.specularF90 = 0.3;')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= rAO; reflectedLight.indirectSpecular *= rAO; reflectedLight.directDiffuse *= mix(1.0, rAO, 0.4);');
    };
    m.customProgramCacheKey = () => `sol-rock-${nrm}-${depth}-${!!sandy}`; return m;
  }
  const mN = material(true, false), mP = material(false, false), mD = material(false, true);

  // ---------------------------------------------------------------- draw batches: one per (type, lod), plus shadow twins
  const group = new THREE.Group(); group.name = 'rocks'; G.scene.add(group);
  const sph = new THREE.Sphere(new THREE.Vector3(), 1e6);
  function batch(ti, lod, cap, mat, shadow) {
    const g0 = types[ti].geos[Math.min(lod, types[ti].geos.length - 1)], g = new THREE.InstancedBufferGeometry(); g.index = g0.index; for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]);
    const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 12), 12); buf.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iA', new THREE.InterleavedBufferAttribute(buf, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(buf, 4, 4)); g.setAttribute('iC', new THREE.InterleavedBufferAttribute(buf, 4, 8));
    g.boundingSphere = sph; g.instanceCount = 0;
    const m = new THREE.Mesh(g, mat), b = { m, g, buf, cap, id: types[ti].name + lod + (shadow ? 's' : ''), n: 0, tris: g0.index.count / 3 }; m.matrixAutoUpdate = false; m.receiveShadow = !shadow; m.castShadow = shadow; group.add(m);
    if (shadow) { m.customDepthMaterial = mD; m.userData.shadowCascades = 7; m.onBeforeRender = () => { g.instanceCount = 0; }; m.onBeforeShadow = () => { g.instanceCount = b.n; }; }
    return b;
  }
  const lodB = new Map(), shB = new Map();
  const getB = (ti, lod) => { const k = ti * 4 + lod; let b = lodB.get(k); if (!b) { const nm = types[ti].name[0]; b = batch(ti, lod, nm === 's' ? 6000 : nm === 'c' ? 128 : [256, 768, 3000, 4096][lod], nm === 's' || (lod >= 2 && nm !== 'c') ? mP : mN, false); lodB.set(k, b); } return b; };
  const getS = (ti, lod, mask) => { const k = (ti * 4 + lod) * 8 + mask; let b = shB.get(k); if (!b) { b = batch(ti, lod, lod === 3 ? 4096 : 512, mP, true); b.m.userData.shadowCascades = mask; b.id += mask; shB.set(k, b); } return b; };

  // ---------------------------------------------------------------- where stones may lie
  const S = T.sites ?? {}, clear = []; // [x,z,r]
  const add = (q, r) => { if (!q) return; for (const p of Array.isArray(q) ? q : [q]) clear.push([p.x, p.z, r]); };
  add(S.relaySite, 5); add(S.hydratedClay, 2.5); add(S.oldRover, 5); add(S.pods, 4.5); add(S.cliffBase, 3); clear.push([-70, 60, 17]);
  const route = (S.routeUp ?? []).map(p => [p.x, p.z]);
  const routeD = (x, z) => { let d = 1e9; for (let i = 1; i < route.length; i++) { const [a, b] = route[i - 1], [c, e] = route[i], vx = c - a, vz = e - b, t = Math.min(1, Math.max(0, ((x - a) * vx + (z - b) * vz) / (vx * vx + vz * vz + 1e-6))); d = Math.min(d, Math.hypot(x - a - t * vx, z - b - t * vz)); } return d; };
  const inPlan = (x, z, m) => Math.hypot(x, z) < 5.4 + m || (Math.abs(x) < 2.2 + m && z > 0 && z < 11.5 + m) || (x > 0 && x < 19.5 + m && Math.abs(z) < 3.6 + m) || (x < 0 && x > -13 - m && Math.abs(z) < 3 + m) || (Math.abs(x) < 17 + m && z > -43 - m && z < -21 + m) || Math.hypot(x - 14, z - 16) < 5 + m || Math.hypot(x - 24, z - 20) < 3 + m || Math.hypot(x + 16, z + 8) < 4 + m;
  const sst = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  // talus: how steep is the ground a little way uphill
  const talus = (x, z) => { const e = 9, h = T.baseHeight(x, z); const gx = T.baseHeight(x + e, z) - T.baseHeight(x - e, z), gz = T.baseHeight(x, z + e) - T.baseHeight(x, z - e), l = Math.hypot(gx, gz) || 1; const u = T.baseHeight(x + gx / l * 34, z + gz / l * 34) - h; return sst(9, 20, u); };
  const field = (x, z) => { const s = T.sand(x, z), r = T.rockiness(x, z), g = T.gravel(x, z); return { s, r, g }; };

  // a stone is drawn while it covers about 2.5 pixels: radius = size * KS, so numbers thin out smoothly with distance
  const RR = [.45, .75, 1, 1.25][Q], D = [.30, .6, 1, 1.4][Q], KS = [170, 290, 390, 600][Q], P = ['sa', 'sb', 'sc', 'sd', 'se'], M = ['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'r07'], B = ['b03', 'b04', 'b05', 'b06', 'm02', 'm04'];
  // size range (m), cell (m), density per m2, stone types, sh: shadow distance, sm: cascade mask for the shadow twin
  const CL = [
    { lo: .017, hi: .042, cell: 4, d: 85 * D, t: P, sh: 4.5, sm: 1 },
    { lo: .042, hi: .10, cell: 7, d: 14 * D, t: P, sh: 10, sm: 1 },
    { lo: .10, hi: .24, cell: 14, d: 1.7 * Math.sqrt(D), t: M, sh: 26, sm: 3 },
    { lo: .24, hi: .75, cell: 28, d: .07, t: [...M, 'b05', 'b06'], sh: 80, sm: 7, col: 1 },
    { lo: .75, hi: 2.6, cell: 64, d: .0013, t: B, sh: 190, sm: 7, col: 1 },
    { lo: 2.6, hi: 6.5, cell: 160, d: .00006, t: B.slice(0, 4), sh: 230, sm: 6, col: 1 },
    { lo: 6, hi: 15, cell: 40, d: 0, t: ['c01', 'c02'], sh: 230, sm: 6, cliff: 1 },
  ];
  for (const c of CL) c.r = c.cliff ? 1500 : Math.min(1300, c.hi * KS);
  CL.forEach((c, k) => { c.k = k; c.cells = new Map(); c.ti = c.t.map(n => byName[n]); });
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), eu = new THREE.Euler();
  const R = T.radius ?? 1900;

  // wind tails: a low tongue of sand on the lee side (prevailing wind blows toward +X, a little +Z)
  const WY = Math.atan2(-.29, .957);
  function drift(list, c, x, z, gy, size, rnd) {
    const l = size * (2.2 + rnd() * 1.8), a = WY + (rnd() - .5) * .35, wx = Math.cos(a), wz = -Math.sin(a), cx = x + wx * l * .30, cz = z + wz * l * .30; T.normal(cx, cz, n, l * .4);
    q.setFromUnitVectors(up, v.copy(n)); q2.setFromAxisAngle(up, a); q.multiply(q2); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); const y = T.height(cx, cz);
    list.push({ dr: 1, ti: 0, size: l, x: cx, z: cz, y, top: y, d: [cx, y - .004 * l, cz, l, q.x, q.y, q.z, y, .5, n.x, n.z, Math.min(45, size * 90)] });
  }
  const driftB = driftBatch();
  function driftBatch() {
    const NU = 9, NV = 4, p = [], nn = [], u3 = [], ix = [], H = (u, t) => { const w = Math.sin(Math.min(1, u * 3.2) * 1.5708) * Math.pow(1 - u, .55); return { w: w * .25, h: .046 * Math.pow(Math.max(0, Math.sin(Math.min(1, u * 2.6 + .1) * 1.5708)), 1) * Math.pow(1 - u, 1.15) * Math.pow(Math.max(0, 1 - t * t), .8) }; };
    const P3 = (i, j) => { const u = i / NU, t = j / NV * 2 - 1, k = H(u, t); return [u - .3 , k.h - .004, t * k.w + Math.sin(u * 5) * .012 * u]; };
    for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) { const a = P3(i, j), b = P3(Math.min(NU, i + .5), j), b0 = P3(Math.max(0, i - .5), j), e = P3(i, Math.min(NV, j + .5)), e0 = P3(i, Math.max(0, j - .5)); p.push(...a); const v1 = new THREE.Vector3(b[0] - b0[0], b[1] - b0[1], b[2] - b0[2]), v2 = new THREE.Vector3(e[0] - e0[0], e[1] - e0[1], e[2] - e0[2] + 1e-5); const m = v2.cross(v1).normalize(); nn.push(m.x, m.y, m.z); const u = i / NU, t = Math.abs(j / NV * 2 - 1); u3.push(Math.min(1 - t, u * 5, (1 - u) * 2), u, 0); }
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + 1, e = a + NV + 1, f = e + 1; ix.push(a, b, e, b, f, e); }
    const g0 = new THREE.BufferGeometry(); g0.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g0.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g0.setAttribute('aUv', new THREE.Float32BufferAttribute(u3, 3)); g0.setIndex(ix);
    types.push({ name: 'drift', dims: [1, 1, 1], geos: [g0] }); return batch(types.length - 1, 0, 256, material(false, false, true), false);
  }
  function put(list, c, ti, x, z, size, rnd, o = {}) {
    T.normal(x, z, n, Math.max(.25, size * .4)); const t = types[ti], hy = t.dims[2] * size * .5, bury = o.bury ?? (.12 + .33 * rnd() + (c.k > 3 ? .05 : 0));
    const gy = T.height(x, z), y = gy + hy * (1 - 2 * bury);
    q.setFromUnitVectors(up, v.copy(n).lerp(up, .35).normalize());
    if (o.q) q.copy(o.q); else { q2.setFromAxisAngle(up, rnd() * 6.2832); q.multiply(q2); const w = c.k < 3 ? .55 : .22; q2.setFromEuler(eu.set((rnd() - .5) * w * 2, 0, (rnd() - .5) * w * 2 + (c.k < 3 && rnd() < .4 ? Math.PI : 0))); q.multiply(q2); }
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    const tone = o.tone ?? (() => { const u = rnd(), r = T.rockiness(x, z); return u < .42 ? rnd() * .40 : u < .90 - r * .2 ? .52 + rnd() * .32 : .94 + rnd() * .05; })(), dust = Math.floor((o.dust ?? (tone > .45 && tone < .9 ? .06 + rnd() * .5 : .3 + rnd() * .6)) * 31);
    list.push({ ti, size, x, z, y, top: gy + hy * 2 * (1 - bury), d: [x, y, z, size, q.x, q.y, q.z, gy, dust + Math.min(.995, tone), n.x, n.z, c.cliff ? c.r : Math.min(c.r, size * KS)] });
    if (!c.cliff && size > .22 && !o.nodrift && T.sand(x, z) < .97) drift(list, c, x, z, gy, size, rnd);
  }
  function make(c, i, j) {
    let s = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(c.k + 1, 83492791)) >>> 0; const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const L = [], C = c.cell, x0 = i * C, z0 = j * C; for (let k = 0; k < 4; k++) rnd();
    if (c.cliff) { cliff(L, c, x0, z0, rnd); return L; }
    const cx = x0 + C / 2, cz = z0 + C / 2, ta = c.k >= 2 ? talus(cx, cz) : 0; if (Math.max(Math.abs(cx), Math.abs(cz)) > R + 140) return L;
    const boost = [1, 1, 1 + ta * 3, 1 + ta * 7, 1 + ta * 9, ta * 9 + .15][c.k], N0 = c.d * C * C * boost, N = Math.floor(N0) + (rnd() < N0 % 1 ? 1 : 0), a = 2.3;
    // stones gather: a few cluster centres per cell
    const cl = [0, 1, 2, 3].map(() => [x0 + rnd() * C, z0 + rnd() * C, C * (.05 + .15 * rnd() * rnd())]);
    for (let k = 0; k < N; k++) {
      let x = x0 + rnd() * C, z = z0 + rnd() * C; if (rnd() < .5) { const m = cl[(rnd() * 4) | 0], w = rnd() * 6.283, e = m[2] * Math.sqrt(-2 * Math.log(1 - rnd() * .95)); x = m[0] + Math.cos(w) * e; z = m[1] + Math.sin(w) * e; }
      const f = field(x, z), keep = (1 - .94 * f.s * (1 - ta * .7)) * (c.k < 2 ? .17 + 1.0 * f.g * f.g + .3 * f.r : c.k === 2 ? .24 + .7 * f.g + .4 * f.r : .45 + .4 * f.g + .8 * f.r); if (rnd() > keep) continue;
      const size = c.lo * Math.pow(1 - rnd() * (1 - Math.pow(c.lo / c.hi, a)), -1 / a);
      const pd = Math.hypot(x, z); if (inPlan(x, z, size + (c.k > 1 ? 1 : .1)) || (c.k > 1 && pd < 34 + size * 8) || (c.k > 2 && pd < 60) || (pd < 34 && rnd() < .72)) continue;
      if (Math.hypot(x + 70, z - 60) < 14 + size) continue;
      if (c.k > 1 && (clear.some(p => Math.hypot(x - p[0], z - p[1]) < p[2] + size) || (x < 0 && x > -330 && z < 0 && z > -480 && routeD(x, z) < 2.6 + size))) continue;
      const ti = c.ti[(rnd() * c.ti.length) | 0]; put(L, c, ti, x, z, size, rnd);
      if (c.k >= 3) for (let e = 0, m = c.k === 3 ? 2 + rnd() * 5 : 5 + rnd() * 9 * size; e < m && e < 22; e++) { const w = rnd() * 6.283, g = size * (.5 + rnd() * rnd() * 3.2), sz = size * (.05 + .24 * rnd() * rnd()); if (sz > .03) put(L, c, sz < .1 ? byName[P[(rnd() * 5) | 0]] : byName[M[(rnd() * M.length) | 0]], x + Math.cos(w) * g, z + Math.sin(w) * g, sz, rnd, { nodrift: 1 }); }
    }
    return L;
  }
  function cliff(L, c, x0, z0, rnd) { // broken ledges where the scarp is steep and bare
    for (let k = 0; k < 3; k++) {
      const x = x0 + rnd() * c.cell, z = z0 + rnd() * c.cell; if (Math.max(Math.abs(x), Math.abs(z)) > R + 100) continue;
      const sl = T.slope(x, z), r = T.rockiness(x, z); if (sl < .50 || r < .45 || rnd() > .55 || routeD(x, z) < 17) continue;
      const size = c.lo + (c.hi - c.lo) * rnd() * rnd() * rnd(); T.normal(x, z, n, 6); const yaw = Math.atan2(n.x, n.z) + (rnd() - .5) * .5;
      const qq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.12 - rnd() * .2, yaw, (rnd() - .5) * .12, 'YXZ')); put(L, c, c.ti[(rnd() * 2) | 0], x - n.x * size * .12, z - n.z * size * .12, size, rnd, { q: qq, bury: .46 + rnd() * .22, tone: .30 + rnd() * .1, dust: .85 });
    }
  }

  // ---------------------------------------------------------------- per frame selection
  const last = new THREE.Vector3(1e9, 0, 0), ld = new THREE.Vector3(), dir = new THREE.Vector3(), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), box = new THREE.Box3();
  let pend = true, stats = { inst: 0, tris: 0 };
  function cellOf(c, i, j, budget) { const key = i * 65536 + j; let L = c.cells.get(key); if (!L && (budget.n > 0)) { L = make(c, i, j); budget.n -= Math.max(1, L.length / 60); c.cells.set(key, L); } return L; }
  const c5 = P.map(n => byName[n]), SP = byName.se, SB = byName.b04, SM = byName.m02; // shadow stand-ins, squashed to each stone's proportions
  function sight(ax, ay, az, bx, by, bz, m) { // false when a ridge hides the whole cell
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), t1 = 1 - (m * 1.5) / L; for (let k = 1; k <= 6; k++) { const t = t1 * k / 6.5; if (t <= 0) return true; if (T.baseHeight(ax + dx * t, az + dz * t) > ay + (by - ay) * t + .8) return false; } return true;
  }
  function select() {
    const cam = G.camera, cx = uCam.value.x, cz = uCam.value.z, budget = { n: pend === true ? 1e9 : 8 }; pend = false;
    pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm); for (const p of fr.planes) p.constant += 1.2; // slack so small turns need no refill
    for (const b of lodB.values()) b.n = 0; driftB.n = 0; for (const b of shB.values()) b.n = 0;
    const push = (b, d) => { if (b.n < b.cap) b.buf.array.set(d, b.n++ * 12); };
    const hS = Math.max(0, uCam.value.y - T.baseHeight(cx, cz)), sunK = Math.min(3, .6 / Math.max(.15, G.sun.dir.y));
    for (const c of CL) {
      const C = c.cell, r = c.r; if (hS > r) continue; const i0 = Math.floor((cx - r) / C), i1 = Math.floor((cx + r) / C), j0 = Math.floor((cz - r) / C), j1 = Math.floor((cz + r) / C);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = Math.max(i * C - cx, 0, cx - (i + 1) * C), dz = Math.max(j * C - cz, 0, cz - (j + 1) * C), dd = Math.hypot(dx, dz); if (dd > r) continue;
        const L = cellOf(c, i, j, budget); if (!L) { pend = pend || 1; continue; } if (!L.length) continue;
        if (!L.box) { L.sort((a, b) => b.d[11] - a.d[11]); let a = 1e9, b = -1e9, m = 0; for (const s of L) { a = Math.min(a, s.y - s.size); b = Math.max(b, s.y + s.size); m = Math.max(m, s.size); } L.box = [a, b, m]; }
        box.min.set(i * C - L.box[2], L.box[0], j * C - L.box[2]); box.max.set((i + 1) * C + L.box[2], L.box[1], (j + 1) * C + L.box[2]);
        const see = fr.intersectsBox(box) && (dd < 25 || sight(cx, uCam.value.y, cz, (i + .5) * C, L.box[1], (j + .5) * C, C * .5)), cast = dd < c.sh * RR;
        if (!see && !cast) continue;
        for (const s of L) {
          if (s.d[11] < dd) break; const ds = Math.hypot(s.x - cx, s.z - cz, s.y - uCam.value.y); if (ds > s.d[11]) continue;
          if (see) { const k = ds / s.size, w = types[s.ti].name[0]; push(s.dr ? driftB : w === 'm' && k > 130 ? getB(c5[s.ti % 5], 3) : getB(s.ti, w === 's' ? (k < 12 ? 0 : k < 34 ? 1 : k < 70 ? 2 : 3) : w === 'c' ? (ds < 9 ? 0 : k < 5 ? 1 : k < 24 ? 2 : 3) : k < 5 && ds < 9 ? 0 : k < 14 && ds < 30 ? 1 : k < 62 ? 2 : 3), s.d); }
          if (cast && !s.dr && ds < Math.min(c.sh * RR, s.size * 170)) { const w = types[s.ti].name[0], k = ds / s.size; const d = s.d, o = types[s.ti].dims;
            if (k < 7 && w !== 's') push(getS(s.ti, 1, c.sm), [d[0], d[1], d[2], d[3], d[4], d[5], d[6], d[7], 1, 1, 1, d[11]]);
            else { const st = w === 'c' ? s.ti : w === 's' || k > 22 ? SP : s.size > .4 ? SB : SM, e = types[st].dims, f = .93; push(getS(st, st === SP || st === SM ? 3 : 2, c.sm), [d[0], d[1], d[2], d[3], d[4], d[5], d[6], d[7], f * o[0] / e[0], f * o[2] / e[2], f * o[1] / e[1], d[11]]); } }
        }
      }
      if (c.cells.size > 1500) for (const [key] of c.cells) { const i = Math.round(key / 65536), j = key - i * 65536; if (Math.hypot(i * C - cx, j * C - cz) > r * 2.5) c.cells.delete(key); }
    }
    stats.inst = stats.tris = stats.calls = stats.shadow = 0; stats.by = {};
    for (const b of [...lodB.values(), driftB, ...shB.values()]) { b.m.visible = b.n > 0; b.buf.clearUpdateRanges(); if (b.n) stats.by[b.id] = [b.n, Math.round(b.n * b.tris / 100) / 10]; if (b.m.castShadow) stats.shadow += b.n * b.tris; if (b.n) { b.buf.addUpdateRange(0, b.n * 12); b.buf.needsUpdate = true; } if (!b.m.castShadow) { b.g.instanceCount = b.n; stats.inst += b.n; stats.tris += b.n * b.tris; stats.calls += b.n ? 1 : 0; } }
  }

  const near = (x, z, r, f) => { for (const c of CL) if (c.col) { const C = c.cell, m = r + c.hi; for (let j = Math.floor((z - m) / C); j <= Math.floor((z + m) / C); j++) for (let i = Math.floor((x - m) / C); i <= Math.floor((x + m) / C); i++) for (const s of cellOf(c, i, j, { n: 1e9 })) if (s.size > .5 && !s.dr) f(s); } };
  const api = {
    group, stats, types, classes: CL,
    collide(pos, r = .35) { // push a vertical capsule out of rocks taller than a step
      let hit = false; near(pos.x, pos.z, r, s => { if (s.dr || s.top < pos.y + .32 || s.y - s.size > pos.y + 2) return; const dx = pos.x - s.x, dz = pos.z - s.z, d = Math.hypot(dx, dz), m = r + s.size * .40; if (d < m) { const k = d > 1e-4 ? m / d : 0; pos.x = s.x + (k ? dx * k : m); pos.z = s.z + dz * k; hit = true; } }); return hit;
    },
    nearest(x, z, r) { let b = null, bd = r; near(x, z, r, s => { const d = Math.hypot(x - s.x, z - s.z); if (d < bd) { bd = d; b = s; } }); return b; },
    update() {
      uFr.value = G.time.frame * .618034 % 1; const cam = G.camera; cam.updateMatrixWorld(); uCam.value.setFromMatrixPosition(cam.matrixWorld); dir.set(0, 0, -1).transformDirection(cam.matrixWorld);
      if (pend || last.distanceToSquared(uCam.value) > .09 || dir.dot(ld) < .9995) { if (G.shot || last.distanceToSquared(uCam.value) > 100) pend = true; last.copy(uCam.value); ld.copy(dir); select(); }
    },
  };
  // the fixed test camera is applied after update(): refresh on the hook the renderer calls anyway
  if (G.shot) { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()); m.visible = false; group.add(m); }
  return api;
}

function readGeo(raw, l, t) {
  const v = l.v, dv = new DataView(raw, l.off), pos = new Float32Array(v * 3), nor = new Float32Array(v * 3), uv = new Float32Array(v * 3); let o = 0; const h = t.dims[2] / 2;
  for (let c = 0; c < 3; c++) for (let i = 0; i < v; i++, o += 2) pos[i * 3 + c] = dv.getInt16(o, true) / 32767 * 1.5 - (c === 1 ? h : 0);
  for (let c = 0; c < 3; c++) for (let i = 0; i < v; i++, o++) nor[i * 3 + c] = dv.getInt8(o) / 127;
  for (let c = 0; c < 2; c++) for (let i = 0; i < v; i++, o += 2) uv[i * 3 + c] = dv.getUint16(o, true) / 65535;
  for (let i = 0; i < v; i++) uv[i * 3 + 2] = t.page;
  const ix = new Uint16Array(l.i); for (let i = 0; i < l.i; i++, o += 2) ix[i] = dv.getUint16(o, true);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aUv', new THREE.BufferAttribute(uv, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
}
async function loadAtlas(G) {
  const N = 2048, d = new Uint8Array(N * N * 8), cv = document.createElement('canvas'); cv.width = N; cv.height = N * 3; const x = cv.getContext('2d', { willReadFrequently: true });
  const pages = [0, 1].map(p => G.assets.tex(`tex/ground_rocks${p}.webp`, { mips: false }));
  for (let p = 0; p < 2; p++) { const t = await pages[p]; x.drawImage(t.image, 0, 0); for (let c = 0; c < 3; c++) { const s = x.getImageData(0, N * c, N, N).data, o = N * N * 4 * p + c; for (let k = 0; k < s.length; k += 4) d[o + k] = s[k]; await new Promise(r => setTimeout(r, 0)); } }
  cv.width = cv.height = 0;
  const t = new THREE.DataArrayTexture(d, N, N, 2); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.onUpdate = () => { t.image.data = null; }; t.needsUpdate = true; return t;
}
