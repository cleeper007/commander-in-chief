// Cairn Station: loads the station kit, builds its materials, registers colliders, floors, doors, interactables and station state.
// Geometry carries its own look per vertex: _c = sRGB tint + bevel mask, _m = roughness, metalness, pattern, dust share,
// _l = baked light (interiors: sqrt lamp rgb + sqrt daylight; exteriors: alpha = ambient occlusion). See docs/NOTES-station.md.
import * as THREE from 'three';

const V3 = THREE.Vector3, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), DEG = Math.PI / 180;
const FLOOR = 0.7, ORIGIN = { oven: [24, 0, 20], mast: [-16, 0, -8], pad: [-70, 0, 60] };
const INT = /^(int_|door_inner)/, ENVMATS = ['fabric'];

/* ------------------------------------------------------------------ shader ------------------------------------------------ */
const VERT_PARS = /* glsl */`
attribute vec4 _c; attribute vec4 _m; attribute vec4 _l;
#ifdef S_DUSTI
attribute float aDust; varying float vDust;
#endif
varying vec4 vC; varying vec4 vM; varying vec4 vL; varying vec3 vOP; varying vec3 vON; varying vec3 vWP; varying vec3 vWN;
#ifdef S_LMAP
#ifndef USE_UV1
attribute vec2 uv1;
#endif
varying vec2 vLUv;
#endif
#ifdef S_UV
varying vec2 vSUv;
#endif
`;
const VERT = /* glsl */`
#include <begin_vertex>
vC = _c; vM = _m; vL = _l;
float sScl = length(modelMatrix[0].xyz);
vOP = position * sScl; vON = normal;
vec4 sWP = vec4(position, 1.0); vec3 sWN = normal;
#ifdef USE_INSTANCING
sWP = instanceMatrix * sWP; sWN = mat3(instanceMatrix) * sWN; vOP += instanceMatrix[3].xyz * 0.37;
#endif
#ifdef S_DUSTI
vDust = aDust;
#endif
vWP = (modelMatrix * sWP).xyz; vWN = normalize(mat3(modelMatrix) * sWN);
#ifdef S_LMAP
vLUv = uv1;
#endif
#ifdef S_UV
vSUv = uv;
#endif
`;
const FRAG_PARS = /* glsl */`
varying vec4 vC; varying vec4 vM; varying vec4 vL; varying vec3 vOP; varying vec3 vON; varying vec3 vWP; varying vec3 vWN;
uniform sampler2D tDetail; uniform vec4 uS; uniform vec4 uLamp; uniform vec3 uDay; uniform vec3 uDayDir; uniform float uGlow[12]; uniform vec4 uTear; uniform float uTearOpen; uniform vec3 uGrow; uniform vec3 uDustC;
#ifdef S_DUSTI
varying float vDust;
#endif
#ifdef S_LMAP
varying vec2 vLUv; uniform sampler2D tLmA; uniform sampler2D tLmD;
#endif
#ifdef S_UV
varying vec2 vSUv;
#endif
#ifdef S_MAPS
uniform sampler2D tC; uniform sampler2D tM;
#endif
#ifdef S_FABRIC
uniform sampler2D tFab;
#endif
#ifdef S_NMAP
uniform sampler2D tN;
#endif
float sEdge, sAO = 1.0, sDustA = 0.0; vec4 sDet, sDetL; vec3 sE = vec3(0.0);
vec4 sTri(float k) { // one projected sample on the dominant axis; gradients taken before the branch so there is no seam
  vec3 a = abs(vON), p = vOP * k, dx = dFdx(p), dy = dFdy(p);
  if (a.y > a.x && a.y > a.z) return textureGrad(tDetail, p.xz, dx.xz, dy.xz);
  if (a.x > a.z) return textureGrad(tDetail, p.zy, dx.zy, dy.zy);
  return textureGrad(tDetail, p.xy, dx.xy, dy.xy);
}
vec3 sLin(vec3 c) { return c * c * (c * 0.305306 + 0.682171) + 0.012523 * c; }
vec3 sBump(vec3 n, vec3 vp, float h, float k) { // height to normal from screen derivatives
  vec3 sx = dFdx(vp), sy = dFdy(vp), r1 = cross(sy, n), r2 = cross(n, sx); float d = dot(sx, r1); vec3 g = sign(d) * (dFdx(h) * r1 + dFdy(h) * r2) * k; return normalize(abs(d) * n - g);
}
`;
const F_COLOR = /* glsl */`
#include <map_fragment>
sDet = sTri(0.83); sDetL = sTri(0.137); sEdge = vC.a;
vec3 sCol = sLin(vC.rgb); float sR = vM.x, sMt = vM.y, sPat = vM.z;
#ifdef S_TEAR
{ vec2 q = vec2(vWP.x - uTear.x, atan(vWP.z, vWP.y - 0.7) - uTear.y) / uTear.zw; float a = atan(q.y, q.x); float r = length(q) * (1.0 + 0.16 * sin(a * 5.0 + 1.0) + 0.10 * sin(a * 11.0));
  if (uTearOpen > 0.5 && r < 1.0) discard; sCol *= 1.0 - 0.35 * uTearOpen * smoothstep(1.7, 1.0, r); }
#endif
#ifdef S_MAPS
  vec4 tx = texture2D(tC, vSUv); vec3 om = texture2D(tM, vSUv).rgb; sCol *= tx.rgb * 1.06; sR = om.g * (0.72 + 0.5 * sR); sMt = max(om.b, 0.0); sAO = om.r;
#endif
#ifdef S_FABRIC
  vec3 fb = texture2D(tFab, vSUv * S_FABRIC).rgb; sCol *= 0.45 + 0.9 * fb.b; sR = 0.95;
#endif
#ifdef S_SOIL
  { float g = sTri(2.6).g, g2 = sDet.g; sCol *= 0.55 + 0.9 * g * (0.6 + 0.7 * g2); sR = 0.98; }
#endif
float sPaint = step(sPat, 0.25) * step(sMt, 0.5);
#ifndef S_NOWEAR
  float wr = sEdge * smoothstep(0.36, 0.72, sDet.r * 0.55 + sDet.g * 0.75 + sDetL.g * 0.30 - 0.12);
  float scr = smoothstep(0.45, 0.8, sDet.r) * smoothstep(0.35, 0.65, sDetL.g) * 0.55;
  float bare = clamp(wr + scr * 0.5, 0.0, 1.0);
  sCol = mix(sCol, mix(sCol * 1.35 + 0.02, vec3(0.42, 0.42, 0.41), sPaint), bare * mix(0.35, 0.85, sPaint));
  sMt = mix(sMt, 0.9, bare * sPaint * 0.8); sR = mix(sR, 0.38, bare * sPaint * 0.8);
  sCol *= 1.0 - 0.20 * smoothstep(0.45, 0.95, sDet.g * 0.6 + sDetL.g * 0.55);
#endif
sCol *= 0.94 + 0.12 * sDet.b;
sR = clamp(sR + (sDet.g - 0.5) * 0.22 + (sDet.b - 0.5) * 0.12, 0.10, 1.0);
#ifdef S_EXT
  float bAO = vL.a; float hgt = max(vWP.y - uS.x, 0.0), upf = smoothstep(0.30, 0.96, normalize(vWN).y);
  float dn = sDetL.g * 0.75 + sDet.g * 0.45 + (sDet.b - 0.5) * 0.3;
  float dl = exp(-hgt * 1.15) * smoothstep(0.15, 0.95, dn + exp(-hgt * 3.2) * 0.75);
  float du = upf * smoothstep(0.22, 0.95, dn + 0.18);
  sDustA = clamp(max(dl * 0.92, du * 0.80) + (1.0 - bAO) * 0.22 * dn + (1.0 - sAO) * 0.35, 0.0, 0.96) * vM.w * uS.y;
  #ifdef S_DUSTI
    sDustA = clamp(sDustA * 0.35 * upf + smoothstep(1.05 - vDust * 1.25, 1.45 - vDust * 1.05, dn * 0.6 + 0.35), 0.0, 0.97);
  #endif
#endif
#ifdef S_INT
  // grit walked in from the airlock, and what the tear let into the greenhouse
  sDustA = smoothstep(0.7, 0.98, vWN.y) * smoothstep(0.35, 0.8, sDetL.g * 0.7 + sDet.g * 0.5) * (0.60 * exp(-max(length(vWP.xz - vec2(0.0, 6.2)) - 1.2, 0.0) * 0.55) + 0.55 * exp(-length(vWP.xz - vec2(13.35, -1.2)) * 0.8) + 0.07) * smoothstep(1.5, 0.75, vWP.y);
#endif
sCol = mix(sCol, uDustC * (0.72 + 0.5 * sDet.b + 0.15 * sDetL.g), sDustA); sR = mix(sR, 0.96, sDustA); sMt *= 1.0 - sDustA;
diffuseColor.rgb *= sCol;
#ifdef S_LEAF
  float lum = diffuseColor.r; 
#endif
`;
// direct sun and env ambient stay stock outside. Inside, the sky is replaced by the baked lamp and daylight maps.
const F_LIGHT_INT = /* glsl */`
{
  vec3 la; float ld;
  #ifdef S_LMAP
    la = texture2D(tLmA, vLUv).rgb; ld = texture2D(tLmD, vLUv).r;
  #else
    la = vL.rgb; ld = vL.a;
  #endif
  la *= la; ld *= ld;
  float up = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), up0 = dot(nonPerturbedNormal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
  float nk = clamp((1.15 + up) / (1.15 + up0), 0.35, 1.9);
  float ll = dot(la, vec3(0.3, 0.55, 0.15));
  sE = (la * uLamp.x + ll * vec3(0.95, 0.20, 0.10) * uLamp.y + ld * uDay) * nk * mix(1.0, sAO, 0.8);
  #ifdef S_LEAF
    sE = max(sE, vec3(0.0));
  #endif
  irradiance = sE; iblIrradiance = vec3(0.0);
  #ifdef RE_IndirectSpecular
    vec3 sr = getIBLRadiance(geometryViewDir, geometryNormal, material.roughness);
    radiance = sr * clamp((ll * uLamp.x + ld * dot(uDay, vec3(0.33))) * uLamp.z, 0.0, 1.6) * sAO;
  #endif
}
`;

export async function createWorld(G) {
  const A = G.assets, hq = G.quality === 'high' || G.quality === 'ultra', P0 = G.params;
  const tex = (n, o) => A.tex(`tex/station_${n}.webp`, o).catch(e => { console.warn('[world] texture', n, e.message); return null; });
  const [gl, detail, ic, inn, im, ec, en, em, dec, fab, sol, leaf, lmA, lmD] = await Promise.all([
    A.gltf('models/station.glb'), tex('detail', { repeat: true }), tex('int_c', { srgb: true, flipY: false }), tex('int_n', { flipY: false }), tex('int_m', { flipY: false }),
    tex('ext_c', { srgb: true, flipY: false }), tex('ext_n', { flipY: false }), tex('ext_m', { flipY: false }), tex('decals', { srgb: true, flipY: false }), tex('fabric_n', { repeat: true }),
    tex('solar_c', { srgb: true, flipY: false }), tex('leaf', { srgb: true, flipY: false }), tex('lm_a', { flipY: false, aniso: 2 }), tex('lm_d', { flipY: false, aniso: 2 })]);
  const root = new THREE.Group(); root.name = 'station'; const ROOMG = { hab: 'int_hab', airlock: 'int_hab', workshop: 'int_ws', greenhouse: 'int_gh' };
  const src = gl.scene, meta = gl.scene.userData ?? {}; // the extra file holds everything that has no baked light
  try { const x = (await A.gltf('models/station_extra.glb')).scene; meta.eaves = x.userData?.eaves; for (const n of [...x.children]) if (n.name !== 'anchors') src.add(n); } catch (e) { console.warn('[world] extra', e.message); }
  src.updateMatrixWorld(true);
  const W = { root, meta, state: {}, onScreens: null, indoors: false, room: null };

  /* ---------------------------------------------------------------- screens ---------------------------------------------- */
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const cx = cv.getContext('2d');
  const scrTex = new THREE.CanvasTexture(cv); scrTex.flipY = false; scrTex.colorSpace = THREE.SRGBColorSpace; scrTex.anisotropy = 4;

  /* ---------------------------------------------------------------- materials -------------------------------------------- */
  const white = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1); white.needsUpdate = true;
  const U = {
    tDetail: { value: detail }, uS: { value: new THREE.Vector4(0, 1, 0, 0) }, uLamp: { value: new THREE.Vector4(1, 0, 1.2, 0) }, uDay: { value: new THREE.Color(.5, .4, .25) }, uDayDir: { value: new V3() },
    uGlow: { value: new Float32Array(12).fill(1) }, uTear: { value: new THREE.Vector4(...(meta.tear ?? [0, 0, 1, 1])) }, uTearOpen: { value: 1 }, uGrow: { value: new THREE.Color(1, .56, .88) }, uDustC: { value: new THREE.Color(.41, .242, .136) },
    tLmA: { value: lmA ?? white }, tLmD: { value: lmD ?? white }, tC: { value: null }, tM: { value: null }, tFab: { value: fab },
  };
  const mats = [], envInt = [];
  function sMat(name, flags, params = {}, extra = {}) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, ...params }); m.name = 'st_' + name; const own = Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, { value: v }]));
    m.defines = { ...(m.defines ?? {}) }; for (const f of flags) { const [k, v = ''] = f.split('='); m.defines[k] = v; }
    const inside = flags.includes('S_INT');
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U, own);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS).replace('#include <begin_vertex>', VERT);
      let f = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS).replace('#include <map_fragment>', F_COLOR)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMt;');
      if (extra.frag) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + extra.frag);
      f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (extra.normal ?? ''));
      const C = THREE.ShaderChunk;
      if (inside) f = f.replace('#include <lights_fragment_maps>', '#if defined( RE_IndirectDiffuse )\n' + F_LIGHT_INT + '\n#endif');
      else f = f.replace('#include <lights_fragment_maps>', C.lights_fragment_maps.replace(/atmRoom\(.*?\)\.y;/, '1.0;') + '\n#if defined( RE_IndirectDiffuse )\n{ float a_ = mix(1.0, vL.a, 0.85) * mix(1.0, sAO, 0.7); iblIrradiance *= a_; radiance *= a_; }\n#endif');
      s.fragmentShader = f; m.userData.shader = s;
    };
    m.customProgramCacheKey = () => 'st:' + name; mats.push(m); if (inside) envInt.push(m); return m;
  }
  delete U.tC; delete U.tM;
  const fabN = `{ vec3 fnm = vec3(texture2D(tFab, vSUv * S_FABRIC).rg * 2.0 - 1.0, 0.0); float fh = texture2D(tFab, vSUv * S_FABRIC).b; normal = sBump(normal, -vViewPosition, fh, 0.004); }`;
  const grain = k => `normal = sBump(normal, -vViewPosition, sDet.g * 0.8 + sDet.b * 0.2, ${k});`;
  const nm = t => ({ normalMap: t, normalScale: new THREE.Vector2(1, 1) });
  const E = ['S_EXT'], N = ['S_INT'];
  const M = {
    solid: sMat('solid', E), solidI: sMat('solidI', N), solidL: sMat('solidL', [...N, 'S_LMAP']),
    panelE: sMat('panelE', [...E, 'S_UV', 'S_MAPS', 'S_NOWEAR'], nm(en), { tC: ec, tM: em }), panelI: sMat('panelI', [...N, 'S_UV', 'S_MAPS', 'S_LMAP', 'S_NOWEAR'], nm(inn), { tC: ic, tM: im }),
    panelP: sMat('panelP', E, {}, { normal: grain('0.006') }), paint: sMat('paint', E, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    fabric: sMat('fabric', [...N, 'S_UV', 'S_FABRIC=3.2', 'S_NOWEAR'], {}, { normal: fabN }), fabricE: sMat('fabricE', [...E, 'S_UV', 'S_FABRIC=3.2', 'S_NOWEAR'], { side: THREE.DoubleSide }, { normal: fabN }),
    bagfab: sMat('bagfab', [...E, 'S_UV', 'S_FABRIC=2.4', 'S_NOWEAR'], {}, { normal: fabN }),
    soil: sMat('soil', [...N, 'S_SOIL', 'S_NOWEAR'], {}, { normal: `normal = sBump(normal, -vViewPosition, sTri(2.6).g, 0.02);` }), soilE: sMat('soilE', [...E, 'S_SOIL', 'S_NOWEAR'], {}, { normal: `normal = sBump(normal, -vViewPosition, sTri(1.6).g, 0.05);` }),
    stone: sMat('stone', [...E, 'S_SOIL', 'S_NOWEAR'], {}, { normal: `normal = sBump(normal, -vViewPosition, sTri(1.3).g, 0.035);` }),
    solar: sMat('solar', [...E, 'S_UV', 'S_NOWEAR', 'S_DUSTI'], { map: sol, envMapIntensity: 1 }, {}),
    solidP: sMat('solidP', [...E, 'S_DUSTI']),
    leaf: sMat('leaf', [...N, 'S_LEAF', 'S_NOWEAR'], { map: leaf, alphaTest: .45, side: THREE.DoubleSide }),
  };
  M.solar.onBeforeCompile = (orig => s => { orig(s); s.fragmentShader = s.fragmentShader.replace('float sPaint', 'sCol = vec3(1.0); sR = 0.16 + 0.10 * sDet.g; sMt = 0.0; float sPaint'); })(M.solar.onBeforeCompile);
  // decals: rgb over the wall, alpha blended; _m.y carries opacity
  const decal = inside => { const m = sMat('decal' + (inside ? 'I' : 'E'), [...(inside ? N : E), 'S_UV', 'S_NOWEAR'], { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }, { tC: dec });
    const o = m.onBeforeCompile; m.onBeforeCompile = s => { o(s); s.fragmentShader = s.fragmentShader.replace('uniform sampler2D tDetail;', 'uniform sampler2D tDetail; uniform sampler2D tC;').replace('float sPaint', 'vec4 dcl = texture2D(tC, vSUv); sCol *= dcl.rgb; diffuseColor.a *= dcl.a * sMt; sMt = 0.0; float sPaint'); }; return m; };
  M.decal = decal(false); M.decalI = decal(true);
  // ground sheets fade into the terrain: noise-eaten alpha from the edge attribute
  const ground = (name, alpha) => { const m = sMat(name, [...E, 'S_SOIL', 'S_NOWEAR'], { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }, { normal: `normal = sBump(normal, -vViewPosition, sTri(1.6).g, 0.03);` });
    const o = m.onBeforeCompile; m.onBeforeCompile = s => { o(s); s.fragmentShader = s.fragmentShader.replace('float sPaint', alpha + '\nfloat sPaint').replace('diffuseColor.rgb *= sCol;', 'diffuseColor.rgb *= sCol * gK;'); }; return m; };
  M.drift = ground('drift', 'float gK = 0.93 + 0.14 * sDetL.g; { float n = sDet.g * 0.6 + sDetL.g * 0.5 - 0.5; diffuseColor.a *= smoothstep(0.06, 0.62, sEdge + n * 0.55 * (1.0 - sEdge)) * 0.96; }');
  M.crater = ground('crater', 'float e_ = sEdge * 2.0 - 1.0, n_ = sDet.g * 0.6 + sDetL.g * 0.5 - 0.5; float gK = e_ < 0.0 ? mix(1.0, 0.42, smoothstep(0.0, 0.8, -e_)) : 1.10 - 0.25 * smoothstep(0.55, 0.9, sDet.g); diffuseColor.a *= smoothstep(0.04, 0.55, abs(e_) + n_ * 0.6 * (1.0 - abs(e_)) + (e_ < 0.0 ? 0.5 : 0.0)) * 0.92;');
  M.proxy = new THREE.MeshBasicMaterial({ name: 'st_proxy', colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  const uCard = { value: new V3(0, 0, 0) }, cardC = { value: new THREE.Color() };
  M.card = new THREE.ShaderMaterial({ name: 'st_card', side: THREE.DoubleSide, uniforms: { u: uCard, c: cardC }, vertexShader: 'uniform vec3 u; varying float vY; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); float on = w.x < -6.0 ? u.y : u.x; vY = clamp((w.y - 1.8) / 0.8, 0.0, 1.0); gl_Position = on > 0.5 ? projectionMatrix * viewMatrix * w : vec4(2.0, 2.0, 2.0, 1.0); }', fragmentShader: 'uniform vec3 c; varying float vY; void main(){ gl_FragColor = vec4(c * (0.55 + 0.6 * vY), 1.0); }' });
  const membFrag = side => `{
    float th = atan(vWP.z, vWP.y - 0.7), hx = abs(fract((vWP.x - 6.4) / 1.5 + 0.5) - 0.5) * 1.5;
    float rib = smoothstep(0.02, 0.10, hx), low = smoothstep(1.62, 0.75, abs(th));
    float bars = exp(-pow((abs(th) - 0.62) / 0.34, 2.0));
    ${side ? 'vec3 lamp = uGrow * (0.05 + 0.24 * bars + 0.05 * low) * (0.8 + 0.4 * sDetL.g);' : `float bed = smoothstep(0.35, 0.9, sin((vWP.x - 7.1) * 1.698) + 0.9), top = 1.38 + 0.34 * (sDetL.g - 0.5) + 0.10 * sin(vWP.x * 9.0) * sDet.g;
    float sil = mix(1.0, 0.22, bed * smoothstep(top + 0.10, top - 0.10, vWP.y));
    vec3 lamp = uGrow * vec3(1.0, 0.72, 0.92) * (0.016 + 0.15 * bars * bars * bars) * (0.75 + 0.5 * sDetL.g) * sil;`}
    totalEmissiveRadiance += (lamp * uGlow[3] ${side ? '* 0.55 + uDay * (0.115 + 0.05 * low)' : ''}) * mix(0.45, 1.0, rib);
  }`;
  M.membrane = sMat('membrane', [...E, 'S_TEAR', 'S_NOWEAR'], { transparent: true, opacity: .86 }, { frag: membFrag(0) });
  M.membraneI = sMat('membraneI', [...N, 'S_TEAR', 'S_NOWEAR'], {}, { frag: membFrag(1) });
  const glass = new THREE.MeshStandardMaterial({ name: 'st_glass', color: 0x20302e, roughness: .06, metalness: 0, transparent: true, opacity: .26, depthWrite: false, envMapIntensity: 1.6 });
  const glow = new THREE.MeshBasicMaterial({ name: 'st_glow', color: 0xffffff });
  glow.onBeforeCompile = s => { s.uniforms.uGlow = U.uGlow; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 _c; attribute vec4 _m; varying vec3 vG; uniform float uGlow[12];').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = pow(_c.rgb, vec3(2.2)) * uGlow[int(_m.z * 16.0 + 0.5)] * _m.x;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <map_fragment>', 'diffuseColor.rgb = vG;'); };
  const screen = new THREE.MeshStandardMaterial({ name: 'st_screen', color: 0x050607, roughness: .18, emissive: 0xffffff, emissiveMap: scrTex, emissiveIntensity: .8 });
  Object.assign(M, { glass, glow, screen });
  const matFor = (g, n) => { const i = INT.test(g); if (n === 'solid') return i ? M.solidI : g === 'panel' ? M.solidP : M.solid; if (n === 'decal') return i || /^breach_[02]/.test(g) ? M.decalI : M.decal; if (n === 'soil') return i ? M.soil : M.soilE; return M[n] ?? M.solid; };

  /* ---------------------------------------------------------------- scene graph ------------------------------------------ */
  // undo the quantised node scale so instanced kits and object-space texturing work in metres
  const floatGeo = mesh => { const g = mesh.geometry.clone(), m = mesh.matrix, n3 = new THREE.Matrix3().getNormalMatrix(m), p = g.attributes.position, n = g.attributes.normal, P = new Float32Array(p.count * 3), Nn = new Float32Array(p.count * 3), v = new V3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(P, i * 3); v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize().toArray(Nn, i * 3); } g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); g.boundingSphere = g.boundingBox = null; return g; };
  const groups = {}, inst = {};
  for (const n of [...src.children]) {
    if (n.name === 'anchors') { W.anchors = Object.fromEntries(n.children.map(a => [a.name, a])); continue; }
    const ms = []; n.traverse(o => o.isMesh && ms.push(o)); groups[n.name] = n;
    for (const o of ms) {
      const mn = o.material.name; o.material = matFor(n.name, mn); o.userData.mat = mn;
      const see = ['glass', 'decal', 'glow', 'screen', 'membrane', 'membraneI', 'paint'].includes(mn);
      o.receiveShadow = !['glow', 'glass'].includes(mn); const int_ = INT.test(n.name), gn = n.name;
      o.castShadow = mn === 'proxy' || !see && !['panelE', 'panelP', 'drift', 'crater', 'card', 'soil', 'fabricE', 'panelI', 'solidL'].includes(mn) && !['cables', 'pad', 'ext_main_s', 'ext_gh', 'mast_guys', 'dmg_skin', 'dmg_shards'].includes(gn) && !(int_ && (gn.endsWith('_s') || mn !== 'solid')); // the hull casts through a stand-in
      o.userData.shadowCascades = mn === 'proxy' ? 15 : int_ ? 0 : gn === 'mast' || gn === 'oven' ? 7 : gn.startsWith('door') || gn === 'ext_main' ? 1 : 3; if (mn === 'proxy') o.receiveShadow = false; if (mn === 'drift' || mn === 'crater') o.renderOrder = -1;
      if (mn === 'glass') o.renderOrder = 3; if (mn === 'membrane') o.renderOrder = 2; if (mn === 'decal') o.renderOrder = 1;
    }
  }
  const take = n => { const g = groups[n]; if (g) src.remove(g); return g?.children.map(m => ({ m, geo: floatGeo(m), mat: m.material, name: m.userData.mat })) ?? []; };
  const o4 = new THREE.Object3D();
  // berm
  // two shapes, six neighbourhoods; far ones swap to a 30-triangle bag, which is also the only thing that casts
  const bagSets = []; { const lo = take('bag_lo')[0], hi = [take('bag')[0], take('bag2')[0]], all = [...(meta.bags ?? []).map(b => [...b]), ...(meta.padbags ?? []).map(b => { const x = b[0] + ORIGIN.pad[0], z = b[2] + ORIGIN.pad[2]; return [x, b[1] + (G.terrain?.height(x, z) ?? 0), z, b[3], b[4], b[5]]; })];
    const zone = b => b[0] < -30 ? 5 : b[0] > 6.4 ? (b[2] > 0 ? 0 : 1) : b[0] < -6.4 ? 2 : b[2] > 0 ? 3 : 4, cl = new THREE.Color();
    const mk = (geo, mat, list, tint) => { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((b, i) => { o4.position.set(b[0], b[1], b[2]); o4.rotation.set(0, b[3], 0); o4.scale.setScalar(b[4]); o4.updateMatrix(); m.setMatrixAt(i, o4.matrix); if (tint) m.setColorAt(i, cl.setHSL(.07, .06, .44 + .16 * ((i * 7919) % 97) / 97)); }); m.computeBoundingSphere(); root.add(m); return m; };
    for (let z = 0; z < 6; z++) { const L = all.filter(b => zone(b) === z); if (!L.length) continue; const set = { hi: [], lo: null, c: null }; for (const f of [0, 1]) { const l = L.filter(b => b[5] === f); if (l.length && hi[f]) { const m = mk(hi[f].geo, hi[f].mat, l, true); m.castShadow = !lo; m.receiveShadow = true; m.name = 'bags'; set.hi.push(m); } }
      if (lo) { set.lo = mk(lo.geo, M.proxy, L, true); set.mat = lo.mat; set.lo.castShadow = true; set.lo.userData.shadowCascades = 3; set.lo.receiveShadow = true; set.lo.name = 'bags_lo'; } set.c = (set.lo ?? set.hi[0]).boundingSphere; bagSets.push(set); } }
  // solar field
  const gy = (x, z) => { try { return G.terrain?.height(x, z) ?? 0; } catch { return 0; } };
  const PANELS = [...Array(8)].map((_, i) => { const x = -12 + (i % 4) * 8, z = i < 4 ? -28 : -36, r = k => { const s = Math.sin((i + 1) * 91.7 + k * 47.3) * 43758.5; return s - Math.floor(s); };
    const side = i % 3, sx = x + (r(1) - .5) * 3.4, sz = z + (r(2) - .5) * 3.0; // how the shock left it: on its back, on its face, on one edge
    const e = [new THREE.Euler(-1.62 + r(5) * .1, r(3) * 6.3, .06, 'YXZ'), new THREE.Euler(1.02 + r(5) * .08, r(3) * 6.3, -.05, 'YXZ'), new THREE.Euler(.12, r(3) * 6.3, 1.50, 'YXZ')][side], h = [.80, .34, 1.02][side];
    return { ok: { p: new V3(x, gy(x, z), z), q: new THREE.Quaternion() }, sc: { p: new V3(sx, gy(sx, sz) + h, sz), q: new THREE.Quaternion().setFromEuler(e) }, k: 0, kt: 0, d: .8, dt: .8 }; });
  inst.panel = take('panel').map(({ geo, mat, name }) => { const m = new THREE.InstancedMesh(geo, mat, 8); m.castShadow = false; m.receiveShadow = true; geo.setAttribute('aDust', new THREE.InstancedBufferAttribute(new Float32Array(8), 1)); m.name = 'panels_' + name; root.add(m); return m; });
  const panelLo = take('panel_lo').map(({ geo }) => { const m = new THREE.InstancedMesh(geo, M.proxy, 8); m.castShadow = m.receiveShadow = true; m.userData.shadowCascades = 7; m.userData.shadowFar = true; geo.setAttribute('aDust', new THREE.InstancedBufferAttribute(new Float32Array(8), 1)); m.name = 'panels_lo'; root.add(m); return m; }); if (!panelLo.length) for (const m of inst.panel) m.castShadow = true;
  function layPanels() { PANELS.forEach((p, i) => { const t = p.k * p.k * (3 - 2 * p.k); o4.position.lerpVectors(p.sc.p, p.ok.p, t); o4.position.y += Math.sin(t * Math.PI) * .35; o4.quaternion.slerpQuaternions(p.sc.q, p.ok.q, t); o4.scale.setScalar(1); o4.updateMatrix(); for (const m of [...inst.panel, ...panelLo]) { m.setMatrixAt(i, o4.matrix); m.geometry.attributes.aDust.array[i] = p.d; m.instanceMatrix.needsUpdate = m.geometry.attributes.aDust.needsUpdate = true; } }); for (const m of [...inst.panel, ...panelLo]) m.computeBoundingSphere(); }
  // crops
  const TR = meta.troughs ?? [], ROW = 9, COL = 3, PER = ROW * COL, crop = {};
  for (const k of ['lettuce', 'amaranth', 'seedling', 'dead', 'bean']) for (const { geo, mat } of take('plant_' + k)) { const m = new THREE.InstancedMesh(geo, mat, 6 * PER); m.count = 0; m.castShadow = false; m.receiveShadow = true; m.frustumCulled = true; m.name = 'crop_' + k; crop[k] = m; root.add(m); m.setColorAt(0, new THREE.Color(1, 1, 1)); }
  const PL = [...Array(6)].map(() => ({ g: 0, t: 0, seen: false })), cTmp = new THREE.Color();
  function layCrops() {
    const n = { lettuce: 0, amaranth: 0, seedling: 0, dead: 0, bean: 0 };
    TR.forEach((t, i) => { const g = PL[i].g, red = i === 1 || i === 5;
      for (let j = 0; j < PER; j++) { const h = k => { const s = Math.sin((i * 31 + j + 1) * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); };
        const x = t.x + ((j % ROW + .5) / ROW - .5) * t.l + (h(1) - .5) * .06, z = t.z + ((Math.floor(j / ROW) + .5) / COL - .5) * t.w * .92 + (h(2) - .5) * .05; let k, s;
        if (g < .02) { if ((i === 0 || i === 3) && j < ROW) { k = 'bean'; s = .75 + h(3) * .35; } else { if (h(4) < .45) continue; k = 'dead'; s = .7 + h(3) * .6; } } else if (g < .22) { k = 'seedling'; s = .5 + g * 4 + h(3) * .4; } else { k = red ? 'amaranth' : 'lettuce'; s = (.28 + .82 * clamp((g - .15) / .85)) * (.85 + h(3) * .32); }
        const m = crop[k]; if (!m) continue; o4.position.set(x, t.y, k === 'bean' ? t.z - Math.sign(t.z) * -.12 : z); o4.rotation.set((h(5) - .5) * .16, h(6) * 6.3, (h(7) - .5) * .16); o4.scale.setScalar(s); o4.updateMatrix(); m.setMatrixAt(n[k], o4.matrix); m.setColorAt(n[k], k === 'bean' ? cTmp.setRGB(1.05, .62, .35) : cTmp.setScalar(.85 + h(8) * .3)); n[k]++; } });
    for (const k in crop) { crop[k].count = n[k]; crop[k].computeBoundingSphere(); crop[k].instanceMatrix.needsUpdate = true; if (crop[k].instanceColor) crop[k].instanceColor.needsUpdate = true; }
  }
  // kits with their own ground height
  const padY = gy(...[ORIGIN.pad[0], ORIGIN.pad[2]]); groups.pad?.position.set(ORIGIN.pad[0], padY + .045, ORIGIN.pad[2]);
  groups.oven?.position.set(ORIGIN.oven[0], gy(ORIGIN.oven[0], ORIGIN.oven[2]), ORIGIN.oven[2]);
  for (const k of ['mast', 'mast_base', 'mast_guys']) groups[k]?.position.set(ORIGIN.mast[0], gy(ORIGIN.mast[0], ORIGIN.mast[2]) + (k === 'mast' ? .14 : 0), ORIGIN.mast[2]);
  if (groups.anemo) W.rotor = groups.anemo;
  // cable runs follow the ground
  for (const m of [...(groups.cables?.children ?? []), ...(groups.drifts?.children ?? [])]) { m.geometry = floatGeo(m); m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.setScalar(1); const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + gy(p.getX(i), p.getZ(i))); m.geometry.computeBoundingSphere(); m.updateMatrix(); }
  while (src.children.length) root.add(src.children[0]);
  const dyn = new Set(['mast', 'anemo', 'door_outer_L', 'door_outer_R', 'door_inner_L', 'door_inner_R']);
  root.traverse(o => { if (!o.isInstancedMesh) { o.updateMatrix(); } o.matrixAutoUpdate = false; }); for (const k of dyn) if (groups[k]) groups[k].matrixAutoUpdate = true;
  G.scene.add(root); root.updateMatrixWorld(true);

  // soft pools of light on the ground at night: additive, no real lights
  const pool = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 2, 64, 64, 63); for (let i = 0; i <= 12; i++) { const u = i / 12, v = Math.round(255 * Math.exp(-4.2 * u * u) * (1 - u ** 3) ** 2); r.addColorStop(u, `rgb(${v},${v},${v})`); } g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    const list = []; for (const f of meta.floods ?? []) list.push([f[0] + f[3] * 4.2, f[2] + f[5] * 4.2, 6.2, 5.0, Math.atan2(f[3], f[5]), [.36, .235, .135], 0]); list.push([0, 10.4, 3.4, 3.8, 0, [.34, .235, .145], 0]);
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) list.push([7.9 + i * 3, s * 4.0, 2.6, 2.0, 0, [.15, .060, .066], 1]); for (let i = 0; i < 16; i++) { const a = i * 22.5 * DEG; list.push([ORIGIN.pad[0] + Math.sin(a) * 11.35, ORIGIN.pad[2] + Math.cos(a) * 11.35, 1.5, 1.5, 0, [.055, .062, .05], 2]); }
    for (const [x, z, nx, nz] of meta.eaves ?? []) list.push([x + nx * 1.5, z + nz * 1.5, 2.7, 2.3, Math.atan2(nx, nz), [.17, .122, .070], 0]);
    const pos = [], uv = [], col = [], ch = [], ix = [], q = 7; for (const [x, z, w, d, yaw, k, c_] of list) { const o = pos.length / 3; for (let j = 0; j <= q; j++) for (let i = 0; i <= q; i++) { const a = i / q * 2 - 1, b = j / q * 2 - 1, lx = a * w, lz = b * d, X = x + lx * Math.cos(yaw) + lz * Math.sin(yaw), Z = z - lx * Math.sin(yaw) + lz * Math.cos(yaw); pos.push(X, gy(X, Z) + (c_ === 2 ? .10 : .06), Z); uv.push(a * .5 + .5, b * .5 + .5); col.push(...k); ch.push(c_); if (i < q && j < q) { const n = o + j * (q + 1) + i; ix.push(n, n + q + 1, n + 1, n + 1, n + q + 1, n + q + 2); } } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('aC', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('aCh', new THREE.Float32BufferAttribute(ch, 1)); geo.setIndex(ix);
    const m = new THREE.ShaderMaterial({ name: 'st_pool', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { t: { value: new THREE.CanvasTexture(c) }, k: { value: new V3() } },
      vertexShader: 'attribute vec3 aC; attribute float aCh; varying vec2 vU; varying vec3 vC; uniform vec3 k; void main(){ vU=uv; vC=aC*(aCh<.5?k.x:aCh<1.5?k.y:k.z); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform sampler2D t; varying vec2 vU; varying vec3 vC; void main(){ gl_FragColor=vec4(vC*texture2D(t,vU).r,1.); }' });
    const me = new THREE.Mesh(geo, m); me.renderOrder = 1; me.name = 'light_pools'; root.add(me); return me; })();

  /* ---------------------------------------------------------------- real lights ------------------------------------------ */
  // one shadowed spot, re-aimed: ceiling key of the room you are in, or the porch flood when you are outside at night
  const key = new THREE.SpotLight(0xfff1dc, 0, 11, 1.18, .85, 1.2); key.name = 'stationKey'; key.castShadow = G.quality !== 'low'; key.shadow.mapSize.set(hq ? 1024 : 512, hq ? 1024 : 512); key.shadow.bias = -.0012; key.shadow.normalBias = .02; key.shadow.camera.near = .25; key.shadow.radius = 3; root.add(key, key.target); key.position.set(0, 3.4, 0);
  { key.shadow.autoUpdate = false; const kin = new WeakMap(), base = key.shadow.getFrustum(), test = o => { let v = kin.get(o); if (v === undefined) { v = ''; for (let q = o; q; q = q.parent) { if (q === G.player?.object) { v = 'player'; break; } if (/^(int_|door_)/.test(q.name)) { v = q.name; break; } } kin.set(o, v); } return v === 'player' || !!v && (W.indoors ? v === ROOMG[W.room] || W.room === 'airlock' && v.startsWith('door') : false); };
    key.shadow.getFrustum = () => ({ intersectsObject: o => test(o) && base.intersectsObject(o) }); }

  /* ---------------------------------------------------------------- colliders, floors ------------------------------------ */
  const C = G.colliders, box = (x0, y0, z0, x1, y1, z1) => { const c = { type: 'box', min: [Math.min(x0, x1), y0, Math.min(z0, z1)], max: [Math.max(x0, x1), y1, Math.max(z0, z1)], station: true }; C.push(c); return c; };
  const obb = (x, z, hx, hz, yaw, y0, y1) => { const c = { type: 'obb', x, z, hx, hz, yaw, y0, y1, station: true }; C.push(c); return c; }, cyl = (x, z, r, y0, y1) => { const c = { type: 'cyl', x, z, r, y0, y1, station: true }; C.push(c); return c; };
  for (const [a0, a1] of [[17, 77], [103, 257], [283, 343]]) { const n = Math.ceil((a1 - a0) / 9), st = (a1 - a0) / n; for (let i = 0; i < n; i++) { const a = (a0 + (i + .5) * st) * DEG; obb(Math.sin(a) * 4.70, Math.cos(a) * 4.70, 4.70 * st * DEG / 2 + .03, .20, a, 0, 4); } }
  const rad = (a, r, along, w, d, y0, y1) => { const t = a * DEG, cxx = Math.sin(t) * r, cz = Math.cos(t) * r; return obb(cxx - Math.cos(t) * along, cz + Math.sin(t) * along, w, d, t, y0, y1); }; // along = furniture-local +x (facing the room)
  for (const s of [-1, 1]) { box(s * 1.30, 0, 4.3, s * 1.56, 3.3, 7.8); box(s * .66, .5, 4.34, s * 1.4, 3.2, 4.62); box(s * .66, .5, 7.42, s * 1.4, 3.2, 7.78); box(s * .93, .5, 7.7, s * 1.03, 1.75, 10.45); box(4.45, 0, s * .90, 6.5, 3, s * 1.2); box(-6.1, 0, s * .90, -4.45, 3, s * 1.2); }
  box(4.3, 0, .9, 4.8, 3, 1.5); box(4.3, 0, -.9, 4.8, 3, -1.5); box(-4.3, 0, .9, -4.8, 3, 1.5); box(-4.3, 0, -.9, -4.8, 3, -1.5);
  box(-12.3, 0, 2.18, -5.8, 3.4, 2.5); box(-12.3, 0, -2.5, -5.8, 3.4, -2.18); box(-12.3, 0, -2.5, -11.98, 3.4, 2.5); box(-6.02, 0, .92, -5.8, 3.4, 2.5); box(-6.02, 0, -2.5, -5.8, 3.4, -.92);
  box(6.3, 0, .92, 6.5, 3.6, 2.9); box(6.3, 0, -2.9, 6.5, 3.6, -.92); box(18.36, 0, -2.9, 18.6, 3.6, 2.9); for (const s of [-1, 1]) box(6.4, 0, s * 2.45, 18.5, 3, s * 2.95);
  for (const t of TR) box(t.x - 1.6, .5, t.z - .48, t.x + 1.6, 1.4, t.z + .48);
  // furniture
  rad(180, 3.97, 0, 1.38, .42, .5, 1.6); rad(238, 3.60, 0, 1.12, .50, .5, 1.45); rad(121, 3.88, 0, 1.04, .34, .5, 1.75); rad(33, 4.0, 0, .82, .26, .5, 2.8); rad(62, 3.99, 0, .64, .26, .5, 1.3); rad(322, 4.0, 0, .86, .26, .5, 2.9); rad(302.5, 4.1, 0, .38, .26, .5, 1.6);
  cyl(-1.55, 1.35, .52, .5, 1.5); for (const [lx, lz] of [[0, .82], [.1, -.8]]) { const a = 25 * DEG; cyl(-1.55 + lx * Math.cos(a) + lz * Math.sin(a), 1.35 - lx * Math.sin(a) + lz * Math.cos(a), .20, .5, 1.25); } cyl(.05, -3.24, .27, .5, 1.6);
  box(-11.36, .5, -2.2, -8.54, 1.7, -1.40); box(-8.25, .5, -2.2, -6.35, 2.8, -1.58); box(-10.88, .5, 1.36, -9.22, 2.8, 2.2); cyl(-11.41, 1.67, .47, .5, 2.8); box(-8.06, .5, 1.62, -6.36, 2.8, 2.2); box(-8.64, .5, 1.66, -8.06, 1.1, 2.2); box(-12, .5, -1.32, -11.34, 1.7, -.3); box(-12, .5, .04, -11.42, 1.7, .97);
  box(1.0, .5, 4.7, 1.32, 1.9, 6.0); box(-1.32, .5, 4.85, -.92, 1.25, 6.75); cyl(18.02, 1.05, .28, .5, 1.6); cyl(18.02, -1.05, .28, .5, 1.6); box(6.45, .5, 1.3, 7.1, 1.4, 2.2);
  // outside kit
  { const [ox, , oz] = ORIGIN.oven; box(ox - 1.72, -1, oz - .97, ox + 1.72, 2.4, oz + .97); cyl(ox - .5, oz - 1.75, .8, -1, .8); const [mx, , mz] = ORIGIN.mast; box(mx - .65, -1, mz - .65, mx + .65, 1.5, mz + .65); box(mx + .75, -1, mz - .4, mx + 1.35, 1, mz); }
  cyl(3.35, 11.6, .62, -1, 1.7); for (const f of meta.floods ?? []) cyl(f[0], f[2], .16, -1, 3.8); cyl(8.3, 8.6, .15, -1, 4);
  for (const [x, z, hx, hz, d] of [[-3.6, 9, .58, .4, 12], [-4.7, 9.6, .43, .33, -22], [4.9, 8.4, .63, .43, -8], [21.4, 21.6, .53, .38, 30], [-13.4, -10.2, .38, .28, 50], [-9.07, 4.5, 1.35, .45, 8]]) obb(x, z, hx, hz, d * DEG, -1, 1.2); box(1.65, -1, -7.95, 4.75, 1.4, -7.25);
  const PC = PANELS.map(p => obb(p.ok.p.x, p.ok.p.z, 1.6, .8, 0, -5, 5));
  const doorC = { outer: box(-.68, .5, 7.5, .68, 3, 7.7), inner: box(-.68, .5, 4.36, .68, 3, 4.58) };
  const F = G.floors, fl = (x0, z0, x1, z1, y = FLOOR) => F.push({ min: [x0, z0], max: [x1, z1], y, station: true });
  for (const [hx, hz] of [[4.75, 1.6], [4.35, 2.4], [3.85, 3.1], [3.1, 3.85], [2.4, 4.35], [1.6, 4.75]]) fl(-hx, -hz, hx, hz); fl(-1.5, 4, 1.5, 7.75); fl(4.4, -1.1, 6.5, 1.1); fl(6.3, -2.9, 18.6, 2.9); fl(-6.1, -1.1, -4.4, 1.1); fl(-12.2, -2.4, -5.9, 2.4);
  F.push({ ramp: { x0: -.98, x1: .98, z0: 7.7, z1: 10.68, y0: FLOOR, y1: 0 }, station: true });
  const roomAt = p => { const x = p.x, z = p.z; if (p.y < .3 && Math.abs(z) > 0 && p.y < .3) return null; if (Math.hypot(x, z) < 4.62) return 'hab'; if (Math.abs(x) < 1.36 && z > 4 && z < 7.6) return 'airlock'; if (x > 0 && x < 18.5 && Math.abs(z) < (x < 6.4 ? 1.1 : 2.85)) return x < 6.4 ? 'hab' : 'greenhouse'; if (x < 0 && x > -12.1 && Math.abs(z) < (x > -6 ? 1.1 : 2.3)) return x > -6 ? 'hab' : 'workshop'; return null; };

  /* ---------------------------------------------------------------- interactables ---------------------------------------- */
  const items = new Map(), an = (n, dy = 0) => { const a = W.anchors?.['anchor_' + n]; const v = new V3(); if (a) v.copy(a.position); v.y += dy; return v; };
  const add = (id, pos, o = {}) => { const it = { id, pos, radius: 2, label: '', hold: .4, anim: 'interact', enabled: () => false, onUse() {}, ...o }; it.def = { ...o }; items.set(id, it); G.interactables.push(it); return it; };
  // without the GAME module every item still answers with a plain label, so the station can be tested alone
  const solo = () => !G.missions; const lab = { bed: 'Bunk', console: 'Station console', workbench: 'Workbench', oxygenator: 'Oxygenator', battery: 'Power board', oven: 'Water oven', mast: 'Comms mast', locker: 'Suit locker', water_tank: 'Water tank' };
  for (const [id, y] of [['bed', .2], ['console', .3], ['workbench', .1], ['oxygenator', 0], ['battery', 0], ['locker', 0], ['water_tank', 0]]) add(id, an(id, y), { label: lab[id], enabled: solo, radius: 1.9 });
  for (const id of ['oven', 'mast']) add(id, an(id).add(new V3(ORIGIN[id][0], gy(ORIGIN[id][0], ORIGIN[id][2]), ORIGIN[id][2])), { label: lab[id], enabled: solo, radius: 2.9 });
  add('door_outer', new V3(0, 1.7, 7.75), { label: 'Outer door', radius: 2.2 }); add('door_inner', new V3(0, 1.7, 4.4), { label: 'Inner door', radius: 2 });
  for (let i = 0; i < 8; i++) add('panel_' + i, new V3().copy(PANELS[i].sc.p).setY(PANELS[i].sc.p.y + .5), { label: 'Solar panel', enabled: solo, radius: 3, onUse() { if (solo()) W.setState('panel_' + i, W.state['panel_' + i] === 'scattered' ? 'dusty' : 'ok'); } });
  for (let i = 0; i < 3; i++) add('breach_' + i, an('breach_' + i), { label: 'Patch the breach', enabled: () => solo() && W.state['breach_' + i] !== 'patched', radius: 2.4, hold: 2, onUse() { if (solo()) W.setState('breach_' + i, 'patched'); } });
  for (let i = 0; i < 6; i++) add('planter_' + i, an('planter_' + i, .1), { label: 'Planter', enabled: solo, radius: 1.8, anim: 'plant', onUse() { if (solo()) W.setState('planter_' + i, (W.state['planter_' + i] ?? 0) > .9 ? 0 : (W.state['planter_' + i] ?? 0) + .34); } });
  W.get = id => items.get(id) ?? null;

  /* ---------------------------------------------------------------- state ------------------------------------------------ */
  const T = { doorOuter: 0, doorInner: 0, lights: 1, mast: 0, grow: 1, oven: 0, oxygenator: 0 }, S = { ...T }; let manualDoor = false;
  const mastFall = new THREE.Euler(0, 0, 0, 'YXZ');
  const fxEm = {}; const emitter = (k, kind, o) => { if (fxEm[k] || !G.fx?.emitter) return fxEm[k]; try { fxEm[k] = G.fx.emitter(kind, o); } catch { fxEm[k] = null; } return fxEm[k]; };
  let snap = true; // first applies jump straight to the state, later ones animate
  W.setState = (id, v) => {
    const same = W.state[id] === v; W.state[id] = v; let m;
    if ((m = /^panel_(\d)$/.exec(id))) { const p = PANELS[+m[1]]; if (!p) return; p.kt = v === 'scattered' ? 0 : 1; p.dt = v === 'ok' ? .06 : v === 'dusty' ? .72 : .80; if (snap) { p.k = p.kt; p.d = p.dt; } p.live = true; const q = p.kt ? p.ok : p.sc; items.get(id).pos.set(q.p.x, gy(q.p.x, q.p.z) + (p.kt ? 1.05 : .7), q.p.z); const c = PC[+m[1]]; c.x = q.p.x; c.z = q.p.z; c.yaw = p.kt ? 0 : new THREE.Euler().setFromQuaternion(q.q, 'YXZ').y; c.hx = p.kt ? 1.55 : 1.5; c.hz = p.kt ? .8 : .7; return; }
    if ((m = /^breach_(\d)$/.exec(id))) { const o = v !== 'patched'; for (const [k, s] of [['open', o], ['patched', !o]]) if (groups[`breach_${m[1]}_${k}`]) groups[`breach_${m[1]}_${k}`].visible = s; if (+m[1] === 1) U.uTearOpen.value = o ? 1 : 0; return; }
    if ((m = /^planter_(\d)$/.exec(id))) { const p = PL[+m[1]]; if (!p) return; const n = typeof v === 'object' ? v.g ?? 0 : +v || 0; if (p.t !== n || !p.seen) { p.t = n; if (snap || !p.seen) p.g = n; p.seen = true; cropDirty = true; } return; }
    if (id === 'mast') { T.mast = v === 'up' ? 1 : 0; if (snap) S.mast = T.mast; }
    else if (id === 'doorOuter' || id === 'doorInner') { manualDoor = true; T[id] = clamp(+v); }
    else if (id === 'lights' || id === 'grow') T[id] = clamp(+v);
    else if (id === 'oven' || id === 'oxygenator') { T[id] = v === 'on' || v === true ? 1 : 0; if (!same && id === 'oven') { const [x, , z] = ORIGIN.oven; const e = emitter('oven', 'steam', { pos: new V3(x + 1.25, gy(x, z) + 2.05, z - .42), dir: new V3(0, 1, 0), rate: .6, scale: .9 }); if (e) e.on = !!T.oven; } }
  };
  let cropDirty = true;
  const dflt = P0.get('st') === 'ok';
  for (let i = 0; i < 8; i++) W.setState('panel_' + i, dflt ? (i % 3 ? 'ok' : 'dusty') : [0, 3, 5].includes(i) ? 'dusty' : 'scattered'); for (let i = 0; i < 3; i++) W.setState('breach_' + i, dflt ? 'patched' : 'open'); for (let i = 0; i < 6; i++) W.setState('planter_' + i, dflt ? [.95, .8, .5, .95, .12, .7][i] : 0); W.setState('mast', dflt ? 'up' : 'fallen');
  if (P0.has('lights')) W.setState('lights', +P0.get('lights')), S.lights = T.lights; layPanels();

  /* ---------------------------------------------------------------- screens ---------------------------------------------- */
  const ink = '#cfe9e1', dim = '#5f8f88', teal = '#58d6c2', amb = '#ffb13d', red = '#ff5a45', bg = '#071314', FNT = '"Inter","Segoe UI",system-ui,sans-serif', MONO = '"JetBrains Mono",ui-monospace,monospace';
  const hist = [...Array(60)].map((_, i) => .5 + .4 * Math.sin(i * .21) + .08 * Math.sin(i * 1.7));
  function drawScreens() {
    const st = G.survival?.st, s = G.survival?.s, hr = G.time.hour, hh = String(Math.floor(hr)).padStart(2, '0'), mm = String(Math.floor(hr % 1 * 60)).padStart(2, '0'), off = S.lights < .03, blink = Math.floor(G.time.elapsed * 1.4) % 2;
    cx.fillStyle = '#020505'; cx.fillRect(0, 0, 1024, 1024); if (off) { scrTex.needsUpdate = true; return; }
    const pane = (x, y, w, h, title, col = teal) => { cx.save(); cx.translate(x, y); cx.beginPath(); cx.rect(2, 2, w - 4, h - 4); cx.clip(); cx.fillStyle = bg; cx.fillRect(0, 0, w, h); cx.fillStyle = col; cx.fillRect(14, 14, 5, 18); cx.font = `600 17px ${FNT}`; cx.textAlign = 'left'; cx.textBaseline = 'middle'; cx.fillText(title, 27, 24); };
    const end = () => cx.restore(), txt = (t, x, y, sz = 16, c = ink, f = FNT, al = 'left', wt = 500) => { cx.font = `${wt} ${sz}px ${f}`; cx.fillStyle = c; cx.textAlign = al; cx.fillText(t, x, y); }, bar = (x, y, w, h, v, c) => { cx.fillStyle = '#12302f'; cx.fillRect(x, y, w, h); cx.fillStyle = c; cx.fillRect(x, y, w * clamp(v), h); };
    const batt = st ? st.battery / st.batteryCap : .62, solar = st?.solarNow ?? 2.4, o2 = st ? st.o2 / st.o2Cap : .5, water = st ? st.water / st.waterCap : .5, press = st?.pressure ?? 23, bad = v => v < .2 ? red : v < .4 ? amb : teal;
    pane(0, 0, 512, 320, 'POWER'); txt(`${Math.round(batt * 100)}%`, 26, 92, 74, bad(batt), FNT, 'left', 300); txt(`${(batt * (st?.batteryCap ?? 42)).toFixed(1)} kWh stored`, 28, 142, 17, dim); txt(`${solar.toFixed(1)} kW in`, 486, 80, 26, ink, FNT, 'right', 400); 
    (st?.panels ?? PANELS.map((p, i) => ({ up: p.kt, dust: p.d }))).forEach((p, i) => { const x = 28 + (i % 4) * 58 + 226, y = 118 + (i >> 2) * 34; cx.fillStyle = !p.up ? '#3a1712' : p.dust > .3 ? '#6b4a1c' : '#176e63'; cx.fillRect(x, y, 48, 24); if (!p.up) { cx.strokeStyle = red; cx.beginPath(); cx.moveTo(x + 4, y + 4); cx.lineTo(x + 44, y + 20); cx.stroke(); } }); cx.strokeStyle = teal; cx.lineWidth = 2; cx.beginPath(); hist.forEach((v, i) => cx.lineTo(26 + i * 7.8, 296 - v * 84)); cx.stroke(); cx.lineTo(26 + 59 * 7.8, 300); cx.lineTo(26, 300); cx.fillStyle = 'rgba(88,214,194,.12)'; cx.fill(); end();
    pane(512, 0, 512, 320, 'COMMS', T.mast ? teal : red); const up = !!T.mast; cx.strokeStyle = up ? teal : '#4a2a26'; cx.lineWidth = 1.6; for (let k = 0; k < 3; k++) { cx.beginPath(); for (let i = 0; i <= 120; i++) { const n = Math.sin(i * .9 + k * 9 + G.time.elapsed * 7) * Math.sin(i * 2.31 + k + G.time.elapsed * 3); cx.lineTo(26 + i * 3.84, 150 + k * 18 - 18 + n * (up ? 30 * Math.exp(-(((i - 60) / 16) ** 2)) + 4 : 7)); } cx.stroke(); } txt(up ? 'Carrier locked' : blink ? 'No carrier' : '', 26, 70, 34, up ? ink : red, FNT, 'left', 400); txt('MAST', 26, 262, 14, dim); txt(up ? 'raised' : 'down', 26, 284, 18, up ? teal : red); txt('RELAY ORBITER', 170, 262, 14, dim); txt('silent', 170, 284, 18, amb); txt('WAYFARER', 360, 262, 14, dim); txt('inbound', 360, 284, 18, ink); end();
    pane(0, 320, 512, 320, 'WEATHER'); const d = G.env?.dust ?? 0, wnd = G.env?.wind?.length?.() ?? 4, t = G.survival?.stats && G.survival.temp != null ? G.survival.temp : -40 + 25 * Math.cos((hr - 13.5) / 24 * 6.283); txt(`${Math.round(t)}°`, 26, 96, 78, ink, FNT, 'left', 300); txt(d > .5 ? 'Dust storm' : d > .2 ? 'Dust rising' : 'Clear, tau 0.6', 28, 150, 19, d > .5 ? red : d > .2 ? amb : dim); txt('Wind', 260, 70, 15, dim); txt(`${wnd.toFixed(1)} m/s`, 260, 96, 28, ink); txt('Pressure', 390, 70, 15, dim); txt('7.1 hPa', 390, 96, 28, ink); for (let i = 0; i < 24; i++) { const v = .5 + .45 * Math.cos((i - 13.5) / 24 * 6.283); cx.fillStyle = Math.floor(hr) === i ? amb : '#1d5a55'; cx.fillRect(28 + i * 19.2, 296 - v * 110, 13, v * 110); } end();
    pane(512, 320, 512, 320, 'JEZERO, 1 KM'); cx.strokeStyle = '#1b4a47'; cx.lineWidth = 1.4; for (let k = 0; k < 9; k++) { cx.beginPath(); for (let i = 0; i <= 64; i++) { const a = i / 64 * 6.283, r = 24 + k * 22 + 9 * Math.sin(a * 3 + k * .7) + 6 * Math.sin(a * 5 - k); cx.lineTo(300 + Math.cos(a) * r * 1.35, 178 + Math.sin(a) * r * .8); } cx.stroke(); } cx.fillStyle = teal; cx.beginPath(); cx.arc(300, 178, 6, 0, 7); cx.fill(); txt('Cairn', 312, 176, 15, ink); txt('Delta top', 60, 74, 15, amb); cx.fillStyle = amb; cx.fillRect(46, 70, 7, 7); const pp = G.player?.pos; if (pp && blink) { cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(clamp(300 + pp.x * .5, 10, 500), clamp(178 + pp.z * .5, 44, 310), 4, 0, 7); cx.fill(); } end();
    const small = (x, y, t_, v, u, k, c) => { pane(x, y, 256, 192, t_, c); txt(v, 24, 88, 52, c, FNT, 'left', 300); txt(u, 26, 130, 16, dim); bar(26, 156, 204, 10, k, c); end(); };
    small(0, 640, 'OXYGEN', `${(o2 * (st?.o2Cap ?? 8)).toFixed(1)}`, T.oxygenator ? 'kg, stack running' : 'kg, stack idle', o2, bad(o2)); small(256, 640, 'WATER', `${Math.round(water * (st?.waterCap ?? 60))}`, 'litres', water, bad(water)); small(512, 640, 'BATTERY', `${Math.round(batt * 100)}%`, `${solar.toFixed(1)} kW solar`, batt, bad(batt));
    pane(768, 640, 256, 192, `SOL ${G.time.sol}`); txt(`${hh}:${mm}`, 24, 100, 70, ink, FNT, 'left', 300); txt('local mean solar', 26, 152, 15, dim); end();
    pane(0, 832, 256, 192, 'AIRLOCK', S.doorOuter > .1 ? red : teal); txt(S.doorOuter > .1 ? 'Vacuum' : 'Holding', 24, 86, 38, S.doorOuter > .1 ? red : ink, FNT, 'left', 400); txt(`cabin ${press.toFixed(0)} kPa`, 26, 130, 18, press < 15 ? amb : dim); bar(26, 156, 204, 10, press / 40, press < 15 ? amb : teal); end();
    pane(256, 832, 256, 192, 'PRINT 0418', amb); txt('62%', 24, 90, 52, ink, FNT, 'left', 300); txt('hose barb, 3 h left', 26, 130, 16, dim); bar(26, 156, 204, 10, .62, amb); end(); pane(512, 832, 256, 192, 'GREENHOUSE'); const pg = st?.planters?.map(p => p.g) ?? PL.map(p => p.t); pg.forEach((g, i) => { bar(26 + i * 35, 60, 26, 70, 1, '#12302f'); cx.fillStyle = g > .9 ? '#d7e04a' : teal; cx.fillRect(26 + i * 35, 130 - 70 * g, 26, 70 * g); }); txt(st?.breaches?.[1] ?? U.uTearOpen.value ? 'losing pressure' : 'sealed, 21 C', 26, 156, 16, st?.breaches?.[1] ?? U.uTearOpen.value ? red : dim); end();
    pane(768, 832, 256, 192, 'LOG'); ['Rinse trays 1 to 6', 'Check glove seal', 'Oil the good door', 'Talk less to plants'].forEach((l, i) => txt(l, 26, 62 + i * 30, 16, i === 2 ? dim : ink)); end(); W.onScreens?.(cx, 1024); scrTex.needsUpdate = true;
  }
  drawScreens();

  /* ---------------------------------------------------------------- rooms: probes, indoor hand-over ----------------------- */
  const probes = {}; let probed = false, playerMats = null, curProbe = null;
  function captureProbes() {
    if (probed) return; probed = true; const pm = new THREE.PMREMGenerator(G.renderer), hide = [], bgk = G.scene.background, sm = G.renderer.shadowMap.autoUpdate; const day = U.uDay.value.clone();
    for (const o of G.scene.children) if (o !== root && !o.isLight && o.visible) { hide.push(o); o.visible = false; } const off = []; root.traverse(o => { if (!o.visible && !/^breach|^mast_guys/.test(o.name)) { off.push(o); o.visible = true; } }); G.scene.background = null; G.renderer.shadowMap.autoUpdate = false; const lp = U.uLamp.value.clone(); U.uLamp.value.set(1, 0, 0, 0); U.uDay.value.setScalar(.25); const kI = key.intensity; key.intensity = 0; const g0 = Float32Array.from(U.uGlow.value); setGlow(1, 0);
    const dc = new THREE.Color(), da = G.renderer.getClearAlpha(); G.renderer.getClearColor(dc); G.renderer.setClearColor(0x0a0806, 1);
    for (const [k, p] of [['hab', [0, 2.1, 0]], ['workshop', [-9, 2.0, 0]], ['greenhouse', [12.7, 2.0, 0]], ['airlock', [0, 2.0, 6]]]) try { probes[k] = pm.fromScene(G.scene, .02, .05, 40, { position: new V3(...p) }).texture; } catch (e) { console.warn('[world] probe', k, e); }
    G.renderer.setClearColor(dc, da); U.uGlow.value.set(g0); key.intensity = kI; U.uLamp.value.copy(lp); U.uDay.value.copy(day); for (const o of hide) o.visible = true; for (const o of off) o.visible = false; G.scene.background = bgk; G.renderer.shadowMap.autoUpdate = sm; pm.dispose();
  }
  function setProbe(room) { const t = probes[room] ?? null; if (t === curProbe) return; curProbe = t; for (const m of [...envInt, glass, screen]) { m.envMap = t && m !== glass || t && W.indoors ? t : null; } 
    const o = G.player?.object; if (!o) return; if (!playerMats) { playerMats = new Map(); o.traverse(q => { for (const m of [q.material].flat()) if (m?.isMeshStandardMaterial) playerMats.set(m, [m.envMap, m.envMapIntensity]); }); }
    for (const [m, [e]] of playerMats) m.envMap = W.indoors && t ? t : e; }
  let nightK = 0;
  function setGlow(l, night) { nightK = night; const g = U.uGlow.value, e = S.lights < .05 ? 0 : 1; g[0] = g[1] = 1.9 * l; g[2] = 1.9 * l; g[3] = (1.5 - 1.02 * nightK) * S.grow * l; g[4] = 1.4 * e; g[5] = 1.3 * (e || .6); g[6] = 2.2 * (S.lights < .05 ? .5 + .5 * Math.sin(G.time.elapsed * 3) : S.doorOuter > .1 ? 1 : .12); g[7] = .9 * e; g[8] = (3 + 9 * night) * l; g[9] = (1.2 + 5 * night) * l; g[10] = 2.2 * l; g[11] = T.mast ? 6 * (G.time.elapsed % 2 < .16 ? 1 : .04) : 0; }

  /* ---------------------------------------------------------------- doors -------------------------------------------------- */
  // one-touch airlock: walk up, it opens; step in, it cycles, then lets you through the other side
  let lock = 'hab', cyc = 0; const p3 = new V3();
  const sfx = (n, o) => { try { G.audio?.play?.(n, o); } catch { /* optional */ } }, fx = (k, p, o) => { try { G.fx?.burst?.(k, p, o); } catch { /* optional */ } };
  function autoDoors(dt) {
    if (manualDoor || !G.player?.pos) return; const p = G.player.pos, near = Math.abs(p.x) < 1.8, inA = Math.abs(p.x) < 1.35 && p.z > 4.72 && p.z < 7.30 && p.y > .3; const nO = near && p.z > 6.9 && p.z < 9.9, nI = near && p.z > 2.7 && p.z < 5.1;
    if (cyc > 0) { cyc -= dt; if (cyc <= 0) { lock = lock === 'out' ? 'hab' : 'out'; if (lock === 'hab') T.doorInner = 1; else T.doorOuter = 1; sfx('door', { pos: p3.set(0, 1.7, lock === 'hab' ? 4.4 : 7.6) }); } return; }
    if (inA) { // whichever side let us in decides which way to cycle
      const open = T.doorOuter ? 'out' : T.doorInner ? 'hab' : lock; const other = open === 'out' ? p.z < 6.95 : p.z > 5.05; if (other && !W.cycled) { W.cycled = true; lock = open; T.doorOuter = T.doorInner = 0; cyc = 2.6; sfx('airlock_clunk', { pos: p }); sfx('airlock_hiss', { pos: p, delay: .5 }); fx('vent', p3.set(1.1, 2.6, 5.2), { dir: new V3(-.6, -1, .2), scale: .6 }); fx('vent', p3.set(-1.1, 2.6, 6.6), { dir: new V3(.6, -1, -.2), scale: .6 }); G.events.emit('airlock', { to: open === 'out' ? 'in' : 'out' }); }
      return; }
    W.cycled = false; const wo = nO && !(S.doorInner > .05) ? 1 : 0, wi = nI && !(S.doorOuter > .05) ? 1 : 0; if (wo && !T.doorOuter) sfx('door', { pos: p3.set(0, 1.7, 7.6) }); if (wi && !T.doorInner) sfx('door', { pos: p3.set(0, 1.7, 4.4) }); T.doorOuter = wo; T.doorInner = wi;
  }

  /* ---------------------------------------------------------------- visibility -------------------------------------------- */
  // rooms, small parts and yard kit are switched by what the windows, the doors and the distance let the camera see
  const WINS = [...[60, 120, 180, 240, 300].map(a => ({ r: 'hab', p: new V3(Math.sin(a * DEG) * 4.95, 2.18, Math.cos(a * DEG) * 4.95), n: new V3(Math.sin(a * DEG), 0, Math.cos(a * DEG)), s: a === 180 ? .8 : .45 })),
    { r: 'airlock', p: new V3(0, 2.2, 7.6), n: new V3(0, 0, 1), s: .3 }, { r: 'workshop', p: new V3(-8.55, 2.25, 2.45), n: new V3(0, 0, 1), s: .6 }, { r: 'workshop', p: new V3(-12.25, 2.25, 0), n: new V3(-1, 0, 0), s: .75 }, { r: 'greenhouse', p: new V3(18.45, 2.35, 0), n: new V3(1, 0, 0), s: .45 }];
  const fr = new THREE.Frustum(), prM = new THREE.Matrix4(), sp = new THREE.Sphere(), dV = new V3(), sees = (x, y, z, r) => (sp.center.set(x, y, z), sp.radius = r, fr.intersectsSphere(sp));
  const show = (k, v) => { const g = groups[k]; if (g && g.visible !== v) g.visible = v; };
  const through = (x, x1) => { const t = (x - camP.x) / (x1 - camP.x); return t <= 0 || Math.abs(camP.z * (1 - t)) < 1.5; }; // line of sight down the hab axis
  const REACH = { low: 10, medium: 17 }[G.quality] ?? 22, RK_ = { low: 15, medium: 26 }[G.quality] ?? 34, YARD = ['dmg_skin', 'dmg_shards', 'ext_kit', 'ext_kit_s', 'pad', 'oven', 'mast', 'mast_base', 'mast_guys', 'anemo', 'cables', 'drifts'];
  let curCast = null;
  function cull(at, L, night) {
    prM.multiplyMatrices(G.camera.projectionMatrix, prM.copy(G.camera.matrixWorld).invert()); fr.setFromProjectionMatrix(prM);
    const v = { hab: false, workshop: false, greenhouse: false }; let detail = true, yard = true; const dSt = Math.hypot(camP.x - clamp(camP.x, -12, 18), camP.z), open = S.doorOuter > .02;
    if (at) {
      const h = at === 'airlock' ? 'hab' : at; v[h] = true; const w = sees(-5.3, 1.8, 0, 1.4), e = sees(5.4, 1.8, 0, 1.4);
      if (h === 'hab') { const shut = at === 'airlock' && S.doorInner < .02; v.workshop = w && !shut; v.greenhouse = e && !shut; } else if (h === 'workshop') { v.hab = camP.x > -6 || w; v.greenhouse = v.hab && e && through(-5.3, 6.4); } else { v.hab = camP.x < 6.4 || e; v.workshop = v.hab && w && through(5.4, -6); }
      yard = false; for (const q of WINS) if ((q.r === at || v[q.r]) && sees(q.p.x, q.p.y, q.p.z, q.s)) { yard = true; break; } if (open && sees(0, 1.8, 7.7, 1.3)) yard = true;
    } else {
      let near = 1e9; for (const q of WINS) { dV.subVectors(camP, q.p); const d = dV.length(); if (d < q.s * RK_ && dV.dot(q.n) > .02 * d && sees(q.p.x, q.p.y, q.p.z, q.s)) { v[q.r === 'airlock' ? 'hab' : q.r] = true; near = Math.min(near, d); } }
      if (open && camP.z > 7 && sees(0, 1.8, 7.7, 1.3)) { v.hab = true; near = Math.min(near, camP.distanceTo(dV.set(0, 1.8, 7.7)) * .6); if (S.doorInner > .02) v.workshop = v.greenhouse = true; }
      const gd = Math.hypot(camP.x - clamp(camP.x, 6.4, 18.4), camP.z); if (gd < REACH && sees(12.4, 1.8, 0, 6.6)) { v.greenhouse = true; near = Math.min(near, gd); } detail = near < 9;
    }
    for (const [r, g] of [['hab', 'int_hab'], ['workshop', 'int_ws'], ['greenhouse', 'int_gh']]) { show(g, v[r]); show(g + '_s', v[r] && detail); }
    for (const n of ['L', 'R']) show('door_inner_' + n, v.hab); for (const k in crop) crop[k].visible = v.greenhouse;
    for (const k of ['breach_0', 'breach_2']) for (const o of ['open', 'patched']) if (groups[`${k}_${o}`]) groups[`${k}_${o}`].visible = (W.state[k] !== 'patched') === (o === 'open') && v[k === 'breach_0' ? 'hab' : 'workshop'];
    // the skin is translucent: past the reach of the interior it closes up instead of showing an empty tube
    M.membrane.opacity = v.greenhouse && !at ? .86 : .985;
    for (const k of YARD) show(k, yard && (k !== 'mast_guys' || S.mast > .98)); show('ext_kit_s', yard && dSt < 34); show('cables', yard && dSt < 90); show('ext_main', yard || !at); show('ext_main_s', yard && dSt < 30); show('ext_gh', (yard || !at) && at !== 'greenhouse'); show('ext_gh_s', yard && dSt < 30);
    for (const b of bagSets) { const lo = !b.lo ? false : camP.distanceTo(b.c.center) - b.c.radius > 14 || !yard; for (const m of b.hi) m.visible = !lo; if (b.lo) b.lo.material = lo && yard ? b.mat : M.proxy; }
    const pl = panelLo.length && (!yard || Math.hypot(camP.x - clamp(camP.x, -13, 13), camP.z - clamp(camP.z, -37, -27)) > 20); for (const m of inst.panel) m.visible = yard && (!pl || m.name === 'panels_solar'); for (const m of panelLo) m.material = pl && yard ? M.solidP : M.proxy;
    uCard.value.set(!at && !v.hab ? 1 : 0, !at && !v.workshop ? 1 : 0, 0); cardC.value.setRGB(1, .74, .45).multiplyScalar((.035 + .30 * night) * L + .004); show('cards', !at);
    // relief on the hull casts only when you are close enough to read it; furniture casts sun shadows only in the room you are in
    const cast = at ? ROOMG[at] : dSt < 13 ? 'ext_main' : ''; if (cast !== curCast) { curCast = cast; for (const k of ['ext_main', 'int_hab', 'int_ws', 'int_gh']) for (const m of groups[k]?.children ?? []) if (m.userData.mat === 'solid') { m.userData.shadowCascades = k === cast ? 1 : 0; } }
  }

  /* ---------------------------------------------------------------- update ------------------------------------------------ */
  let scrT = 0, frames = 0; const keyPos = new V3(0, 3.4, 0), keyTgt = new V3(), col = new THREE.Color(), camP = new V3();
  const RK = { hab: [[0, 3.42, 0], [1, .94, .84], 1], airlock: [[0, 2.95, 5.9], [.94, .97, 1], .55], workshop: [[-9, 3.1, 0], [.97, .97, 1], .85], greenhouse: [[12, 3.1, 0], [1, .70, .95], .7] };
  W.update = dt => {
    frames++; const env = G.env ?? {}, night = env.night ?? 0, el = G.sun?.elevation ?? .6;
    for (const k of ['lights', 'grow']) S[k] = damp(S[k], T[k], 5, dt); S.oven = damp(S.oven, T.oven, 1.5, dt);
    for (const k of ['doorOuter', 'doorInner']) { const v = T[k] - S[k]; S[k] = clamp(S[k] + clamp(v, -dt / .95, dt / .95)); const e = S[k] * S[k] * (3 - 2 * S[k]) * .635, n = k === 'doorOuter' ? 'door_outer' : 'door_inner'; for (const [s, q] of [[-1, 'L'], [1, 'R']]) { const g = groups[`${n}_${q}`]; if (g) g.position.x = s * (.3325 + e); } (k === 'doorOuter' ? doorC.outer : doorC.inner).off = S[k] > .55; }
    // mast: heavy, slow at first
    if (S.mast !== T.mast) S.mast = clamp(S.mast + Math.sign(T.mast - S.mast) * dt / 5); if (groups.mast) { const e = S.mast * S.mast * (3 - 2 * S.mast), fell = 1 - e; groups.mast.rotation.set(-1.535 * fell * Math.cos(.7), 0, 1.535 * fell * Math.sin(.7)); groups.mast.position.y = gy(ORIGIN.mast[0], ORIGIN.mast[2]) + .14 + .16 * fell; }
    if (W.rotor) W.rotor.rotation.y += dt * (env.wind?.length?.() ?? 4) * 1.3;
    let mv = false; for (const p of PANELS) if (p.k !== p.kt || Math.abs(p.d - p.dt) > .002) { p.k = clamp(p.k + Math.sign(p.kt - p.k) * Math.min(dt / 1.6, Math.abs(p.kt - p.k))); p.d = damp(p.d, p.dt, 2.2, dt); mv = true; } if (mv) layPanels();
    for (const p of PL) if (Math.abs(p.g - p.t) > .003) { p.g = damp(p.g, p.t, 1.2, dt); cropDirty = true; } if (cropDirty && (frames % 3 === 0 || snap)) { layCrops(); cropDirty = false; }
    autoDoors(dt);

    // where is the player, where is the camera
    camP.setFromMatrixPosition(G.camera.matrixWorld); const pp = G.player?.pos, room = roomAt(pp ?? camP), camRoom = roomAt(camP) && camP.y > .5 && camP.y < 3.7 ? roomAt(camP) : null, inside = !!room;
    if (inside !== W.indoors) { W.indoors = inside; curProbe = undefined; if (G.player?.setIndoors) G.player.setIndoors(inside); else G.events.emit('indoors', inside); } W.room = room;
    if (frames === 2) captureProbes(); if (probed) setProbe(room ?? camRoom ?? 'hab');

    // light levels. Lamps idle low at .55 and flicker down to red emergency strips in a blackout
    const L = S.lights < .02 ? 0 : S.lights * (S.lights < .3 && frames % 7 < 2 ? .6 : 1), sky = env.skyColor, sunE = env.sunColor;
    U.uLamp.value.set(L * 1.0, S.lights < .05 ? .16 : 0, .9, 0);
    if (sky) { const s = Math.max(0, Math.sin(clamp(el, 0, 1.57))); U.uDay.value.setRGB(sky.r * 2.2 + (sunE?.r ?? 0) * s * .30, sky.g * 2.2 + (sunE?.g ?? 0) * s * .30, sky.b * 2.3 + (sunE?.b ?? 0) * s * .30); }
    setGlow(L, night); screen.emissiveIntensity = .55; const pk = pool.material.uniforms.k.value; pk.set(night * L * .62, night * .5 * L * S.grow, night * L); pool.visible = night > .02 && L > .02;
    if (playerMats && inside) { const amb = room === 'greenhouse' ? env.greenhouseAmbient ?? .5 : env.indoorAmbient ?? .16; for (const [m, [, i]] of playerMats) m.envMapIntensity = i * (.15 + .85 * L) / amb; } else if (playerMats) for (const [m, [, i]] of playerMats) m.envMapIntensity = i;
    for (const m of envInt) m.envMapIntensity = 1;
    // key light
    const rk = RK[room ?? (G.player ? '' : camRoom)]; if (rk) { keyPos.set(...rk[0]); if (room === 'greenhouse') keyPos.x = clamp((pp ?? camP).x, 7.5, 17.5); if (room === 'workshop') keyPos.x = clamp((pp ?? camP).x, -10.8, -7.2); keyTgt.copy(keyPos).setY(0); col.setRGB(...rk[1]); if (key.position.distanceToSquared(keyPos) > 9) key.position.copy(keyPos); key.position.lerp(keyPos, 1 - Math.exp(-4 * dt)); key.target.position.copy(key.position).setY(0); key.color.copy(col); key.intensity = 5.2 * rk[2] * L; key.angle = 1.2; key.distance = 9; }
    else { key.position.set(0, 3.02, 8.05); key.target.position.set(0, 0, 9.9); key.color.setRGB(1, .93, .82); key.intensity = 26 * night * L; key.angle = .98; key.distance = 14; }
    key.shadow.needsUpdate = frames < 3 || key.intensity > .05 && (G.shot || frames % 2 === 0); key.target.updateMatrixWorld();
    cull(camRoom ?? (inside ? room : null), L, night);
    scrT -= dt; if (scrT <= 0 && (room || camRoom || G.shot)) { scrT = .5; if (G.survival?.st) { hist.shift(); hist.push(clamp((G.survival.st.solarNow ?? 0) / 8)); } drawScreens(); }
    if (frames > 4) snap = false;
  };
  W.surface = (x, z) => roomAt({ x, y: 1, z }) ? 'metal' : null; W.roomAt = roomAt; W.groups = groups; W.materials = M; W.lights = { key };
  G.world = W; globalThis.__world = W;
  return W;
}
