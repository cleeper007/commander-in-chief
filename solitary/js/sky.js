// Mars sky, sun, cascaded sun shadows, ambient environment and dust haze.
// Importing this file patches THREE.ShaderChunk / ShaderLib before any material compiles, so every
// lit material (Standard, Lambert, Phong, instanced, skinned, onBeforeCompile-patched...) gets sun shadows
// and haze with no per-material setup. Lighting costs 2 fragment samplers: uSunShadow and envMap.
import * as THREE from 'three';

const V3 = THREE.Vector3, sat = x => x < 0 ? 0 : x > 1 ? 1 : x, lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const DEG = Math.PI / 180;

/* ---------------------------------------------------------------- shared uniforms ---------------- */
// One Float32Array shared by reference by every material (UniformsUtils.clone keeps typed arrays by reference).
const N_ATM = 32;
export const ATM = new Float32Array(N_ATM * 4);
const setA = (i, x, y, z, w) => { const o = i * 4; ATM[o] = Number.isFinite(x) ? x : 0; ATM[o + 1] = Number.isFinite(y) ? y : 0; ATM[o + 2] = Number.isFinite(z) ? z : 0; if (w !== undefined) ATM[o + 3] = Number.isFinite(w) ? w : 0; };
const shadowDepth = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
shadowDepth.compareFunction = THREE.LessEqualCompare;
shadowDepth.minFilter = shadowDepth.magFilter = THREE.LinearFilter;
shadowDepth.name = 'sunShadowAtlas';
export const ATM_UNIFORMS = { uAtm: { value: ATM }, uSunShadow: { value: [shadowDepth] } };

/* index map
 0 sunDir.xyz, enabled        1 zenith.rgb, horizon falloff    2 horizon.rgb, wideSharp
 3 wide lobe.rgb, nearSharp   4 near lobe.rgb, core sharp      5 sigma1, 1/H1, sigma2, 1/H2
 6 extinction tint.rgb, antisolar dim                          7 flash.rgb, flash sharpness
 8 flash dir.xyz, -           9 camIndoor, ambHab, ambGreenhouse, dust
 10..21 cascades (3 rows each) 22 texel world size per cascade
 23 tile.x, tile.y (atlas fraction), cascade count, filter taps
 24 tile resolution, sun shadow on, time, core amount          25 sun radiance.rgb, cos radius
 26 lower sky tint near horizon under sun                      */
export const ATM_GLSL = /* glsl */`
#ifndef ATM_GLSL
#define ATM_GLSL
uniform vec4 uAtm[${N_ATM}];
// sky radiance without the sun disc; nearAmt scales the tight aureole (1 for the sky itself)
vec3 atmSky(vec3 d, float nearAmt) {
  float y = max(d.y, 0.0);
  float mu = clamp(dot(d, uAtm[0].xyz), -1.0, 1.0);
  float hz = exp(-y * uAtm[1].w);
  float back = 1.0 - uAtm[6].w * smoothstep(0.3, -1.0, mu);
  vec3 c = mix(uAtm[1].rgb, uAtm[2].rgb, hz) * back;
  float om = 1.0 - mu;
  float w = 1.0 / (1.0 + om * uAtm[2].w);
  c += uAtm[3].rgb * w * sqrt(w);
  float n = 1.0 / (1.0 + om * uAtm[3].w);
  float k = 1.0 / (1.0 + om * uAtm[4].w);
  vec3 lowTint = mix(uAtm[26].rgb, vec3(1.0), smoothstep(0.0, 0.16, y));
  c += uAtm[4].rgb * lowTint * (n * n + k * k * uAtm[24].w) * nearAmt;
  float f = 1.0 / (1.0 + (1.0 - dot(d, uAtm[8].xyz)) * uAtm[7].w);
  c += uAtm[7].rgb * f * f;
  return c;
}
float atmSlab(float s, float iH, float y0, float dy, float dist) {
  float t = clamp(dy * iH, -30.0, 30.0);
  float g = abs(t) < 1e-3 ? 1.0 - 0.5 * t : (1.0 - exp(-t)) / t;
  return s * exp(clamp(-y0 * iH, -6.0, 1.2)) * g * dist;
}
// rel = world position minus camera, camY = camera height. Returns inscatter; T = transmittance
vec3 atmHaze(vec3 rel, float camY, out vec3 T) {
  float dist = length(rel);
  vec3 d = rel / max(dist, 1e-4);
  float od = atmSlab(uAtm[5].x, uAtm[5].y, camY, rel.y, dist) + atmSlab(uAtm[5].z, uAtm[5].w, camY, rel.y, dist);
  T = exp(-max(od, 0.0) * uAtm[6].rgb);
  vec3 a = 1.0 - T;
  return atmSky(d, a.g * a.g) * a;
}
// 0 outside, 1 inside a pressurised room of Cairn Station; y = ambient factor there
vec2 atmRoom(vec3 w) {
  if (dot(w.xz, w.xz) > 420.0 || w.y < 0.55 || w.y > 4.6) return vec2(0.0, 1.0);
  float r = length(w.xz);
  if (r < 4.62) return vec2(1.0, uAtm[9].y);
  if (abs(w.x) < 1.36 && w.z > 0.0 && w.z < 7.55) return vec2(1.0, mix(uAtm[9].y, 1.0, 0.5 * smoothstep(5.8, 7.6, w.z)));
  if (w.x < 0.0 && w.x > -12.05 && abs(w.z) < (w.x < -5.95 ? 2.25 : 1.04)) return vec2(1.0, uAtm[9].y);
  if (w.x > 0.0 && w.x < 18.42 && (w.x < 6.38 ? abs(w.z) < 1.04 : length(vec2(w.z, w.y - 0.7)) < 2.84)) return vec2(1.0, w.x < 6.38 ? uAtm[9].y : uAtm[9].z);
  return vec2(0.0, 1.0);
}
#endif
`;
// For custom shaders. Needs uniforms from G.env.fogUniforms and three's built-in cameraPosition.
export const FOG_GLSL = ATM_GLSL + /* glsl */`
#ifndef ATM_FOGTERM
#define ATM_FOGTERM
vec4 fogTerm(vec3 worldPos) {
  vec3 T; vec3 I = atmHaze(worldPos - cameraPosition, cameraPosition.y, T);
  return vec4(I, dot(T, vec3(0.3, 0.5, 0.2)));
}
#endif
`;

const SHADOW_GLSL = /* glsl */`
#ifndef ATM_SHADOW
#define ATM_SHADOW
uniform highp sampler2DShadow uSunShadow[1];
float atmTap(vec2 uv, float z) { return textureLod(uSunShadow[0], vec3(uv, z), 0.0); }
// optimised tent PCF (Castano): 9 bilinear compares = 5x5, 4 = 3x3
float atmPCF(vec2 uv, float z, vec2 org, float res, int taps) {
  vec2 inv = uAtm[23].xy / res;
  vec2 p = uv * res, b = floor(p + 0.5), st = p + 0.5 - b;
  b = org + (b - 0.5) * inv;
  if (taps >= 9) {
    vec3 uw = vec3(4.0 - 3.0 * st.x, 7.0, 1.0 + 3.0 * st.x), vw = vec3(4.0 - 3.0 * st.y, 7.0, 1.0 + 3.0 * st.y);
    vec3 u = vec3((3.0 - 2.0 * st.x) / uw.x - 2.0, (3.0 + st.x) / 7.0, st.x / uw.z + 2.0) * inv.x + b.x;
    vec3 v = vec3((3.0 - 2.0 * st.y) / vw.x - 2.0, (3.0 + st.y) / 7.0, st.y / vw.z + 2.0) * inv.y + b.y;
    return (uw.x * (vw.x * atmTap(vec2(u.x, v.x), z) + vw.y * atmTap(vec2(u.x, v.y), z) + vw.z * atmTap(vec2(u.x, v.z), z))
          + uw.y * (vw.x * atmTap(vec2(u.y, v.x), z) + vw.y * atmTap(vec2(u.y, v.y), z) + vw.z * atmTap(vec2(u.y, v.z), z))
          + uw.z * (vw.x * atmTap(vec2(u.z, v.x), z) + vw.y * atmTap(vec2(u.z, v.y), z) + vw.z * atmTap(vec2(u.z, v.z), z))) / 144.0;
  }
  if (taps >= 4) {
    vec2 uw = vec2(3.0 - 2.0 * st.x, 1.0 + 2.0 * st.x), vw = vec2(3.0 - 2.0 * st.y, 1.0 + 2.0 * st.y);
    vec2 u = vec2((2.0 - st.x) / uw.x - 1.0, st.x / uw.y + 1.0) * inv.x + b.x;
    vec2 v = vec2((2.0 - st.y) / vw.x - 1.0, st.y / vw.y + 1.0) * inv.y + b.y;
    return (uw.x * (vw.x * atmTap(vec2(u.x, v.x), z) + vw.y * atmTap(vec2(u.x, v.y), z))
          + uw.y * (vw.x * atmTap(vec2(u.y, v.x), z) + vw.y * atmTap(vec2(u.y, v.y), z))) / 16.0;
  }
  return atmTap(org + uv * uAtm[23].xy, z);
}
// rel: camera-relative world position, n: geometric world normal facing the viewer
float atmCascade(int c, vec3 rel, vec3 n, bool relief, out float edge) {
  float tw = uAtm[22][c];
  float ndl = dot(n, uAtm[0].xyz);
  float sn = sqrt(max(1.0 - ndl * ndl, 0.0));
  vec3 q = rel + n * tw * (1.1 + 1.6 * sn) + uAtm[0].xyz * tw * 0.6 * min(sn / max(ndl, 0.12), 5.0);
  vec3 s = vec3(dot(q, uAtm[10 + c * 3].xyz) + uAtm[10 + c * 3].w, dot(q, uAtm[11 + c * 3].xyz) + uAtm[11 + c * 3].w, dot(q, uAtm[12 + c * 3].xyz) + uAtm[12 + c * 3].w);
  vec2 m = abs(s.xy - 0.5);
  edge = max(m.x, m.y);
  float lim = 0.5 - 4.0 / uAtm[24].x;
  if (edge > lim || s.z > 1.0) { edge = 1.0; return 1.0; }
  edge = smoothstep(lim * 0.86, lim, edge);
  vec2 org = vec2(float(c & 1), float(c >> 1)) * uAtm[23].xy;
  int taps = int(uAtm[23].w);
  return atmPCF(s.xy, s.z, org, uAtm[24].x, c == 0 ? taps : relief ? 1 : min(taps, 4));
}
float atmSunShadow(vec3 viewPos, mat4 vm) {
  if (uAtm[24].y < 0.5) return 1.0;
  vec3 rel = viewPos * mat3(vm);
  vec3 n = normalize(cross(dFdx(rel), dFdy(rel)));
  if (!(dot(n, n) > 0.5)) n = vec3(0.0, 1.0, 0.0);
  if (dot(n, rel) > 0.0) n = -n;
  float back = smoothstep(-0.03, 0.0, dot(n, uAtm[0].xyz)); // facets turned away from the sun: smooth-normal terminators stay clean
  if (back <= 0.0) return 1.0;
  int cnt = int(uAtm[23].z);
  float sh = 1.0, wt = 1.0;
  for (int c = 0; c < 4; c++) {
    if (c >= cnt || wt <= 0.003) break;
    float e, s = atmCascade(c, rel, n, false, e);
    if (e < 1.0) { sh -= wt * (1.0 - e) * (1.0 - s); wt *= e; }
  }
  if (uAtm[24].y > 1.5 && sh > 0.0) { float e, s = atmCascade(cnt - 1, rel, n, uAtm[23].w < 9.0 || dot(rel, rel) < 900.0, e); sh = min(sh, mix(s, 1.0, e)); }
  return clamp(mix(1.0, sh, back), 0.0, 1.0);
}
#endif
`;

/* ---------------------------------------------------------------- chunk patches ------------------- */
const C = THREE.ShaderChunk;
function cut(name, from, to, by) {
  const s = C[name], a = s.indexOf(from), b = to === null ? a + from.length : s.indexOf(to, a);
  if (a < 0 || b < 0) { console.error(`[sky] shader patch failed: ${name}`); return; }
  C[name] = s.slice(0, a) + by + s.slice(b);
}
if (!C.__solitary) {
  C.__solitary = '1';
  // sun shadows: one atlas, looked up from the view position alone, so vertex-stage patches by others cannot break it
  cut('shadowmap_pars_fragment', 'uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];', null, '');
  cut('shadowmap_pars_fragment', 'varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];', null, '');
  C.shadowmap_pars_fragment = `#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0\n${ATM_GLSL}${SHADOW_GLSL}\n#endif\n` + C.shadowmap_pars_fragment;
  cut('shadowmap_pars_vertex', 'uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];', null, '');
  cut('shadowmap_pars_vertex', 'varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];', null, '');
  cut('shadowmap_vertex', '#if NUM_DIR_LIGHT_SHADOWS > 0', '#if NUM_POINT_LIGHT_SHADOWS > 0', '');
  cut('lights_fragment_begin', 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]', '#endif', 'directLight.color *= receiveShadow ? atmSunShadow( - vViewPosition, viewMatrix ) : 1.0;\n#ifdef STANDARD\n\t{ float atmV = dot( geometryViewDir, directLight.direction ); directLight.color *= 1.0 + 0.30 * smoothstep( 0.6, 0.95, material.roughness ) * exp( ( atmV - 1.0 ) * 5.0 ); }\n#endif\n\t\t');
  // dusty, porous surfaces: no grazing sheen (GGX F90 on rough dielectrics reads as wet), but a soft opposition glow with the sun behind you
  C.lights_fragment_begin = '#ifdef STANDARD\n\tmaterial.specularF90 *= mix( 1.0, 0.12, smoothstep( 0.55, 0.92, material.roughness ) );\n#endif\n' + C.lights_fragment_begin;
  C.shadowmask_pars_fragment = C.shadowmask_pars_fragment.replace(/getShadow\( directionalShadowMap\[ i \][^;]*vDirectionalShadowCoord\[ i \] \)/, 'atmSunShadow( - vViewPosition, viewMatrix )');
  // lamps that are off or out of range cost a distance test, not a BRDF
  C.lights_fragment_begin = C.lights_fragment_begin.replace(/RE_Direct\( directLight, geometryPosition[^;]*;/g, 'if ( directLight.visible ) { $& }');
  { // the shadowed lamp: bilinear 2x2 compare from four taps instead of three's 25
    const a = C.shadowmap_pars_fragment.indexOf('#if defined( SHADOWMAP_TYPE_PCF )'), b = C.shadowmap_pars_fragment.indexOf('#else', C.shadowmap_pars_fragment.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )', a)), e = C.shadowmap_pars_fragment.indexOf('#endif', b);
    if (a < 0 || b < 0 || e < 0) console.error('[sky] lamp shadow patch failed');
    else C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.slice(0, a) + `
      vec2 px = 1.6 / shadowMapSize, uv = shadowCoord.xy / px - 0.5, f = fract( uv ), o = ( floor( uv ) + 0.5 ) * px;
      f = f * f * ( 3.0 - 2.0 * f );
      shadow = mix( mix( texture2DCompare( shadowMap, o, shadowCoord.z ), texture2DCompare( shadowMap, o + vec2( px.x, 0.0 ), shadowCoord.z ), f.x ), mix( texture2DCompare( shadowMap, o + vec2( 0.0, px.y ), shadowCoord.z ), texture2DCompare( shadowMap, o + px, shadowCoord.z ), f.x ), f.y );
    ` + C.shadowmap_pars_fragment.slice(e + 6);
  }
  // station interior: sky ambient does not reach inside the hull
  C.lights_fragment_maps += /* glsl */`
#if defined( RE_IndirectDiffuse ) && defined( USE_FOG )
  float atmAmb = atmRoom( cameraPosition - vViewPosition * mat3( viewMatrix ) ).y;
  iblIrradiance *= atmAmb;
  #if defined( RE_IndirectSpecular )
    radiance *= atmAmb; clearcoatRadiance *= atmAmb;
  #endif
#endif
`;
  // haze
  C.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying vec4 vFogView;\n#endif\n';
  C.fog_vertex = `#ifdef USE_FOG
  vFogView.xyz = mvPosition.xyz;
  #if defined( USE_SKINNING ) || defined( TAA_DYNAMIC )
    vFogView.w = 1.0;
  #else
    vFogView.w = 0.0;
  #endif
#endif\n`;
  C.fog_pars_fragment = `#ifdef USE_FOG\n\tvarying vec4 vFogView;\n${FOG_GLSL}\n#endif\n`;
  // target alpha of opaque pixels: >=0.5 static, <0.5 moves with the player; the rest = share of ambient light (drives AO)
  C.fog_fragment = /* glsl */`
#ifdef USE_FOG
{
  vec3 atmRel = vFogView.xyz * mat3( viewMatrix );
  float atmK = 1.0;
  if ( uAtm[9].x > 0.5 ) atmK = 1.0 - atmRoom( cameraPosition + atmRel ).x;
  if ( uAtm[0].w > 0.5 && atmK > 0.0 ) {
    vec3 atmT; vec3 atmI = atmHaze( atmRel, cameraPosition.y, atmT );
    gl_FragColor.rgb = gl_FragColor.rgb * atmT + atmI;
  }
  #ifdef OPAQUE
    float atmA = 1.0;
    #ifdef RE_IndirectDiffuse
      vec3 atmInd = reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular;
      vec3 atmDir = reflectedLight.directDiffuse + reflectedLight.directSpecular;
      float atmIl = atmInd.r + atmInd.g + atmInd.b;
      atmA = clamp( atmIl / max( atmIl + atmDir.r + atmDir.g + atmDir.b, 1e-5 ), 0.0, 1.0 );
    #endif
    gl_FragColor.a = ( vFogView.w > 0.5 ? 0.0 : 0.51 ) + 0.49 * atmA;
  #endif
}
#endif
`;
  // guard: a single NaN pixel would otherwise spread through bloom and TAA
  C.opaque_fragment += '\nif ( !( gl_FragColor.r + gl_FragColor.g + gl_FragColor.b < 1e6 ) ) gl_FragColor.rgb = vec3( 0.0 );\ngl_FragColor.rgb = clamp( gl_FragColor.rgb, 0.0, 6e4 );\n';
  for (const k in THREE.ShaderLib) Object.assign(THREE.ShaderLib[k].uniforms, ATM_UNIFORMS);
  Object.assign(THREE.UniformsLib.fog, ATM_UNIFORMS);
}

/* ---------------------------------------------------------------- atmosphere model (CPU) ----------- */
// Hand-fitted to rover panoramas and sunset sequences; radiance in units where the noon sun irradiance is ~3.3.
// [elev deg, sun E, sun rgb, horizon rgb, zenith rgb, wide rgb, near rgb]
const KEYS = [
  [-20, 0, [1, .8, .7], [.0027, .0031, .0043], [.0013, .0017, .0027], [0, 0, 0], [0, 0, 0]],
  [-11, 0, [1, .8, .7], [.0068, .0064, .0075], [.0028, .0031, .0042], [.0030, .0036, .0046], [.0004, .0012, .0026]],
  [-5, 0, [1, .8, .7], [.037, .0275, .0225], [.0110, .0094, .0096], [.026, .022, .021], [.006, .036, .072]],
  [-1.2, .02, [1, .80, .68], [.105, .072, .051], [.036, .0275, .0235], [.085, .066, .052], [.07, .35, .70]],
  [1.5, .55, [1, .82, .69], [.180, .120, .080], [.064, .046, .034], [.140, .105, .076], [.13, .74, 1.36]],
  [5, 1.5, [1, .85, .71], [.300, .214, .138], [.108, .074, .047], [.215, .158, .104], [.38, .78, 1.08]],
  [12, 3.0, [1, .885, .75], [.460, .336, .210], [.170, .116, .068], [.36, .254, .158], [1.0, .86, .67]],
  [28, 4.5, [1, .915, .80], [.650, .485, .305], [.250, .172, .098], [.46, .325, .200], [1.5, 1.20, .84]],
  [60, 5.3, [1, .93, .83], [.740, .560, .358], [.300, .207, .118], [.47, .335, .207], [1.7, 1.38, .98]],
  [90, 5.35, [1, .93, .83], [.750, .568, .364], [.310, .214, .122], [.47, .335, .207], [1.7, 1.38, .98]],
];
const st = { sunE: 0, sun: [0, 0, 0], hor: [0, 0, 0], zen: [0, 0, 0], wide: [0, 0, 0], near: [0, 0, 0] };
function keyed(e) {
  let i = 0; while (i < KEYS.length - 2 && e > KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = sat((e - a[0]) / (b[0] - a[0]));
  st.sunE = lerp(a[1], b[1], t);
  // geometric interpolation: luminance spans four decades through dusk
  const g = (x, y) => (x <= 0 || y <= 0) ? lerp(x, y, t) : Math.exp(lerp(Math.log(x), Math.log(y), t));
  for (let c = 0; c < 3; c++) { st.sun[c] = lerp(a[2][c], b[2][c], t); st.hor[c] = g(a[3][c], b[3][c]); st.zen[c] = g(a[4][c], b[4][c]); st.wide[c] = g(a[5][c], b[5][c]); st.near[c] = g(a[6][c], b[6][c]); }
  return st;
}
const LUM = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;
const LAT = 18.4 * DEG, DECL = 4.5 * DEG, NOON = 12.1;
export function sunDirection(hour, out = new V3()) {
  const H = (hour - NOON) * 15 * DEG, sL = Math.sin(LAT), cL = Math.cos(LAT), sD = Math.sin(DECL), cD = Math.cos(DECL);
  return out.set(-cD * Math.sin(H), sL * sD + cL * cD * Math.cos(H), -(cL * sD - sL * cD * Math.cos(H))).normalize();
}

/* ---------------------------------------------------------------- cascaded shadow maps -------------- */
const TIERS = {
  ultra: { radii: [8, 38, 210, 3400], tile: 2048, taps: 9 },
  high: { radii: [9, 44, 230, 3400], tile: 1536, taps: 9 },
  medium: { radii: [12, 85, 3400], tile: 1536, taps: 4 },
  low: { radii: [16, 150], tile: 1024, taps: 4 },
};
function createSunShadow(G, light) {
  const shadow = light.shadow, R = new V3(), U = new V3(), S = new V3(), focus = new V3(), fwd = new V3(), cam = new V3();
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), v4 = new THREE.Vector4(), sph = new THREE.Sphere();
  let tier, cols, rows, casc = [], due = [], cur = null, frame = 0, active = true, terrainMask = 9, farI = 3;
  const vp = new THREE.Vector4();

  function configure(q) {
    tier = TIERS[q] ?? TIERS.high;
    const n = tier.radii.length; cols = 2; rows = n > 2 ? 2 : 1;
    shadow.mapSize.set(tier.tile, tier.tile);
    if (shadow.map) { shadow.map.depthTexture = null; shadow.map.dispose(); }
    shadowDepth.dispose(); shadowDepth.image = { width: tier.tile * cols, height: tier.tile * rows };
    shadow.map = new THREE.WebGLRenderTarget(tier.tile * cols, tier.tile * rows, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthTexture: shadowDepth });
    shadow.map.scissorTest = true; shadow.map.scissor.set(0, 0, 0, 0); // three's own full clear hits nothing; we clear per tile
    farI = tier.radii.findIndex(r => r > 1000);
    casc = tier.radii.map((r, i) => {
      const c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); c.userData.cascade = i; c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false;
      return { i, r0: r, r, cam: c, R: new V3(), U: new V3(), S: new V3(), cx: 0, cy: 0, top: 0, range: 1, last: -1, key: '' };
    });
    setA(23, 1 / cols, 1 / rows, n, tier.taps); ATM[24 * 4] = tier.tile;
  }
  shadow.getFrameExtents = () => v4.set(cols, rows, 0, 0);
  shadow.getViewportCount = () => due.length;
  shadow.getViewport = k => vp.set(due[k].i & 1, due[k].i >> 1, 1, 1);
  shadow.updateMatrices = (_l, k) => {
    cur = due[k]; shadow.camera = cur.cam;
    const t = tier.tile, s = G.renderer.state;
    s.scissor(v4.set((cur.i & 1) * t, (cur.i >> 1) * t, t, t)); s.setScissorTest(true);
    G.renderer.clear(true, true, false);
    pm.multiplyMatrices(cur.cam.projectionMatrix, cur.cam.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
  };
  // a caster and its shadow share one footprint in light space, so whatever lies wholly inside the finer cascade never needs to be
  // drawn into the coarser one: the shader stops at the finer lookup there
  const covered = s => cur.hole > 0 && Math.max(Math.abs(s.center.dot(cur.R) - cur.hx), Math.abs(s.center.dot(cur.U) - cur.hy)) + s.radius < cur.hole;
  const cull = {
    intersectsObject(o) {
      const u = o.userData, mt = o.material;
      // both faces cast: with three's back-face default, ground just under a rock edge would test as lit
      if (mt.shadowSide === null) mt.shadowSide = THREE.DoubleSide; else if (Array.isArray(mt)) for (const q of mt) q.shadowSide ??= THREE.DoubleSide;
      if (o.name === 'terrain' && !(terrainMask & (cur.i === farI ? 8 : 1))) return false;
      if (u.shadowCascades !== undefined && !(u.shadowCascades & (1 << cur.i))) return false;
      if (o.isSkinnedMesh) { // posed bounds: generous sphere round the bind pose
        const g = o.geometry; if (g.boundingSphere === null) g.computeBoundingSphere();
        sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); sph.radius *= 1.25;
        return !covered(sph) && (!o.frustumCulled || frustum.intersectsSphere(sph));
      }
      if (o.isInstancedMesh || o.isBatchedMesh) { // three's own test, but skip whole batches of tiny things in coarse cascades
        const g = o.geometry; if (g.boundingSphere === null) g.computeBoundingSphere();
        if (cur.i >= 2 && !o.isBatchedMesh && !u.shadowFar && g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() * (u.maxInstanceScale ?? 2) < cur.r / tier.tile * 5) return false;
        if (o.isInstancedMesh && o.boundingSphere && covered(sph.copy(o.boundingSphere).applyMatrix4(o.matrixWorld))) return false;
        return frustum.intersectsObject(o);
      }
      const g = o.geometry; if (g.boundingSphere === null) g.computeBoundingSphere();
      sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
      return sph.radius > cur.r / tier.tile * 2.5 && !covered(sph) && frustum.intersectsSphere(sph);
    },
  };
  shadow.getFrustum = () => cull;

  function update(camera) {
    frame++;
    active = light.intensity > 0.002;
    shadow.autoUpdate = active || !shadow.primed; shadow.primed = true; // one empty pass allocates the depth texture even at night
    // relief shadows: below 30 deg the terrain is drawn into every cascade, up to 58 deg only into the rarely refreshed far one
    // (the shader then combines it with the near cascades), above that no slope here is steep enough to cast anything
    const el = G.sun.elevation / DEG, lowSun = el < (terrainMask & 1 ? 31 : 29) + (farI < 0 ? 6 : 0), reach = lowSun || (el < 58 && farI >= 0);
    terrainMask = (lowSun ? 1 : 0) | (reach ? 8 : 0);
    ATM[24 * 4 + 1] = !active ? 0 : reach && !lowSun ? 2 : 1;
    due.length = 0;
    if (!active) return;
    camera.updateWorldMatrix(true, false);
    cam.setFromMatrixPosition(camera.matrixWorld); fwd.set(0, 0, -1).transformDirection(camera.matrixWorld);
    S.copy(G.sun.dir); R.set(0, 1, 0).cross(S).normalize(); U.crossVectors(S, R);
    const gy = G.terrain?.height ? G.terrain.height(cam.x, cam.z) : 0;
    const lift = Math.max(1, (cam.y - gy) / 7), kz = Math.min(24, Math.pow(2, Math.ceil(Math.log2(lift) * 2) / 2)); // photo mode from above
    for (const c of casc) {
      const far = c.r0 > 1000;
      const moved = frame - c.last;
      // staggered so no two coarse cascades share a frame: 1 on even frames, 2 on every fourth (odd), far every fortieth
      const period = c.i === 0 || (c.i === 1 && G.quality === 'ultra') ? 1 : far ? 40 : c.i === 1 ? (farI < 0 ? 3 : 2) : 4, slot = far ? 3 : c.i === 2 ? 1 : 0;
      const due_ = c.last < 0 || (far && !(terrainMask & 8) ? c.last < 0 : frame % period === slot % period);
      c.r = far ? c.r0 : c.r0 * kz;
      const texel = 2 * c.r / tier.tile;
      const inner = c.i ? casc[c.i - 1] : null, slack = far ? 8 : c.i === 1 ? .8 : 5, hx = inner && (far ? cam.dot(c.R) : inner.cx), hy = inner && (far ? cam.dot(c.U) : inner.cy);
      const drift = inner && c.last >= 0 ? Math.max(Math.abs(hx - c.hx), Math.abs(hy - c.hy)) : 0; // finer cascade moved off the hole we left for it
      if (due_ || drift > slack || (api.everyFrame && moved > 0)) {
        c.last = frame; c.R.copy(R); c.U.copy(U); c.S.copy(S);
        focus.copy(cam); if (!far) focus.addScaledVector(fwd, c.r * 0.62); else focus.set(cam.x, gy, cam.z);
        c.cx = Math.round(focus.dot(R) / texel) * texel; c.cy = Math.round(focus.dot(U) / texel) * texel;
        const up = far ? 6000 : 3200, down = c.r * 2.5 + 200;
        c.top = focus.dot(S) + up; c.range = up + down;
        const k = c.cam; k.left = k.bottom = -c.r; k.right = k.top = c.r; k.near = 0; k.far = c.range; k.updateProjectionMatrix();
        k.matrixWorld.makeBasis(c.R, c.U, c.S).setPosition(c.R.x * c.cx + c.U.x * c.cy + c.S.x * c.top, c.R.y * c.cx + c.U.y * c.cy + c.S.y * c.top, c.R.z * c.cx + c.U.z * c.cy + c.S.z * c.top);
        k.matrixWorldInverse.copy(k.matrixWorld).invert();
        c.hole = inner ? (far ? .22 : .84) * inner.r - slack : 0; c.hx = inner ? (far ? cam.dot(R) : inner.cx) : 0; c.hy = inner ? (far ? cam.dot(U) : inner.cy) : 0;
        due.push(c);
      }
      // camera-relative rows every frame (doubles on the CPU, no float swim far from the origin)
      const i = 10 + c.i * 3, a = 1 / (2 * c.r), z = 1 / c.range;
      setA(i, c.R.x * a, c.R.y * a, c.R.z * a, (cam.dot(c.R) - c.cx) * a + .5);
      setA(i + 1, c.U.x * a, c.U.y * a, c.U.z * a, (cam.dot(c.U) - c.cy) * a + .5);
      setA(i + 2, -c.S.x * z, -c.S.y * z, -c.S.z * z, (c.top - cam.dot(c.S)) * z);
      ATM[22 * 4 + c.i] = texel;
    }
  }
  const api = { configure, update, everyFrame: !!G.shot, get cascades() { return casc; } };
  return api;
}

/* ---------------------------------------------------------------- stars ----------------------------- */
// approximate J2000 positions of naked-eye anchors: ra hours, dec deg, mag, colour index
const BRIGHT = [6.752,-16.72,-1.46,0,6.399,-52.7,-.72,.15,14.66,-60.83,-.27,.7,14.261,19.18,-.05,1.23,18.616,38.78,.03,0,5.278,46,.08,.8,5.242,-8.2,.13,-.03,7.655,5.22,.34,.42,1.629,-57.24,.46,-.16,5.919,7.41,.5,1.85,14.064,-60.37,.61,-.23,19.846,8.87,.77,.22,12.443,-63.1,.77,-.24,4.599,16.51,.85,1.54,16.49,-26.43,1,1.83,13.42,-11.16,1,-.23,7.755,28.03,1.14,1,22.961,-29.62,1.16,.09,12.795,-59.69,1.25,-.23,20.69,45.28,1.25,.09,10.139,11.97,1.35,-.11,6.977,-28.97,1.5,-.21,7.577,31.89,1.58,.03,12.519,-57.11,1.63,1.59,17.56,-37.1,1.62,-.22,5.419,6.35,1.64,-.22,5.438,28.61,1.65,-.13,9.22,-69.72,1.68,0,5.604,-1.2,1.7,-.18,22.137,-46.96,1.74,-.13,5.679,-1.94,1.77,-.2,12.9,55.96,1.77,-.02,3.405,49.86,1.8,.48,11.062,61.75,1.79,1.07,18.403,-34.38,1.85,-.03,8.159,-47.34,1.78,-.22,7.14,-26.39,1.84,.68,13.792,49.31,1.86,-.19,8.375,-59.51,1.86,1.28,17.622,-43,1.87,.4,16.811,-69.03,1.92,1.44,6.629,16.4,1.92,0,20.427,-56.74,1.94,-.2,8.745,-54.71,1.96,.04,6.378,-17.96,1.98,-.23,9.46,-8.66,1.98,1.44,2.53,89.26,2.02,.6,2.12,23.46,2,1.15,.727,-17.99,2.02,1.02,13.399,54.93,2.27,.02,1.162,35.62,2.05,1.58,5.796,-9.67,2.06,-.17,.14,29.09,2.06,-.11,14.845,74.16,2.08,1.47,17.582,12.56,2.07,.15,22.711,-46.88,2.1,1.6,3.136,40.96,2.12,-.05,11.818,14.57,2.13,.09,12.692,-48.96,2.17,-.01,8.06,-40,2.25,-.26,9.285,-59.28,2.25,.18,15.578,26.71,2.23,-.02,20.37,40.26,2.23,.68,17.943,51.49,2.23,1.52,.675,56.54,2.23,1.17,5.533,-.3,2.23,-.22,2.065,42.33,2.26,1.37,.153,59.15,2.27,.34,13.665,-53.47,2.3,-.22,16.005,-22.62,2.32,-.12,16.836,-34.29,2.29,1.15,14.699,-47.39,2.3,-.2,11.031,56.38,2.37,-.02,14.75,27.07,2.37,.97,21.736,9.88,2.39,1.53,17.708,-39.03,2.41,-.22,.438,-42.31,2.39,1.09,17.173,-15.72,2.43,.06,11.897,53.69,2.44,0,7.402,-29.3,2.45,-.08,20.77,33.97,2.46,1.03,23.063,28.08,2.42,1.67,.945,60.72,2.47,-.15,23.079,15.21,2.49,-.04,16.62,-10.57,2.56,.02,11.235,20.52,2.56,.12,5.545,-17.82,2.58,.21,12.263,-17.54,2.59,-.11,19.043,-29.88,2.59,.08,15.283,-9.38,2.61,-.11,16.091,-19.81,2.62,-.07,1.907,20.81,2.64,.13,1.43,60.24,2.68,.13,13.911,18.4,2.68,.58,12.573,-23.4,2.65,.89,18.35,-29.83,2.7,1.38,18.466,-25.42,2.81,1.04,18.921,-26.3,2.02,-.22,12.257,57.03,3.31,.08,12.619,33.8,2.9,-.1,1.907,63.67,3.38,-.15,5.408,-2.4,3.36,-.17,5.586,9.93,3.39,-.18,5.59,-5.91,2.77,-.24,12.352,-60.4,3.6,1.4,12.253,-58.75,2.8,-.23,3.791,24.1,2.87,-.09,3.765,24.3,3.7,-.1,3.772,24.37,3.87,-.07,3.819,24.05,3.63,-.08,3.748,24.11,3.7,-.11];
const eq = (raDeg, dec, o = new V3()) => o.set(Math.cos(dec * DEG) * Math.cos(raDeg * DEG), Math.cos(dec * DEG) * Math.sin(raDeg * DEG), Math.sin(dec * DEG));
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function bv(b) { // B-V to linear rgb, gently saturated the way a camera sees it
  const t = 4600 * (1 / (.92 * b + 1.7) + 1 / (.92 * b + .62)), k = Math.min(400, Math.max(10, t / 100));
  let r = k <= 66 ? 1 : 1.2929 * Math.pow(k - 60, -.1332), g = k <= 66 ? .39 * Math.log(k) - .6318 : 1.1298 * Math.pow(k - 60, -.0755), bl = k >= 66 ? 1 : k <= 19 ? 0 : .5432 * Math.log(k - 10) - 1.1962;
  return [r, g, bl].map(x => Math.pow(sat(x), 2.0));
}
const STAR_VERT = /* glsl */`
attribute vec4 aCol; uniform float uPx, uVis; uniform vec2 uKind; varying vec3 vC; varying float vS;
void main() {
  vec3 d = normalize((modelMatrix * vec4(position, 0.0)).xyz);
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * d, 1.0);
  gl_Position = p.xyww;
  float ext = exp(-0.32 / max(d.y + 0.03, 0.02));
  float flux = aCol.a * uVis * ext;
  float s = clamp(1.5 + 0.55 * log2(1.0 + flux * 24.0), 1.5, 5.0) * uPx;
  gl_PointSize = s + 1.0; vS = s;
  vC = aCol.rgb * flux * 5.0 * uPx * uPx / (s * s);
  if (d.y < -0.02) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const STAR_FRAG = /* glsl */`
varying vec3 vC; varying float vS;
void main() { vec2 q = (gl_PointCoord - 0.5) * 2.0; float r = dot(q, q); if (r > 1.0) discard; gl_FragColor = vec4(vC * exp(-4.0 * r) , 1.0); }`;
function createStars(G, basis) {
  const rnd = rng(90210), pos = [], col = [], v = new V3(), gal = basis.galToMars, m = new THREE.Matrix3();
  const put = (d, mag, b) => { const c = bv(b), f = Math.pow(10, -.4 * mag); pos.push(d.x, d.y, d.z); col.push(c[0], c[1], c[2], f); };
  for (let i = 0; i < BRIGHT.length; i += 4) put(eq(BRIGHT[i] * 15, BRIGHT[i + 1], v).applyMatrix3(basis.eqToMars), BRIGHT[i + 2], BRIGHT[i + 3]);
  const count = { low: 2500, medium: 5000, high: 8000, ultra: 11000 }[G.quality];
  for (let i = 0; i < count; i++) {
    // magnitude counts grow ~x3 per magnitude
    const mag = Math.min(6.9, 2.7 + Math.log(1 + rnd() * (Math.exp(1.12 * 4.2) - 1)) / 1.12);
    const l = rnd() * Math.PI * 2; let sb = rnd() * 2 - 1; if (rnd() < .45) sb = Math.sin((rnd() + rnd() + rnd() - 1.5) * .28);
    const cb = Math.sqrt(1 - sb * sb); v.set(cb * Math.cos(l), cb * Math.sin(l), sb).applyMatrix3(gal);
    put(v, mag, -.2 + Math.pow(rnd(), 1.6) * 1.7);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 4));
  const mat = new THREE.ShaderMaterial({ name: 'stars', vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, uniforms: { uPx: { value: 1 }, uVis: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = -20; pts.matrixAutoUpdate = false; pts.name = 'stars';
  return pts;
}

/* ---------------------------------------------------------------- sky dome -------------------------- */
const DOME_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  gl_Position = vec4(position.xy, 1.0, 1.0);
  vec3 v = vec3((position.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (position.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0);
  vDir = v * mat3(viewMatrix);
}`;
const DOME_FRAG = /* glsl */`
precision highp float;
varying vec3 vDir;
${ATM_GLSL}
uniform sampler2D uNoise, uMilky;
uniform mat3 uToGal;
uniform vec4 uCloud;   // amount, drift x, drift y, storm churn
uniform vec4 uPhobos, uDeimos; // dir, visible
uniform vec3 uPhobosCol;
uniform float uNight;
float disc(float c, float cosR, float soft) { return smoothstep(cosR - soft, cosR + soft, c); }
void main() {
  vec3 d = normalize(vDir);
  vec3 c = atmSky(d, 1.0);
  float up = smoothstep(0.02, 0.22, d.y);
  // dust and water-ice structure, projected on a plane overhead
  if (d.y > 0.01) {
    vec2 p = d.xz / (d.y + 0.16);
    vec2 q = p * vec2(0.055, 0.12) + uCloud.yz;
    vec2 w = (texture2D(uNoise, q * 0.7 + 0.3).rg - 0.5) * 0.16;
    float a = texture2D(uNoise, q + w).r * 0.6 + texture2D(uNoise, q * 3.1 - w * 2.0 + 0.17).g * 0.28 + texture2D(uNoise, q * 9.7 + w * 5.0).r * 0.12;
    float wisps = smoothstep(0.50, 0.92, a) * up * uCloud.x;
    float mu = max(dot(d, uAtm[0].xyz), 0.0);
    vec3 ice = uAtm[2].rgb * 0.55 + uAtm[3].rgb * 0.5 + uAtm[4].rgb * (0.12 + 0.7 * pow(mu, 12.0));
    float grey = dot(ice, vec3(0.3, 0.5, 0.2));
    c += mix(ice, vec3(grey) * vec3(0.92, 1.0, 1.1), 0.65) * wisps * 0.62;
    c *= 1.0 + (a - 0.5) * (0.07 + uCloud.w) * up; // dust streaks, storm billows
  }
  float ext = exp(-0.30 / max(d.y + 0.02, 0.02));
  if (uNight > 0.002 && d.y > 0.0) {
    vec3 g = uToGal * d;
    vec2 uv = vec2(atan(g.y, g.x) / 6.2831853 + 0.5, asin(clamp(g.z, -1.0, 1.0)) / 3.14159265 + 0.5);
    c += textureLod(uMilky, uv, 0.0).rgb * 0.0105 * ext * uNight;
  }
  if (uPhobos.w > 0.0) {
    float m = dot(d, uPhobos.xyz), f = disc(m, 0.9999978, 0.0000009);
    if (f > 0.0) { // lit from the sun side, about 0.2 deg wide
      vec3 o = (d - uPhobos.xyz * m) / 0.0021; float z = sqrt(max(1.0 - dot(o, o), 0.0));
      float lit = max(dot(normalize(o - uPhobos.xyz * z), uAtm[0].xyz), 0.0);
      c += uPhobosCol * f * ext * uPhobos.w * (lit + 0.01) * (0.75 + 0.5 * texture2D(uNoise, o.xy * 0.2).r);
    }
  }
  float s = dot(d, uAtm[0].xyz);
  float px = max(fwidth(s), 2e-7);
  float sd = smoothstep(uAtm[25].w - px, uAtm[25].w + px, s) * smoothstep(-0.004, 0.0, d.y);
  c += uAtm[25].rgb * sd * (0.55 + 0.45 * sqrt(clamp((s - uAtm[25].w) / (1.0 - uAtm[25].w), 0.0, 1.0)));
  gl_FragColor = vec4(min(max(c, vec3(0.0)), vec3(6e4)), 1.0);
}`;
const ENV_FRAG = /* glsl */`
precision highp float; varying vec2 vUv;
${ATM_GLSL}
uniform vec3 uGround; uniform float uGain;
void main() {
  float a = (vUv.x - 0.5) * 6.2831853, b = (vUv.y - 0.5) * 3.14159265;
  vec3 d = vec3(cos(a) * cos(b), sin(b), sin(a) * cos(b));
  // bounce: full strength from the open ground further out, weak from straight below (own shadow, contact)
  vec3 g = uGround * (1.0 + 0.15 * dot(d.xz, -uAtm[0].xz)) * mix(1.0, 0.42, smoothstep(-0.15, -0.95, d.y));
  vec3 near = mix(g, atmSky(d, 0.35), 0.18);
  vec3 c = d.y > 0.0 ? atmSky(d, 1.0) + uAtm[3].rgb * 0.55 * pow(max(dot(d, uAtm[0].xyz), 0.0), 3.0) : mix(near, g, smoothstep(0.0, -0.25, d.y));
  gl_FragColor = vec4(mix(near, c, smoothstep(0.0, 0.03, abs(d.y))) * uGain, 1.0);
}`;
const FS_VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const MILKY_FRAG = /* glsl */`
precision highp float; varying vec2 vUv;
float h(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
 return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*n(p); p=p*2.03+7.1; a*=.52; } return s; }
void main(){
  float l=(vUv.x-.5)*6.2831853, b=(vUv.y-.5)*3.14159265; vec3 d=vec3(cos(l)*cos(b),sin(l)*cos(b),sin(b));
  float warp=(fbm(d*3.1+4.)-.5)*.16; float bb=b+warp;
  float core=exp(-l*l*1.1);
  float w=.10+.10*core; float band=exp(-pow(abs(bb)/w,1.35))*(.34+.95*core+.22*exp(-pow((l-1.4)/.5,2.)));
  float cl=fbm(d*9.+2.); band*=.35+1.35*cl;
  float lane=smoothstep(.40,.66,fbm(d*vec3(5.,5.,13.)+11.))*exp(-pow(abs(b+.02+warp*.7)/(.05+.03*core),1.6));
  band*=1.-.86*lane;
  vec3 c=mix(vec3(.62,.74,1.),vec3(1.,.80,.60),clamp(core*.9+lane*.4,0.,1.))*band;
  c+=vec3(.75,.85,1.)*pow(h(floor(d*420.)),60.)*band*1.6;
  vec3 m1=vec3(.1,-.8,-.55), m2=vec3(.45,-.6,-.68);
  c+=vec3(.7,.8,1.)*(.5*exp(-pow(acos(clamp(dot(d,normalize(m1)),-1.,1.))/.045,2.))+.24*exp(-pow(acos(clamp(dot(d,normalize(m2)),-1.,1.))/.03,2.)));
  gl_FragColor=vec4(sqrt(clamp(c*.7,0.,1.)),1.);
}`;
function noiseTexture(size = 256) { // tileable fbm, two channels
  const r = rng(77), data = new Uint8Array(size * size * 4), out = [new Float32Array(size * size), new Float32Array(size * size)];
  for (const ch of out) for (let o = 0, f = 4, a = .5; o < 6; o++, f *= 2, a *= .55) {
    const g = Float32Array.from({ length: f * f }, r);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size * f, v = y / size * f, i = u | 0, j = v | 0, fx = u - i, fy = v - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), I = (i + 1) % f, J = (j + 1) % f;
      ch[y * size + x] += a * lerp(lerp(g[j * f + i], g[j * f + I], sx), lerp(g[J * f + i], g[J * f + I], sx), sy);
    }
  }
  for (let i = 0; i < size * size; i++) { data[i * 4] = sat((out[0][i] / 1.07 - .5) * 1.5 + .5) * 255; data[i * 4 + 1] = sat((out[1][i] / 1.07 - .5) * 1.5 + .5) * 255; data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

/* ---------------------------------------------------------------- module ---------------------------- */
export async function createSky(G) {
  const { scene, renderer } = G;
  // --- sun
  const light = new THREE.DirectionalLight(0xffffff, 3); light.name = 'sun'; light.castShadow = true;
  scene.add(light, light.target); G.sun.light = light; G.sun.color ??= new THREE.Color();
  const shadows = createSunShadow(G, light); shadows.configure(G.quality);
  scene.fog = new THREE.FogExp2(0xb08a60, 1e-4); // presence switches USE_FOG on; the maths lives in the patched chunks
  setA(0, 0, 1, 0, 1);

  // --- celestial frames
  const pole = eq(317.68, 52.89), nodeX = new V3(0, 0, 1).cross(pole).normalize(), yy = new V3().crossVectors(pole, nodeX);
  const eqToMars = new THREE.Matrix3().set(nodeX.x, nodeX.y, nodeX.z, yy.x, yy.y, yy.z, pole.x, pole.y, pole.z);
  const gz = eq(192.86, 27.13), gx = eq(266.4, -28.94), gy = new V3().crossVectors(gz, gx).normalize(); gx.crossVectors(gy, gz);
  const galToEq = new THREE.Matrix3().set(gx.x, gy.x, gz.x, gx.y, gy.y, gz.y, gx.z, gy.z, gz.z);
  const galToMars = new THREE.Matrix3().multiplyMatrices(eqToMars, galToEq);
  const stars = createStars(G, { eqToMars, galToMars }); scene.add(stars);
  const marsToWorld = new THREE.Matrix4(), m3 = new THREE.Matrix3();

  // Earth, its Moon and Deimos are point-like
  const bodyGeo = new THREE.BufferGeometry(); bodyGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3)); bodyGeo.setAttribute('aCol', new THREE.Float32BufferAttribute([.62, .80, 1, 7, .92, .9, .86, .55, 1, .92, .8, 1.1], 4));
  const bodies = new THREE.Points(bodyGeo, stars.material.clone()); bodies.frustumCulled = false; bodies.renderOrder = -19; bodies.name = 'planets'; scene.add(bodies);

  // --- baked textures
  const fsGeo = new THREE.BufferGeometry(); fsGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const fsCam = new THREE.Camera(), fsMesh = new THREE.Mesh(fsGeo); fsMesh.frustumCulled = false;
  const pass = (mat, rt) => { const old = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false; fsMesh.material = mat; renderer.setRenderTarget(rt); renderer.render(fsMesh, fsCam); renderer.setRenderTarget(old); renderer.autoClear = ac; };
  const milky = new THREE.WebGLRenderTarget(1024, 512, { depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter });
  const milkyMat = new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: MILKY_FRAG, depthTest: false, depthWrite: false }); pass(milkyMat, milky); milkyMat.dispose();

  // --- dome
  const uni = { ...ATM_UNIFORMS, uNoise: { value: noiseTexture() }, uMilky: { value: milky.texture }, uToGal: { value: new THREE.Matrix3() }, uCloud: { value: new THREE.Vector4() }, uPhobos: { value: new THREE.Vector4(0, -1, 0, 0) }, uDeimos: { value: new THREE.Vector4() }, uPhobosCol: { value: new V3(.05, .045, .04) }, uNight: { value: 0 } };
  const dome = new THREE.Mesh(fsGeo, new THREE.ShaderMaterial({ name: 'sky', vertexShader: DOME_VERT, fragmentShader: DOME_FRAG.replace('textureLod(uMilky, uv, 0.0).rgb', 'pow(textureLod(uMilky, uv, 0.0).rgb, vec3(2.0))'), uniforms: uni, depthWrite: false, depthTest: true, fog: false }));
  dome.frustumCulled = false; dome.renderOrder = 1000; dome.name = 'sky'; dome.matrixAutoUpdate = false; scene.add(dome);

  // --- image based ambient
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envSrc = new THREE.WebGLRenderTarget(256, 128, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping }); envSrc.texture.mapping = THREE.EquirectangularReflectionMapping;
  const envMat = new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: ENV_FRAG, uniforms: { ...ATM_UNIFORMS, uGround: { value: new V3() }, uGain: { value: 1 } }, depthTest: false, depthWrite: false });
  let envRT = null, envLum = -1, envEl = 99, envT = -9;

  const env = G.env;
  Object.assign(env, { fogUniforms: ATM_UNIFORMS, fogGLSL: FOG_GLSL, skyColor: new THREE.Color(), horizonColor: new THREE.Color(), sunColor: new THREE.Color(), groundColor: new THREE.Color(), sunVisibility: 1, visibility: 30000, night: 0, indoorAmbient: .16, greenhouseAmbient: .5, gust: 0 });

  const flashes = [];
  let dust = sat(env.dust), cloudBase = .5, lastSol = null, T = 0;
  const hashSol = s => { const x = Math.sin(s * 91.7) * 43758.5; return x - Math.floor(x); };
  const tmp = new V3(), storm = [0, 0, 0];

  function compute(hour) {
    const sun = sunDirection(hour, G.sun.dir), el = Math.asin(sun.y) / DEG;
    G.sun.elevation = el * DEG;
    const k = keyed(el), d = dust, s = smooth(0, .75, d), h = Math.pow(sat(d), .8);
    // storm: single scattering albedo makes deep dust orange-brown; the sky flattens and dims
    const day = LUM(...k.hor), thick = smooth(.15, 1, d);
    const sr = [1.0, .52, .200], dim = lerp(1.0, .22, thick);
    for (let c = 0; c < 3; c++) storm[c] = sr[c] * day * dim * 1.25;
    const H = [0, 0, 0], Z = [0, 0, 0], W = [0, 0, 0], N = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      H[c] = lerp(k.hor[c], storm[c], s); Z[c] = lerp(k.zen[c], storm[c] * lerp(.9, .82, thick), s);
      W[c] = lerp(k.wide[c], storm[c] * .8, s) * lerp(1, .35, thick); N[c] = k.near[c] * Math.pow(1 - s, 2.2);
    }
    const low = 1 - smooth(2, 22, el); // 1 at sunset
    setA(0, sun.x, sun.y, sun.z, 1);
    setA(1, Z[0], Z[1], Z[2], lerp(lerp(3.2, 4.6, low), 1.2, s));
    setA(2, H[0], H[1], H[2], lerp(lerp(5, 3.2, low), 1.6, s));
    setA(3, W[0], W[1], W[2], lerp(46, 30, low));
    setA(4, N[0], N[1], N[2], lerp(1100, 700, low));
    const vis = Math.exp(lerp(Math.log(24000), Math.log(35), d)), gust = 1 + .22 * env.gust * s;
    env.visibility = vis;
    const dawn = smooth(4.2, 6.2, hour) * (1 - smooth(7, 9.5, hour)) + .6 * smooth(17, 18.6, hour) * (1 - smooth(20, 23, hour));
    setA(5, 3.912 / vis * gust, 1 / 9000, 3.4e-4 * dawn * (1 - s) + 1.2e-3 * d * d, 1 / 38);
    setA(6, lerp(.93, .97, s), 1, lerp(1.12, 1.22, s), lerp(.10, .22, low) * (1 - s));
    setA(9, env.indoor ? 1 : 0, env.indoorAmbient, env.greenhouseAmbient, d);
    ATM[24 * 4 + 2] = G.time.elapsed % 3600; ATM[24 * 4 + 3] = lerp(1.8, 1.5, low);
    setA(26, lerp(1, .62, low), lerp(.97, .60, low), lerp(.9, .60, low), 0);
    // direct sun
    const am = 1 / Math.max(Math.sin(Math.max(el, 0) * DEG) + .15 * Math.pow(Math.max(el, 0) + 3.9, -1.25), .05);
    const tSun = Math.exp(-(Math.pow(d, 1.6) * 5.2) * Math.min(am, 4) * .55);
    const E = k.sunE * tSun;
    G.sun.color.setRGB(k.sun[0], lerp(k.sun[1], .68, s), lerp(k.sun[2], .40, s));
    light.color.copy(G.sun.color); light.intensity = E < 1e-3 ? 0 : E; light.position.copy(sun).multiplyScalar(500); light.updateMatrixWorld();
    env.sunColor.copy(G.sun.color).multiplyScalar(E); env.sunVisibility = tSun;
    // the disc itself: whiter than its aureole, dimming to a pale blue-white coin at the horizon
    const L = lerp(900, 5200, smooth(0, 14, el)) * tSun * smooth(-1.2, .2, el);
    setA(25, L * lerp(.92, 1, 1 - low), L * lerp(.97, .97, low), L * lerp(1.02, .90, 1 - low), Math.cos(.19 * DEG));
    const night = 1 - smooth(-13, -5, el), clear = Math.pow(1 - s, 3);
    env.night = night; envMat.uniforms.uGain.value = lerp(lerp(.80, .95, s), 3.2, night); // moonless, but playable
    // averages for unlit effects
    env.horizonColor.setRGB(H[0] + W[0] * .15, H[1] + W[1] * .15, H[2] + W[2] * .15);
    env.skyColor.setRGB(...[0, 1, 2].map(c => Z[c] * .55 + H[c] * .45 + W[c] * .16));
    const f = Math.max(sun.y, 0) * E / Math.PI, A = [.30, .185, .105], sc3 = G.sun.color.toArray(), sk3 = env.skyColor.toArray();
    env.groundColor.setRGB(...[0, 1, 2].map(c => A[c] * (sc3[c] * f + sk3[c])));
    envMat.uniforms.uGround.value.set(env.groundColor.r, env.groundColor.g, env.groundColor.b);

    // celestial sphere
    const th = ((hour / 24 + G.time.sol * .0015) * 360 + 210) * DEG, ct = Math.cos(th), sth = Math.sin(th), sL = Math.sin(LAT), cL = Math.cos(LAT);
    // rows: east(+x), up(+y), south(+z) from Mars-equatorial xyz
    marsToWorld.set(-sth, ct, 0, 0, cL * ct, cL * sth, sL, 0, sL * ct, sL * sth, -cL, 0, 0, 0, 0, 1);
    stars.matrix.copy(marsToWorld); stars.matrixWorld.copy(marsToWorld);
    m3.setFromMatrix4(marsToWorld); uni.uToGal.value.multiplyMatrices(m3, galToMars).transpose();
    const starVis = night * clear; stars.visible = starVis > .002; stars.material.uniforms.uVis.value = starVis * .055; uni.uNight.value = starVis;
    // Earth trails the sun into the west as the evening star
    const p = bodyGeo.attributes.position; sunDirection(hour - 2.35, tmp); tmp.y += .02; tmp.normalize(); p.setXYZ(0, tmp.x, tmp.y, tmp.z);
    tmp.x += .0021; tmp.y += .0034; tmp.normalize(); p.setXYZ(1, tmp.x, tmp.y, tmp.z);
    const dm = (hour * .8 + 3) / 24 * Math.PI * 2; tmp.set(-Math.sin(dm) * .8, Math.cos(dm), .35).normalize(); p.setXYZ(2, tmp.x, tmp.y, tmp.z); p.needsUpdate = true;
    const bv_ = (1 - smooth(-5, 0, el)) * clear; bodies.visible = bv_ > .002; bodies.material.uniforms.uVis.value = bv_ * .055;
    // Phobos rises in the west and crosses in about four hours, three times per sol or so
    const ph = ((G.time.sol * 24 + hour) / 11.1 % 1) * Math.PI * 2, py = Math.cos(ph);
    tmp.set(Math.sin(ph), py - .02, .28).normalize();
    const ecl = night > .5 && py > .55 ? 0 : 1; // often eclipsed high in the night sky
    uni.uPhobos.value.set(tmp.x, tmp.y, tmp.z, tmp.y > 0 ? clear * Math.max(ecl, .06) : 0);
    uni.uPhobosCol.value.set(.34, .31, .275);
    if (lastSol !== G.time.sol) { lastSol = G.time.sol; cloudBase = .35 + .65 * hashSol(lastSol); }
    const dawnCloud = smooth(4, 5.8, hour) * (1 - smooth(7.4, 9.6, hour)), duskCloud = smooth(16.6, 18.2, hour) * (1 - smooth(19.5, 21, hour));
    uni.uCloud.value.set((dawnCloud + .55 * duskCloud) * cloudBase * (1 - s), T * .00035 + G.time.sol * .37, T * .00012, .35 * s);
  }

  function updateEnv(force) {
    const lum = LUM(env.skyColor.r, env.skyColor.g, env.skyColor.b) + LUM(env.groundColor.r, env.groundColor.g, env.groundColor.b);
    const el = G.sun.elevation / DEG;
    if (!force && G.time.elapsed - envT < .25) return;
    if (!force && Math.abs(lum / envLum - 1) < .03 && Math.abs(el - envEl) < 1.2) return;
    envLum = lum; envEl = el; envT = G.time.elapsed;
    const fl = [ATM[28], ATM[29], ATM[30]]; ATM[28] = ATM[29] = ATM[30] = 0; // flashes are not ambient
    pass(envMat, envSrc); ATM[28] = fl[0]; ATM[29] = fl[1]; ATM[30] = fl[2];
    envRT = pmrem.fromEquirectangular(envSrc.texture, envRT);
    scene.environment = envRT.texture;
  }

  function wind(dt) {
    const h = G.time.hour, d = dust, t = T;
    const base = 3.2 + 4.5 * smooth(9, 14, h) * (1 - smooth(17, 20, h)) + d * 23;
    const g = Math.sin(t * .31) * .5 + Math.sin(t * .83 + 1.7) * .3 + Math.sin(t * 2.1 + .4) * .2; env.gust = g;
    const a = .35 + Math.sin(t * .013 + G.time.sol) * .5 + Math.sin(t * .11) * .10 * (1 + d), sp = base * (1 + g * (.28 + .22 * d));
    env.wind.set(Math.cos(a) * sp, 0, Math.sin(a) * sp);
  }

  function flash(o = {}) { // triboelectric glow inside a storm: flash({dir, color, intensity, duration, sharp})
    const dir = (o.dir ? new V3().copy(o.dir) : new V3(Math.random() - .5, .12 + Math.random() * .2, Math.random() - .5)).normalize();
    flashes.push({ dir, color: new THREE.Color(o.color ?? 0xd6c2ff), i: o.intensity ?? 1, d: o.duration ?? .7, t: 0, sharp: o.sharp ?? 14, seed: Math.random() * 9 });
  }
  function updateFlash(dt) {
    let r = 0, g = 0, b = 0, best = null;
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i]; f.t += dt / f.d; if (f.t >= 1) { flashes.splice(i, 1); continue; }
      const a = Math.exp(-f.t * 4.5) * (.55 + .45 * Math.sin(f.t * 47 + f.seed) * Math.sin(f.t * 23)) * smooth(0, .04, f.t) * f.i * (.25 + LUM(...ATM.subarray(8, 11)) * 1.6);
      r += f.color.r * a; g += f.color.g * a; b += f.color.b * a; if (!best || a > best.a) best = { a, f };
    }
    setA(7, r, g, b, best?.f.sharp ?? 10); if (best) setA(8, best.f.dir.x, best.f.dir.y, best.f.dir.z, 0); else setA(8, 0, 1, 0, 0);
  }

  const api = {
    light, shadows, dome, stars, flash, sunDirection,
    /** sky radiance on the CPU, linear HDR, no sun disc. For tinting unlit effects. */
    radiance(dir, out = new THREE.Color()) {
      const A = ATM, y = Math.max(dir.y, 0), mu = dir.x * A[0] + dir.y * A[1] + dir.z * A[2], hz = Math.exp(-y * A[7]), w = Math.pow(1 / (1 + (1 - mu) * A[11]), 1.5), n = Math.pow(1 / (1 + (1 - mu) * A[15]), 2);
      const q = c => lerp(A[4 + c], A[8 + c], hz) + A[12 + c] * w + A[16 + c] * n; return out.setRGB(q(0), q(1), q(2));
    },
    refresh() { dust = sat(env.dust); compute(G.time.hour); updateEnv(true); shadows.cascades.forEach(c => c.last = -1); },
    prepare(camera) { shadows.update(camera); }, // called right before the scene renders, once the camera is final
    update(dt) {
      T += dt; const target = sat(env.dust);
      dust = G.shot ? target : dust + (target - dust) * (1 - Math.exp(-dt / 2.5)); if (Math.abs(target - dust) < 5e-4) dust = target;
      const p = G.player?.pos; const c = G.camera.position;
      env.indoor = c.y > .55 && c.y < 4.6 && (Math.hypot(c.x, c.z) < 4.6 || (Math.abs(c.x) < 1.35 && c.z > 0 && c.z < 7.5) || (Math.abs(c.z) < 2.25 && c.x < 0 && c.x > -12) || (c.x > 0 && c.x < 18.4 && Math.hypot(c.z, c.y - .7) < 2.8 && Math.abs(c.z) < (c.x < 6.4 ? 1.05 : 3)));
      wind(dt); compute(G.time.hour); updateFlash(dt); updateEnv(false);
      const px = renderer.getPixelRatio() * Math.max(.8, renderer.domElement.clientHeight / 1080 || 1); stars.material.uniforms.uPx.value = bodies.material.uniforms.uPx.value = px;
      if (dust > .6 && !G.shot && Math.random() < dt * .22 * (dust - .5)) flash();
    },
  };
  // the camera is only final at render time (controller and fixed cams run after us)
  scene.onBeforeRender = (_r, _s, camera) => { if (camera === G.camera || camera.userData?.main) shadows.update(camera); };
  G.events.on('quality', q => shadows.configure(q));
  compute(G.time.hour); updateFlash(0); updateEnv(true);
  return api;
}
