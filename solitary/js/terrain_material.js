// Ground shading for SOLITARY: orbital albedo + 5 regraded scan layers, height blended, stochastic tiling,
// strata on cliffs, scrolling footprint map. Patches MeshStandardMaterial so sky.js shadows / haze / env light keep working.
import * as THREE from 'three';
import { createTracks } from './terrain_tracks.js';

export const SOL_HEIGHT = /* glsl */`
uniform sampler2D uHeight;
uniform highp sampler2D uDetail;
uniform vec4 uL0, uL1, uL2, uPads;
ivec2 solO; int solN;
float solRaw(ivec2 p) { p = clamp(p, ivec2(0), ivec2(solN - 1)); vec4 t = texelFetch(uHeight, solO + p, 0); return floor(t.r * 255.0 + 0.5) + floor(t.g * 255.0 + 0.5) * 256.0; }
vec4 solCR(float u) { return vec4(u * (-0.5 + u * (1.0 - 0.5 * u)), 1.0 + u * u * (1.5 * u - 2.5), u * (0.5 + u * (2.0 - 1.5 * u)), u * u * (0.5 * u - 0.5)); }
float solLayer(vec2 p, vec4 L) {
  vec2 f = (p + L.z) / L.w, i = floor(f), u = f - i; ivec2 q = ivec2(i);
  if (u.x + u.y == 0.0) return L.x + solRaw(q) * L.y;
  vec4 a = solCR(u.x), b = solCR(u.y); float s = 0.0;
  for (int j = 0; j < 4; j++) s += b[j] * (solRaw(q + ivec2(-1, j - 1)) * a.x + solRaw(q + ivec2(0, j - 1)) * a.y + solRaw(q + ivec2(1, j - 1)) * a.z + solRaw(q + ivec2(2, j - 1)) * a.w);
  return L.x + s * L.y;
}
float solBase(vec2 p) {
  float m = max(abs(p.x), abs(p.y));
  if (m < uL0.z) { solO = ivec2(0); solN = SOL_N0; return solLayer(p, uL0); }
  if (m < uL1.z) { solO = ivec2(0, SOL_N0); solN = SOL_N1; return solLayer(p, uL1); }
  solO = ivec2(SOL_N1, SOL_N0); solN = SOL_N2; return solLayer(p, uL2);
}
vec2 solMask(vec2 p) { // sand, rock
  vec2 f = clamp((p + uL0.z) / uL0.w, vec2(0.0), vec2(float(SOL_N0) - 1.001)), i = floor(f), u = f - i; ivec2 q = ivec2(i);
  return mix(mix(texelFetch(uHeight, q, 0).ba, texelFetch(uHeight, q + ivec2(1, 0), 0).ba, u.x), mix(texelFetch(uHeight, q + ivec2(0, 1), 0).ba, texelFetch(uHeight, q + ivec2(1), 0).ba, u.x), u.y);
}
vec4 solDet(vec2 p) {
  vec2 f = p * SOL_DS, i = floor(f), u = f - i; ivec2 a = ivec2(i) & (SOL_DN - 1), b = (ivec2(i) + 1) & (SOL_DN - 1);
  return mix(mix(texelFetch(uDetail, a, 0), texelFetch(uDetail, ivec2(b.x, a.y), 0), u.x), mix(texelFetch(uDetail, ivec2(a.x, b.y), 0), texelFetch(uDetail, b, 0), u.x), u.y);
}
float solPad(vec2 p) { return smoothstep(30.0, 60.0, distance(p, uPads.xy)) * smoothstep(11.0, 24.0, distance(p, uPads.zw)); }
vec2 solRot(vec2 p) { return vec2(p.x * 0.33 + p.y * 0.19 + 7.0, p.y * 0.33 - p.x * 0.19 + 3.0); }
float solDetail(vec2 p) {
  if (max(abs(p.x), abs(p.y)) >= uL0.z - 4.0) return 0.0;
  vec2 m = solMask(p); float k = solPad(p); vec4 d = solDet(p);
  float soil = d.r * 0.7 + solDet(solRot(p)).r;
  return soil * (0.16 + 0.84 * k) * (1.0 - 0.5 * m.x) + k * (m.x * d.g + m.y * (1.0 - m.x) * d.b * 1.6);
}
`;

const VERT_PARS = /* glsl */`
uniform sampler2D uInst; uniform int uInstOff; uniform vec4 uCamT; uniform float uRanges[16];
varying vec3 vWP; varying float vDist;
vec3 solVertex(vec2 g) {
  int id = gl_InstanceID + uInstOff; vec4 n = texelFetch(uInst, ivec2(id & 255, id >> 8), 0);
  vec2 p = n.xy + g * n.z; float r1 = uRanges[int(n.w)];
  float d = length(vec3(p - uCamT.xz, uCamT.w)), m = clamp((d - r1 * 0.85) / (r1 * 0.13), 0.0, 1.0);
  p -= fract(g * 0.5) * 2.0 * n.z * m;
  float y = solBase(p), dd = length(vec3(p - uCamT.xz, uCamT.w));
  float f = 1.0 - smoothstep(90.0, 170.0, dd); if (f > 0.0) y += solDetail(p) * f;
  vDist = dd; return vec3(p.x, y, p.y);
}
`;

const FRAG_PARS = /* glsl */`
varying vec3 vWP; varying float vDist;
uniform vec4 uL0, uL1, uL2, uPads, uCamT;
uniform highp sampler2D uDetail; uniform sampler2D uNrm, uMacro, uTrack;
uniform mediump sampler2DArray uGC, uGN;
uniform vec4 uTrackC; uniform vec3 uSunT; uniform float uTap2; // distance up to which the second stochastic tap is paid for
vec3 gN; vec3 gAlb; float gRough, gAO;
float solPad(vec2 p) { return smoothstep(30.0, 60.0, distance(p, uPads.xy)) * smoothstep(11.0, 24.0, distance(p, uPads.zw)); }
vec2 solRot(vec2 p) { return vec2(p.x * 0.33 + p.y * 0.19 + 7.0, p.y * 0.33 - p.x * 0.19 + 3.0); }
vec2 atlasUV(vec2 p, vec4 L, vec2 o, float n) { return (o + 0.5 + clamp((p + L.z) / L.w, vec2(0.75), vec2(n - 1.75))) / vec2(SOL_W, SOL_H); }
vec4 atl(sampler2D t, vec2 p) {
  float m = max(abs(p.x), abs(p.y)); vec2 dx, dy, u;
  if (m < uL0.z) { u = atlasUV(p, uL0, vec2(0.0), float(SOL_N0)); dx = dFdx(p) / uL0.w; dy = dFdy(p) / uL0.w; }
  else if (m < uL1.z) { u = atlasUV(p, uL1, vec2(0.0, float(SOL_N0)), float(SOL_N1)); dx = dFdx(p) / uL1.w; dy = dFdy(p) / uL1.w; }
  else { u = atlasUV(p, uL2, vec2(float(SOL_N1), float(SOL_N0)), float(SOL_N2)); dx = dFdx(p) / uL2.w; dy = dFdy(p) / uL2.w; }
  vec2 k = 1.0 / vec2(SOL_W, SOL_H); return textureGrad(t, u, dx * k, dy * k);
}
struct Lay { vec3 c; vec2 n; float h; };
vec2 h2(float n) { return fract(sin(vec2(n * 17.13 + 1.7, n * 41.71 + 9.2)) * 4375.545); }
// two-tap stochastic tiling (after I. Quilez): neighbouring patches read different offsets of the scan
Lay lay(float id, vec2 uv, vec2 dx, vec2 dy, float idx) {
  float l = idx * 7.0, i = floor(l), f = l - i; vec2 oa = h2(i), ob = h2(i + 1.0);
  if (vDist > uTap2) { vec2 o = f > 0.5 ? ob : oa; vec4 n = textureGrad(uGN, vec3(uv + o, id), dx, dy); return Lay(textureGrad(uGC, vec3(uv + o, id), dx, dy).rgb, n.rg * 2.0 - 1.0, n.b); }
  vec4 na = textureGrad(uGN, vec3(uv + oa, id), dx, dy), nb = textureGrad(uGN, vec3(uv + ob, id), dx, dy);
  vec3 ca = textureGrad(uGC, vec3(uv + oa, id), dx, dy).rgb, cb = textureGrad(uGC, vec3(uv + ob, id), dx, dy).rgb;
  f = smoothstep(0.25, 0.75, f - 0.35 * (na.b - nb.b));
  vec4 n = mix(na, nb, f); return Lay(mix(ca, cb, f), n.rg * 2.0 - 1.0, n.b);
}
void groundShade() {
  vec3 P = vWP; vec2 p = P.xz; float dist = vDist;
  vec4 nt = atl(uNrm, p), mt = atl(uMacro, p);
  vec2 sN = nt.rg * 2.0 - 1.0; vec3 N0 = normalize(vec3(sN.x, sqrt(max(1.0 - dot(sN, sN), 0.04)), sN.y));
  float macro = mt.r * 2.0, sand = mt.g, rock = mt.b, dust = mt.a, pad = solPad(p);
  // sub-grid relief slopes: same field that displaces the mesh
  vec2 uv = p / 32.0, ur = solRot(p) / 32.0; const float e = 1.0 / 512.0; 
  vec4 d0 = texture(uDetail, uv), dx = texture(uDetail, uv + vec2(e, 0.0)) - d0, dz = texture(uDetail, uv + vec2(0.0, e)) - d0;
  vec4 r0 = texture(uDetail, ur); float rx = texture(uDetail, ur + vec2(e, 0.0)).r - r0.r, rz = texture(uDetail, ur + vec2(0.0, e)).r - r0.r;
  float ks = (0.16 + 0.84 * pad) * (1.0 - 0.5 * sand), kr = rock * (1.0 - sand) * 1.6 * pad, kd = sand * pad;
  vec2 gs = 16.0 * (ks * (0.7 * vec2(dx.r, dz.r) + vec2(rx * 0.33 - rz * 0.19, rx * 0.19 + rz * 0.33)) + kd * vec2(dx.g, dz.g) + kr * vec2(dx.b, dz.b));
  vec2 slope0 = -N0.xz / max(N0.y, 0.2);
  float steep = smoothstep(0.52, 0.95, length(slope0));
  // layer weights
  float nz = d0.a, nw = r0.a; // tiling noise 0..1
  float crest = d0.g * 6.0;
  float grav = smoothstep(0.42, 0.60, nw + (nz - 0.5) * 0.55 + (0.5 - dust) * 0.25) * 0.9 + 0.12;
  float w1 = sand * smoothstep(0.15, 0.5, sand + (nz - 0.5) * 0.3) * 1.35;
  float slab = smoothstep(-0.055, 0.0, d0.b + (rock - 0.55) * 0.16) ; float w3 = rock * 1.3 * slab * (1.0 - 0.75 * sand);
  float w2 = grav * (1.0 - 0.85 * w1) ;
  float w0 = 1.0 - grav * 0.8;
  float w4 = steep * 2.2 * (1.0 - 0.8 * sand) * smoothstep(0.1, 0.4, rock);
  float idx = nw * 0.75 + nz * 0.4;
  vec2 px = dFdx(p), py = dFdy(p);
  Lay A[5]; float w[5]; w[0] = w0; w[1] = w1; w[2] = w2; w[3] = w3; w[4] = w4; float mx = 0.0;
  const float S0 = 1.0 / 2.1, S1 = 1.0 / 3.6, S2 = 1.0 / 2.6, S3 = 1.0 / 5.0, S4 = 1.0 / 7.0;
  #define LY(i, s) if (w[i] > 0.02) { A[i] = lay(float(i), p * s, px * s, py * s, idx); w[i] = w[i] + (A[i].h - 0.5) * 0.75 * min(w[i] * 4.0, 1.0); } else { A[i] = Lay(vec3(0.0), vec2(0.0), 0.0); w[i] = 0.0; } mx = max(mx, w[i]);
  LY(0, S0) LY(1, S1) LY(2, S2) LY(3, S3)
  vec3 sRock = vec3(0.0);
  if (w4 > 0.02) { // strata: planar on the two vertical planes, thickness follows true height
    float yy = P.y + (nw - 0.5) * 1.6; vec3 b = abs(N0); float bx = smoothstep(0.35, 0.65, b.x / (b.x + b.z)); 
    vec2 ua = vec2(p.y, -yy) * S4, ub = vec2(p.x, -yy) * S4; 
    Lay a = lay(4.0, ua, dFdx(ua), dFdy(ua), nw), c = lay(4.0, ub, dFdx(ub), dFdy(ub), nw);
    A[4] = Lay(mix(c.c, a.c, bx), vec2(0.0), mix(c.h, a.h, bx)); 
    sRock = vec3(-a.n.y * sign(N0.x) * 0.0, 0.0, 0.0);
    vec3 na = vec3(0.0, -a.n.y, a.n.x), nc = vec3(c.n.x, -c.n.y, 0.0); sRock = mix(nc, na, bx);
    w[4] = w4 + (A[4].h - 0.5) * 0.9; mx = max(mx, w[4]);
  } else { w[4] = 0.0; A[4] = Lay(vec3(0.0), vec2(0.0), 0.0); }
  float tot = 0.0, th = mx - mix(0.22, 0.6, smoothstep(6.0, 60.0, dist)); vec3 col = vec3(0.0); vec2 gn = vec2(0.0); float hh = 0.0;
  for (int i = 0; i < 5; i++) { w[i] = max(w[i] - th, 0.0); tot += w[i]; }
  for (int i = 0; i < 5; i++) { w[i] /= tot; col += A[i].c * w[i]; gn += A[i].n * w[i]; hh += A[i].h * w[i]; }
  // second octave of colour variation hides tiling in the middle distance
  if (uTap2 > 0.0 && dist > 4.0 && dist < 900.0) { vec2 pf = vec2(p.y, -p.x) * 0.071; float far2 = texture(uGC, vec3(pf, 2.0)).g / 0.13; col *= mix(1.0, clamp(far2, 0.6, 1.5), 0.30 * smoothstep(4.0, 40.0, dist) * (1.0 - smoothstep(400.0, 900.0, dist))); }
  // orbital albedo: large scale tone + hue shift (dark = basaltic sand, bright = pale delta rock)
  float mm = mix(mix(1.0, macro, 0.8), macro, smoothstep(20.0, 120.0, dist)); mm = mix(1.0, mm, 0.35 + 0.65 * pad);
  float lum = dot(col, vec3(0.3, 0.5, 0.2));
  vec3 paleT = mix(vec3(lum), col, 0.62) * vec3(1.06, 1.02, 0.95), darkT = mix(vec3(lum), col, 0.70) * vec3(0.98, 0.98, 1.02);
  col = mix(col, paleT, smoothstep(1.05, 1.6, mm) * 0.8); col = mix(col, darkT, smoothstep(0.92, 0.55, mm) * 0.8);
  col *= pow(mm, 1.08);
  // dust drapes: smoother, brighter, redder in hollows and lee sides
  float drape = smoothstep(0.35, 0.8, dust + (nw - 0.5) * 0.8 - 0.25 * hh) * (1.0 - sand) * (1.0 - steep) * 0.45;
  col = mix(col, vec3(0.33, 0.206, 0.122) * mix(1.0, mm, 0.7), drape * 0.6);
  // ripple crests are coarser and lighter, troughs collect dark grains
  col *= mix(1.0, 0.86 + 1.9 * clamp(d0.g + 0.04, 0.0, 0.16), kd);
  float nf = mix(1.0, 0.35, smoothstep(12.0, 90.0, dist)) * (1.0 - 0.45 * drape);
  gAO = mix(0.62, 1.0, smoothstep(0.12, 0.62, hh)) ; gAO = mix(gAO, 0.92, smoothstep(10.0, 60.0, dist)) * mix(1.0, clamp(1.0 + d0.b * 2.0, 0.7, 1.1), kr * (1.0 - smoothstep(30.0, 90.0, dist)));
  gRough = mix(0.96, 0.86, w[3] + w[4]);
  vec2 s = slope0 + gs - gn * 0.85 * nf * (1.0 - w[4]) / 1.0;
  // footprints and wheel tracks
  vec2 td = abs(p - uTrackC.xy); float te = 1.0 - smoothstep(uTrackC.z * 0.82, uTrackC.z * 0.97, max(td.x, td.y));
  if (te > 0.0) {
    vec4 t = texture(uTrack, p / uTrackC.w); t.rgb += 0.5 * (1.0 - t.a); float a = t.a * te; vec2 ts = (t.rg * 2.0 - 1.0) * 2.0;
    s = mix(s, slope0 + gs * 0.5 - gn * 0.25, a * 0.85) + ts * te; float th2 = (t.b - 0.5) * 2.0;
    col *= 1.0 - a * (0.30 - 0.16 * clamp(th2, -1.0, 1.0)); gAO *= 1.0 - te * clamp(-th2, 0.0, 1.0) * 0.45;
  }
  vec3 N = normalize(vec3(-s.x, 1.0, -s.y));
  if (w[4] > 0.0) N = normalize(mix(N, normalize(N0 + sRock * 0.9), w[4]));
  gN = N; gAlb = col;
}
`;

function patch(mat, kind, U, defs) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = defs + SOL_HEIGHT + VERT_PARS + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = solVertex(position.xz);\n#ifdef USE_ALPHAHASH\n vPosition = transformed;\n#endif')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('void main() {', 'void main() {\n');
    if (kind === 'depth') { s.uniforms.uRanges = { value: U.uRanges.shadow }; s.vertexShader = s.vertexShader.replace('vDist = dd; return', 'vDist = dd; y -= 0.05 * min(n.z, 2.0); return'); s.vertexShader = s.vertexShader.replace('varying vec3 vWP; varying float vDist;', 'vec3 vWP; float vDist;'); return; }
    s.vertexShader = s.vertexShader.replace('#include <project_vertex>', 'vWP = transformed;\n#include <project_vertex>');
    s.fragmentShader = defs + s.fragmentShader.replace('void main() {', FRAG_PARS + '\nvoid main() {')
      .replace('#include <map_fragment>', 'groundShade(); diffuseColor.rgb = gAlb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
      .replace('#include <normal_fragment_maps>', '')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.roughness = roughnessFactor; material.specularColor = vec3(0.014); material.specularF90 = 0.22;')
      .replace('#include <aomap_fragment>', /* glsl */`
        reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO; reflectedLight.directDiffuse *= mix(1.0, gAO, 0.45);`);
  };
  mat.customProgramCacheKey = () => 'sol-ground-' + kind;
}

async function loadLayers(G, n = 5) {
  const N = 1024, C = new Uint8Array(N * N * 4 * n), M = new Uint8Array(N * N * 4 * n);
  const cv = document.createElement('canvas'); cv.width = N; cv.height = N * 3; const x = cv.getContext('2d', { willReadFrequently: true });
  const imgs = await Promise.all(Array.from({ length: n }, (_, i) => Promise.all([G.assets.tex(`tex/ground_c${i}.webp`, { mips: false }), G.assets.tex(`tex/ground_n${i}.webp`, { mips: false })])));
  for (let i = 0; i < n; i++) {
    const [c, m] = imgs[i];
    x.drawImage(c.image, 0, 0); C.set(x.getImageData(0, 0, N, N).data, N * N * 4 * i); await new Promise(r => setTimeout(r, 0));
    x.drawImage(m.image, 0, 0); const d = x.getImageData(0, 0, N, N * 3).data, o = N * N * 4 * i, q = N * N * 4;
    for (let k = 0; k < q; k += 4) { M[o + k] = d[k]; M[o + k + 1] = 255 - d[q + k]; M[o + k + 2] = d[q * 2 + k]; M[o + k + 3] = 255; }
    await new Promise(r => setTimeout(r, 0));
  }
  cv.width = cv.height = 0;
  const mk = (d, cs) => { const t = new THREE.DataArrayTexture(d, N, N, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = cs; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min({ low: 2, medium: 4, high: 6, ultra: 16 }[G.quality] ?? 8, G.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; }; return t; };
  return { color: mk(C, THREE.SRGBColorSpace), normal: mk(M, THREE.NoColorSpace) };
}

export async function createGroundMaterial(G, { uniforms, W, HH, L, mask, T }) {
  const layers = await loadLayers(G);
  // macro normals from the height layers, same atlas layout
  const nd = new Uint8Array(W * HH * 2);
  for (const l of L) { const n = l.n, H = l.H, k = l.q / (2 * l.step); for (let j = 0; j < n; j++) { const a = Math.max(0, j - 1) * n, b = Math.min(n - 1, j + 1) * n; for (let i = 0; i < n; i++) { const gx = (H[j * n + Math.min(n - 1, i + 1)] - H[j * n + Math.max(0, i - 1)]) * k, gz = (H[b + i] - H[a + i]) * k, r = 1 / Math.sqrt(1 + gx * gx + gz * gz), o = ((l.oy + j) * W + l.ox + i) * 2; nd[o] = (-gx * r * .5 + .5) * 255 + .5; nd[o + 1] = (-gz * r * .5 + .5) * 255 + .5; } } }
  const lin = { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: Math.min(8, G.renderer.capabilities.getMaxAnisotropy()) };
  const uNrm = T(nd, W, HH, THREE.RGFormat, THREE.UnsignedByteType, { ...lin, onUpdate: t => { t.image.data = null; } }), uMacro = T(mask.data, W, HH, THREE.RGBAFormat, THREE.UnsignedByteType, lin);
  const tracks = createTracks(G);
  Object.assign(uniforms, { uGC: { value: layers.color }, uGN: { value: layers.normal }, uNrm: { value: uNrm }, uMacro: { value: uMacro }, uTrack: { value: tracks.texture }, uTrackC: { value: tracks.center }, uTap2: { value: 60 } });
  const TAP = { low: 0, medium: 25, high: 60, ultra: 1e6 }, setQuality = q => { uniforms.uTap2.value = TAP[q] ?? 60; }; setQuality(G.quality);
  const defs = `#define SOL_N0 ${L[0].n}\n#define SOL_N1 ${L[1].n}\n#define SOL_N2 ${L[2].n}\n#define SOL_W ${W}.0\n#define SOL_H ${HH}.0\n#define SOL_DN 512\n#define SOL_DS 16.0\n`;
  const surface = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, fog: true }), depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  patch(surface, 'surface', uniforms, defs); patch(depth, 'depth', uniforms, defs);
  return { surface, depth, tracks, layers, setQuality, update: dt => tracks.update(dt) };
}
