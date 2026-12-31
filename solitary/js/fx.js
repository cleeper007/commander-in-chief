// Dust, sand, sparks, vents, dust devils, storm sheets, meteors, landing. Owner: FX. API in docs/NOTES-fx.md
// Soft effects are drawn at reduced resolution against the scene depth (render(), called by post.js) and blended
// once over the HDR target. Crisp grains, sparks and streaks live in G.scene. All pools are fixed; nothing allocates per frame.
import * as THREE from 'three';

const GRAV = 3.71, TAU = Math.PI * 2;
const V3 = THREE.Vector3;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
let seed = 20260212; // own PRNG so shots are repeatable
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rr = (a, b) => a + (b - a) * rnd(), rs = a => (rnd() * 2 - 1) * a;

const TIER = {
  low: { sprites: 380, grains: 900, motes: 120, salt: 500, storm: 350, res: .25, steps: 4, snake: 3, shade: 0, cover: 1.2, vol: 12, hgrid: 32 },
  medium: { sprites: 700, grains: 1800, motes: 260, salt: 1200, storm: 700, res: .34, steps: 7, snake: 4, shade: 1, cover: 2.2, vol: 16, hgrid: 48 },
  high: { sprites: 1100, grains: 3200, motes: 420, salt: 2600, storm: 1300, res: .4, steps: 9, snake: 5, shade: 1, cover: 3.5, vol: 22, hgrid: 64 },
  ultra: { sprites: 1500, grains: 5000, motes: 700, salt: 4200, storm: 2200, res: .5, steps: 14, snake: 6, shade: 1, cover: 6, vol: 34, hgrid: 64 },
};
const DUST = [.60, .335, .165], SAND = [.40, .205, .098], ROCK = [.15, .115, .095], ICE = [.86, .92, .97], SMOKE = [.50, .40, .32];

/* ------------------------------------------------------------------ shared GLSL ------------------- */
const LIGHT_GLSL = /* glsl */`
uniform highp sampler2DShadow uSunShadow[1];
uniform vec3 uSunCol, uSkyCol, uGndCol;
uniform float uTime;
float fxShadow(vec3 wp) {
  if (uAtm[24].y < 0.5) return 1.0;
  vec3 rel = wp - cameraPosition; int cnt = int(uAtm[23].z);
  for (int c = 0; c < 4; c++) {
    if (c >= cnt) break;
    vec3 s = vec3(dot(rel, uAtm[10 + c * 3].xyz) + uAtm[10 + c * 3].w, dot(rel, uAtm[11 + c * 3].xyz) + uAtm[11 + c * 3].w, dot(rel, uAtm[12 + c * 3].xyz) + uAtm[12 + c * 3].w);
    vec2 m = abs(s.xy - 0.5);
    if (max(m.x, m.y) > 0.49 || s.z > 1.0) continue;
    return textureLod(uSunShadow[0], vec3(vec2(float(c & 1), float(c >> 1)) * uAtm[23].xy + s.xy * uAtm[23].xy, s.z), 0.0);
  }
  return 1.0;
}
// dust phase, normalised so side light = 1. mu = dot(view ray, toward sun): strong forward lobe, slight back lobe
float fxPhase(float mu) {
  float f = 0.51 / pow(max(1.49 - 1.4 * mu, 0.02), 1.5);
  float b = 0.84 / pow(1.16 + 0.8 * mu, 1.5);
  return min(0.62 * f + 0.38 * b, 5.0) * 1.75;
}
`;
const DEPTH_GLSL = /* glsl */`
uniform highp sampler2D uDepth; uniform vec2 uInvRes; uniform vec4 uProj; uniform float uSoft;
// view distance along -z of the opaque scene at this pixel
float sceneZ() {
  if (uSoft < 0.5) return 1e6;
  float d = texture2D(uDepth, gl_FragCoord.xy * uInvRes).r;
  if (d >= 1.0) return 1e6;
  return uProj.w / (d * 2.0 - 1.0 + uProj.z);
}
`;
const NOISE_GLSL = /* glsl */`
precision highp sampler3D; uniform sampler3D tN3;
float n3(vec3 p) { return texture(tN3, p).r; }
`;

/* ------------------------------------------------------------------ soft sprites ------------------ */
const SPR_V = /* glsl */`
attribute vec4 i0, i1, i2, i3; // pos,size | rot,frame,alpha,atlas | albedo,glow | groundY,flip,squash,-
uniform vec3 uFocus;
varying vec2 vUv; varying vec4 vF; varying vec3 vL, vSun, vAmbU, vAmbD, vGlow; varying vec4 vFog; varying float vZ, vH, vSoftD;
void main() {
  vUv = uv; vec3 c = i0.xyz; float s = i0.w;
  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 toC = normalize(cameraPosition - c);
  // face the camera position, not the plane: no swimming when the view turns
  R = normalize(cross(U, toC)); U = cross(toC, R);
  if (i3.z < 0.999) { U = normalize(mix(U, vec3(0.0, 1.0, 0.0), 0.7)); R = normalize(cross(U, toC)); }
  float cr = cos(i1.x), sr = sin(i1.x);
  vec2 q = position.xy; if (i3.y > 0.5) q.x = -q.x;
  vec2 k = vec2(q.x * cr - q.y * sr, q.x * sr + q.y * cr);
  vec3 wp = c + (R * k.x + U * k.y * i3.z) * s + toC * s * 0.15;
  // light in the (rotated, maybe mirrored) sprite frame
  vec3 L = uAtm[0].xyz; vec2 l = vec2(dot(L, R), dot(L, U)); l = vec2(l.x * cr + l.y * sr, -l.x * sr + l.y * cr); if (i3.y > 0.5) l.x = -l.x;
  vL = vec3(l, dot(L, toC));
  vec2 up = vec2(sr, cr); if (i3.y > 0.5) up.x = -up.x; vF = vec4(i1.y, i1.z, i1.w, 0.0); vAmbD = vec3(up, 0.0);
  float sh = mix(fxShadow(wp + L * 0.25), fxShadow(c + L * (0.25 + s * 0.4)), 0.5); sh = mix(0.22, 1.0, sh);
  vSun = i2.rgb * uSunCol * (0.31831 * sh) * fxPhase(-dot(toC, L));
  vAmbU = i2.rgb; vGlow = i2.w * vec3(1.0);
  vFog = fogTerm(c);
  vec4 mv = viewMatrix * vec4(wp, 1.0); vZ = -mv.z; vH = wp.y - i3.x; vSoftD = s;
  gl_Position = projectionMatrix * mv;
  if (i1.z <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const SPR_F = /* glsl */`
uniform sampler2D tPP, tPN, tBP, tBN;
varying vec2 vUv; varying vec4 vF; varying vec3 vL, vSun, vAmbU, vAmbD, vGlow; varying vec4 vFog; varying float vZ, vH, vSoftD;
vec2 cell(float f) { return (vec2(mod(f, 8.0), 7.0 - floor(f / 8.0)) + clamp(vUv, 0.01, 0.99)) * 0.125; }
void main() {
  float f0 = clamp(floor(vF.x), 0.0, 63.0), f1 = min(f0 + 1.0, 63.0), k = fract(vF.x);
  vec2 a = cell(f0), b = cell(f1); vec4 P, N;
  if (vF.z < 0.5) { P = mix(texture2D(tPP, a), texture2D(tPP, b), k); if (P.a < 0.004) discard; N = mix(texture2D(tPN, a), texture2D(tPN, b), k); }
  else { P = mix(texture2D(tBP, a), texture2D(tBP, b), k); if (P.a < 0.004) discard; N = mix(texture2D(tBN, a), texture2D(tBN, b), k); }
  float soft = clamp((sceneZ() - vZ) / (vSoftD * 0.28 + 0.03), 0.0, 1.0);
  float gnd = smoothstep(-0.02, vSoftD * 0.16 + 0.02, vH);
  float near = smoothstep(0.25, 0.9 + vSoftD * 0.3, vZ);
  float al = P.a * vF.y * soft * gnd * near;
  if (al < 0.002) discard;
  vec3 w = vL * vL;
  float lit = dot(w, vec3(vL.x > 0.0 ? P.r : N.r, vL.y > 0.0 ? P.g : N.g, vL.z > 0.0 ? P.b : N.b));
  vec2 u = vAmbD.xy; float top = u.x * u.x * (u.x > 0.0 ? P.r : N.r) + u.y * u.y * (u.y > 0.0 ? P.g : N.g);
  float all_ = (P.r + P.g + P.b + N.r + N.g + N.b) / 6.0;
  vec3 col = vSun * lit * 1.12 + vAmbU * (uSkyCol * (0.55 * top + 0.5 * all_) + uGndCol * 0.35 * all_);
  // hot cores: blackbody-ish ramp, brighter where the cloud is dense
  if (vGlow.x > 0.0) { float g = vGlow.x * P.a * P.a * P.a * (0.1 + 0.9 * N.b * N.b); col += vec3(1.0, 0.30 + 0.45 * min(1.0, g * 0.05), 0.06 + 0.35 * min(1.0, g * 0.03)) * g; }
  gl_FragColor = vec4((col * vFog.a + vFog.rgb) * al, al);
}`;

function createSprites(N, U) {
  const quad = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.attributes.position = quad.attributes.position; g.attributes.uv = quad.attributes.uv;
  const buf = new Float32Array(N * 16), ib = new THREE.InstancedInterleavedBuffer(buf, 16, 1); ib.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < 4; i++) g.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(ib, 4, i * 4));
  g.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({ name: 'fxSprites', vertexShader: U.fog + LIGHT_GLSL + SPR_V, fragmentShader: U.fog + LIGHT_GLSL + DEPTH_GLSL + SPR_F, uniforms: U.uni, ...PREMUL });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 50; mesh.name = 'fxSprites'; mesh.matrixAutoUpdate = false;
  // 22 floats per particle: p3 v3 age life s0 s1 rot rotv f0 f1 alpha drag settle wind atlas squash glow gy
  const S = 26, d = new Float32Array(N * S), idx = new Uint16Array(N), key = new Float32Array(N), free = new Uint16Array(N); let nf = N, n = 0, tick = 0, thin = 1;
  for (let i = 0; i < N; i++) free[i] = N - 1 - i;
  const o = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, s0: .2, s1: 1, rot: null, rv: 0, f0: 4, f1: 62, a: .3, drag: 1.5, settle: 0, wind: .3, atlas: 0, squash: 1, glow: 0, col: DUST, delay: 0, gy: -1e5, seedf: 0, fin: .06, pw: 1.4 };
  const D = { ...o };
  return {
    mesh, get count() { return n; }, capacity: N, cap: N, cover: 4, load: 0,
    /** fill the returned scratch object, then call emit() */
    spec() { return Object.assign(o, D); },
    emit() {
      let i;
      if (nf > 0 && n < this.cap) i = free[--nf]; else { let best = 0, bi = idx[0]; for (let k = 0; k < n; k += 3) { const q = idx[k] * S, r = d[q + 6] / d[q + 7]; if (r > best) { best = r; bi = idx[k]; } } i = bi; }
      const fresh = !(d[i * S + 7] > 0); if (fresh) idx[n++] = i;
      const q = i * S;
      d[q] = o.x; d[q + 1] = o.y; d[q + 2] = o.z; d[q + 3] = o.vx; d[q + 4] = o.vy; d[q + 5] = o.vz; d[q + 6] = -o.delay; d[q + 7] = o.life; d[q + 8] = o.s0; d[q + 9] = o.s1;
      d[q + 10] = o.rot ?? rnd() * TAU; d[q + 11] = o.rv; d[q + 12] = o.f0; d[q + 13] = o.f1; d[q + 14] = o.a; d[q + 15] = o.drag; d[q + 16] = o.settle; d[q + 17] = o.wind;
      d[q + 18] = o.atlas + (rnd() < .5 ? 10 : 0); d[q + 19] = o.squash; d[q + 20] = o.glow; d[q + 21] = o.gy; d[q + 22] = o.col[0]; d[q + 23] = o.col[1]; d[q + 24] = o.col[2]; d[q + 25] = o.pw;
    },
    clear() { for (let k = 0; k < n; k++) { d[idx[k] * S + 7] = 0; free[nf++] = idx[k]; } n = 0; },
    update(dt, G, cam) {
      const w = G.env.wind, T = G.terrain; tick++;
      for (let k = 0; k < n; k++) {
        const i = idx[k], q = i * S; let age = d[q + 6] += dt;
        if (age >= d[q + 7]) { d[q + 7] = 0; free[nf++] = i; idx[k--] = idx[--n]; continue; }
        if (age < 0) continue;
        const gy0 = d[q + 21], h = d[q + 1] - gy0, bl = d[q + 17] * clamp(.25 + h * .45), dr = 1 - Math.exp(-d[q + 15] * dt), dw = 1 - Math.exp(-Math.max(d[q + 15], .6) * dt * .8);
        d[q + 3] += -d[q + 3] * dr + w.x * bl * dw; d[q + 5] += -d[q + 5] * dr + w.z * bl * dw; d[q + 4] += -d[q + 4] * dr - d[q + 16] * dt;
        d[q] += d[q + 3] * dt; d[q + 1] += d[q + 4] * dt; d[q + 2] += d[q + 5] * dt; d[q + 10] += d[q + 11] * dt;
        if (T && ((k + tick) & 15) === 0 && gy0 > -1e4 && d[q + 1] - gy0 < 60) d[q + 21] = T.height(d[q], d[q + 2]);
        const fl = d[q + 21] + .04; if (d[q + 1] < fl) { d[q + 1] = fl; if (d[q + 4] < 0) d[q + 4] = 0; }
      }
      for (let k = 0; k < n; k++) { const q = idx[k] * S, x = d[q] - cam.x, y = d[q + 1] - cam.y, z = d[q + 2] - cam.z; key[idx[k]] = x * x + y * y + z * z; }
      for (let k = 1; k < n; k++) { const i = idx[k], v = key[i]; let j = k - 1; while (j >= 0 && key[idx[j]] < v) { idx[j + 1] = idx[j]; j--; } idx[j + 1] = i; }
      // overdraw budget, in full screens: over it, whole sprites fade away and the rest thicken a little
      const ce = G.camera.matrixWorld.elements, pe = G.camera.projectionMatrix.elements, pk = pe[0] * pe[5] * .25; let m = 0, sum = 0;
      thin += (clamp(this.cover / Math.max(this.load, 1e-3)) - thin) * (1 - Math.exp(-dt * 6)); const comp = Math.min(1.5, 1 / Math.max(thin, .5));
      for (let k = 0; k < n; k++) {
        const q = idx[k] * S, age = d[q + 6]; if (age < 0) continue;
        const t = age / d[q + 7], grow = 1 - Math.pow(1 - t, 2.2), at = d[q + 18], sz = lerp(d[q + 8], d[q + 9], grow), z = (cam.x - d[q]) * ce[8] + (cam.y - d[q + 1]) * ce[9] + (cam.z - d[q + 2]) * ce[10];
        if (z < -sz) continue; const zz = Math.max(z, sz * .5, .3), cv = Math.min(1, sz * sz * pk / (zz * zz)); sum += cv;
        const kp = thin > .98 || cv < .004 ? 1 : clamp((thin - (idx[k] * .618034 % 1)) * 8 + .5); if (kp <= 0) continue; const e = m++ * 16;
        buf[e] = d[q]; buf[e + 1] = d[q + 1]; buf[e + 2] = d[q + 2]; buf[e + 3] = sz;
        buf[e + 4] = d[q + 10]; buf[e + 5] = lerp(d[q + 12], d[q + 13], 1 - Math.pow(1 - t, 1.6)); buf[e + 6] = kp * (thin > .98 ? 1 : comp) * d[q + 14] * clamp(age / Math.min(.12, d[q + 7] * .1)) * Math.pow(1 - t, d[q + 25]); buf[e + 7] = at % 10;
        buf[e + 8] = d[q + 22]; buf[e + 9] = d[q + 23]; buf[e + 10] = d[q + 24]; buf[e + 11] = d[q + 20] * Math.exp(-age * 2.1);
        buf[e + 12] = d[q + 21]; buf[e + 13] = at >= 10 ? 1 : 0; buf[e + 14] = d[q + 19];
      }
      this.load = sum; g.instanceCount = m; mesh.visible = m > 0;
      if (m) { ib.clearUpdateRanges(); ib.addUpdateRange(0, m * 16); ib.needsUpdate = true; }
    },
  };
}
const airDef = t => ({ STEPS: t.steps, SNAKE: t.snake, SNAKE_K: (6 / t.snake).toFixed(3), SHADE: t.shade });
const PREMUL = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
// drawn straight into the scene target, whose alpha channel means something to post.js: leave alpha alone
const INSCENE = { ...PREMUL, depthTest: true, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

/* ------------------------------------------------------------------ ballistic grains and sparks --- */
const GRAIN_V = /* glsl */`
attribute vec4 g0, g1, g2, g3; // p,t0 | v,size | groundY,life,kind,seed | albedo,-
uniform vec3 uWind; uniform vec2 uPx; // (pixels per radian, dt exposure)
varying vec4 vC; varying vec2 vQ; varying float vK, vSeed;
void at(float t, float th, float gy, out vec3 p, out vec3 v) {
  float g = ${GRAV.toFixed(2)};
  vec3 dr = uWind * (g2.z < 0.5 ? 0.12 : 0.02);
  if (t < th) { p = g0.xyz + g1.xyz * t + dr * t * t * 0.5; p.y -= 0.5 * g * t * t; v = g1.xyz + dr * t; v.y -= g * t; return; }
  vec3 h = g0.xyz + g1.xyz * th + dr * th * th * 0.5; h.y = gy;
  float vy = -(g1.y - g * th) * (g2.z < 0.5 ? 0.12 : 0.34), t2 = t - th, tb = 2.0 * vy / g; vec3 vh = (g1.xyz + dr * th) * 0.38; vh.y = 0.0;
  float tt = min(t2, tb); p = h + vh * tt; p.y = gy + max(vy * tt - 0.5 * g * tt * tt, 0.0); v = t2 < tb ? vh + vec3(0.0, vy - g * tt, 0.0) : vec3(0.0);
}
void main() {
  float t = uTime - g0.w, life = g2.y;
  if (t < 0.0 || t > life || life <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float g = ${GRAV.toFixed(2)}, disc = g1.y * g1.y + 2.0 * g * max(g0.y - g2.x, 0.0), th = (g1.y + sqrt(disc)) / g;
  vec3 p, v; at(t, th, g2.x, p, v);
  vec3 vp = (viewMatrix * vec4(p, 1.0)).xyz, vv = mat3(viewMatrix) * v;
  float z = max(-vp.z, 0.05), px = z / uPx.x; // metres per pixel here
  float s = g1.w, k = 1.0; float mn = px * 1.15; if (s < mn) { k = s / mn; s = mn; k = max(k, 0.25); }
  float spark = step(1.5, g2.z);
  vec2 dir = vv.xy; float sp = length(dir), str = sp * uPx.y * (1.0 + spark * 0.9);
  dir = sp > 1e-3 ? dir / sp : vec2(cos(g2.w * 6.28), sin(g2.w * 6.28));
  vec2 nrm = vec2(-dir.y, dir.x);
  vp.xy += (dir * position.x * (s + str) + nrm * position.y * s);
  vQ = vec2(position.x * (s + str) / s, position.y) ; vK = (s + str) / s; vSeed = g2.w;
  float fade = smoothstep(life, life * 0.72, t);
  float mixA = k * s / (s + str * 0.6);
  if (spark > 0.5) {
    float heat = 1.0 - t / life; vec3 hot = vec3(1.0, 0.18 + 0.62 * heat * heat, 0.03 + 0.55 * pow(heat, 5.0));
    vC = vec4(hot * (30.0 * heat * heat + 0.6) * k, 0.0);
  } else {
    vec3 L = uAtm[0].xyz, V = normalize(cameraPosition - p);
    float sh = fxShadow(p + vec3(0.0, 0.03, 0.0)); float ph = 0.55 + 0.45 * dot(L, V);
    vec3 col = g3.rgb * (uSunCol * 0.31831 * sh * (0.35 + 0.75 * ph) + uSkyCol * 0.8 + uGndCol * 0.3);
    if (g2.z > 0.5) { float gl = pow(fract(g2.w * 57.0 + t * (0.6 + g2.w)), 14.0); col += uSunCol * sh * gl * 1.4 * step(0.5, g3.b); }
    vec4 f = fogTerm(p); vC = vec4(col * f.a + f.rgb, 1.0) * fade * clamp(mixA * 1.5, 0.0, 1.0);
  }
  gl_Position = projectionMatrix * vec4(vp, 1.0);
}`;
const GRAIN_F = /* glsl */`
varying vec4 vC; varying vec2 vQ; varying float vK, vSeed;
void main() {
  vec2 q = vQ; q.x = max(abs(q.x) - (vK - 1.0) * 0.5, 0.0); float r = length(q) * 2.0;
  float a = atan(q.y, q.x + 1e-4); r *= 1.0 + 0.16 * sin(a * 3.0 + vSeed * 20.0) + 0.1 * sin(a * 5.0 + vSeed * 40.0);
  float m = 1.0 - smoothstep(0.55, 1.0, r); if (m <= 0.003) discard;
  gl_FragColor = vC * m;
}`;
function createGrains(N, U) {
  const quad = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.attributes.position = quad.attributes.position;
  const buf = new Float32Array(N * 16), ib = new THREE.InstancedInterleavedBuffer(buf, 16, 1); ib.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < 4; i++) g.setAttribute('g' + i, new THREE.InterleavedBufferAttribute(ib, 4, i * 4));
  g.instanceCount = N;
  const mat = new THREE.ShaderMaterial({ name: 'fxGrains', vertexShader: U.fog + LIGHT_GLSL + GRAIN_V, fragmentShader: GRAIN_F, uniforms: U.uni, ...INSCENE });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 60; mesh.name = 'fxGrains'; mesh.matrixAutoUpdate = false;
  let head = 0, lo = N, hi = -1, until = 0;
  return {
    mesh,
    emit(t0, x, y, z, vx, vy, vz, size, gy, life, kind, col, shade = 1) { // kind 0 sand, 1 chunk/ice, 2 spark
      const e = head * 16; buf[e] = x; buf[e + 1] = Math.max(y, gy + .003); buf[e + 2] = z; buf[e + 3] = t0; buf[e + 4] = vx; buf[e + 5] = vy; buf[e + 6] = vz; buf[e + 7] = size; buf[e + 8] = gy; buf[e + 9] = life; buf[e + 10] = kind; buf[e + 11] = rnd();
      buf[e + 12] = col[0] * shade; buf[e + 13] = col[1] * shade; buf[e + 14] = col[2] * shade;
      lo = Math.min(lo, head); hi = Math.max(hi, head); head = (head + 1) % N; until = Math.max(until, t0 + life);
    },
    flush(t) { mesh.visible = until > t; if (hi >= 0) { ib.clearUpdateRanges(); ib.addUpdateRange(lo * 16, (hi - lo + 1) * 16); ib.needsUpdate = true; lo = N; hi = -1; } },
    clear() { for (let i = 0; i < N; i++) buf[i * 16 + 9] = 0; lo = 0; hi = N - 1; until = 0; },
  };
}

/* ------------------------------------------------------------------ ambient wrapped particles ------ */
// one shader: MODE 0 motes, 1 saltating sand, 2 storm streaks
const AMB_V = /* glsl */`
attribute vec4 g0; // seeds
uniform vec3 uWind, uDrift; uniform vec2 uPx; uniform float uAmt; uniform vec4 uHB; uniform highp sampler2D tH; uniform float uNight;
varying vec4 vC; varying vec2 vQ; varying float vK, vB;
float gh(vec2 xz) { return texture2D(tH, (xz - uHB.xy) / uHB.z).r; }
void main() {
  vec3 p, v = uWind; float a = 1.0, s; float B;
  #if MODE == 0
    B = 10.0; vec3 q = fract(g0.xyz + (uDrift * (0.25 + 0.3 * g0.w) - cameraPosition) / B); p = cameraPosition + (q - 0.5) * B;
    p += 0.12 * vec3(sin(uTime * 0.7 + g0.w * 40.0), sin(uTime * 0.53 + g0.x * 50.0), cos(uTime * 0.61 + g0.y * 30.0));
    v = uWind * 0.3; s = 0.0022 + 0.003 * g0.w * g0.w; vec3 e = abs(q - 0.5) * 2.0; a = (1.0 - smoothstep(0.6, 1.0, max(e.x, max(e.y, e.z))));
  #elif MODE == 1
    B = 30.0; float sp = 0.55 + 0.6 * g0.w; vec2 q = fract(g0.xy + (uDrift.xz * sp - cameraPosition.xz) / B); p.xz = cameraPosition.xz + (q - 0.5) * B;
    float ph = fract(uTime * (0.9 + 0.7 * g0.z) + g0.x * 17.0), hop = (0.03 + 0.30 * g0.z * g0.z * g0.z) * clamp(length(uWind) / 14.0, 0.3, 1.6);
    p.y = gh(p.xz) + 0.006 + hop * 4.0 * ph * (1.0 - ph); v = uWind * sp; v.y = hop * 4.0 * (1.0 - 2.0 * ph) * 1.2;
    s = 0.0028 + 0.0025 * g0.w; vec2 e = abs(q - 0.5) * 2.0; a = (1.0 - smoothstep(0.55, 1.0, max(e.x, e.y))) * 0.8;
    a *= step(g0.w * 0.98, uAmt);
  #else
    B = 16.0; float sp = 0.85 + 0.5 * g0.w; vec3 q = fract(g0.xyz + (uDrift * sp - cameraPosition) / B); p = cameraPosition + (q - 0.5) * B;
    p.y += 0.25 * sin(uTime * 3.0 + g0.w * 60.0 + p.x); v = uWind * sp; v.y = 0.75 * cos(uTime * 3.0 + g0.w * 60.0 + p.x);
    s = 0.0022 + 0.0045 * g0.w * g0.w * g0.w; vec3 e = abs(q - 0.5) * 2.0; a = (1.0 - smoothstep(0.5, 1.0, max(e.x, max(e.y, e.z)))); a *= step(g0.y, uAmt) * 0.9;
  #endif
  vec3 vp = (viewMatrix * vec4(p, 1.0)).xyz, vv = mat3(viewMatrix) * v; float z = -vp.z;
  a *= smoothstep(0.35, 1.1, z); if (a <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float px = z / uPx.x, coc = px * uPx.x * 0.0011 * abs(1.0 - z / 4.0) / z * 1.6; // small-aperture defocus for grains by the lens
  float s0 = s; s = max(s + coc, px * 1.1); a *= clamp(s0 * s0 / (s * s) * 2.5, 0.0, 1.0); vB = clamp(coc / s, 0.0, 1.0);
  vec2 dir = vv.xy; float spd = length(dir), str = spd * uPx.y; dir = spd > 1e-3 ? dir / spd : vec2(1.0, 0.0);
  vp.xy += dir * position.x * (s + str) + vec2(-dir.y, dir.x) * position.y * s; a *= clamp(s * 1.8 / (s + str), 0.12, 1.0);
  vQ = vec2(position.x * (s + str) / s, position.y); vK = (s + str) / s;
  vec3 L = uAtm[0].xyz, D = normalize(p - cameraPosition); float sh = fxShadow(p);
  float ph2 = fxPhase(dot(D, L));
  vec3 alb = vec3(${DUST.map(x => x.toFixed(3))});
  #if MODE == 0
    vec3 col = alb * 1.2 * (uSunCol * 0.31831 * sh * (0.25 + ph2 * ph2 * 0.35) + uSkyCol * 0.5); a *= uAmt;
  #else
    vec3 col = alb * (uSunCol * 0.31831 * sh * (0.5 + 0.5 * ph2) + uSkyCol * 1.0 + uGndCol * 0.2);
  #endif
  vec4 f = fogTerm(p); vC = vec4(col * f.a + f.rgb, 1.0) * a;
  gl_Position = projectionMatrix * vec4(vp, 1.0);
}`;
const AMB_F = /* glsl */`
varying vec4 vC; varying vec2 vQ; varying float vK, vB;
void main() { vec2 q = vQ; q.x = max(abs(q.x) - (vK - 1.0) * 0.5, 0.0); float r = length(q) * 2.0; float m = 1.0 - smoothstep(mix(0.1, 0.75, vB), 1.0, r); if (m <= 0.004) discard; gl_FragColor = vC * m; }`;
function createAmbient(mode, N, U) {
  const quad = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.attributes.position = quad.attributes.position;
  const s = new Float32Array(N * 4); for (let i = 0; i < s.length; i++) s[i] = rnd(); g.setAttribute('g0', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = N;
  const mat = new THREE.ShaderMaterial({ name: 'fxAmbient' + mode, defines: { MODE: mode }, vertexShader: U.fog + LIGHT_GLSL + AMB_V, fragmentShader: AMB_F, uniforms: { ...U.uni, uAmt: { value: 0 } }, ...INSCENE });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 61 + mode; mesh.matrixAutoUpdate = false; mesh.name = mat.name; mesh.visible = false;
  return { mesh, set(a) { mat.uniforms.uAmt.value = a; mesh.visible = a > .015; }, limit(k) { g.instanceCount = Math.min(k, N); } };
}

/* ------------------------------------------------------------------ streaks (meteors, fragments) --- */
const STREAK_V = /* glsl */`
attribute vec4 g0, g1, g2; // head,width | tail,intensity | colour,seed
varying vec2 vQ; varying vec4 vC;
void main() {
  vec4 a = viewMatrix * vec4(g0.xyz, 1.0), b = viewMatrix * vec4(g1.xyz, 1.0); if (g1.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float t = position.x + 0.5; vec4 p = mix(b, a, t);
  vec3 ax = normalize(a.xyz - b.xyz + vec3(1e-5)), sd = normalize(cross(ax, -normalize(p.xyz)));
  p.xyz += sd * position.y * g0.w * 2.0 + ax * (t > 0.5 ? g0.w : 0.0);
  vQ = vec2(t, position.y * 2.0); vC = vec4(g2.rgb * g1.w, g2.w); gl_Position = projectionMatrix * p;
}`;
const STREAK_F = /* glsl */`
varying vec2 vQ; varying vec4 vC;
void main() {
  float t = vQ.x, y = abs(vQ.y), w = mix(0.12, 0.55, t); float core = exp(-y * y / (w * w * 0.10)), halo = exp(-y * y / (w * w)) * 0.12;
  float tail = t * t * t * 0.75 + 0.25 * pow(t, 14.0) * 3.0; tail *= smoothstep(1.0, 0.985, t) * smoothstep(0.0, 0.2, t);
  float n = 0.75 + 0.25 * sin(t * 90.0 + vC.w * 40.0) * sin(t * 37.0 + vC.w * 9.0);
  gl_FragColor = vec4(vC.rgb * (core + halo) * tail * n * (1.0 - smoothstep(0.8, 1.0, y)), 0.0);
}`;
function createStreaks(N) {
  const quad = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.attributes.position = quad.attributes.position;
  const buf = new Float32Array(N * 12), ib = new THREE.InstancedInterleavedBuffer(buf, 12, 1); ib.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < 3; i++) g.setAttribute('g' + i, new THREE.InterleavedBufferAttribute(ib, 4, i * 4)); g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'fxStreaks', vertexShader: STREAK_V, fragmentShader: STREAK_F, side: THREE.DoubleSide, ...INSCENE })); mesh.frustumCulled = false; mesh.renderOrder = 58; mesh.matrixAutoUpdate = false; mesh.name = 'fxStreaks';
  let n = 0;
  return { mesh, begin() { n = 0; }, add(h, t, w, i, r, gr, b, s = 0) { if (n >= N) return; const e = n++ * 12; buf[e] = h.x; buf[e + 1] = h.y; buf[e + 2] = h.z; buf[e + 3] = w; buf[e + 4] = t.x; buf[e + 5] = t.y; buf[e + 6] = t.z; buf[e + 7] = i; buf[e + 8] = r; buf[e + 9] = gr; buf[e + 10] = b; buf[e + 11] = s; }, end() { g.instanceCount = n; mesh.visible = n > 0; if (n) ib.needsUpdate = true; } };
}

/* ------------------------------------------------------------------ smoke trails on curves -------- */
const TRAIL_V = /* glsl */`
attribute vec4 g0, g1, g2, g3; // from,t0 | control,flight time | to,seed | width start, width end, life, strength
uniform vec3 uWind; varying vec2 vQ; varying vec4 vP; varying float vZ; varying vec3 vSun; varying vec4 vFog;
vec3 bz(float s) { return g0.xyz * (1.0 - s) * (1.0 - s) + g1.xyz * 2.0 * s * (1.0 - s) + g2.xyz * s * s; }
vec3 tr(float u, float now, out float age) { age = max((now - u) * g1.w, 0.0); float a = age; vec3 p = bz(u * (1.35 - 0.35 * u)); float wig = 1.0 - exp(-a * 0.5), k = mix(g3.x, g3.y, u); p += uWind * a * 0.7 + k * wig * 2.0 * vec3(sin(u * 31.0 + g2.w * 40.0), 0.6 * sin(u * 23.0 + g2.w * 70.0), cos(u * 27.0 + g2.w * 20.0)); return p; }
void main() {
  float now = (uTime - g0.w) / g1.w, u = (position.x + 0.5) * clamp(now, 0.0, 1.0), age, a2; float dead = (uTime - g0.w - g1.w) / g3.z;
  if (now <= 0.0 || dead >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 p = tr(u, now, age), q = tr(u + 0.004, now, a2), ax = normalize(q - p + 1e-5), V = normalize(cameraPosition - p), sd = normalize(cross(ax, V));
  float w = mix(g3.x, g3.y, u) * (0.35 + 1.5 * (1.0 - exp(-age * 0.8)) + age * 0.16); p += sd * position.y * 2.0 * w;
  float dw = g3.y - g3.x; vQ = vec2(distance(g0.xyz, g2.xyz) * (abs(dw) < 0.01 ? u / g3.x : log(mix(g3.x, g3.y, u) / g3.x) / dw) / 9.0, position.y * 2.0);
  vP = vec4(g3.w * exp(-age * 0.10) * pow(1.0 - dead, 1.3) * smoothstep(0.0, 0.05, now - u + 0.02), g2.w, age, dot(sd, uAtm[0].xyz)); 
  vSun = uSunCol * 0.31831 * fxPhase(dot(-V, uAtm[0].xyz)); vFog = fogTerm(p); vec4 mv = viewMatrix * vec4(p, 1.0); vZ = -mv.z; gl_Position = projectionMatrix * mv;
}`;
const TRAIL_F = NOISE_GLSL + /* glsl */`
varying vec2 vQ; varying vec4 vP; varying float vZ; varying vec3 vSun; varying vec4 vFog;
void main() {
  float n = n3(vec3(vQ.x * 0.35, vQ.y * 0.16, vP.y * 7.0 + vP.z * 0.02)) * 0.6 + n3(vec3(vQ.x * 0.95, vQ.y * 0.45, vP.y * 3.0 - vP.z * 0.03)) * 0.4;
  float y = vQ.y, d = 1.0 - y * y - (1.0 - n) * 1.15 * clamp(0.45 + vP.z * 0.35, 0.0, 1.25); if (d <= 0.0) discard;
  float al = (1.0 - exp(-d * 3.2)) * vP.x * smoothstep(0.0, 0.05, d) * clamp((sceneZ() - vZ) / 4.0, 0.0, 1.0); if (al < 0.003) discard;
  float lit = clamp(0.62 + 0.5 * y * vP.w + 0.35 * (n - 0.5), 0.1, 1.2); vec3 alb = vec3(0.50, 0.40, 0.32);
  vec3 col = alb * (vSun * lit + uSkyCol * 0.85) + vec3(1.0, 0.42, 0.12) * 7.0 * exp(-vP.z * 7.0) * d;
  gl_FragColor = vec4((col * vFog.a + vFog.rgb) * al, al);
}`;
function createTrails(N, U) {
  const strip = new THREE.PlaneGeometry(1, 1, 48, 1), g = new THREE.InstancedBufferGeometry(); g.index = strip.index; g.attributes.position = strip.attributes.position;
  const buf = new Float32Array(N * 16), ib = new THREE.InstancedInterleavedBuffer(buf, 16, 1); for (let i = 0; i < 4; i++) g.setAttribute('g' + i, new THREE.InterleavedBufferAttribute(ib, 4, i * 4)); g.instanceCount = N;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'fxTrails', vertexShader: U.fog + LIGHT_GLSL + TRAIL_V, fragmentShader: U.fog + LIGHT_GLSL + DEPTH_GLSL + TRAIL_F, uniforms: U.uni, side: THREE.DoubleSide, ...PREMUL })); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 8;
  let head = 0, until = 0;
  return { mesh, add(a, c, b, t0, fl, w0, w1, life, k) { const e = head * 16; head = (head + 1) % N; buf[e] = a.x; buf[e + 1] = a.y; buf[e + 2] = a.z; buf[e + 3] = t0; buf[e + 4] = c.x; buf[e + 5] = c.y; buf[e + 6] = c.z; buf[e + 7] = fl; buf[e + 8] = b.x; buf[e + 9] = b.y; buf[e + 10] = b.z; buf[e + 11] = rnd(); buf[e + 12] = w0; buf[e + 13] = w1; buf[e + 14] = life; buf[e + 15] = k; ib.needsUpdate = true; until = Math.max(until, t0 + fl + life); }, tick(t) { mesh.visible = t < until; } };
}

/* ------------------------------------------------------------------ raymarched volumes ------------- */
const VOL_V = /* glsl */`varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const VOL_F = NOISE_GLSL + /* glsl */`
uniform vec4 uA;  // base xyz, height
uniform vec4 uB;  // radius, strength, age, seed
uniform vec4 uC2; // lean xz, extra
uniform mat4 uVP; varying vec3 vW;
float hash(vec2 p) { ivec2 q = ivec2(p) & 3; int a = q.x ^ q.y; return float(((a & 1) << 3) | ((q.y & 1) << 2) | (a & 2) | ((q.y & 2) >> 1)) / 16.0 + 0.03; } // 4x4 ordered, removed by the 4x4 tent in the composite
#if KIND == 0 // dust devil
float dens(vec3 q, bool fine) {
  float R = uB.x, H = uA.w, y = q.y / H; if (y > 1.0) return 0.0; y = max(y, 0.0);
  vec2 ax = uC2.xy * y * y * H + R * vec2(sin(y * 6.0 + uTime * 0.55 + uB.w), cos(y * 4.6 + uTime * 0.41)) * 0.9 * y;
  vec2 p = q.xz - ax; float r = length(p); float rho = R * (0.26 + 0.12 * exp(-y * 30.0) + 0.95 * pow(y, 0.62));
  float reach = max(rho * 1.9, R * 3.2 * exp(-q.y / (R * 0.5))); if (r > reach) return 0.0;
  float an = uTime * 1.9 - y * 9.0 + uB.w, c = cos(an), s = sin(an); vec2 pr = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  float sc = 0.30 / R; vec3 c1 = vec3(pr.x, q.y * 0.42, pr.y) * sc * 0.55 + vec3(uB.w, -uTime * 0.13, 0.0);
  float n = n3(c1); if (fine) n = n * 0.52 + n3(c1 * 2.7 + vec3(0.3, -uTime * 0.12, 0.1)) * 0.30 + n3(c1 * vec3(6.5, 4.0, 6.5) + vec3(0.7, -uTime * 0.25, 0.4)) * 0.18;
  float w = (r - rho * 0.80) / (rho * 0.42), wall = exp(-w * w) + 0.42 * (1.0 - smoothstep(0.0, rho, r));
  float col = wall * smoothstep(0.30, 0.66, n + 0.06 * (1.0 - y)) * (1.0 - smoothstep(0.30, 1.0, y + (n - 0.5) * 0.5)) * mix(1.5, 0.35, pow(y, 0.5)) * R / rho * 0.5;
  float sk = exp(-q.y / (R * (0.12 + 0.5 * n * n))) * smoothstep(R * 2.9, R * 0.5, r + (n - 0.5) * R * 2.8) * smoothstep(0.30, 0.62, n + 0.06) * 1.5;
  return (col + sk) * 0.62 / R;
}
#elif KIND == 1 // landing: radial sheet and rolling rim
float dens(vec3 q, bool fine) {
  float r = length(q.xz), F = uB.x, S = uB.y; vec2 d = q.xz / max(r, 0.05);
  if (r > F * 1.25 || q.y < -1.0) return 0.0; float y = max(q.y, 0.0);
  float hs = 0.35 + r * 0.055; float str = n3(vec3(d * 1.35, r * 0.022 - uTime * 0.95) + uB.w); str = str * 0.6 + 0.4 * n3(vec3(d * 3.4, r * 0.05 - uTime * 1.7));
  float jet = exp(-y / hs) * smoothstep(0.30, 0.78, str) * smoothstep(1.2, 4.5, r) * smoothstep(F, F * 0.55, r) * uC2.z * 1.1;
  vec3 c = vec3(q.x - d.x * uTime * 2.2, y * 1.25 - uTime * 0.7, q.z - d.y * uTime * 2.2) * 0.028; float n = n3(c + uB.w); if (fine) n = n * 0.6 + 0.4 * n3(c * 2.6 + 0.37);
  float rimR = F * 0.74, rimH = uA.w * (0.30 + 0.55 * n), k = (r - rimR) / (F * 0.30);
  float rim = exp(-k * k) * smoothstep(rimH, rimH * 0.25, y) * smoothstep(0.32, 0.68, n + 0.05);
  float haze = 0.10 * exp(-y / (uA.w * 0.4)) * smoothstep(F, F * 0.3, r) * n;
  return (jet + rim * 0.30 + haze) * S;
}
#endif
void main() {
  vec3 ro = cameraPosition, rd = normalize(vW - ro);
  float zsc = -(viewMatrix * vec4(rd, 0.0)).z, tScene = sceneZ() / max(zsc, 1e-3);
  vec3 o = ro - uA.xyz; vec2 mn, mx; float RB = uC2.w;
  // bounding cylinder and slab
  float a = dot(rd.xz, rd.xz), b = dot(o.xz, rd.xz), c = dot(o.xz, o.xz) - RB * RB, disc = b * b - a * c; if (disc <= 0.0) discard; disc = sqrt(disc);
  float t0 = (-b - disc) / a, t1 = (-b + disc) / a; float ya = (-3.0 - o.y) / rd.y, yb = (uA.w - o.y) / rd.y;
  t0 = max(max(t0, min(ya, yb)), 0.3); t1 = min(min(t1, max(ya, yb)), tScene); if (t1 <= t0) discard;
  float dt = (t1 - t0) / float(STEPS), t = t0 + dt * fract(hash(gl_FragCoord.xy) + 0.618034 * mod(uFrame, 64.0)), T = 1.0; vec3 L = uAtm[0].xyz, acc = vec3(0.0);
  vec3 alb = vec3(${DUST.map(x => (x * 1.05).toFixed(3))}); float ph = fxPhase(dot(rd, L)); float ls = uB.x * 0.7;
  float near = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 q = o + rd * t; float d = dens(q, true);
    if (d > 0.0005) {
      d *= smoothstep(0.2, 3.0, t); float sg = 1.0 - exp(-d * dt);
      float tau = (dens(q + L * ls * 0.45, false) * 0.55 + dens(q + L * ls * 1.35, false) * 1.0) * ls;
      float sh = exp(-tau) * 0.75 + 0.25 * exp(-tau * 0.25);
      vec3 col = alb * (uSunCol * 0.31831 * ph * sh + uSkyCol * 0.85 + uGndCol * 0.3 * exp(-max(q.y, 0.0) * 0.1));
      acc += col * sg * T; T *= 1.0 - sg; if (T < 0.02) break;
    }
    t += dt;
  }
  float al = 1.0 - T; if (al < 0.003) discard;
  vec4 f = fogTerm(vec3(uA.x, ro.y + (t0 + t1) * 0.5 * rd.y, uA.z)); 
  gl_FragColor = vec4(acc * f.a + f.rgb * al, al);
}`;
const PLUME_F = NOISE_GLSL + /* glsl */`
uniform vec4 uA, uB, uC2; varying vec3 vW; // uA: nozzle ring centre, plume length; uB: ring radius, throttle, nozzle radius, count; uC2.x ground distance
void main() {
  vec3 ro = cameraPosition, rd = normalize(vW - ro); float zsc = -(viewMatrix * vec4(rd, 0.0)).z, tScene = sceneZ() / max(zsc, 1e-3);
  vec3 o = ro - uA.xyz; float RB = uC2.w; float a = dot(rd.xz, rd.xz), b = dot(o.xz, rd.xz), c = dot(o.xz, o.xz) - RB * RB, disc = b * b - a * c; if (disc <= 0.0) discard; disc = sqrt(disc);
  float t0 = max((-b - disc) / a, 0.1), t1 = (-b + disc) / a, ya = -o.y / rd.y, yb = (-uA.w - o.y) / rd.y; t0 = max(t0, min(ya, yb)); t1 = min(min(t1, max(ya, yb)), tScene); if (t1 <= t0) discard;
  float dt = (t1 - t0) / 26.0, t = t0 + dt * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))) + 0.618034 * mod(uFrame, 64.0)); vec3 acc = vec3(0.0); float rn = uB.z;
  for (int i = 0; i < 26; i++) {
    vec3 q = o + rd * t; float y = -q.y; 
    for (float k = 0.0; k < 4.0; k++) { if (k >= uB.w) break; float an = k * 1.5708 + 0.7854; vec2 e = uB.w < 1.5 ? vec2(0.0) : vec2(cos(an), sin(an)) * uB.x; vec2 p = q.xz - e * (1.0 + y * 0.03);
      float w = rn * (1.0 + 1.6 * (1.0 - exp(-y / rn * 0.35)) + y * 0.09), r = length(p) / w; float fl = n3(vec3(p * 0.6, y * 0.12 + uTime * 6.0 + k * 0.3));
      float dia = 0.55 + 0.45 * cos(y / rn * 1.9) * exp(-y / rn * 0.10); float core = exp(-r * r * 5.0) * dia * exp(-y / uA.w * 2.6), sheath = exp(-r * r * 1.6) * exp(-y / uA.w * 3.6) * (0.5 + fl);
      acc += (vec3(1.0, 0.80, 0.62) * core * 9.0 + vec3(0.42, 0.55, 1.0) * sheath * 0.8 + vec3(1.0, 0.42, 0.14) * sheath * 0.55 * smoothstep(0.0, 6.0, y)) * dt / rn * uB.y; }
    t += dt;
  }
  gl_FragColor = vec4(acc * smoothstep(0.0, 0.5, uB.y), 0.0);
}`;

/* ------------------------------------------------------------------ near air: sand snakes, storm sheets, ice fog, devil shade ---- */
const FS_V = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const AIR_F = NOISE_GLSL + /* glsl */`
uniform mat4 uInvProj, uCamW; uniform vec4 uAir; // streamers, storm, ice, wind speed
uniform vec3 uSOff; uniform vec4 uWDir; uniform sampler2D tStr; uniform highp sampler2D tH; uniform vec4 uHB; uniform vec4 uDev[3], uDev2[3];
varying vec2 vUv;
float hash(vec2 p) { ivec2 q = ivec2(p) & 3; int a = q.x ^ q.y; return float(((a & 1) << 3) | ((q.y & 1) << 2) | (a & 2) | ((q.y & 2) >> 1)) / 16.0 + 0.03; } // 4x4 ordered, removed by the 4x4 tent in the composite
float gh(vec2 xz, float def) { vec2 u = (xz - uHB.xy) / uHB.z; vec2 e = abs(u - 0.5); return max(e.x, e.y) > 0.485 ? def : texture2D(tH, u).r; }
void main() {
  vec4 vp = uInvProj * vec4(vUv * 2.0 - 1.0, 0.5, 1.0); vec3 vd = vp.xyz / vp.w; float sc = 1.0 / -vd.z; vd *= sc;
  float zS = sceneZ(); vec3 rd = mat3(uCamW) * vd; float len = length(rd); rd /= len; float tS = zS * len; vec3 ro = cameraPosition, P = ro + rd * tS;
  float j = fract(hash(gl_FragCoord.xy) + 0.618034 * mod(uFrame, 64.0)); vec3 L = uAtm[0].xyz; float ph = fxPhase(dot(rd, L)); vec3 alb = vec3(${DUST.map(x => x.toFixed(3))});
  vec3 acc = vec3(0.0); float T = 1.0;
  bool ground = zS < 9e5; float dark = 0.0;
  if (ground) for (int i = 0; i < 3; i++) if (uDev2[i].x > 0.0) { // soft shade under dust devils
    vec2 l2 = normalize(L.xz + 1e-5), o = uDev[i].xz - P.xz; float along = dot(o, l2), hgt = along * L.y / max(length(L.xz), 0.05), off = length(o - l2 * along) / uDev[i].w;
    if (along > -uDev[i].w && hgt < uDev2[i].y) { float w = 0.5 + 1.1 * clamp(hgt / uDev2[i].y, 0.0, 1.0); dark += uDev2[i].x * 0.42 * exp(-off * off / (w * w)) * (1.0 - smoothstep(0.4, 1.0, hgt / uDev2[i].y)); } }
  if (uAir.x > 0.01 && ground && tS < 260.0) { // sand snakes: integrate a thin layer back from the surface hit
    float g0 = gh(P.xz, P.y), hP = P.y - g0; float mu = max(-rd.y, 0.015); vec2 wd = uWDir.xy; float H = 0.05 + 0.13 * uAir.x; float tau = 0.0, prev = 0.0;
    vec2 u0 = vec2(dot(P.xz, wd), dot(P.xz, vec2(-wd.y, wd.x))); float gust = smoothstep(0.04, 0.42, textureLod(tStr, vec2(u0.x / 160.0 - uSOff.z, u0.y / 90.0), 2.0).r + uAir.x * 0.6 - 0.16);
    if (hP < 1.6 && gust > 0.01) {
      for (int k = 0; k < SNAKE; k++) {
        float hh = H * 0.28 * pow(1.75, (float(k) + 0.35 * j) * SNAKE_K) - H * 0.25; float s = min(hh / mu, 1.2 + 0.05 * tS) ; vec3 q = P - rd * s; float ds = max(s - prev, 0.0); prev = s; if (s > tS) break;
        float h = max(q.y - gh(q.xz, g0), 0.0);
        vec2 u = vec2(dot(q.xz, wd), dot(q.xz, vec2(-wd.y, wd.x)));
        float lod = clamp(log2(tS * 0.12), 0.0, 5.0);
        float n = textureLod(tStr, vec2(u.x / 17.0 - uSOff.x, u.y / 6.5 + 0.02 * sin(uTime * 0.5 + u.x * 0.15)), lod).r;
        float n2 = textureLod(tStr, vec2(u.x / 41.0 - uSOff.y + 0.31, u.y / 15.0 + 0.57), max(lod - 1.0, 0.0)).r;
        float d = (n * n * 2.2 + n2 * 0.55) * exp(-h / (H * (0.5 + n2)));
        tau += d * min(ds, 1.5);
      }
      tau *= gust * uAir.x * mix(8.0, 4.5, smoothstep(3.0, 60.0, tS)) * smoothstep(0.4, 2.5, tS) * (1.0 - 0.75 * smoothstep(50.0, 200.0, tS)) * smoothstep(1.6, 0.3, hP); float al = (1.0 - exp(-tau)) * 0.82; if (al > 0.004) {
      float sh = fxShadow(P + L * 0.1); vec4 f = fogTerm(P);
      vec3 col = alb * (uSunCol * 0.31831 * sh * (0.55 + 0.45 * ph) + uSkyCol * 0.95); acc += T * al * (col * f.a + f.rgb); T *= 1.0 - al; }
    }
  }
  if (uAir.y > 0.01) { // storm sheets: billows sweeping past, in front of whatever is there
    float far = min(tS, 110.0), t = 0.8, a2 = 0.0; vec3 acc2 = vec3(0.0); float T2 = 1.0; vec3 fogc = atmSky(vec3(rd.x, max(rd.y, 0.02), rd.z), 0.25); vec3 wdr = vec3(uWDir.x, 0.0, uWDir.y);
    float k = pow(far / 0.8 + 1.0, 1.0 / float(STEPS));
    float tp = 0.8, sh = 1.0; bool tap = true; t = 0.8 * pow(k, j);
    for (int i = 0; i < STEPS; i++) {
      if (t > far || T2 < 0.02) break; vec3 q = ro + rd * t; float dl = t - tp; tp = t; float h = max(q.y - gh(q.xz, ro.y - 1.8), 0.0);
      vec3 u = vec3(dot(q.xz, uWDir.xy), q.y, dot(q.xz, vec2(-uWDir.y, uWDir.x)));
      dl = max(dl, 0.0); float n = n3(vec3(u.x / 46.0 - uSOff.x * 0.38, u.y / 17.0 + 0.1 * sin(uTime * 0.2), u.z / 24.0)); float m = n3(vec3(u.x / 15.0 - uSOff.x * 1.18, u.y / 6.5, u.z / 7.5) + 0.4 * n); m = mix(m, 0.46, smoothstep(2.0, 7.0, dl)); n = mix(n, 0.45, smoothstep(9.0, 26.0, dl));
      float d = smoothstep(0.42, 0.86, n * 0.68 + m * 0.42) * (0.30 + 1.4 * exp(-h / 2.6)) * uAir.y * uAir.y * 0.17;
      if (d * dl < 0.0004) { t *= k; continue; }
      #if SHADE
      if (tap) sh = fxShadow(q); tap = !tap;
      #endif
      float s = 1.0 - exp(-d * dl); float lum = 0.84 + 1.1 * (n * 0.6 + m * 0.4 - 0.45) - 0.18 * exp(-h / 3.0);
      acc2 += T2 * s * (fogc * lum * 1.12 + alb * uSunCol * 0.31831 * 0.5 * ph * sh); T2 *= 1.0 - s; t *= k;
    }
    acc = acc2 + T2 * acc; T *= T2;
  }
  if (uAir.z > 0.02 && T > 0.02) { // morning ice fog hugging the ground
    float far = min(tS, 500.0), h0 = max(ro.y - gh(ro.xz, ro.y - 1.8), 0.0), h1 = ground && tS < 500.0 ? max(P.y - gh(P.xz, P.y), 0.0) : max(h0 + rd.y * far, 0.0), dh = (h1 - h0) / 1.1;
    float od = far * (abs(dh) < 0.01 ? exp(-h0 / 1.1) : (exp(-h0 / 1.1) - exp(-h1 / 1.1)) / dh), nn = 0.0; for (int i = 0; i < 3; i++) { float dn = i == 0 ? 15.0 : i == 1 ? 50.0 : 140.0; vec3 q = ro + rd * dn; nn += smoothstep(0.30, 0.75, n3(vec3(q.x - uTime * 0.25, uTime * 0.4, q.z) / 110.0)) / 3.0; } od *= nn * (1.0 - smoothstep(0.0, 0.10, rd.y)); // fixed distances: no jumps at silhouettes
    float al = 0.22 * (1.0 - exp(-od * 0.0045 * uAir.z)); vec3 col = mix(vec3(0.86, 0.93, 1.0) * (uSunCol * 0.31831 * (0.3 + min(ph, 1.5) * 0.4) + uSkyCol), atmSky(vec3(rd.x, 0.02, rd.z), 0.25), 0.6); acc = al * col + (1.0 - al) * acc; T *= 1.0 - al;
  }
  dark = min(dark, 0.6); gl_FragColor = vec4(acc, 1.0 - T * (1.0 - dark));
}`;

/* ================================================================== module ======================== */
export async function createFx(G) {
  const { scene, renderer } = G; let tier = TIER[G.quality] ?? TIER.high;
  const tx = (p, o) => G.assets.tex('tex/' + p, { mips: false, aniso: 1, ...o });
  const [pp, pn, bp, bn, str, nz] = await Promise.all([tx('fx_puff_p.webp'), tx('fx_puff_n.webp'), tx('fx_billow_p.webp'), tx('fx_billow_n.webp'), tx('fx_streamers.webp', { repeat: true, mips: true, aniso: 4 }), tx('fx_noise3d.webp', { flipY: false })]);
  for (const t of [pp, pn, bp, bn]) { t.premultiplyAlpha = false; }
  const n3d = volumeFromAtlas(nz.image);

  /* --- uniforms shared by reference by every fx material */
  const fogU = G.env.fogUniforms ?? {}, uAtm = fogU.uAtm ?? { value: fallbackAtm() }, uSunShadow = fogU.uSunShadow ?? { value: [dummyShadow()] };
  const fogGLSL = G.env.fogGLSL ?? FALLBACK_FOG;
  const hN = tier.hgrid, hData = new Float32Array(hN * hN), hTex = new THREE.DataTexture(hData, hN, hN, THREE.RedFormat, THREE.FloatType);
  hTex.minFilter = hTex.magFilter = renderer.extensions.has('OES_texture_float_linear') ? THREE.LinearFilter : THREE.NearestFilter; hTex.needsUpdate = true;
  const one = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); one.needsUpdate = true;
  const uni = {
    uAtm, uSunShadow, uTime: { value: 0 }, uFrame: { value: 0 }, uSunCol: { value: new THREE.Color() }, uSkyCol: { value: new THREE.Color() }, uGndCol: { value: new THREE.Color() },
    uWind: { value: new V3() }, uDrift: { value: new V3() }, uPx: { value: new THREE.Vector2(900, 1 / 90) }, uDepth: { value: one }, uInvRes: { value: new THREE.Vector2() }, uProj: { value: new THREE.Vector4() }, uSoft: { value: 0 },
    tPP: { value: pp }, tPN: { value: pn }, tBP: { value: bp }, tBN: { value: bn }, tN3: { value: n3d }, tStr: { value: str }, tH: { value: hTex }, uHB: { value: new THREE.Vector4(0, 0, 96, 0) }, uNight: { value: 0 }, uFocus: { value: new V3() },
  };
  const U = { uni, fog: `uniform float uFrame;\n` + fogGLSL };

  const sprites = createSprites(TIER.high.sprites, U), grains = createGrains(tier.grains, U), streaks = createStreaks(40), trails = createTrails(24, U);
  const motes = createAmbient(0, TIER.ultra.motes, U), salt = createAmbient(1, TIER.ultra.salt, U), blow = createAmbient(2, TIER.ultra.storm, U);
  scene.add(grains.mesh, motes.mesh, salt.mesh, blow.mesh, streaks.mesh);
  const light = new THREE.PointLight(0xffd9b0, 0, 14, 2); light.name = 'fxLight'; light.castShadow = false; scene.add(light); // always present so programs never recompile
  let lightI = 0, lightDecay = 8;

  /* --- soft scene */
  const soft = new THREE.Scene(); soft.matrixWorldAutoUpdate = true; soft.add(sprites.mesh, trails.mesh); sprites.mesh.renderOrder = 10;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const volMat = (kind, frag = VOL_F) => new THREE.ShaderMaterial({ name: 'fxVol' + kind, defines: { KIND: kind, STEPS: tier.vol }, vertexShader: VOL_V, fragmentShader: U.fog + LIGHT_GLSL + DEPTH_GLSL + frag, uniforms: { ...uni, uA: { value: new THREE.Vector4() }, uB: { value: new THREE.Vector4() }, uC2: { value: new THREE.Vector4() } }, side: THREE.BackSide, ...PREMUL });
  const volMesh = (kind, frag) => { const m = new THREE.Mesh(box, volMat(kind, frag)); m.visible = false; m.frustumCulled = true; soft.add(m); return m; };
  const placeVol = (m, x, y, z, rb, h, yo = 0) => { m.position.set(x, y + h / 2 + yo, z); m.scale.set(rb * 2, h + 3, rb * 2); m.material.uniforms.uC2.value.w = rb; };
  const devMeshes = [0, 1, 2].map(() => volMesh(0)), jetMesh = volMesh(1), plumeMesh = volMesh(2, PLUME_F);
  const airU = { ...uni, uInvProj: { value: new THREE.Matrix4() }, uCamW: { value: new THREE.Matrix4() }, uAir: { value: new THREE.Vector4() }, uSOff: { value: new V3() }, uWDir: { value: new THREE.Vector4(1, 0, 0, 0) }, uDev: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, uDev2: { value: [0, 1, 2].map(() => new THREE.Vector4()) } };
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const air = new THREE.Mesh(tri, new THREE.ShaderMaterial({ name: 'fxAir', defines: airDef(tier), vertexShader: FS_V, fragmentShader: U.fog + LIGHT_GLSL + DEPTH_GLSL + AIR_F, uniforms: airU, ...PREMUL })); air.frustumCulled = false; air.renderOrder = 0; soft.add(air);
  const comp = new THREE.Mesh(tri, new THREE.ShaderMaterial({ name: 'fxComposite', vertexShader: FS_V, fragmentShader: 'uniform sampler2D tFx; uniform vec3 uBlur; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tFx, vUv - uBlur.xy * uBlur.z); if (gl_FragColor.a + gl_FragColor.r + gl_FragColor.b < 0.0005) discard; }', uniforms: { tFx: { value: null }, uBlur: { value: new V3() } }, ...INSCENE, depthTest: false })); comp.frustumCulled = false;
  // the ray marchers use a 4x4 ordered dither: averaging exactly 4x4 texels removes it completely
  const box4 = new THREE.Mesh(tri, new THREE.ShaderMaterial({ name: 'fxBox4', vertexShader: FS_V, fragmentShader: 'uniform sampler2D tFx; uniform vec2 uPxl; varying vec2 vUv; void main(){ vec2 c = vUv + 0.5 * uPxl; vec4 b = vec4(0.0); for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) b += texture2D(tFx, c + (vec2(x, y) * 2.0 - 1.0) * uPxl); gl_FragColor = b * 0.25; }', uniforms: { tFx: { value: null }, uPxl: { value: new THREE.Vector2() } }, blending: THREE.NoBlending, depthTest: false, depthWrite: false })); box4.frustumCulled = false; const boxScene = new THREE.Scene(); boxScene.add(box4); let rt2 = null;
  const compScene = new THREE.Scene(); compScene.add(comp); const compCam = new THREE.Camera();
  const applyTier = () => {
    sprites.cap = Math.min(tier.sprites, sprites.capacity); sprites.cover = tier.cover; motes.limit(tier.motes); salt.limit(tier.salt); blow.limit(tier.storm);
    Object.assign(air.material.defines, airDef(tier)); air.material.needsUpdate = true; for (const m of [...devMeshes, jetMesh]) { m.material.defines.STEPS = tier.vol; m.material.needsUpdate = true; }
  }; applyTier(); G.events?.on('quality', q => { tier = TIER[q] ?? tier; applyTier(); });
  let rt = null, renderedAt = -9, fallback = false; const size = new THREE.Vector2(), prevClear = new THREE.Color();

  /* --- helpers */
  const T = () => G.terrain, gy = (x, z, y) => { const t = T(); return t ? t.height(x, z) : (y ?? 0); };
  const floorY = (p) => { // station floor or terrain
    let y = gy(p.x, p.z, p.y); for (const f of G.floors) if (f.min && p.x > f.min[0] && p.x < f.max[0] && p.z > f.min[1] && p.z < f.max[1] && f.y <= p.y + .3 && f.y > y) y = f.y; return y; };
  let time = 0; const tmp = new V3(), t1 = new V3(), t2 = new V3(), dirV = new V3(), velV = new V3(), ZERO = new V3(), UP = new V3(0, 1, 0);
  const cone = (d, spread, out) => { out.set(d.x + rs(spread), d.y + rs(spread), d.z + rs(spread)); return out.normalize(); };
  const P = sprites;
  function puff(x, y, z, vx, vy, vz, s0, s1, life, a, g) { const o = P.spec(); o.x = x; o.y = y; o.z = z; o.vx = vx; o.vy = vy; o.vz = vz; o.s0 = s0; o.s1 = s1; o.life = life; o.a = a; o.gy = g; o.rv = rs(.25); return o; }
  function flash(p, i, r, g, b, decay = 9, dist = 14) { if (i < lightI * .6) return; light.position.copy(p); light.color.setRGB(r, g, b); light.distance = dist; light.decay = dist ? 2 : 0; lightI = i; lightDecay = decay; }
  const SURF = { sand: 1, gravel: .55, bedrock: .3, pad: .4, metal: .06, hab: .03 };

  /* --- one shot bursts. p position, d direction (unit), v velocity, k scale, n optional count */
  const KINDS = {
    step(p, d, v, k, o) {
      const s = SURF[o.surface ?? (p.y > floorY(p) + .2 ? 'metal' : T()?.surface?.(p.x, p.z)) ?? 'sand'] ?? .8, g = floorY(p); if (s < .1) return;
      const n = s > .7 ? 3 : 2;
      for (let i = 0; i < n; i++) { const f = rr(.15, .7), q = puff(p.x + rs(.07), g + .05, p.z + rs(.07), d.x * f * k + rs(.28), rr(.10, .34) * k, d.z * f * k + rs(.28), rr(.16, .24) * k, rr(.55, .95) * k, rr(1.3, 2.4), .55 * s * Math.min(k, 1.4), g); q.drag = 2.2; q.settle = .10; q.wind = .28; q.f0 = rr(3, 9); P.emit(); }
      for (let i = 0; i < 3 * s; i++) { const a = rnd() * TAU, q = puff(p.x + Math.cos(a) * .1, g + .03, p.z + Math.sin(a) * .1, Math.cos(a) * rr(.4, .8), .06, Math.sin(a) * rr(.4, .8), .13 * k, rr(.4, .6) * k, rr(.8, 1.5), .42 * s, g); q.squash = .5; q.rot = rs(.3); q.drag = 3.5; q.wind = .15; P.emit(); }
      const m = (o.count ?? 20) * s * k | 0;
      for (let i = 0; i < m; i++) { const a = rnd() * TAU, sp = rr(.2, .75) * k, f = rr(.2, 1.15) * k; grains.emit(time + rr(0, .05), p.x + Math.cos(a) * .09, g + .01, p.z + Math.sin(a) * .09, Math.cos(a) * sp + d.x * f, rr(.35, 1.35) * k, Math.sin(a) * sp + d.z * f, rr(.0025, .0075), g, rr(.8, 1.7), 0, SAND, rr(.55, 1.35)); }
    },
    land(p, d, v, k, o) {
      const g = floorY(p), s = SURF[o.surface ?? T()?.surface?.(p.x, p.z) ?? 'sand'] ?? .8, n = 11;
      for (let i = 0; i < n; i++) { const a = (i + rnd()) / n * TAU, sp = rr(.8, 1.7) * k, q = puff(p.x + Math.cos(a) * .16, g + .07, p.z + Math.sin(a) * .16, Math.cos(a) * sp, rr(.08, .4) * k, Math.sin(a) * sp, .24 * k, rr(.8, 1.35) * k, rr(1.5, 2.9), .36 * s, g); q.drag = 2.4; q.settle = .08; q.wind = .3; q.squash = rr(.6, 1); if (q.squash < .99) q.rot = rs(.4); P.emit(); }
      const m = (o.count ?? 70) * s * k | 0;
      for (let i = 0; i < m; i++) { const a = rnd() * TAU, sp = rr(.4, 2.0) * k; grains.emit(time + rr(0, .06), p.x + Math.cos(a) * .14, g + .01, p.z + Math.sin(a) * .14, Math.cos(a) * sp, rr(.4, 1.9) * k, Math.sin(a) * sp, rr(.003, .011), g, rr(1.1, 2.4), rnd() < .12 ? 1 : 0, SAND, rr(.5, 1.3)); }
    },
    land_hard(p, d, v, k, o) { KINDS.land(p, d, v, k * 1.45, o); },
    dust(p, d, v, k, o) {
      const g = floorY(p), n = o.count ?? 2; for (let i = 0; i < n; i++) { const q = puff(p.x + rs(.15 * k), Math.max(p.y, g + .08), p.z + rs(.15 * k), v.x + rs(.35), v.y + rr(.1, .45), v.z + rs(.35), .32 * k, rr(1.1, 1.9) * k, rr(1.6, 3.2), .28 * Math.min(k + .3, 1.2), g); q.drag = 1.6; q.settle = .05; q.wind = .4; P.emit(); }
      const m = 5 * k | 0; for (let i = 0; i < m; i++) grains.emit(time, p.x + rs(.1), p.y + .02, p.z + rs(.1), v.x * rr(.4, 1) + rs(.5), v.y + rr(.4, 1.6), v.z * rr(.4, 1) + rs(.5), rr(.003, .009), g, rr(.8, 1.8), 0, SAND, rr(.6, 1.3));
    },
    sift(p, d, v, k, o) { // dust sheeting off a panel or a glove
      const g = floorY(p); for (let i = 0; i < 3; i++) { const q = puff(p.x + rs(.3 * k), p.y + rs(.05), p.z + rs(.3 * k), v.x + d.x * .5 + rs(.25), v.y - .1, v.z + d.z * .5 + rs(.25), .3 * k, rr(.9, 1.4) * k, rr(1.6, 2.8), .5, g); q.f0 = 12; q.settle = .35; q.drag = 1.3; q.wind = .5; P.emit(); }
      for (let i = 0; i < 44 * k; i++) grains.emit(time + rr(0, .35), p.x + rs(.35 * k), p.y + rs(.04), p.z + rs(.35 * k), v.x + d.x * rr(.1, .8) + rs(.2), rs(.15), v.z + d.z * rr(.1, .8) + rs(.2), rr(.002, .005), g, 2.4, 0, DUST, rr(.6, 1.1));
    },
    drill(p, d, v, k, o) {
      const g = floorY(p); for (let i = 0; i < 2; i++) { cone(d, .5, t1); const sp = rr(.5, 1.3) * k, q = puff(p.x, p.y + .02, p.z, t1.x * sp, t1.y * sp, t1.z * sp, .09 * k, rr(.6, 1.1) * k, rr(1.1, 2.1), .38, g); q.drag = 1.9; q.settle = .12; q.wind = .4; P.emit(); }
      const n = o.count ?? 10; for (let i = 0; i < n; i++) { cone(d, .75, t1); const sp = rr(.8, 2.6) * k; grains.emit(time + rr(0, .06), p.x, p.y + .01, p.z, t1.x * sp, Math.abs(t1.y) * sp, t1.z * sp, rr(.002, .008), g, rr(.9, 2), rnd() < .2 ? 1 : 0, rnd() < .4 ? ROCK : SAND, rr(.7, 1.6)); }
    },
    sparks(p, d, v, k, o) {
      const g = floorY(p), n = o.count ?? 34; for (let i = 0; i < n; i++) { cone(d, .85, t1); const sp = rr(.6, 4.6) * k * (rnd() < .2 ? 1.5 : 1); grains.emit(time + rr(0, .05), p.x, p.y, p.z, t1.x * sp, t1.y * sp, t1.z * sp, rr(.0022, .0045), g, rr(.25, 1.15), 2, DUST); }
      const q = puff(p.x, p.y, p.z, d.x * .3, .25, d.z * .3, .08 * k, .5 * k, 1.3, .10, g); q.col = [.7, .7, .72]; P.emit(); flash(p, rr(2, 7) * k, 1, .82, .62, 16, 11);
    },
    vent(p, d, v, k, o) { // moist air expanding into 6 mbar: a wide straight cone of ice crystals
      const g = floorY(p); for (let i = 0; i < 3; i++) { cone(d, .22, t1); const sp = rr(3.2, 6) * k, q = puff(p.x + t1.x * .05, p.y + t1.y * .05, p.z + t1.z * .05, t1.x * sp, t1.y * sp, t1.z * sp, .05 * k, rr(.8, 1.5) * k, rr(.45, .95), .24, g); q.col = ICE; q.drag = 2.1; q.wind = .3; q.pw = 1.8; q.f0 = 10; P.emit(); }
      const n = o.count ?? 9; for (let i = 0; i < n; i++) { cone(d, .3, t1); const sp = rr(2.5, 7.5) * k; grains.emit(time + rr(0, .05), p.x, p.y, p.z, t1.x * sp, t1.y * sp, t1.z * sp, rr(.0018, .0042), g, rr(.5, 1.5), 1, ICE); }
    },
    steam(p, d, v, k, o) { const g = floorY(p), q = puff(p.x + rs(.05), p.y, p.z + rs(.05), d.x * .7 * k + rs(.12), Math.max(d.y, .3) * rr(.8, 1.4) * k, d.z * .7 * k + rs(.12), .10 * k, rr(.9, 1.5) * k, rr(1.2, 2.2), .17, g); q.col = ICE; q.drag = .9; q.settle = -.12; q.wind = .5; q.pw = 1.9; P.emit(); },
    impact(p, d, v, k, o) {
      const g = floorY(p), n = 16;
      for (let i = 0; i < n; i++) { const a = (i + rnd()) / n * TAU, sp = rr(1.4, 3.4) * k, q = puff(p.x + Math.cos(a) * .2 * k, g + .15 * k, p.z + Math.sin(a) * .2 * k, Math.cos(a) * sp, rr(.3, 1.6) * k, Math.sin(a) * sp, .5 * k, rr(2.2, 3.8) * k, rr(2.6, 5), .5, g); q.atlas = i & 1; q.drag = 1.6; q.settle = .12; q.wind = .35; P.emit(); }
      for (let i = 0; i < 16; i++) { const h = i / 15, q = puff(p.x + rs(.2 * k), g + (.2 + h * .5) * k, p.z + rs(.2 * k), rs(1.1 * k), (.8 + h * 6.4 + rs(.4)) * k, rs(1.1 * k), .9 * k, rr(2.8, 4.4) * k * (1 - .25 * h), rr(2.6, 4.8), .55 * (1 - .35 * h), g); q.f0 = rr(8, 20); q.atlas = i & 1; q.drag = 1.5; q.settle = .5; q.wind = .35; P.emit(); }
      const m = o.count ?? 130; for (let i = 0; i < m; i++) { const a = rnd() * TAU, sp = rr(1, 4.6) * k, el = rr(.7, 1.6), r = rnd(); grains.emit(time + rr(0, .05), p.x, g + .02, p.z, Math.cos(a) * sp, sp * el, Math.sin(a) * sp, r < .15 ? rr(.02, .055) * k : rr(.004, .014), g, rr(1.8, 5), r < .3 ? 1 : 0, r < .3 ? ROCK : SAND, rr(.6, 1.4)); }
    },
    debris(p, d, v, k, o) { const g = floorY(p), n = o.count ?? 24; for (let i = 0; i < n; i++) { cone(d, .8, t1); const sp = rr(.6, 3.4) * k; grains.emit(time + rr(0, .04), p.x, p.y, p.z, v.x + t1.x * sp, v.y + t1.y * sp, v.z + t1.z * sp, rr(.008, .035) * k, g, rr(1.5, 4), 1, o.color ?? ROCK, rr(.8, 1.8)); } },
    wheel(p, d, v, k, o) { // called at a rate by the emitter
      const g = floorY(p), sp = Math.hypot(v.x, v.z), r = o.rate ?? 1, q = puff(p.x + rs(.12), g + .12, p.z + rs(.12), v.x * .22 - d.x * .3 + rs(.4), rr(.25, .8) * (0.4 + r), v.z * .22 - d.z * .3 + rs(.4), .35 * k, rr(1.5, 2.6) * k * (.6 + .5 * r), rr(1.8, 3.6), clamp(.12 + .3 * r) * .95, g);
      q.drag = 1.4; q.settle = .06; q.wind = .45; q.atlas = rnd() < .35 ? 1 : 0; P.emit();
      const m = 3 + 8 * r | 0; for (let i = 0; i < m; i++) { const f = rr(.15, .75) * Math.max(sp, 1.2); grains.emit(time + rr(0, .04), p.x + rs(.13), g + .05, p.z + rs(.13), v.x * .35 - v.x / (sp || 1) * f + rs(.35), rr(.5, 1.2) * (.8 + sp * .28), v.z * .35 - v.z / (sp || 1) * f + rs(.35), rr(.003, .010), g, rr(.9, 2.4), 0, SAND, rr(.55, 1.3)); }
    },
    retro(p, d, v, k, o) { const g = floorY(p), a = rnd() * TAU, sp = rr(6, 14) * k, q = puff(p.x + Math.cos(a) * 1.5, g + .3, p.z + Math.sin(a) * 1.5, Math.cos(a) * sp, rr(.3, 1.5), Math.sin(a) * sp, 1.2 * k, rr(4, 8) * k, rr(1.8, 4), .4, g); q.atlas = 1; q.drag = 1.1; q.wind = .3; P.emit(); },
  };
  const RATE = { wheel: 26, drill: 26, vent: 40, steam: 13, sparks: 14, dust: 10, retro: 40, sift: 6, debris: 5, step: 4, land: 1, land_hard: 1, impact: 1 };
  const NOOPT = {};
  function burst(kind, pos, opts = NOOPT) {
    const f = KINDS[kind] ?? KINDS.dust; if (!pos) return; tmp.copy(pos); if (tmp.distanceToSquared(G.camera.position) > 250 * 250 && kind !== 'impact') return;
    if (opts.y !== undefined) tmp.y = opts.y;
    dirV.copy(opts.dir ?? (kind === 'step' ? ZERO : UP)); if (kind !== 'step' && dirV.lengthSq() > 0) dirV.normalize(); velV.copy(opts.vel ?? ZERO); f(tmp, dirV, velV, (opts.scale ?? 1) * clamp(opts.strength ?? 1, .25, 1.7), opts);
  }
  const emitters = [];
  function emitter(kind, opts = {}) {
    const e = { kind, pos: new V3().copy(opts.pos ?? ZERO), dir: new V3().copy(opts.dir ?? UP), vel: new V3().copy(opts.vel ?? ZERO), rate: opts.rate ?? 1, scale: opts.scale ?? 1, on: opts.on ?? true, acc: rnd(), count: opts.count, surface: opts.surface, color: opts.color, stop() { const i = emitters.indexOf(e); if (i >= 0) emitters.splice(i, 1); } };
    emitters.push(e); return e;
  }
  function runEmitters(dt) {
    for (const e of emitters) {
      if (!e.on || e.rate <= 0) continue; if (e.pos.distanceToSquared(G.camera.position) > 180 * 180) continue;
      e.acc += dt * RATE[e.kind] * (e.kind === 'vent' ? .3 + .7 * e.rate : e.rate); let g = 0;
      while (e.acc >= 1 && g++ < 6) { e.acc -= 1; tmp.copy(e.pos); if (e.vel.lengthSq() > 0) tmp.addScaledVector(e.vel, -dt * rnd()); dirV.copy(e.dir); velV.copy(e.vel); (KINDS[e.kind] ?? KINDS.dust)(tmp, dirV, velV, e.scale, e); }
      if (e.acc > 1) e.acc = 0;
    }
  }

  /* --- dust devils */
  const devils = []; let nextDevil = 6, nextNear = 150;
  function dustDevil(x, z, o = {}) {
    const s = o.scale ?? 1; if (devils.length >= 3) devils.shift();
    const d = { pos: new V3(x, gy(x, z), z), radius: rr(4, 8) * s, height: rr(120, 260) * s, life: o.life ?? rr(60, 140), age: 0, vx: o.vx ?? null, vz: o.vz ?? null, seed: rnd() * 9, strength: 0, k: o.strength ?? 1, lx: 0, lz: 0, wob: rnd() * 9 }; devils.push(d); return d;
  }
  function runDevils(dt) {
    const h = G.time.hour, foc = G.player?.pos ?? G.camera.position, active = smooth(9.5, 11, h) * (1 - smooth(15.5, 17, h)) * (1 - smooth(.25, .5, G.env.dust));
    if (active > .3 && !api.noAmbientDevils) {
      nextDevil -= dt; nextNear -= dt;
      if (nextDevil < 0 && devils.length < 2) { nextDevil = rr(25, 80); const a = rnd() * TAU, r = rr(260, 900); dustDevil(foc.x + Math.cos(a) * r, foc.z + Math.sin(a) * r, { scale: rr(.8, 1.9) }); }
      if (nextNear < 0 && devils.length < 3) { nextNear = rr(220, 420); const w = G.env.wind, l = Math.hypot(w.x, w.z) || 1, side = rs(1) > 0 ? 1 : -1; dustDevil(foc.x - w.x / l * 170 - w.z / l * side * 34, foc.z - w.z / l * 170 + w.x / l * side * 34, { scale: rr(.35, .55), life: 75 }); }
    }
    for (let i = devils.length - 1; i >= 0; i--) {
      const d = devils[i]; d.age += dt; if (d.age > d.life) { devils.splice(i, 1); continue; }
      const w = G.env.wind, wob = d.age * .23 + d.wob, vx = d.vx ?? w.x * .55, vz = d.vz ?? w.z * .55; d.pos.x += (vx + Math.sin(wob) * 1.8) * dt; d.pos.z += (vz + Math.cos(wob * 1.3) * 1.8) * dt; d.pos.y = lerp(d.pos.y, gy(d.pos.x, d.pos.z), 1 - Math.exp(-dt * 2));
      d.lx = lerp(d.lx, clamp(vx * .02, -.22, .22), dt); d.lz = lerp(d.lz, clamp(vz * .02, -.22, .22), dt); d.strength = d.k * smooth(0, 9, d.age) * (1 - smooth(d.life - 14, d.life, d.age));
    }
    for (let i = 0; i < 3; i++) {
      const m = devMeshes[i], d = devils[i], u1 = airU.uDev.value[i], u2 = airU.uDev2.value[i]; if (!d || d.strength < .01) { m.visible = false; u2.x = 0; continue; }
      const h2 = d.height * (.35 + .65 * d.strength); m.visible = true; const rb = Math.max(d.radius * 3.4, d.radius * 2.4 + Math.hypot(d.lx, d.lz) * h2 * 1.05 + d.radius); placeVol(m, d.pos.x, d.pos.y, d.pos.z, rb, h2, -1.5);
      const u = m.material.uniforms; u.uA.value.set(d.pos.x, d.pos.y, d.pos.z, h2); u.uB.value.set(d.radius, d.strength, d.age, d.seed); u.uC2.value.x = d.lx; u.uC2.value.y = d.lz; m.renderOrder = 1 + (1 - Math.min(d.pos.distanceTo(G.camera.position), 5000) / 5000) * 5;
      u1.set(d.pos.x, d.pos.y, d.pos.z, d.radius * 1.5); u2.set(d.strength, h2, 0, 0);
    }
  }

  /* --- meteors */
  const meteors = []; let nextMeteor = 8; const mH = new V3(), mT = new V3();
  function meteor(o = {}) { const a = rnd() * TAU, el = rr(.35, 1.1), R = 9000, c = G.camera.position; const p = new V3(c.x + Math.cos(a) * Math.cos(el) * R, c.y + Math.sin(el) * R, c.z + Math.sin(a) * Math.cos(el) * R); const v = new V3(rs(1), -rr(.25, .8), rs(1)).normalize().multiplyScalar(rr(9000, 16000)); meteors.push({ p, v, t: 0, life: o.life ?? rr(.4, 1.1), i: (o.intensity ?? 1) * Math.pow(rnd(), 2) * 2 + .3, w: rr(7, 13), seed: rnd() }); }

  /* --- airburst sequence */
  let ab = null;
  function airburst(pos, o = {}) {
    const p = new V3().copy(pos);
    if (p.y - gy(p.x, p.z, 0) < 60) { // a ground target was given: put the burst in the sky beyond it, where the camera can see it
      o = { target: new V3(G.player?.pos?.x ?? p.x, 0, G.player?.pos?.z ?? p.z), boomDelay: 1.5, ...o }; const c = G.camera.position, e = G.camera.matrixWorld.elements; t1.set(-e[8], 0, -e[10]); if (t1.lengthSq() < .01) t1.set(p.x - c.x, 0, p.z - c.z); t1.normalize(); p.copy(c).addScaledVector(t1, 1500); p.y = c.y + 400; o.dir ??= new V3(t1.x * .25 - t1.z * .8, -.36, t1.z * .25 + t1.x * .8);
    }
    const dist = p.distanceTo(G.camera.position), k = o.scale ?? clamp(dist / 1400, .25, 3), dir = new V3().copy(o.dir ?? new V3(-.75, -.42, .3)).normalize();
    const g0 = o.target ? new V3().copy(o.target) : new V3(G.player?.pos.x ?? 0, 0, G.player?.pos.z ?? 0), frags = [];
    for (let i = 0; i < 16; i++) { // fragments aimed at the ground around the station
      const a = rnd() * TAU, r = (i < 7 ? rr(16, 60) : rr(70, 380)), tx = g0.x + Math.cos(a) * r, tz = g0.z + Math.sin(a) * r, to = new V3(tx, gy(tx, tz), tz), fl = rr(1.7, 3.2) + i * .05; frags.push({ from: p, to, t0: .05 + rnd() * .35, fl, hit: false, w: rr(.7, 1.6), smoke: 0, bow: new V3(rs(1), rnd() * .7, rs(1)).multiplyScalar(dist * .10), k: i < 7 ? rr(.7, 1.5) : rr(1.2, 2.8), seed: rnd() }); }
    ab = { p, dir, k, dist, t: 0, entry: o.entry ?? 1.7, frags, flashed: false, boomed: false, impacted: false, trail: 0, boomDelay: o.boomDelay ?? Math.min(dist / 240, 3.2) };
    { const L = 5200 * k; t1.copy(p).addScaledVector(dir, -L); t2.copy(p).lerp(t1, .5); trails.add(t1, t2, p, time, ab.entry, 7 * k, 26 * k, 26, .85); for (const f of frags) { f.ctl = new V3().copy(p).lerp(f.to, .5).add(f.bow); trails.add(p, f.ctl, f.to, time + ab.entry + f.t0, f.fl, 7 * k * f.w, 1.1 * f.w, rr(9, 15), .8); } } G.events.emit('fx:airburst', { phase: 'entry', pos: p }); G.audio?.play?.('meteor_entry', { vol: .8 }); return ab;
  }
  const bez = (f, s, out) => { const a = 1 - s; out.copy(f.from).multiplyScalar(a * a).addScaledVector(f.ctl, 2 * a * s).addScaledVector(f.to, s * s); return out; };
  function runAirburst(dt) {
    const A = ab; if (!A) return; A.t += dt; const te = A.t - A.entry, K = A.k, sky = G.sky;
    if (te < 0) { // incoming
      const L = 5200 * K, s = -te / A.entry; mH.copy(A.p).addScaledVector(A.dir, -L * s); t2.copy(mH).addScaledVector(A.dir, -Math.min(900 * K * (.4 + (1 - s)), L * (1 - s) + 50)); const I = 14 * Math.pow(1 - s, 1.5) + 1; streaks.add(mH, t2, 16 * K, I * 3, 1, .82, .62, .3); streaks.add(mH, t1.copy(mH).lerp(t2, .3), 46 * K, I * .5, 1, .55, .3, .6);
      flash(mH, .5 * (1 - s), 1, .85, .7, 6, 0);
      A.trail += dt * 26; while (A.trail > 1) { A.trail--; const q = puff(mH.x + rs(8 * K), mH.y + rs(8 * K), mH.z + rs(8 * K), rs(5), rs(5), rs(5), 16 * K, rr(50, 80) * K, rr(2, 4), .25, -1e5); q.atlas = 1; q.col = SMOKE; q.glow = 5 * (1 - s); q.drag = .3; q.wind = 1; q.pw = 1.1; P.emit(); }
      return;
    }
    if (!A.flashed) {
      A.flashed = true; G.events.emit('fx:airburst', { phase: 'flash', pos: A.p }); sky?.flash?.({ dir: t1.copy(A.p).sub(G.camera.position), color: 0xffe2bd, intensity: 16, duration: 1.5, sharp: 5 }); sky?.flash?.({ dir: t1, color: 0xfff0dc, intensity: 90, duration: .55, sharp: 900 }); flash(A.p, 7, 1, .84, .66, 2.4, 0);
      for (let i = 0; i < 64; i++) { t1.set(rs(1), rs(1), rs(1)).normalize(); const sp = Math.pow(rnd(), .7) * 230 * K, q = puff(A.p.x + t1.x * 20 * K, A.p.y + t1.y * 20 * K, A.p.z + t1.z * 20 * K, t1.x * sp + A.dir.x * 130 * K * rnd(), t1.y * sp + A.dir.y * 90 * K * rnd(), t1.z * sp + A.dir.z * 130 * K * rnd(), rr(60, 110) * K, rr(190, 330) * K, rr(8, 19), .5, -1e5); q.f0 = rr(10, 24); q.atlas = i % 3 ? 1 : 0; q.col = i % 4 ? SMOKE : DUST; q.glow = rr(6, 40); q.drag = 1.5; q.wind = 1.2; q.pw = .9; q.settle = 1.2; P.emit(); }
    }
    if (te < .5) { t2.copy(A.p).addScaledVector(A.dir, -900 * K * (1 - te * 2)); streaks.add(A.p, t2, 60 * K * (1 - te), 60 * (1 - te * 2), 1, .84, .66, .3); }
    if (!A.boomed && te > A.boomDelay) { A.boomed = true; G.events.emit('fx:airburst', { phase: 'boom', pos: A.p }); G.audio?.play?.('airburst', { vol: 1 }); }
    let live = false;
    for (const f of A.frags) {
      const s = (te - f.t0) / f.fl; if (s < 0) { live = true; continue; }
      if (s < 1) { live = true; const e = s * (1.35 - .35 * s); bez(f, e, mH); bez(f, Math.max(e - .075, 0), t2); const I = (1 - s * .55) * 9; streaks.add(mH, t2, f.w * lerp(5 * K, .5, s), I * 2.2, 1, .62 - .2 * s, .34 - .2 * s, f.seed);
      }
      else if (!f.hit) { f.hit = true; if (!A.impacted) { A.impacted = true; G.events.emit('fx:airburst', { phase: 'impacts', pos: f.to }); } burst('impact', f.to, { scale: f.k, count: 60 }); G.audio?.play?.('impact', { pos: f.to, vol: clamp(f.k * .7, .3, 1) }); G.events.emit('fx:impact', { pos: f.to, scale: f.k }); flash(t1.copy(f.to).setY(f.to.y + .6), 30 * f.k, 1, .7, .42, 7, 50); }
    }
    if (!live && te > 8) ab = null;
  }

  /* --- Wayfarer landing. t: seconds relative to touchdown */
  const land = { y: 0, throttle: 0, shake: 0, done: false }; let landT = null, lastLand = -99; const landP = new V3();
  function landing(t, pos, o = {}) {
    if (t === null || t === undefined) { landT = null; jetMesh.visible = plumeMesh.visible = false; return land; }
    if (pos) landP.copy(pos); landT = t; lastLand = time; const D = -t;
    land.y = D <= 0 ? 0 : D < 3 ? .62 * D + .10 * D * D : 2.76 + 1.22 * (D - 3) + 1.35 * (D - 3) * (D - 3) * (1 + .02 * D); // constant-rate final descent out of a decelerating burn
    if (o.height !== undefined) land.y = o.height;
    land.throttle = t < 0 ? smooth(-20, -18, t) * (.72 + .28 * smooth(-6, -2.5, t) + .03 * Math.sin(t * 31) * Math.sin(t * 17)) : Math.max(0, 1 - t * 3.2);
    const near = Math.exp(-land.y / 13); land.shake = land.throttle * (.25 + .75 * near); land.done = t > 9;
    const noz = o.nozzleY ?? 1.5, L = 15; plumeMesh.visible = land.throttle > .02;
    const pu = plumeMesh.material.uniforms; pu.uA.value.set(landP.x, landP.y + land.y + noz, landP.z, Math.min(L, land.y + noz + .4)); pu.uB.value.set(o.ring ?? 1.7, land.throttle, o.nozzle ?? .42, o.engines ?? 4); placeVol(plumeMesh, landP.x, landP.y + land.y + noz - pu.uA.value.w, landP.z, (o.ring ?? 1.7) + 3.4, pu.uA.value.w, 0);
    const start = -8.5, a = t - start; jetMesh.visible = a > 0 && t < 16;
    if (jetMesh.visible) {
      const F = 9 + 62 * (1 - Math.exp(-Math.max(a, 0) / 5.5)), Hh = 5 + 10 * smooth(0, 14, a), S = smooth(0, 3.4, a) * (1 - smooth(4, 16, t)), gyy = gy(landP.x, landP.z, landP.y); const u = jetMesh.material.uniforms; u.uA.value.set(landP.x, gyy, landP.z, Hh); u.uB.value.set(F, S * .42, a, .37); u.uC2.value.z = land.throttle * near * 2.4; placeVol(jetMesh, landP.x, gyy, landP.z, F * 1.25, Hh, -1.5); jetMesh.renderOrder = 7;
    }
    return land;
  }
  function runLanding(dt) {
    if (landT === null) return; if (time - lastLand > .5) { landing(null); return; }
    const near = Math.exp(-land.y / 11) * land.throttle; if (near > .05) {
      landing.acc = (landing.acc ?? 0) + dt * 34 * near; const g = gy(landP.x, landP.z, landP.y);
      while (landing.acc > 1) { landing.acc--; const a = rnd() * TAU, sp = rr(9, 24) * near, r = rr(3, 9), q = puff(landP.x + Math.cos(a) * r, g + .4, landP.z + Math.sin(a) * r, Math.cos(a) * sp, rr(.4, 2.6), Math.sin(a) * sp, 1.4, rr(6, 12), rr(2.6, 6), .30 * near, g); q.atlas = rnd() < .7 ? 1 : 0; q.drag = .85; q.wind = .35; P.emit();
        for (let i = 0; i < 7; i++) { const b = a + rs(.4), s2 = rr(8, 26) * near; grains.emit(time, landP.x + Math.cos(b) * r, g + .05, landP.z + Math.sin(b) * r, Math.cos(b) * s2, rr(.3, 3.2), Math.sin(b) * s2, rr(.004, .02), g, rr(1, 3), 0, SAND, rr(.6, 1.3)); } }
      flash(t1.set(landP.x, landP.y + land.y + .4, landP.z), 260 * land.throttle, 1, .74, .5, 9, 70);
    }
  }

  /* --- height map around the camera, refreshed a few rows per frame */
  const hb = uni.uHB.value, hBack = new Float32Array(hN * hN); let hRow = -1, hx = 0, hz = 0, hInit = false; const cellM = 96 / hN;
  function fillRow(r) { const t = T(); for (let c = 0; c < hN; c++) hBack[r * hN + c] = t ? t.height(hx + (c + .5) * cellM, hz + (r + .5) * cellM) : 0; }
  function runHeights(cam) {
    if (hRow < 0) { const cx = hb.x + 48, cz = hb.y + 48; if (hInit && Math.hypot(cam.x - cx, cam.z - cz) < 9) return; hx = Math.round(cam.x / cellM) * cellM - 48; hz = Math.round(cam.z / cellM) * cellM - 48; hRow = 0; }
    const n = hInit && Math.hypot(cam.x - hb.x - 48, cam.z - hb.y - 48) < 30 ? 6 : hN; for (let i = 0; i < n && hRow < hN; i++) fillRow(hRow++);
    if (hRow >= hN) { hData.set(hBack); hb.x = hx; hb.y = hz; hTex.needsUpdate = true; hRow = -1; hInit = true; }
  }

  /* --- storm grains bouncing off the suit */
  let hitAcc = 0, flickT = 0;
  function runStorm(dt, d) {
    const pl = G.player; if (d > .35 && pl?.pos && !pl.indoors) { hitAcc += dt * 26 * (d - .3); const w = G.env.wind, l = Math.hypot(w.x, w.z) || 1; while (hitAcc > 1) { hitAcc--; const h = rr(.5, 1.95), s = rs(.22); grains.emit(time, pl.pos.x - w.x / l * .22 - w.z / l * s, pl.pos.y + h, pl.pos.z - w.z / l * .22 + w.x / l * s, w.x * .12 + rs(1.2) - w.z / l * s * 6, rr(-.2, 1.4), w.z * .12 + rs(1.2) + w.x / l * s * 6, rr(.002, .005), pl.pos.y, rr(.25, .8), 0, DUST, 1); } }
    const f = uAtm.value; const lum = f.length > 30 ? f[28] + f[29] + f[30] : 0; if (lum > .25 && flickT <= 0 && !ab) { flickT = 2.5; G.events.emit('fx:flicker', { strength: clamp(lum) }); G.audio?.play?.('thunder', { vol: clamp(.25 + lum * .4), delay: rr(.3, 1.8) }); } flickT -= dt;
  }

  // no post.js calling render(): draw the sprites inside the scene with ordinary depth testing
  function setFallback(on) { fallback = on; uni.uSoft.value = on ? 0 : 1; sprites.mesh.material.depthTest = on; (on ? scene : soft).add(sprites.mesh); }

  /* --- frame */
  const drift = new V3();
  const api = {
    burst, emitter, airburst, landing, dustDevil, meteor, devils, noAmbientDevils: G.shot || false, sprites, grains, uniforms: uni, tier, forceStreamers: null, forceIce: null,
    flicker(k = 1) { G.sky?.flash?.({ intensity: 1.4 * k, duration: .7 }); },
    get devilProximity() { let b = 0; const p = G.player?.pos ?? G.camera.position; for (const d of devils) b = Math.max(b, d.strength * smooth(d.radius * 9, d.radius * 1.2, Math.hypot(d.pos.x - p.x, d.pos.z - p.z))); return b; },
    update(dt) {
      time += dt; const env = G.env, cam = G.camera.position, w = env.wind, d = env.dust, spd = Math.hypot(w.x, w.z);
      uni.uTime.value = time; uni.uFrame.value++; uni.uWind.value.copy(w); drift.addScaledVector(w, dt); uni.uDrift.value.copy(drift);
      if (env.sunColor) uni.uSunCol.value.copy(env.sunColor); else if (G.sun.light) uni.uSunCol.value.copy(G.sun.light.color).multiplyScalar(G.sun.light.intensity);
      if (env.skyColor) uni.uSkyCol.value.copy(env.skyColor); else uni.uSkyCol.value.setRGB(.4, .3, .2); if (env.groundColor) uni.uGndCol.value.copy(env.groundColor); else uni.uGndCol.value.setRGB(.2, .12, .06);
      if (dt > 0) {
        runEmitters(dt); runDevils(dt); streaks.begin(); runAirburst(dt); runLanding(dt); runStorm(dt, d);
        if ((env.night ?? 0) > .6 && d < .3) { nextMeteor -= dt; if (nextMeteor < 0) { nextMeteor = rr(6, 40); meteor(); } }
        for (let i = meteors.length - 1; i >= 0; i--) { const m = meteors[i]; m.t += dt / m.life; if (m.t >= 1) { meteors.splice(i, 1); continue; } m.p.addScaledVector(m.v, dt); mT.copy(m.p).addScaledVector(m.v, -Math.min(.16, m.t * m.life)); streaks.add(m.p, mT, m.w, m.i * .16 * Math.sin(m.t * Math.PI), .8, .95, 1, m.seed); }
        streaks.end(); sprites.update(dt, G, cam); lightI *= Math.exp(-dt * lightDecay); light.intensity = lightI < .02 ? 0 : lightI;
      }
      grains.flush(time); trails.tick(time);
      const indoor = env.indoor ? 1 : 0, out = 1 - indoor, sal = api.forceStreamers ?? smooth(7.2, 17, spd) * (.45 + .55 * smooth(.0, .5, d)) + api.devilProximity * .7;
      motes.set(out * (.55 + .6 * d)); salt.set(out * smooth(6.5, 18, spd + (api.forceStreamers ?? 0) * 12)); blow.set(out * smooth(.12, .8, d)); runHeights(cam);
      const wd = airU.uWDir.value; if (spd > .1) { const a = 1 - Math.exp(-dt * .25); wd.x = lerp(wd.x, w.x / spd, uni.uFrame.value < 3 ? 1 : a); wd.y = lerp(wd.y, w.z / spd, uni.uFrame.value < 3 ? 1 : a); const l = Math.hypot(wd.x, wd.y) || 1; wd.x /= l; wd.y /= l; }
      const so = airU.uSOff.value; so.x += dt * Math.max(spd, 3) * .55 / 17; so.y += dt * Math.max(spd, 3) * .7 / 41; so.z += dt * Math.max(spd, 3) * .9 / 160;
      const h = G.time.hour, ice = api.forceIce ?? smooth(4.6, 6, h) * (1 - smooth(6.9, 8.4, h)) * (1 - smooth(.1, .3, d));
      const sn = out * clamp(sal); airU.uAir.value.set(sn < .12 ? 0 : (sn - .12) / .88, out * smooth(.08, .9, d), out * ice, spd); air.visible = airU.uAir.value.x > .01 || airU.uAir.value.y > .01 || airU.uAir.value.z > .02 || devMeshes[0].visible || devMeshes[1].visible || devMeshes[2].visible;
      if (!fallback && uni.uFrame.value - renderedAt > 4) setFallback(true);
      const el = renderer.domElement; uni.uPx.value.set(renderer.getDrawingBufferSize(size).y * .5 * G.camera.projectionMatrix.elements[5] || 900, 1 / 95);
    },
    render(r, colorRT, depthTexture) {
      renderedAt = uni.uFrame.value; if (fallback) setFallback(false);
      const vis = air.visible || sprites.mesh.visible || trails.mesh.visible || jetMesh.visible || plumeMesh.visible || devMeshes.some(vsb); if (!vis || !depthTexture) return;
      const W = colorRT ? colorRT.width : r.getDrawingBufferSize(size).x, H = colorRT ? colorRT.height : size.y, w = Math.max(2, Math.round(W * tier.res)), h = Math.max(2, Math.round(H * tier.res));
      if (!rt) rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); else if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
      const cam = G.camera, e = cam.projectionMatrix.elements; uni.uDepth.value = depthTexture; uni.uInvRes.value.set(1 / w, 1 / h); uni.uProj.value.set(0, 0, e[10], e[14]); uni.uSoft.value = 1;
      airU.uInvProj.value.copy(cam.projectionMatrixInverse); airU.uCamW.value.copy(cam.matrixWorld);
      const old = r.getRenderTarget(), ac = r.autoClear, ca = r.getClearAlpha(), xr = r.shadowMap.autoUpdate; r.getClearColor(prevClear); r.autoClear = false; r.shadowMap.autoUpdate = false; r.setClearColor(0x000000, 0);
      r.setRenderTarget(rt); r.clear(true, false, false); r.render(soft, cam);
      const soft4 = air.visible || jetMesh.visible || devMeshes.some(vsb);
      if (soft4) { if (!rt2) rt2 = rt.clone(); if (rt2.width !== w || rt2.height !== h) rt2.setSize(w, h); box4.material.uniforms.tFx.value = rt.texture; box4.material.uniforms.uPxl.value.set(1 / w, 1 / h); r.setRenderTarget(rt2); r.render(boxScene, compCam); }
      comp.material.uniforms.tFx.value = (soft4 ? rt2 : rt).texture; comp.material.uniforms.uBlur.value.set(1 / w, 1 / h, soft4 ? .5 : 0); r.setRenderTarget(colorRT ?? null); r.render(compScene, compCam);
      r.setRenderTarget(old); r.autoClear = ac; r.shadowMap.autoUpdate = xr; r.setClearColor(prevClear, ca); uni.uDepth.value = one;
    },
  };
  const vsb = m => m.visible;
  return api;
}

/* ------------------------------------------------------------------ helpers ------------------------ */
function volumeFromAtlas(img) { // 512x512 atlas of 8x8 slices, 64^3
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0); const s = x.getImageData(0, 0, 512, 512).data, o = new Uint8Array(64 * 64 * 64);
  for (let z = 0; z < 64; z++) for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) o[(z * 64 + j) * 64 + i] = s[(((z >> 3) * 64 + j) * 512 + (z & 7) * 64 + i) * 4];
  const t = new THREE.Data3DTexture(o, 64, 64, 64); t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
function dummyShadow() { const t = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType); t.compareFunction = THREE.LessEqualCompare; return t; }
function fallbackAtm() { const a = new Float32Array(128); a[1] = 1; return a; }
const FALLBACK_FOG = /* glsl */`
#ifndef ATM_FOGTERM
#define ATM_FOGTERM
uniform vec4 uAtm[32]; vec3 atmSky(vec3 d, float n) { return vec3(0.45, 0.34, 0.22); }
vec4 fogTerm(vec3 p) { float t = exp(-length(p - cameraPosition) * 1.3e-4); return vec4(vec3(0.45, 0.34, 0.22) * (1.0 - t), t); }
#endif
`;
