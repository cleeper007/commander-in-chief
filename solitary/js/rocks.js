// SOLITARY rocks: scanned stones instanced from pebble to outcrop, deterministic per cell, following the terrain masks.
import * as THREE from 'three';

const PAL = `vec3 rockTone(float t) { vec3 c = mix(vec3(0.265, 0.172, 0.108), vec3(0.330, 0.232, 0.152), smoothstep(0.0, 0.5, t));
  c = mix(c, vec3(0.128, 0.127, 0.122), smoothstep(0.52, 0.62, t)); return mix(c, vec3(0.440, 0.355, 0.255), smoothstep(0.86, 0.93, t)); }`;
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
uniform mediump sampler2DArray uRock, uGC; vec3 rN; float rAO, rRough;
${PAL}
vec3 rockShade() {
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
  const uCam = { value: new THREE.Vector3() };
  const types = meta.types.map(t => ({ ...t, geos: t.lods.map(l => readGeo(raw, l, t)) })), byName = Object.fromEntries(types.map((t, i) => [t.name, i]));

  // ---------------------------------------------------------------- materials
  function material(nrm, depth) {
    const m = depth ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }) : new THREE.MeshStandardMaterial({ metalness: 0, roughness: 1 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uCamR: uCam, uShrink: { value: depth ? .97 : 1 }, uRock: { value: tex }, uGC: { value: T.uniforms.uGC.value } });
      s.vertexShader = s.vertexShader.replace('void main() {', VPARS + 'void main() {\n vec4 iQ = iq(); float iS = iScale();')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = qr(iQ, normal);')
        .replace('#include <begin_vertex>', 'vec3 transformed = iA.xyz + qr(iQ, position * iS);' + (depth ? '' : `
          vRW = transformed; vRN = objectNormal; vRUv = aUv; vRK = vec4(iC.x, iA.w, 0.0, 0.0); vec3 gn = vec3(iC.y, sqrt(max(0.0, 1.0 - iC.y * iC.y - iC.z * iC.z)), iC.z); vRH = dot(transformed - vec3(iA.x, iB.w, iA.z), gn);`));
      if (depth) return;
      s.fragmentShader = (nrm ? '#define ROCK_NRM\n' : '') + s.fragmentShader.replace('void main() {', FPARS + 'void main() {')
        .replace('#include <map_fragment>', 'diffuseColor.rgb = rockShade();').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rRough;')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize((viewMatrix * vec4(rN, 0.0)).xyz); vec3 nonPerturbedNormal = normal;').replace('#include <normal_fragment_maps>', '')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.roughness = roughnessFactor; material.specularColor = vec3(0.022); material.specularF90 = 0.3;')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= rAO; reflectedLight.indirectSpecular *= rAO; reflectedLight.directDiffuse *= mix(1.0, rAO, 0.4);');
    };
    m.customProgramCacheKey = () => `sol-rock-${nrm}-${depth}`; return m;
  }
  const mN = material(true, false), mP = material(false, false), mD = material(false, true);

  // ---------------------------------------------------------------- draw batches: one per (type, lod), plus shadow twins
  const group = new THREE.Group(); group.name = 'rocks'; G.scene.add(group);
  const sph = new THREE.Sphere(new THREE.Vector3(), 1e6);
  function batch(ti, lod, cap, mat, shadow) {
    const g0 = types[ti].geos[Math.min(lod, 2)], g = new THREE.InstancedBufferGeometry(); g.index = g0.index; for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]);
    const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 12), 12); buf.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iA', new THREE.InterleavedBufferAttribute(buf, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(buf, 4, 4)); g.setAttribute('iC', new THREE.InterleavedBufferAttribute(buf, 4, 8));
    g.boundingSphere = sph; g.instanceCount = 0;
    const m = new THREE.Mesh(g, mat), b = { m, g, buf, cap, n: 0, tris: g0.index.count / 3 }; m.matrixAutoUpdate = false; m.receiveShadow = !shadow; m.castShadow = shadow; group.add(m);
    if (shadow) { m.customDepthMaterial = mD; m.userData.shadowCascades = 7; m.onBeforeRender = () => { g.instanceCount = 0; }; m.onBeforeShadow = () => { g.instanceCount = b.n; }; }
    return b;
  }
  const lodB = new Map(), shB = new Map();
  const getB = (ti, lod) => { const k = ti * 4 + lod; let b = lodB.get(k); if (!b) { const nm = types[ti].name[0]; b = batch(ti, lod, nm === 's' ? 4096 : nm === 'c' ? 128 : [256, 768, 3000][lod], nm === 's' || (lod === 2 && nm !== 'c') ? mP : mN, false); lodB.set(k, b); } return b; };
  const getS = ti => { let b = shB.get(ti); if (!b) { b = batch(ti, types[ti].name[0] === 's' ? 2 : types[ti].name[0] === 'm' || types[ti].name[0] === 'r' ? 2 : 1, 2048, mP, true); shB.set(ti, b); } return b; };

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

  // class: size range (m), cell (m), draw radius, density per m2, stone types
  const D = [.35, .65, 1, 1.35][Q], RR = [.7, .85, 1, 1.25][Q], P = ['sa', 'sb', 'sc', 'sd', 'se'], M = ['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'r07'], B = ['b03', 'b04', 'b05', 'b06', 'm02', 'm04'];
  const CL = [
    { lo: .016, hi: .042, cell: 3, r: 9.5 * RR, d: 34 * D, t: P, sh: 5 },
    { lo: .042, hi: .10, cell: 5, r: 22 * RR, d: 6.5 * D, t: P, sh: 14 },
    { lo: .10, hi: .24, cell: 10, r: 60 * RR, d: .62 * Math.sqrt(D), t: M, sh: 32 },
    { lo: .24, hi: .75, cell: 24, r: 170 * RR, d: .034, t: [...M, 'b05', 'b06'], sh: 90, col: 1 },
    { lo: .75, hi: 2.6, cell: 64, r: 560 * RR, d: .0011, t: B, sh: 200, col: 1 },
    { lo: 2.6, hi: 6.5, cell: 160, r: 1300, d: .00006, t: B.slice(0, 4), sh: 230, col: 1 },
    { lo: 7, hi: 17, cell: 40, r: 1500, d: 0, t: ['c01', 'c02'], sh: 230, cliff: 1 },
  ];
  CL.forEach((c, k) => { c.k = k; c.cells = new Map(); c.ti = c.t.map(n => byName[n]); });
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), eu = new THREE.Euler();
  const R = T.radius ?? 1900;

  function put(list, c, ti, x, z, size, rnd, o = {}) {
    T.normal(x, z, n, Math.max(.25, size * .4)); const t = types[ti], hy = t.dims[2] * size * .5, bury = o.bury ?? (.12 + .33 * rnd() + (c.k > 3 ? .05 : 0));
    const gy = T.height(x, z), y = gy + hy * (1 - 2 * bury);
    q.setFromUnitVectors(up, v.copy(n).lerp(up, .35).normalize());
    if (o.q) q.copy(o.q); else { q2.setFromAxisAngle(up, rnd() * 6.2832); q.multiply(q2); const w = c.k < 3 ? .55 : .22; q2.setFromEuler(eu.set((rnd() - .5) * w * 2, 0, (rnd() - .5) * w * 2 + (c.k < 3 && rnd() < .4 ? Math.PI : 0))); q.multiply(q2); }
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    const tone = o.tone ?? (() => { const u = rnd(), r = T.rockiness(x, z); return u < .56 ? rnd() * .5 : u < .86 - r * .15 ? .64 + rnd() * .2 : .94 + rnd() * .05; })(), dust = Math.floor((o.dust ?? (.35 + rnd() * .6)) * 31);
    list.push({ ti, size, x, z, y, top: gy + hy * 2 * (1 - bury), d: [x, y, z, size, q.x, q.y, q.z, gy, dust + Math.min(.995, tone), n.x, n.z, c.r] });
  }
  function make(c, i, j) {
    let s = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(c.k + 1, 83492791)) >>> 0; const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const L = [], C = c.cell, x0 = i * C, z0 = j * C; for (let k = 0; k < 4; k++) rnd();
    if (c.cliff) { cliff(L, c, x0, z0, rnd); return L; }
    const cx = x0 + C / 2, cz = z0 + C / 2, ta = c.k >= 2 ? talus(cx, cz) : 0; if (Math.max(Math.abs(cx), Math.abs(cz)) > R + 140) return L;
    const boost = [1, 1, 1 + ta * 3, 1 + ta * 7, 1 + ta * 9, ta * 9 + .15][c.k], N0 = c.d * C * C * boost, N = Math.floor(N0) + (rnd() < N0 % 1 ? 1 : 0), a = 2.3;
    // stones gather: a few cluster centres per cell
    const cl = [0, 1, 2].map(() => [x0 + rnd() * C, z0 + rnd() * C, C * (.06 + .14 * rnd())]);
    for (let k = 0; k < N; k++) {
      let x = x0 + rnd() * C, z = z0 + rnd() * C; if (rnd() < .4) { const m = cl[(rnd() * 3) | 0], w = rnd() * 6.283, e = m[2] * Math.sqrt(-2 * Math.log(1 - rnd() * .95)); x = m[0] + Math.cos(w) * e; z = m[1] + Math.sin(w) * e; }
      const f = field(x, z), keep = (1 - .94 * f.s * (1 - ta * .7)) * (c.k < 3 ? .22 + .80 * f.g + .35 * f.r : .45 + .4 * f.g + .8 * f.r); if (rnd() > keep) continue;
      const size = c.lo * Math.pow(1 - rnd() * (1 - Math.pow(c.lo / c.hi, a)), -1 / a);
      const pd = Math.hypot(x, z); if (inPlan(x, z, size + (c.k > 1 ? 1 : .1)) || (c.k > 1 && pd < 34 + size * 8) || (c.k > 2 && pd < 60) || (pd < 34 && rnd() < .72)) continue;
      if (Math.hypot(x + 70, z - 60) < 14 + size) continue;
      if (c.k > 1 && (clear.some(p => Math.hypot(x - p[0], z - p[1]) < p[2] + size) || (x < 0 && x > -330 && z < 0 && z > -480 && routeD(x, z) < 2.6 + size))) continue;
      const ti = c.ti[(rnd() * c.ti.length) | 0]; put(L, c, ti, x, z, size, rnd);
      if (c.k >= 4) for (let e = 0, m = 3 + rnd() * 7 * size; e < m && e < 16; e++) { const w = rnd() * 6.283, g = size * (.55 + rnd() * rnd() * 2.2), sz = size * (.05 + .22 * rnd() * rnd()); if (sz > .06) put(L, c, byName[M[(rnd() * M.length) | 0]], x + Math.cos(w) * g, z + Math.sin(w) * g, sz, rnd); }
    }
    return L;
  }
  function cliff(L, c, x0, z0, rnd) { // broken ledges where the scarp is steep and bare
    for (let k = 0; k < 3; k++) {
      const x = x0 + rnd() * c.cell, z = z0 + rnd() * c.cell; if (Math.max(Math.abs(x), Math.abs(z)) > R + 100) continue;
      const sl = T.slope(x, z), r = T.rockiness(x, z); if (sl < .44 || r < .42 || rnd() > .8 || routeD(x, z) < 17) continue;
      const size = c.lo + (c.hi - c.lo) * rnd() * rnd(); T.normal(x, z, n, 6); const yaw = Math.atan2(n.x, n.z) + (rnd() - .5) * .5;
      const qq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.12 - rnd() * .2, yaw, (rnd() - .5) * .12, 'YXZ')); put(L, c, c.ti[(rnd() * 2) | 0], x - n.x * size * .12, z - n.z * size * .12, size, rnd, { q: qq, bury: .30 + rnd() * .2, tone: .945, dust: .5 });
    }
  }

  // ---------------------------------------------------------------- per frame selection
  const last = new THREE.Vector3(1e9, 0, 0), ld = new THREE.Vector3(), dir = new THREE.Vector3(), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), box = new THREE.Box3();
  let pend = true, stats = { inst: 0, tris: 0 };
  function cellOf(c, i, j, budget) { const key = i * 65536 + j; let L = c.cells.get(key); if (!L && (budget.n > 0)) { L = make(c, i, j); budget.n -= Math.max(1, L.length / 60); c.cells.set(key, L); } return L; }
  function select() {
    const cam = G.camera, cx = uCam.value.x, cz = uCam.value.z, budget = { n: pend === true ? 1e9 : 8 }; pend = false;
    pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm); for (const p of fr.planes) p.constant += 1.2; // slack so small turns need no refill
    for (const b of lodB.values()) b.n = 0; for (const b of shB.values()) b.n = 0;
    const push = (b, d) => { if (b.n < b.cap) b.buf.array.set(d, b.n++ * 12); };
    const hS = Math.max(0, uCam.value.y - T.baseHeight(cx, cz)), sunK = Math.min(3, .6 / Math.max(.15, G.sun.dir.y));
    for (const c of CL) {
      const C = c.cell, r = c.r; if (hS > r) continue; const i0 = Math.floor((cx - r) / C), i1 = Math.floor((cx + r) / C), j0 = Math.floor((cz - r) / C), j1 = Math.floor((cz + r) / C);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = Math.max(i * C - cx, 0, cx - (i + 1) * C), dz = Math.max(j * C - cz, 0, cz - (j + 1) * C), dd = Math.hypot(dx, dz); if (dd > r) continue;
        const L = cellOf(c, i, j, budget); if (!L) { pend = pend || 1; continue; } if (!L.length) continue;
        if (!L.box) { let a = 1e9, b = -1e9, m = 0; for (const s of L) { a = Math.min(a, s.y - s.size); b = Math.max(b, s.y + s.size); m = Math.max(m, s.size); } L.box = [a, b, m]; }
        box.min.set(i * C - L.box[2], L.box[0], j * C - L.box[2]); box.max.set((i + 1) * C + L.box[2], L.box[1], (j + 1) * C + L.box[2]);
        const see = fr.intersectsBox(box), cast = dd < c.sh * RR;
        if (!see && !cast) continue;
        for (const s of L) {
          const ds = Math.hypot(s.x - cx, s.z - cz, s.y - uCam.value.y); if (ds > r) continue;
          if (see) { const k = ds / s.size, w = types[s.ti].name[0]; push(getB(s.ti, w === 's' ? (k < 26 ? 0 : k < 90 ? 1 : 2) : w === 'c' ? (k < 5 ? 0 : k < 22 ? 1 : 2) : k < 7 ? 0 : k < 26 ? 1 : 2), s.d); }
          if (cast && ds < c.sh * RR * (c.k < 3 ? 1 : 1)) push(getS(s.ti), s.d);
        }
      }
      if (c.cells.size > 1500) for (const [key] of c.cells) { const i = Math.round(key / 65536), j = key - i * 65536; if (Math.hypot(i * C - cx, j * C - cz) > r * 2.5) c.cells.delete(key); }
    }
    stats.inst = stats.tris = stats.calls = 0;
    for (const b of [...lodB.values(), ...shB.values()]) { b.m.visible = b.n > 0; b.buf.clearUpdateRanges(); if (b.n) { b.buf.addUpdateRange(0, b.n * 12); b.buf.needsUpdate = true; } if (!b.m.castShadow) { b.g.instanceCount = b.n; stats.inst += b.n; stats.tris += b.n * b.tris; stats.calls += b.n ? 1 : 0; } }
  }

  const near = (x, z, r, f) => { for (const c of CL) if (c.col) { const C = c.cell, m = r + c.hi; for (let j = Math.floor((z - m) / C); j <= Math.floor((z + m) / C); j++) for (let i = Math.floor((x - m) / C); i <= Math.floor((x + m) / C); i++) for (const s of cellOf(c, i, j, { n: 1e9 })) if (s.size > .5) f(s); } };
  const api = {
    group, stats, types, classes: CL,
    collide(pos, r = .35) { // push a vertical capsule out of rocks taller than a step
      let hit = false; near(pos.x, pos.z, r, s => { if (s.top < pos.y + .32 || s.y - s.size > pos.y + 2) return; const dx = pos.x - s.x, dz = pos.z - s.z, d = Math.hypot(dx, dz), m = r + s.size * .40; if (d < m) { const k = d > 1e-4 ? m / d : 0; pos.x = s.x + (k ? dx * k : m); pos.z = s.z + dz * k; hit = true; } }); return hit;
    },
    nearest(x, z, r) { let b = null, bd = r; near(x, z, r, s => { const d = Math.hypot(x - s.x, z - s.z); if (d < bd) { bd = d; b = s; } }); return b; },
    update() {
      const cam = G.camera; cam.updateMatrixWorld(); uCam.value.setFromMatrixPosition(cam.matrixWorld); dir.set(0, 0, -1).transformDirection(cam.matrixWorld);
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
  for (let p = 0; p < 2; p++) { const t = await G.assets.tex(`tex/ground_rocks${p}.webp`, { mips: false }); x.drawImage(t.image, 0, 0); for (let c = 0; c < 3; c++) { const s = x.getImageData(0, N * c, N, N).data, o = N * N * 4 * p + c; for (let k = 0; k < s.length; k += 4) d[o + k] = s[k]; } }
  const t = new THREE.DataArrayTexture(d, N, N, 2); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
