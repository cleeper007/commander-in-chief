// HDR post pipeline: scene -> GTAO (half res) -> TAA + ambient-only AO -> resolve/sharpen -> particles (FX hook)
// -> [motion blur] -> [depth of field] -> bloom chain -> GPU auto exposure -> sun shafts -> one composite pass.
import * as THREE from 'three';
import { ATM_GLSL, ATM_UNIFORMS } from './sky.js';

const HF = THREE.HalfFloatType, sat = x => x < 0 ? 0 : x > 1 ? 1 : x;
const TIERS = {
  low: { taa: false, msaa: 2, ao: null, bloom: 4, b0: 2, shafts: 0, ca: 0, dof: 16 },
  medium: { taa: true, msaa: 0, ao: [1, 4], contact: 5, bloom: 4, b0: 2, shafts: 0, ca: 1, dof: 24 },
  high: { taa: true, msaa: 0, ao: [2, 5], contact: 9, bloom: 6, shafts: 14, ca: 1, dof: 36 },
  ultra: { taa: true, msaa: 0, ao: [3, 6], contact: 12, bloom: 6, shafts: 22, ca: 1, dof: 60 },
};
const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const COMMON = /* glsl */`
precision highp float; precision highp int; varying vec2 vUv;
uniform vec4 uProj;  // P00, P11, P20, P21 (jittered)
uniform vec2 uNF;
float lin(float d) { return uNF.x * uNF.y / max(uNF.y - d * (uNF.y - uNF.x), 1e-6); }
vec3 vpos(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0 + uProj.zw) / uProj.xy * z, -z); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 safe(vec3 c) { return (c.r + c.g + c.b < 1e6) ? max(c, vec3(0.0)) : vec3(0.0); }
`;

const AO_FRAG = COMMON + /* glsl */`
uniform sampler2D uDepth; uniform vec2 uTexel; uniform float uFrame; uniform vec4 uSunV; // view-space sun, strength
float zAt(vec2 uv) { return lin(textureLod(uDepth, uv, 0.0).r); }
void main() {
  float d0 = textureLod(uDepth, vUv, 0.0).r, z = lin(d0);
  if (d0 >= 1.0 || z > 140.0) { gl_FragColor = vec4(1.0, min(z, 6e4), 1.0, 1.0); return; }
  vec3 P = vpos(vUv, z);
  // normal from depth, taking the flatter side of each axis so silhouettes stay clean
  vec2 e = uTexel;
  float zl = zAt(vUv - vec2(e.x, 0.0)), zr = zAt(vUv + vec2(e.x, 0.0)), zb = zAt(vUv - vec2(0.0, e.y)), zt = zAt(vUv + vec2(0.0, e.y));
  vec3 dx = abs(zr - z) < abs(zl - z) ? vpos(vUv + vec2(e.x, 0.0), zr) - P : P - vpos(vUv - vec2(e.x, 0.0), zl);
  vec3 dy = abs(zt - z) < abs(zb - z) ? vpos(vUv + vec2(0.0, e.y), zt) - P : P - vpos(vUv - vec2(0.0, e.y), zb);
  vec3 N = normalize(cross(dx, dy)), V = normalize(-P);
  float R = 0.42 + z * 0.028;
  float pr = clamp(R * uProj.y * 0.5 / z / e.y, 3.0, 54.0); // radius in half-res pixels
  float n1 = ign(gl_FragCoord.xy + 5.588238 * uFrame), n2 = ign(gl_FragCoord.yx + 13.7 + 5.588238 * uFrame);
  float vis = 0.0;
  for (int s = 0; s < AO_SLICES; s++) {
    float phi = (float(s) + n1) * 3.14159265 / float(AO_SLICES);
    vec2 om = vec2(cos(phi), sin(phi));
    vec3 dir = vec3(om, 0.0), ortho = dir - dot(dir, V) * V, axis = normalize(cross(dir, V));
    vec3 pn = N - axis * dot(N, axis); float pl = length(pn);
    float cn = clamp(dot(pn, V) / max(pl, 1e-4), -1.0, 1.0);
    float n = sign(dot(ortho, pn)) * acos(cn);
    float h0 = cos(n + 1.5707963), h1 = cos(n - 1.5707963), lo0 = h0, lo1 = h1;
    for (int i = 0; i < AO_STEPS; i++) {
      float t = (float(i) + n2) / float(AO_STEPS); t = t * t * pr + 1.0;
      vec2 o = om * t * e;
      vec3 a = vpos(vUv + o, zAt(vUv + o)) - P, b = vpos(vUv - o, zAt(vUv - o)) - P;
      float la = length(a), lb = length(b);
      h0 = max(h0, mix(lo0, dot(a / la, V), clamp(1.6 - 1.6 * la / R, 0.0, 1.0)));
      h1 = max(h1, mix(lo1, dot(b / lb, V), clamp(1.6 - 1.6 * lb / R, 0.0, 1.0)));
    }
    float a0 = n + max(-acos(clamp(h1, -1.0, 1.0)) - n, -1.5707963), a1 = n + min(acos(clamp(h0, -1.0, 1.0)) - n, 1.5707963);
    float sn = sin(n);
    vis += pl * 0.25 * ((cn + 2.0 * a0 * sn - cos(2.0 * a0 - n)) + (cn + 2.0 * a1 * sn - cos(2.0 * a1 - n)));
  }
  vis = clamp(vis / float(AO_SLICES), 0.0, 1.0);
  if (!(vis >= 0.0)) vis = 1.0;
  // contact shadow: a short march towards the sun picks up what the shadow maps are too coarse for (pebbles, boot soles, cables)
  float con = 1.0;
#ifdef CONTACT
  float nl = dot(N, uSunV.xyz);
  if (uSunV.w > 0.0 && z < 60.0 && nl > 0.02) {
    float len = min(0.10 + 0.022 * z, 0.7), best = 0.0; vec3 st = uSunV.xyz * len / float(CONTACT), p = P + N * (0.0022 * z + 0.002) * (1.0 + 1.5 * (1.0 - nl));
    for (int i = 0; i < CONTACT; i++) {
      float f = (float(i) + n2) / float(CONTACT); vec3 q = p + uSunV.xyz * len * f * f; if (q.z > -uNF.x * 1.5) break;
      vec2 uv = ((q.xy / -q.z) * uProj.xy - uProj.zw) * 0.5 + 0.5; if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break;
      float dz = -q.z - zAt(uv); // how far behind the visible surface the ray runs
      if (dz > 0.0012 * z && dz < len * 0.55 + 0.004 * z) best = max(best, 1.0 - f * f * 0.75);
    }
    con = 1.0 - best * uSunV.w * smoothstep(60.0, 30.0, z) * smoothstep(0.02, 0.10, nl);
  }
#endif
  gl_FragColor = vec4(mix(vis, 1.0, smoothstep(80.0, 140.0, z)), z, con, 1.0);
}`;
const AOBLUR_FRAG = COMMON + /* glsl */`
uniform sampler2D uAO; uniform vec2 uTexel;
void main() {
  vec3 c = textureLod(uAO, vUv, 0.0).rgb; float s = c.r, w = 1.0, o = c.b * 2.0, wo = 2.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    if (x == 0 && y == 0) continue;
    vec3 q = textureLod(uAO, vUv + vec2(float(x), float(y)) * 1.5 * uTexel, 0.0).rgb;
    float k = exp(-abs(q.g - c.g) / (0.02 * c.g + 0.02)); s += q.r * k; w += k; if (x == 0 || y == 0) { o += q.b * k; wo += k; }
  }
  gl_FragColor = vec4(s / w, c.g, o / wo, 1.0);
}`;

const TAA_FRAG = COMMON + ATM_GLSL + /* glsl */`
uniform sampler2D uColor, uDepth, uHist, uAO, uExpo;
uniform mat4 uReproj;    // camera-relative (current axes, world) -> previous clip
uniform mat3 uViewInv;
uniform vec3 uCamDelta, uDynDelta; uniform vec2 uTexel, uJitter; uniform float uReset, uCamY, uMaxN;
vec3 toY(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 fromY(vec3 c) { float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }
vec2 aoAt(vec2 uv, float z) { // ambient visibility, contact shadow
#ifdef HAS_AO
  vec2 sz = vec2(textureSize(uAO, 0)), p = uv * sz - 0.5, b = floor(p), f = p - b; vec2 s = vec2(0.0); float w = 0.0;
  for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1), float(i >> 1)); vec3 q = texelFetch(uAO, clamp(ivec2(b + o), ivec2(0), ivec2(sz) - 1), 0).rgb; vec2 m = mix(1.0 - f, f, o); float k = (m.x * m.y + 0.02) / (0.004 * z + abs(q.g - z)); s += q.rb * k; w += k; }
  return s / w;
#else
  return vec2(1.0);
#endif
}
vec4 hist(vec2 uv) { // 5-tap Catmull-Rom keeps pebbles crisp while moving
  vec2 s = vec2(textureSize(uHist, 0)), p = uv * s, c = floor(p - 0.5) + 0.5, f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2;
  vec2 t0 = (c - 1.0) / s, t3 = (c + 2.0) / s, t12 = (c + w2 / w12) / s;
  float a = w12.x * w0.y, b = w0.x * w12.y, m = w12.x * w12.y, d = w3.x * w12.y, e = w12.x * w3.y;
  vec4 r = textureLod(uHist, vec2(t12.x, t0.y), 0.0) * a + textureLod(uHist, vec2(t0.x, t12.y), 0.0) * b + textureLod(uHist, t12, 0.0) * m + textureLod(uHist, vec2(t3.x, t12.y), 0.0) * d + textureLod(uHist, vec2(t12.x, t3.y), 0.0) * e;
  return max(r / (a + b + m + d + e), vec4(0.0));
}
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy), hi = textureSize(uColor, 0) - 1;
  float ex = max(texelFetch(uExpo, ivec2(0), 0).r, 1e-3);
  vec4 c0 = texelFetch(uColor, ip, 0);
  float dn = 1.0; ivec2 best = ip; vec3 m1 = vec3(0.0), m2 = vec3(0.0), mn = vec3(1e9), mx = vec3(-1e9);
  vec3 acc = vec3(0.0); float aw = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(ip + ivec2(x, y), ivec2(0), hi);
    float d = texelFetch(uDepth, q, 0).r; if (d < dn) { dn = d; best = q; }
    vec3 s = safe(texelFetch(uColor, q, 0).rgb) * ex; s = toY(s / (1.0 + luma(s)));
    m1 += s; m2 += s * s; mn = min(mn, s); mx = max(mx, s);
    vec2 r = vec2(float(x), float(y)) - uJitter; float w = exp(-2.2 * dot(r, r)); acc += s * w; aw += w; // reconstruct at the pixel centre
  }
  vec3 cur = acc / aw;
  float d0 = texelFetch(uDepth, ip, 0).r, z0 = lin(d0);
  float amb = c0.a >= 0.505 ? (c0.a - 0.51) / 0.49 : c0.a / 0.49;
  float ao = 1.0;
  if (d0 < 1.0) {
    vec2 av = aoAt(vUv, z0);
    vec3 T; atmHaze(uViewInv * vpos(vUv, z0), uCamY, T);
    ao = mix(1.0, pow(av.x, 1.7), clamp(amb * 0.90 + 0.18, 0.0, 1.0) * T.g) * mix(1.0, av.y, clamp(1.0 - amb, 0.0, 1.0) * T.g);
  }
  // reproject through the nearest surface in the 3x3 so edges move with the object in front
  bool dyn = texelFetch(uColor, best, 0).a < 0.505;
  vec3 rel = uViewInv * vpos(vUv, lin(min(dn, 0.9999999)));
  vec4 pc = dn >= 1.0 ? uReproj * vec4(rel, 0.0) : uReproj * vec4(rel + uCamDelta - (dyn ? uDynDelta : vec3(0.0)), 1.0);
  vec2 pu = pc.xy / pc.w * 0.5 + 0.5 + uJitter * uTexel; // the reconstructed point sits one jitter away from the pixel centre
  bool ok = uReset < 0.5 && pc.w > 0.0 && all(greaterThan(pu, vec2(0.0))) && all(lessThan(pu, vec2(1.0)));
  float n = 0.0;
  // tone-weighted space already divides by 1+luma; AO multiplies in linear, so fold it in before blending
  vec3 lc = fromY(cur); lc = lc / max(1.0 - luma(lc), 0.02) * ao; cur = toY(lc / (1.0 + luma(lc)));
  m1 /= 9.0; m2 /= 9.0;
  vec3 sd = sqrt(max(m2 - m1 * m1, vec3(0.0))) * ao; m1 *= ao; mn *= ao; mx *= ao;
  if (ok) {
    vec4 h = hist(pu); vec3 hc = h.rgb * ex; hc = toY(hc / (1.0 + luma(hc)));
    vec2 vel = (pu - vUv) / uTexel; float sp = length(vel);
    float g = mix(1.6, 1.0, clamp(sp * 0.25, 0.0, 1.0)); if (dyn) g = 0.9;
    vec3 lo = max(m1 - sd * g, mn) - 0.004, hiC = min(m1 + sd * g, mx) + 0.004; lo.x *= 0.95; hiC.x *= 1.05;
    lo = min(lo, cur); hiC = max(hiC, cur);
    vec3 cc = 0.5 * (lo + hiC), he = 0.5 * (hiC - lo) + 1e-4, v = hc - cc, a = abs(v / he);
    float ma = max(a.x, max(a.y, a.z)); vec3 hcl = ma > 1.0 ? cc + v / ma : hc;
    n = min(h.a, uMaxN); if (ma > 1.0) n *= clamp(1.6 - 0.35 * ma, 0.15, 1.0);
    if (dyn) n = min(n, 5.0);
    n = min(n, mix(uMaxN, 9.0, clamp(sp * 0.1, 0.0, 1.0)));
    cur = mix(hcl, cur, 1.0 / (n + 1.0));
  }
  lc = max(fromY(cur), vec3(0.0)); lc = lc / max(1.0 - luma(lc), 0.004) / ex;
  gl_FragColor = vec4(safe(lc), n + 1.0);
}`;

const RESOLVE_FRAG = COMMON + /* glsl */`
uniform sampler2D uColor, uExpo; uniform float uSharp;
vec3 f(ivec2 p) { vec3 c = safe(texelFetch(uColor, clamp(p, ivec2(0), textureSize(uColor, 0) - 1), 0).rgb); return c; }
void main() { // contrast adaptive sharpening in a tone-compressed space
  ivec2 p = ivec2(gl_FragCoord.xy); float ex = max(texelFetch(uExpo, ivec2(0), 0).r, 1e-3);
  vec3 c = f(p);
  if (uSharp > 0.0) {
    vec3 a = f(p + ivec2(0, 1)), b = f(p - ivec2(0, 1)), d = f(p + ivec2(1, 0)), e = f(p - ivec2(1, 0));
    float lc = luma(c) * ex, k = 1.0 / (1.0 + lc);
    float la = luma(a) * ex, lb = luma(b) * ex, ld = luma(d) * ex, le = luma(e) * ex;
    la /= 1.0 + la; lb /= 1.0 + lb; ld /= 1.0 + ld; le /= 1.0 + le; float l = lc * k;
    float mn = min(l, min(min(la, lb), min(ld, le))), mx = max(l, max(max(la, lb), max(ld, le)));
    float w = -sqrt(clamp(min(mn, 1.0 - mx) / max(mx, 1e-4), 0.0, 1.0)) * mix(0.08, 0.2, uSharp);
    float s = clamp((l + (la + lb + ld + le) * w) / (1.0 + 4.0 * w), mn * 0.8, min(mx * 1.12, 0.999));
    c *= (s / max(1.0 - s, 1e-3)) / max(lc, 1e-5);
  }
  gl_FragColor = vec4(min(c, vec3(6e4)), 1.0);
}`;

const DOWN_FRAG = COMMON + /* glsl */`
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uFirst;
vec3 t(float x, float y) { return safe(textureLod(uTex, vUv + vec2(x, y) * uTexel, 0.0).rgb); }
vec3 kar(vec3 c) { return c / (1.0 + luma(c) * 0.25); }
void main() {
  vec3 a = t(-2., 2.), b = t(0., 2.), c = t(2., 2.), d = t(-2., 0.), e = t(0., 0.), f = t(2., 0.), g = t(-2., -2.), h = t(0., -2.), i = t(2., -2.), j = t(-1., 1.), k = t(1., 1.), l = t(-1., -1.), m = t(1., -1.);
  vec3 r;
  if (uFirst > 0.5) { // Karis weights stop single hot pixels from flickering the bloom
    vec3 s = kar((j + k + l + m) * 0.25) * 0.5 + (kar((a + b + d + e) * 0.25) + kar((b + c + e + f) * 0.25) + kar((d + e + g + h) * 0.25) + kar((e + f + h + i) * 0.25)) * 0.125;
    r = s / max(1.0 - 0.25 * luma(s), 0.001);
  } else r = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  gl_FragColor = vec4(min(r, vec3(6e4)), 1.0);
}`;
const UP_FRAG = COMMON + /* glsl */`
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uMix;
vec3 t(float x, float y) { return textureLod(uTex, vUv + vec2(x, y) * uTexel, 0.0).rgb; }
void main() { gl_FragColor = vec4((t(0., 0.) * 4. + (t(-1., 0.) + t(1., 0.) + t(0., 1.) + t(0., -1.)) * 2. + t(-1., -1.) + t(1., -1.) + t(-1., 1.) + t(1., 1.)) / 16.0, uMix); }`;
const LUM_FRAG = COMMON + /* glsl */`
uniform sampler2D uTex;
void main() { // centre weighted, sky counts a little less than ground
  float l = clamp(luma(safe(textureLod(uTex, vUv, 0.0).rgb)), 1e-5, 60.0);
  vec2 p = vUv - vec2(0.5, 0.45); float w = 0.25 + exp(-dot(p, p) * 7.0); w *= mix(1.0, 0.4, smoothstep(0.5, 0.85, vUv.y));
  gl_FragColor = vec4(log2(l) * w, w, 0.0, 1.0);
}`;
const ADAPT_FRAG = COMMON + /* glsl */`
uniform sampler2D uLum, uPrev; uniform vec4 uRate; // up, down, reset, -
void main() {
  vec2 s = textureLod(uLum, vec2(0.5), 12.0).rg; float avg = exp2(s.r / max(s.g, 1e-4));
  // partial adaptation: nights stay dark, just readable
  float tgt = clamp(1.32 * pow(max(avg, 1e-5) / 0.36, -0.68), 0.25, 38.0);
  float pr = textureLod(uPrev, vec2(0.5), 0.0).r;
  if (!(pr > 0.0) || uRate.z > 0.5) pr = tgt;
  float r = tgt < pr ? uRate.x : uRate.y;
  gl_FragColor = vec4(exp2(mix(log2(pr), log2(tgt), r)), avg, 0.0, 1.0);
}`;
const SHAFT_FRAG = COMMON + /* glsl */`
uniform sampler2D uDepth; uniform vec2 uSun; uniform float uFrame;
void main() {
  vec2 st = (uSun - vUv); float len = length(st); st *= min(1.0, 0.75 / max(len, 1e-3)) / float(SH_N);
  float j = ign(gl_FragCoord.xy + 5.588238 * uFrame), s = 0.0, w = 0.0, k = 1.0; vec2 p = vUv + st * j;
  for (int i = 0; i < SH_N; i++) {
    float o = any(lessThan(p, vec2(0.0))) || any(greaterThan(p, vec2(1.0))) ? 0.7 : step(0.99999, textureLod(uDepth, p, 0.0).r);
    s += o * k; w += k; k *= 0.965; p += st;
  }
  gl_FragColor = vec4(s / w, 0.0, 0.0, 1.0);
}`;
const MB_FRAG = COMMON + /* glsl */`
uniform sampler2D uColor, uDepth; uniform mat4 uReproj; uniform mat3 uViewInv; uniform vec3 uCamDelta; uniform float uAmt, uFrame;
void main() {
  float d = textureLod(uDepth, vUv, 0.0).r; vec3 rel = uViewInv * vpos(vUv, lin(min(d, 0.9999999)));
  vec4 pc = d >= 1.0 ? uReproj * vec4(rel, 0.0) : uReproj * vec4(rel + uCamDelta, 1.0);
  vec2 v = (vUv - (pc.xy / pc.w * 0.5 + 0.5)) * uAmt; v *= min(1.0, 0.05 / max(length(v), 1e-5));
  float j = ign(gl_FragCoord.xy + 5.588238 * uFrame) - 0.5; vec3 s = vec3(0.0);
  for (int i = 0; i < 9; i++) s += safe(textureLod(uColor, vUv + v * ((float(i) + j) / 8.0 - 0.5), 0.0).rgb);
  gl_FragColor = vec4(s / 9.0, 1.0);
}`;
const COC_FN = /* glsl */`uniform vec3 uDof; // focus distance, aperture scale (uv height), max coc
float coc(float z) { return clamp((z - uDof.x) / max(z, 1e-3) * uDof.y, -uDof.z, uDof.z); }
`;
const DOFPRE_FRAG = COMMON + COC_FN + /* glsl */`
uniform sampler2D uColor, uDepth; uniform vec2 uTexel;
void main() {
  vec3 s = vec3(0.0); float w = 0.0, c = 0.0, best = 1e9;
  for (int i = 0; i < 4; i++) { vec2 o = vUv + (vec2(float(i & 1), float(i >> 1)) - 0.5) * uTexel; float q = coc(lin(textureLod(uDepth, o, 0.0).r)); vec3 a = safe(textureLod(uColor, o, 0.0).rgb); float k = 1.0 / (1.0 + luma(a) * 0.3); s += a * k; w += k; if (q < best) { best = q; c = q; } }
  gl_FragColor = vec4(s / w, c);
}`;
const DOF_FRAG = COMMON + COC_FN + /* glsl */`
uniform sampler2D uTex; uniform float uAspect;
void main() {
  vec4 c0 = textureLod(uTex, vUv, 0.0); vec3 s = c0.rgb; float w = 1.0, near = 0.0; float rot = ign(gl_FragCoord.xy) * 6.2831853;
  for (int i = 0; i < DOF_N; i++) {
    float r = sqrt((float(i) + 0.5) / float(DOF_N)), a = float(i) * 2.39996323 + rot; float R = r * uDof.z;
    vec4 q = textureLod(uTex, vUv + vec2(cos(a) / uAspect, sin(a)) * R, 0.0);
    float cq = q.a > 0.0 ? min(q.a, max(abs(c0.a), 0.0) + (q.a <= c0.a + 0.002 ? 1.0 : 0.0) * q.a) : -q.a; // background never bleeds over sharp foreground
    float k = smoothstep(-0.0015, 0.0015, cq - R); s += q.rgb * k; w += k; if (q.a < 0.0) near += k;
  }
  gl_FragColor = vec4(s / w, clamp(near / float(DOF_N) * 3.0, 0.0, 1.0));
}`;
const DOFMIX_FRAG = COMMON + COC_FN + /* glsl */`
uniform sampler2D uColor, uDepth, uTex;
void main() { vec3 c = textureLod(uColor, vUv, 0.0).rgb; vec4 b = textureLod(uTex, vUv, 0.0); float q = abs(coc(lin(textureLod(uDepth, vUv, 0.0).r))); gl_FragColor = vec4(mix(c, b.rgb, max(smoothstep(0.0008, 0.0035, q), b.a)), 1.0); }`;

const FINAL_FRAG = COMMON + ATM_GLSL + /* glsl */`
uniform sampler2D uColor, uBloom, uBlur, uExpo, uShaft;
uniform vec2 uRes; uniform vec3 uSunUv; uniform mat3 uViewInv;
uniform vec4 uA; // exposure mul, saturation, vignette, grain
uniform vec4 uB; // visor frost, damage, heat haze, fade
uniform vec4 uD; // bloom, ca, shafts, time
uniform vec4 uGrade; // contrast, temperature, lift, -
uniform vec3 uFadeCol;
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return vn(p) * 0.5 + vn(p * 2.1 + 3.1) * 0.27 + vn(p * 4.3 + 7.7) * 0.15 + vn(p * 9.1) * 0.08; }
// fern-like crystals: nearest edge distance of a jittered cell pattern, stretched radially
float ferns(vec2 p) { vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)), o = vec2(h2(i + g), h2(i + g + 17.3)); vec2 r = g + o - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return sqrt(b) - sqrt(a); }
vec3 agxC(vec3 x) { vec3 x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
vec3 agx(vec3 v) {
  const mat3 A = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  v = A * max(v, vec3(1e-8)); v = clamp((log2(v) + 12.47393) / 16.5, 0.0, 1.0); return agxC(v);
}
vec3 agxInv(vec3 v) { const mat3 B = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116); return B * v; }
void main() {
  vec2 uv = vUv, asp = vec2(uRes.x / uRes.y, 1.0), ctr = (uv - 0.5) * asp; float r2 = dot(ctr, ctr);
  float frost = 0.0, fr = 0.0;
  if (uB.z > 0.0) { float b = 1.0 - smoothstep(0.0, 0.62, uv.y); vec2 q = uv * asp * vec2(26.0, 34.0) - vec2(0.0, uD.w * 2.2); uv += (vec2(vn(q), vn(q + 31.7)) - 0.5) * 0.0045 * uB.z * b; }
  if (uB.x > 0.0) {
    float edge = max(length(ctr * vec2(0.82, 1.12)) , 0.0);
    float cr = fbm(uv * asp * 5.0 + 2.0);
    float reach = mix(1.25, 0.30, pow(uB.x, 0.8));
    fr = smoothstep(reach, reach + 0.55, edge + (cr - 0.5) * 0.55);
    float x = ferns(uv * asp * 13.0 + (cr - 0.5) * 2.2), y = ferns(uv * asp * 37.0 + cr * 3.0);
    frost = fr * (0.45 + 0.55 * smoothstep(0.35, 0.0, x)) * (0.75 + 0.25 * smoothstep(0.3, 0.0, y));
    uv += (vec2(x, y) - 0.35) * 0.012 * fr;
  }
  uv = clamp(uv, vec2(0.0005), vec2(0.9995));
  vec3 c = safe(textureLod(uColor, uv, 0.0).rgb);
#ifdef USE_CA
  vec2 o = (uv - 0.5) * r2 * 0.0042 * (uD.y + uB.y * 2.0);
  c.r = min(textureLod(uColor, uv + o, 0.0).r, 6e4); c.b = min(textureLod(uColor, uv - o, 0.0).b, 6e4);
#endif
  vec3 bl = safe(textureLod(uBloom, uv, 0.0).rgb);
  c = mix(c, bl, uD.x);
  if (fr > 0.0) c = mix(c, safe(textureLod(uBlur, uv, 0.0).rgb), clamp(fr * 1.3, 0.0, 0.96));
#ifdef USE_SHAFTS
  if (uD.z > 0.0) { // light scattered by the dust between us and the sun, minus what terrain blocks
    float sh = textureLod(uShaft, uv, 0.0).r; vec3 vd = normalize(uViewInv * vec3((uv * 2.0 - 1.0 + uProj.zw) / uProj.xy, -1.0));
    float mu = clamp(dot(vd, uAtm[0].xyz), 0.0, 1.0); vec3 gl = uAtm[3].rgb * pow(mu, 6.0) * 0.6 + uAtm[4].rgb * pow(mu, 60.0) * 0.35;
    c += gl * sh * uD.z;
  }
#endif
  float ex = max(texelFetch(uExpo, ivec2(0), 0).r, 1e-3) * uA.x;
  c *= ex;
  if (frost > 0.0) { vec3 ice = vec3(0.80, 0.88, 0.93) * (0.10 + 0.55 * min(luma(bl) * ex * 1.4, 1.0)); c = mix(c, ice + c * 0.35, clamp(frost * 0.85, 0.0, 0.92)); }
  c *= mix(1.0, 1.0 / (1.0 + r2 * 1.1), uA.z); // lens falloff in linear light
  if (uB.y > 0.0) { float e = smoothstep(0.18, 0.95, r2 * 1.5 + 0.10); c = mix(c, vec3(luma(c)) * vec3(1.0, 0.72, 0.62), uB.y * 0.45); c *= 1.0 - e * uB.y * 0.85; c += vec3(0.16, 0.012, 0.006) * e * uB.y; }
  // tone: AgX with a gentle look; whites roll off cream instead of clipping orange
  vec3 v = agx(c);
  float l = luma(v);
  v = pow(max(v, vec3(0.0)), vec3(uGrade.x)) ;
  v = mix(vec3(luma(v)), v, uA.y * 0.97);
  v = agxInv(v);
  v = pow(max(v, vec3(0.0)), vec3(2.2));                      // display linear
  float wm = smoothstep(-0.15, 0.25, (v.r - v.b) / max(v.r + v.b, 1e-4));
  v *= vec3(mix(0.97, 1.035, wm) + 0.05 * uGrade.y, mix(1.0, 0.965, wm), 1.0 - 0.07 * uGrade.y); // butterscotch rather than olive
  float dl = luma(v); v *= mix(vec3(0.97, 0.995, 1.05), vec3(1.0), smoothstep(0.0, 0.12, dl)); // a breath of cool in the deepest shade
  v = clamp(v, 0.0, 1.0);
  v = mix(v * 12.92, 1.055 * pow(v, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, v));
  float t = floor(uD.w * 24.0);
  float g = h2(gl_FragCoord.xy + fract(t * 0.1371) * 917.0) + h2(gl_FragCoord.yx * 1.7 + fract(t * 0.317) * 517.0) - 1.0;
  v += g * uA.w * (0.35 + 0.65 * (1.0 - smoothstep(0.1, 0.9, l)));
  v = mix(v, uFadeCol, uB.w);
  v += (h2(gl_FragCoord.xy + 7.7) + h2(gl_FragCoord.yx + 3.3) - 1.0) / 255.0;
  gl_FragColor = vec4(clamp(v, 0.0, 1.0), 1.0);
}`;

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export async function createPost(G) {
  const { renderer } = G;
  renderer.info.autoReset = false; // counts cover the whole frame, shadows and passes included
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const quad = new THREE.Mesh(geo), qcam = new THREE.Camera(); quad.frustumCulled = false;
  const shared = { uProj: { value: new THREE.Vector4(1, 1, 0, 0) }, uNF: { value: new THREE.Vector2(.1, 1000) }, uFrame: { value: 0 }, uViewInv: { value: new THREE.Matrix3() }, uReproj: { value: new THREE.Matrix4() }, uCamDelta: { value: new THREE.Vector3() }, uExpo: { value: null }, uDepth: { value: null } };
  const mk = (frag, uniforms = {}, defines = {}, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms: { ...shared, ...uniforms }, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, ...extra });
  const u = v => ({ value: v }), v2 = () => u(new THREE.Vector2());
  function draw(mat, rt) { quad.material = mat; renderer.setRenderTarget(rt); renderer.render(quad, qcam); }
  const RT = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: HF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, ...o });

  let tier = TIERS[G.quality] ?? TIERS.high, M = {}, T = {}, W = 1, H = 1, frame = 0, reset = true, since = 0;
  const state = {
    exposure: 1, saturation: 1.1, contrast: 1.42, temperature: 0, vignette: .32, grain: .016, sharpen: .45, bloom: .055, ca: .5, shafts: 1, contact: 1, motionBlur: 0,
    visorFrost: 0, damage: 0, heatHaze: 0, fade: 0, fadeColor: [0.02, 0.014, 0.01], dof: { on: false, focus: 5, aperture: .5 },
  };
  const expo = [RT(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), RT(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })];
  const lumRT = RT(64, 64, { generateMipmaps: true, minFilter: THREE.LinearMipmapNearestFilter });
  let ei = 0;

  function materials() {
    for (const k in M) M[k].dispose();
    M = {
      taa: mk(TAA_FRAG, { ...ATM_UNIFORMS, uColor: u(null), uHist: u(null), uAO: u(null), uDynDelta: u(new THREE.Vector3()), uTexel: v2(), uJitter: v2(), uReset: u(1), uCamY: u(0), uMaxN: u(18) }, tier.ao ? { HAS_AO: 1 } : {}),
      resolve: mk(RESOLVE_FRAG, { uColor: u(null), uSharp: u(0) }),
      down: mk(DOWN_FRAG, { uTex: u(null), uTexel: v2(), uFirst: u(0) }),
      up: mk(UP_FRAG, { uTex: u(null), uTexel: v2(), uMix: u(.6) }, {}, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, transparent: true }),
      lum: mk(LUM_FRAG, { uTex: u(null) }), adapt: mk(ADAPT_FRAG, { uLum: u(lumRT.texture), uPrev: u(null), uRate: u(new THREE.Vector4()) }),
      final: mk(FINAL_FRAG, { ...ATM_UNIFORMS, uColor: u(null), uBloom: u(null), uBlur: u(null), uShaft: u(null), uRes: v2(), uSunUv: u(new THREE.Vector3()), uA: u(new THREE.Vector4()), uB: u(new THREE.Vector4()), uD: u(new THREE.Vector4()), uGrade: u(new THREE.Vector4()), uFadeCol: u(new THREE.Vector3()) }, { ...(tier.ca ? { USE_CA: 1 } : {}), ...(tier.shafts ? { USE_SHAFTS: 1 } : {}) }),
      mb: mk(MB_FRAG, { uColor: u(null), uAmt: u(0) }),
      dofPre: mk(DOFPRE_FRAG, { uColor: u(null), uTexel: v2(), uDof: u(new THREE.Vector3()) }), dof: mk(DOF_FRAG, { uTex: u(null), uAspect: u(1), uDof: u(new THREE.Vector3()) }, { DOF_N: tier.dof }), dofMix: mk(DOFMIX_FRAG, { uColor: u(null), uTex: u(null), uDof: u(new THREE.Vector3()) }),
    };
    if (tier.ao) { M.ao = mk(AO_FRAG, { uTexel: v2(), uSunV: u(new THREE.Vector4()) }, { AO_SLICES: tier.ao[0], AO_STEPS: tier.ao[1], CONTACT: tier.contact }); M.aoBlur = mk(AOBLUR_FRAG, { uAO: u(null), uTexel: v2() }); }
    if (tier.shafts) M.shaft = mk(SHAFT_FRAG, { uSun: v2() }, { SH_N: tier.shafts });
  }
  const buf = new THREE.Vector2();
  function targets() {
    renderer.getDrawingBufferSize(buf); if (buf.x === W && buf.y === H && T.scene) return;
    for (const k in T) (Array.isArray(T[k]) ? T[k] : [T[k]]).forEach(t => { t?.depthTexture?.dispose(); t?.dispose(); });
    W = buf.x; H = buf.y; T = {};
    const depth = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); depth.minFilter = depth.magFilter = THREE.NearestFilter;
    T.scene = RT(W, H, { depthBuffer: true, depthTexture: depth, samples: tier.msaa, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); shared.uDepth.value = depth;
    T.color = RT(W, H);
    if (tier.taa) T.hist = [RT(W, H), RT(W, H)];
    if (tier.ao) { const o = { format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }; T.ao = [RT(Math.ceil(W / 2), Math.ceil(H / 2), o), RT(Math.ceil(W / 2), Math.ceil(H / 2), o)]; }
    if (tier.shafts) T.shaft = RT(W / 4, H / 4, { type: THREE.UnsignedByteType, format: THREE.RedFormat });
    T.bloom = []; let w = tier.b0 ? W >> 1 : W, h = tier.b0 ? H >> 1 : H; for (let i = 0; i < tier.bloom; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); T.bloom.push(RT(w, h)); }
    reset = true;
  }

  const projBase = new THREE.Matrix4(), prevVP = new THREE.Matrix4(), curVP = new THREE.Matrix4(), rotV = new THREE.Matrix4(), camPos = new THREE.Vector3(), prevCam = new THREE.Vector3(), dynPrev = new THREE.Vector3(), dynPos = new THREE.Vector3(), tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), prevFwd = new THREE.Vector3();

  // --- dynamic resolution, by wall clock
  const steps = [1, .86, .74, .64, .55], times = new Float32Array(41); let si = 0, tn = 0, ema = 0, lastT = 0, hold = 3, good = 0, slow = 0, upWait = 8, triedUp = -1e9;
  const drs = !G.shot && !G.params.has('nodrs');
  for (const e of ['ready', 'resume']) G.events.on(e, () => { hold = 3; lastT = tn = 0; }); // compiles and uploads are not a frame rate
  function dynRes() { // median of the last frames, so single shader or GC spikes never cost sharpness
    if (!drs || document.hidden || G.paused) { lastT = 0; return; }
    const now = performance.now(), ms = now - lastT, first = !lastT; lastT = now; if (first || ms > 250 || ms <= 0) return;
    if (hold > 0) { hold -= ms / 1000; tn = 0; return; }
    times[tn % 41] = ms; if (++tn < 41) return;
    if (tn % 8 === 0) ema = times.slice().sort()[20];
    if (!ema) return;
    if (ema > 21.5) {
      good = 0;
      if (si < steps.length - 1) { if (now - triedUp < 6000) upWait = Math.min(upWait * 2, 120); si++; apply(); }
      else if ((slow += ms / 1000) > 5) { slow = -30; G.events.emit('slow', ema); }
    } else { slow = Math.min(slow, 0); if (ema < 17.6 && si > 0) { good += ms / 1000; if (good > upWait) { good = 0; si--; triedUp = now; apply(); } } else good = 0; }
  }
  function apply() { G.resScale = steps[si]; hold = 1.2; ema = tn = 0; G.resize?.(); }

  function render(dt) {
    dynRes(); targets();
    const cam = G.camera, sc = G.scene; frame++; since++;
    renderer.info.reset(); renderer.autoClear = true;
    cam.updateMatrixWorld();
    camPos.setFromMatrixPosition(cam.matrixWorld); fwd.set(0, 0, -1).transformDirection(cam.matrixWorld);
    if (reset || camPos.distanceTo(prevCam) > 6 || fwd.dot(prevFwd) < .75) { reset = true; since = 0; }
    // --- scene, jittered
    let jx = 0, jy = 0; projBase.copy(cam.projectionMatrix);
    if (tier.taa) { const n = (since % 16) + 1; jx = halton(n, 2) - .5; jy = halton(n, 3) - .5; cam.projectionMatrix.elements[8] += 2 * jx / W; cam.projectionMatrix.elements[9] += 2 * jy / H; }
    const p = cam.projectionMatrix.elements; shared.uProj.value.set(p[0], p[5], p[8], p[9]); shared.uNF.value.set(cam.near, cam.far); shared.uFrame.value = tier.taa ? frame % 32 : 0;
    shared.uViewInv.value.setFromMatrix4(cam.matrixWorld);
    cam.userData.main = true;
    renderer.setRenderTarget(T.scene); renderer.clear(); renderer.render(sc, cam);
    cam.projectionMatrix.copy(projBase);
    renderer.autoClear = false;
    // --- reprojection
    rotV.copy(cam.matrixWorldInverse).setPosition(0, 0, 0); curVP.multiplyMatrices(projBase, rotV);
    shared.uReproj.value.copy(prevVP); shared.uCamDelta.value.subVectors(camPos, prevCam);
    if (G.rover?.driving || G.rover?.occupied) dynPos.copy(G.rover.pos ?? dynPos); else if (G.player?.pos) dynPos.copy(G.player.pos);
    const old = ei; ei ^= 1; shared.uExpo.value = expo[old].texture;
    let src = T.scene;
    if (tier.ao) {
      tmp.copy(G.sun.dir).transformDirection(cam.matrixWorldInverse); M.ao.uniforms.uSunV.value.set(tmp.x, tmp.y, tmp.z, G.sun.light?.intensity > .01 ? .85 * state.contact * sat(G.sun.dir.y * 12) : 0);
      M.ao.uniforms.uTexel.value.set(1 / T.ao[0].width, 1 / T.ao[0].height); draw(M.ao, T.ao[0]);
      M.aoBlur.uniforms.uAO.value = T.ao[0].texture; M.aoBlur.uniforms.uTexel.value.set(1 / T.ao[0].width, 1 / T.ao[0].height); draw(M.aoBlur, T.ao[1]);
    }
    if (tier.taa) {
      const m = M.taa.uniforms, a = T.hist[frame & 1], b = T.hist[(frame + 1) & 1];
      m.uColor.value = T.scene.texture; m.uHist.value = b.texture; m.uAO.value = tier.ao ? T.ao[1].texture : null; m.uTexel.value.set(1 / W, 1 / H); m.uJitter.value.set(-jx, -jy); m.uReset.value = reset ? 1 : 0; m.uCamY.value = camPos.y;
      m.uDynDelta.value.subVectors(dynPos, dynPrev); if (m.uDynDelta.value.lengthSq() > 9) m.uDynDelta.value.set(0, 0, 0);
      draw(M.taa, a); src = a;
    }
    M.resolve.uniforms.uColor.value = src.texture; M.resolve.uniforms.uSharp.value = tier.taa ? state.sharpen : 0; draw(M.resolve, T.color);
    let col = T.color;
    if (G.fx?.render) { try { G.fx.render(renderer, T.color, T.scene.depthTexture); } catch (e) { if (!render.err) { render.err = 1; console.error('[post] fx.render', e); } } renderer.autoClear = false; }
    // --- optional lens effects
    const swap = () => { T.tmp ??= RT(W, H); const o = col === T.color ? T.tmp : T.color; return o; };
    if (state.motionBlur > 0 && !reset) { const m = M.mb.uniforms; m.uColor.value = col.texture; m.uAmt.value = state.motionBlur * Math.min(2, (1 / 60) / Math.max(dt, 1e-3)) * .5; const o = swap(); draw(M.mb, o); col = o; }
    if (state.dof.on && state.dof.aperture > 0) {
      T.dof ??= [RT(W / 2, H / 2), RT(W / 2, H / 2)]; const f = Math.max(.2, state.dof.focus), k = [f, state.dof.aperture * .028 * Math.min(1.6, 5 / f + .35), .022];
      for (const m of [M.dofPre, M.dof, M.dofMix]) m.uniforms.uDof.value.set(...k);
      M.dofPre.uniforms.uColor.value = col.texture; M.dofPre.uniforms.uTexel.value.set(1 / W, 1 / H); draw(M.dofPre, T.dof[0]);
      M.dof.uniforms.uTex.value = T.dof[0].texture; M.dof.uniforms.uAspect.value = W / H; draw(M.dof, T.dof[1]);
      const o = swap(); M.dofMix.uniforms.uColor.value = col.texture; M.dofMix.uniforms.uTex.value = T.dof[1].texture; draw(M.dofMix, o); col = o;
    }
    // --- bloom
    let inp = col; T.bloom.forEach((t, i) => { const m = M.down.uniforms; m.uTex.value = inp.texture; const k = !i && tier.b0 ? 2 : 1; m.uTexel.value.set(k / inp.width, k / inp.height); m.uFirst.value = i ? 0 : 1; draw(M.down, t); inp = t; });
    // --- exposure
    M.lum.uniforms.uTex.value = T.bloom[tier.b0 ? 1 : 2].texture; draw(M.lum, lumRT);
    M.adapt.uniforms.uPrev.value = expo[old].texture; M.adapt.uniforms.uRate.value.set(1 - Math.exp(-dt * 2.2), 1 - Math.exp(-dt * .9), G.shot || frame < 4 ? 1 : 0, 0); draw(M.adapt, expo[ei]); shared.uExpo.value = expo[ei].texture;
    for (let i = T.bloom.length - 1; i > 0; i--) { const m = M.up.uniforms; m.uTex.value = T.bloom[i].texture; m.uTexel.value.set(1 / T.bloom[i].width, 1 / T.bloom[i].height); m.uMix.value = i > 3 ? .62 : .52; draw(M.up, T.bloom[i - 1]); }
    // --- shafts
    let sh = 0; tmp.copy(G.sun.dir);
    if (tier.shafts && state.shafts > 0) {
      const facing = tmp.dot(fwd);
      if (facing > .05 && tmp.y > -.05 && G.sun.light?.intensity > .01) {
        const v = tmp.clone().applyMatrix4(curVP), sx = v.x / facing, sy = v.y / facing; tmp.set(sx, sy, 0);
        const q = new THREE.Vector4(G.sun.dir.x, G.sun.dir.y, G.sun.dir.z, 0).applyMatrix4(curVP); const X = q.x / q.w * .5 + .5, Y = q.y / q.w * .5 + .5;
        const off = Math.max(0, Math.abs(X - .5) - .5, Math.abs(Y - .5) - .5);
        sh = state.shafts * sat(1 - off * 2.2) * sat(facing * 3) * (.05 + .10 * sat(1 - G.sun.elevation / .5) + .25 * G.env.dust * (1 - G.env.dust));
        if (sh > .004) { M.shaft.uniforms.uSun.value.set(X, Y); draw(M.shaft, T.shaft); }
      }
    }
    // --- composite
    const f = M.final.uniforms, s = state;
    f.uColor.value = col.texture; f.uBloom.value = T.bloom[0].texture; f.uBlur.value = T.bloom[tier.b0 ? 1 : 2].texture; f.uShaft.value = T.shaft?.texture ?? null; f.uRes.value.set(W, H);
    f.uA.value.set(s.exposure, s.saturation, s.vignette, G.params.has('nograin') ? 0 : s.grain); f.uB.value.set(sat(s.visorFrost), sat(s.damage) * (.8 + .2 * Math.sin(G.time.elapsed * 7)), s.heatHaze, sat(s.fade));
    f.uD.value.set(s.bloom, s.ca, sh > .004 ? sh : 0, G.time.elapsed % 1000); f.uGrade.value.set(s.contrast, s.temperature, 0, 0); f.uFadeCol.value.set(...s.fadeColor);
    draw(M.final, null);
    renderer.autoClear = true;
    prevVP.copy(curVP); prevCam.copy(camPos); prevFwd.copy(fwd); dynPrev.copy(dynPos); reset = false;
  }

  materials();
  G.events.on('quality', q => { tier = TIERS[q] ?? tier; materials(); for (const k in T) (Array.isArray(T[k]) ? T[k] : [T[k]]).forEach(t => { t?.depthTexture?.dispose(); t?.dispose(); }); T = {}; W = 0; si = 0; G.resScale = 1; hold = 3; ema = tn = 0; });
  return {
    state, render, update() {}, resize() { },
    set(o) { for (const k in o) if (k === 'dof') Object.assign(state.dof, o.dof); else if (o[k] !== undefined) state[k] = o[k]; },
    cut() { reset = true; },           // call after teleporting the camera
    get targets() { return T; }, get size() { return [W, H]; }, get resolutionStep() { return si; },
    get stats() { return { ms: ema, scale: steps[si], calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; },
  };
}
