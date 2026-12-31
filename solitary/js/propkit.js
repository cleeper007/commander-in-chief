// Prop kit: loads the rover, lander and hand-prop GLBs and dresses them with one shared layered material.
// Every GLB part carries a named flat material ("bone", "teal", "alu"...). At load the parts of each pivot are merged into one
// geometry that stores a palette index per vertex; the shader adds tiling surface detail, baked occlusion (R), cavity (G)
// and sky-facing dust (B) from the GLB's occlusion texture; paint wear follows the bevel flag in uv0.x. Palette: assets/tex/kit_palette.json.
import * as THREE from 'three';

export const kitUniforms = { kDust: { value: 0.55 }, kDustCol: { value: new THREE.Color('#a87850') } };
let shared = null;

async function ready(G) {
  return shared ??= (async () => {
    const [det, dec, pal] = await Promise.all([G.assets.tex('tex/kit_detail.webp', { flipY: false, mips: false }), G.assets.tex('tex/kit_decals.webp', { srgb: true, flipY: false }), G.assets.json('tex/kit_palette.json')]);
    // detail strip -> texture array
    const im = det.image, s = im.width, n = im.height / s, cv = document.createElement('canvas'); cv.width = s; cv.height = im.height;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0);
    const arr = new THREE.DataArrayTexture(new Uint8Array(cx.getImageData(0, 0, s, im.height).data.buffer), s, s, n);
    arr.format = THREE.RGBAFormat; arr.wrapS = arr.wrapT = THREE.RepeatWrapping; arr.minFilter = THREE.LinearMipmapLinearFilter; arr.magFilter = THREE.LinearFilter; arr.generateMipmaps = true; arr.anisotropy = Math.min(4, G.renderer.capabilities.getMaxAnisotropy()); arr.needsUpdate = true;
    const names = Object.keys(pal).filter(k => k !== '_'), w = names.length, d = new Float32Array(w * 4 * 4), idx = {}, c = new THREE.Color();
    names.forEach((k, i) => {
      const [col, rough, metal, layer, scale, nrm, wear, dust, vari, under] = pal[k]; idx[k] = i;
      c.set(col); d.set([c.r, c.g, c.b, rough], i * 4); d.set([metal, layer, 1 / scale, nrm], (w + i) * 4); d.set([wear, dust, vari, 0], (2 * w + i) * 4); c.set(under); d.set([c.r, c.g, c.b, 0], (3 * w + i) * 4);
    });
    const palTex = new THREE.DataTexture(d, w, 4, THREE.RGBAFormat, THREE.FloatType); palTex.needsUpdate = true;
    dec.wrapS = dec.wrapT = THREE.ClampToEdgeWrapping;
    return { arr, palTex, idx, dec, pal };
  })();
}

const VERT_PARS = `attribute vec4 kit; varying vec3 vKP; varying vec3 vKN; varying vec4 vKit;`;
const FRAG_PARS = `
varying vec3 vKP; varying vec3 vKN; varying vec4 vKit; uniform mat3 normalMatrix;
uniform highp sampler2DArray kDet; uniform highp sampler2D kPal; uniform float kDust; uniform vec3 kDustCol; uniform float kOwnDust, kZoom, kFar;
vec3 kObjN; float kDustA; float kMask;
vec3 kDetail(vec3 p, vec3 n, float layer, out vec3 bump){ // biplanar: the two dominant axes of the object normal
  vec3 a = abs(n); vec3 dx = dFdx(p), dy = dFdy(p); bump = vec3(0.); float w0 = 0.; vec3 acc = vec3(0.);
  vec3 w = pow(a, vec3(6.)); float mn = min(w.x, min(w.y, w.z)); w = w - mn; w /= (w.x + w.y + w.z + 1e-5);
  if (w.x > 0.02) { vec3 t = textureGrad(kDet, vec3(p.zy, layer), dx.zy, dy.zy).xyz; vec2 b = t.xy * 2. - 1.; acc += t * w.x; bump += vec3(0., b.y, b.x) * w.x; }
  if (w.y > 0.02) { vec3 t = textureGrad(kDet, vec3(p.xz, layer), dx.xz, dy.xz).xyz; vec2 b = t.xy * 2. - 1.; acc += t * w.y; bump += vec3(b.x, 0., b.y) * w.y; }
  if (w.z > 0.02) { vec3 t = textureGrad(kDet, vec3(p.xy, layer), dx.xy, dy.xy).xyz; vec2 b = t.xy * 2. - 1.; acc += t * w.z; bump += vec3(b.x, b.y, 0.) * w.z; }
  return acc;
}`;
const FRAG_SURF = `
  int kI = int(vKit.x + .5);
  vec4 k0 = texelFetch(kPal, ivec2(kI, 0), 0), k1 = texelFetch(kPal, ivec2(kI, 1), 0), k2 = texelFetch(kPal, ivec2(kI, 2), 0), k3 = texelFetch(kPal, ivec2(kI, 3), 0);
  kObjN = normalize(vKN); vec3 kB; vec3 kD = kDetail(vKP * k1.z * kZoom, kObjN, k1.y, kB);
  #ifdef USE_AOMAP
    vec3 kBake = mix(texture2D(aoMap, vAoMapUv).rgb, vec3(.72, .9, .7), kFar);
  #else
    vec3 kBake = vec3(1.);
  #endif
  vec3 kB2; float kGr = kDetail(vKP * 0.9 * kZoom + 3.7, kObjN, 2., kB2).z; // broad grime noise
  vec3 kCol = k0.rgb * (1. + (kD.z - .5) * 2.2 * k2.z) * (1. + (kGr - .5) * .5);
  float kRough = k0.a + (.5 - kD.z) * .35 + (kGr - .5) * .25, kMetal = k1.x;
  // paint rubbed through on edges, broken up by the scratch mask
  kCol *= .90 + .20 * vKit.w; // every part came off a slightly different batch
  float kW = smoothstep(.42, .60, vKit.z * (.62 + (kGr - .5) * 2.4) + (.5 - kD.z) * .8) * smoothstep(.02, .3, vKit.z) * k2.x;
  kW = max(kW, smoothstep(.27, .15, kD.z) * smoothstep(.50, .66, kGr) * step(.5, k2.x) * .6);
  kCol = mix(kCol, k3.rgb * (.85 + kD.z * .3), kW); kMetal = mix(kMetal, .92, kW * step(.01, k2.x)); kRough = mix(kRough, .36, kW * .8);
  vec3 kWN = inverseTransformDirection(normalize(normalMatrix * kObjN), viewMatrix);
  #ifdef DOUBLE_SIDED
    if (!gl_FrontFacing) kWN = -kWN;
  #endif
  float kAmt = kDust * kOwnDust * k2.y;
  float kUp = smoothstep(.15, .92, kWN.y) * kBake.b;
  float kCrev = (1. - min(kBake.r, kBake.g)) * (.35 + .65 * smoothstep(-.5, .6, kWN.y));
  float kSrc = kUp * 1.05 + kCrev * .55 + vKit.y * (.55 + .35 * kGr) + (kGr - .5) * .9 + (.5 - kD.z) * .30 - vKit.z * .35;
  kDustA = smoothstep(1.02 - kAmt * 1.02, 1.42 - kAmt * .72, kSrc + .12) * min(1., .55 + kAmt * .6);
  float kFilm = min(.42, kAmt * .26 * (.5 + kGr)); // thin film everywhere
  float kDA = max(kDustA, kFilm);
  kCol = mix(kCol, kDustCol * (.86 + (kD.z - .5) * .16 + (kGr - .5) * .5), kDA); kMetal *= 1. - min(1., kDA * 1.25); kRough = mix(kRough, .96, min(1., kDA * 1.3));
  diffuseColor.rgb = kCol * mix(1., kBake.r * kBake.g, .35); kMask = 1. - kDustA * .8;
  kObjN = normalize(kObjN + (kB - kObjN * dot(kB, kObjN)) * k1.w * kMask);
`;

function kitMaterial(sh, ao, { ownDust = 1, zoom = 1, side = THREE.FrontSide } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, side });
  if (ao) { m.aoMap = ao; m.aoMapIntensity = 1; }
  m.userData.own = { value: ownDust }; m.userData.far = { value: 0 };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { kDet: { value: sh.arr }, kPal: { value: sh.palTex }, kDust: kitUniforms.kDust, kDustCol: kitUniforms.kDustCol, kOwnDust: m.userData.own, kFar: m.userData.far, kZoom: { value: zoom } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvKP = position; vKN = normal; vKit = kit;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <map_fragment>', FRAG_SURF).replace('#include <aomap_fragment>', THREE.ShaderChunk.aomap_fragment.replace(/texture2D\(\s*aoMap,\s*vAoMapUv\s*\)/, 'kBake'))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(kRough, .06, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(kMetal, 0., 1.);')
      .replace('#include <normal_fragment_maps>', `normal = normalize(normalMatrix * kObjN);\n#ifdef DOUBLE_SIDED\n normal *= faceDirection;\n#endif`);
  };
  m.customProgramCacheKey = () => 'kit4' + (ao ? 'a' : '') + side;
  m.name = 'kit'; return m;
}
function decalMaterial(sh, { opaque = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ map: sh.dec, roughness: 0.55, transparent: !opaque, depthWrite: opaque, polygonOffset: !opaque, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = s => { // decals wear and collect the same dust
    Object.assign(s.uniforms, { kDet: { value: sh.arr }, kDust: kitUniforms.kDust, kDustCol: kitUniforms.kDustCol });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vKP; varying vec3 vKN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKP = position; vKN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vKP; varying vec3 vKN; uniform highp sampler2DArray kDet; uniform float kDust; uniform vec3 kDustCol;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 kA = abs(vKN); vec2 kU = kA.x > kA.y && kA.x > kA.z ? vKP.zy : kA.y > kA.z ? vKP.xz : vKP.xy;
        float kM = texture(kDet, vec3(kU * 2.6, 0.)).z, kG2 = texture(kDet, vec3(kU * .9, 2.)).z; ${opaque ? '' : 'diffuseColor.a *= smoothstep(.10, .30, kM + (kG2 - .5) * .8 + .1);'}
        float kUpD = smoothstep(.2, .95, inverseTransformDirection(normalize(vNormal), viewMatrix).y);
        float kDd = clamp(kDust * (.3 + ${opaque ? '.75' : '.8'} * kUpD) * (.55 + 1.2 * (kG2 - .25)), 0., .92); diffuseColor.rgb = mix(diffuseColor.rgb, kDustCol * .9, kDd); float kDr = kDd;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(${opaque ? '.22' : 'roughness'}, .95, min(1., kDr * 1.3));`);
  };
  m.customProgramCacheKey = () => 'kitdecal' + opaque; m.name = opaque ? 'solar' : 'decal'; return m;
}
function weaveMaterial(sh) { // woven spring mesh: procedural alpha-cut weave driven by uv0
  const m = new THREE.MeshStandardMaterial({ color: 0x8a8580, roughness: 0.5, metalness: 0.75, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: false });
  m.defines = { USE_UV: '' };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { kDust: kitUniforms.kDust, kDustCol: kitUniforms.kDustCol });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float kDust; uniform vec3 kDustCol;')
      .replace('#include <map_fragment>', `vec2 kU = vUv; vec2 kF = fwidth(kU); float kFw = max(kF.x, kF.y);
        vec2 kC = vec2(kU.x + kU.y, kU.x - kU.y); vec2 kS = abs(fract(kC) - .5); vec2 kId = mod(floor(kC), 2.); // two crossing wire families
        float kWr = .5 - max(kS.x, kS.y); float kR = .17; float kH = min(.5 - kS.x, .5 - kS.y);
        float kAl = 1. - smoothstep(kR - kFw * .7, kR + kFw * .7, kH); kAl = mix(kAl, .62, smoothstep(.25, .9, kFw)); 
        float kOver = (kId.x == kId.y) ? step(kS.y, kS.x) : step(kS.x, kS.y); float kShade = sqrt(max(0., 1. - pow(kH / kR, 2.)));
        diffuseColor.a = kFw > .45 ? 1. : kAl; diffuseColor.rgb *= mix(.45 + .75 * kShade, .8, smoothstep(.2, .6, kFw)) * mix(.72, 1., kOver); diffuseColor.rgb = mix(diffuseColor.rgb, kDustCol * .8, min(.8, kDust * .9));`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * (1. - min(.85, kDust));').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .95, min(.9, kDust));');
  };
  m.customProgramCacheKey = () => 'kitweave'; m.name = 'mesh'; return m;
}

const EMISSIVE = { lamp: [0xfff3df, 0.12], brakelamp: [0xff3a1c, 0.3], screen: [0xffffff, 0.2], beacon_light: [0xd7e04a, 0.4], engine_glow: [0xffb27a, 0], led: [0xd7e04a, 0.5], window: [0xffd9a0, 0.25] };
function special(name, sh, cache) {
  const base = name.replace(/\.\d+$/, ''), key = base;
  if (cache[key]) return cache[key];
  let m = null;
  if (base === 'decal') m = decalMaterial(sh); else if (base === 'solar') m = decalMaterial(sh, { opaque: true }); else if (base === 'mesh') m = weaveMaterial(sh);
  else if (base === 'glass') m = new THREE.MeshPhysicalMaterial({ color: 0x1a1e20, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.38, envMapIntensity: 1.6, name: 'glass' });
  else if (base === 'mirror') m = new THREE.MeshStandardMaterial({ color: 0xc4c6c8, roughness: 0.08, metalness: 1, name: 'mirror' });
  else if (base === 'lens') m = new THREE.MeshPhysicalMaterial({ color: 0x07090c, roughness: 0.05, clearcoat: 1, iridescence: 0.6, name: 'lens' });
  else if (EMISSIVE[base]) { const [c, k] = EMISSIVE[base]; m = new THREE.MeshStandardMaterial({ name: base, color: base === 'screen' ? 0x080c0d : base === 'lamp' ? 0xb8b4aa : c, roughness: 0.25, emissive: base === 'screen' ? 0xffffff : c, emissiveIntensity: k }); if (base === 'screen') m.emissiveMap = sh.dec; if (base === 'engine_glow') m.color.set(0x15110f); }
  if (m) cache[key] = m; return m;
}
const OWN = /^(lamp|brakelamp|screen|beacon_light|engine_glow|led|window)/; // emissive parts get their own material instance per GLB

// Level of detail lives in the index buffer: [full | lod1 | lod2 | shadow] over one shared vertex buffer. The range is chosen per draw,
// so a clone far away or a shadow pass costs a fraction of the close-up without extra objects.
const wp = new THREE.Vector3(), cp = new THREE.Vector3();
export const kitLod = { bias: 1 };
function lodHooks(mesh, at) {
  const g = mesh.geometry, L = g.userData.lods; if (!L) return;
  const use = i => { const l = L[i]; g.setDrawRange(l[0], l[1]); };
  mesh.onBeforeRender = (r, sc, cam) => {
    const c = g.boundingSphere.center; wp.copy(c).applyMatrix4(mesh.matrixWorld); cp.setFromMatrixPosition(cam.matrixWorld);
    const d = Math.max(0, wp.distanceTo(cp) - g.boundingSphere.radius) * 1.8 / cam.projectionMatrix.elements[5] * kitLod.bias, i = d < at[0] ? 0 : d < at[1] ? 1 : 2; use(i);
    const f = mesh.material.userData.far; if (f) { f.value = i > 1 ? 1 : 0; mesh.material.uniformsNeedUpdate = true; } // lod2 ignores the bake: its uv seams are gone
  };
  mesh.onBeforeShadow = (r, o, cam, sc) => use(!sc || (sc.right - sc.left) > 45 ? 2 : 3);
}
const MINOR = /:(decal|glass|lens|mirror|screen|led|brakelamp|window)$/; // invisible from afar: dropped entirely
const minors = [];
/** Things that never move: freeze their matrices and drop them entirely beyond `far` metres. */
export function freeze(o, far = 400) { o.updateMatrixWorld(true); o.traverse(m => { m.matrixAutoUpdate = false; }); minors.push({ m: o, dist: far, hard: true }); return o; }
function registerMinors(o, dist) { o.traverse(m => { if (m.isMesh && MINOR.test(m.name)) minors.push({ m, dist }); }); }
let tickN = 0;
function tickMinors(G) { // cheap round robin, a sixth of the list per frame
const k = tickN++ % 6; for (let i = k; i < minors.length; i += 6) { const { m, dist, hard } = minors[i]; if (m.parent) m.visible = cp.setFromMatrixPosition(m.isSkinnedMesh ? m.parent.matrixWorld : m.matrixWorld).distanceTo(G.camera.position) * (hard ? 1 : kitLod.bias) < dist; }
}

/** Load a kit GLB. Returns {scene, nodes, setDust(0..1), materials}. `rig: true` folds every moving node into one skinned mesh per material. */
export async function loadKit(G, path, { ownDust = 1, dynamic = false, zoom = 1, rig = false, lodAt = [14, 45], minor = 60 } = {}) {
  const [sh, gltf] = await Promise.all([ready(G), G.assets.gltf(path)]);
  const scene = gltf.scene; scene.updateMatrixWorld(true);
  let ao = null; scene.traverse(o => { if (o.isMesh && o.material.aoMap && !ao) ao = o.material.aoMap; });
  if (ao) { ao.anisotropy = 4; ao.channel = 1; }
  const kit = kitMaterial(sh, ao, { ownDust, zoom }), kit2 = kitMaterial(sh, ao, { ownDust, zoom, side: THREE.DoubleSide }), cache = {}, groups = new Map(), rootInv = scene.matrixWorld.clone().invert();
  const own = o => { let p = o.parent; while (p && p !== scene && (!p.name || p.isMesh || /_mesh(_\d+)?$/.test(p.name))) p = p.parent; return p; };
  const dead = [], lodOf = new Map(), bones = [], boneId = new Map();
  scene.traverse(o => {
    if (!o.isMesh) return; dead.push(o);
    const l = o.geometry.userData.lod; if (l) { const k = o.geometry.attributes.position; if (!lodOf.has(k)) lodOf.set(k, []); lodOf.get(k)[l] = o.geometry.index; return; }
    const ow = own(o), mat = o.material.name.replace(/\.\d+$/, ''), two = mat.endsWith('_2s'), nm = two ? mat.slice(0, -3) : mat, key = nm in sh.idx ? (two ? 'kit2' : 'kit') : nm, at = rig ? scene : ow;
    let g = groups.get(at); if (!g) groups.set(at, g = {}); if (rig && !boneId.has(ow)) { boneId.set(ow, bones.length); bones.push(ow); }
    (g[key] ??= []).push({ o, nm, low: /^(wheel|knuckle|arm|rod|damper)/.test(ow.name) ? 1 : 0, bone: rig ? boneId.get(ow) : -1 });
  });
  const geoCache = new Map(), skel = rig ? new THREE.Skeleton(bones, bones.map(b => b.matrixWorld.clone().invert())) : null, rigged = [];
  for (const [ow, byMat] of groups) for (const key in byMat) {
    const parts = byMat[key], inv = ow.matrixWorld.clone().invert(), isKit = key === 'kit' || key === 'kit2';
    const ms = parts.map(({ o }) => inv.clone().multiply(o.matrixWorld));
    const sig = parts.map((p, i) => p.o.geometry.uuid + p.low + ms[i].elements.map(e => e.toFixed(4)).join()).join('|') + key;
    let geo = geoCache.get(sig); if (!geo) geoCache.set(sig, geo = mergeParts(parts, ms, isKit ? sh.idx : null, rootInv, lodOf));
    const mat = isKit ? (key === 'kit' ? kit : kit2) : special(key, sh, cache) || parts[0].o.material;
    const mesh = rig ? new THREE.SkinnedMesh(geo, mat) : new THREE.Mesh(geo, mat); mesh.name = ow.name + ':' + key; mesh.castShadow = !/decal|glass|screen|lamp|led|glow|window|lens|mirror/.test(key); mesh.receiveShadow = !/lamp|led|glow/.test(key); if (key === 'decal') mesh.renderOrder = 1; if (key === 'glass') mesh.renderOrder = 2;
    if (rig) { mesh.boundingSphere = geo.boundingSphere.clone(); mesh.boundingSphere.radius *= 1.25; mesh.boundingBox = geo.boundingBox.clone(); rigged.push(mesh); }
    lodHooks(mesh, lodAt); ow.add(mesh);
  }
  for (const m of rigged) { m.updateMatrixWorld(true); m.bind(skel, m.matrixWorld); }
  if (dynamic) for (const m of [kit, kit2, ...Object.values(cache)]) m.defines = { ...m.defines, TAA_DYNAMIC: 1 }; // moves with the player: tell TAA not to smear it
  for (const o of dead) o.removeFromParent();
  for (let i = 0; i < 3; i++) { const e = []; scene.traverse(o => { if (/_mesh(_\d+)?$/.test(o.name) && !o.children.length) e.push(o); }); e.forEach(o => o.removeFromParent()); }
  const nodes = {}; scene.traverse(o => { if (o.name && !o.isMesh) nodes[o.name] = o; });
  registerMinors(scene, minor);
  return { scene, nodes, minor, materials: { kit, kit2, ...cache }, setDust(d) { kit.userData.own.value = kit2.userData.own.value = d; } };
}

function mergeParts(parts, mats, idx, rootInv, lodOf) {
  let nv = 0, ni = 0; const src = parts.map(({ o }) => { const g = o.geometry, l = lodOf.get(g.attributes.position); nv += g.attributes.position.count; const L = [g.index, l?.[1] ?? g.index, l?.[2] ?? null, l?.[3] ?? l?.[2] ?? null]; for (const x of L) if (x) ni += x.count; return L; });
  const rig = parts[0].bone >= 0, P = new Float32Array(nv * 3), Nn = new Int16Array(nv * 4), U0 = new Float32Array(nv * 2), U1 = new Float32Array(nv * 2), K = idx ? new Float32Array(nv * 4) : null, I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), SI = rig ? new Uint8Array(nv * 4) : null, SW = rig ? new Uint8Array(nv * 4) : null;
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), rm = new THREE.Matrix4(), base = [], flips = []; let a = 0, b = 0;
  parts.forEach(({ o, nm: name, low, bone }, k) => {
    const g = o.geometry, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, u1 = g.attributes.uv1, m = mats[k]; nm.getNormalMatrix(m); flips.push(m.determinant() < 0); base.push(a); rm.multiplyMatrices(rootInv, o.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      const j = a + i; v.fromBufferAttribute(p, i); const y = rm.elements[1] * v.x + rm.elements[5] * v.y + rm.elements[9] * v.z + rm.elements[13];
      v.applyMatrix4(m).toArray(P, j * 3); v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); Nn[j * 4] = v.x * 32767; Nn[j * 4 + 1] = v.y * 32767; Nn[j * 4 + 2] = v.z * 32767;
      if (u) { U0[j * 2] = u.getX(i); U0[j * 2 + 1] = u.getY(i); } if (u1) { U1[j * 2] = u1.getX(i); U1[j * 2 + 1] = u1.getY(i); }
      if (K) { K[j * 4] = idx[name]; K[j * 4 + 1] = low ? 0.55 : 0.5 * Math.max(0, Math.min(1, (0.95 - y) / 0.7)); K[j * 4 + 2] = u ? u.getX(i) : 0; K[j * 4 + 3] = u ? u.getY(i) : 0.5; }
      if (rig) { SI[j * 4] = bone; SW[j * 4] = 255; }
    }
    a += p.count;
  });
  const lods = [];
  for (let l = 0; l < 4; l++) { const s = b; src.forEach((L, k) => { const x = L[l]; if (!x) return; const o = base[k], f = flips[k]; for (let i = 0; i < x.count; i += 3) { I[b++] = o + x.getX(i); I[b++] = o + x.getX(i + (f ? 2 : 1)); I[b++] = o + x.getX(i + (f ? 1 : 2)); } }); lods.push([s, b - s]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(U0, 2)); g.setAttribute('uv1', new THREE.BufferAttribute(U1, 2)); if (K) g.setAttribute('kit', new THREE.BufferAttribute(K, 4));
  if (rig) { g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4, true)); }
  g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); g.userData.lods = lods; g.setDrawRange(...lods[0]); return g;
}

// cloth lies on whatever ground is really there: bend a private copy of the canopy onto the terrain
function drape(G, node) {
  if (!node || !G.terrain) return; const m = new THREE.Matrix4(), a = new THREE.Vector3();
  node.traverse(o => {
    if (!o.isMesh) return; const g = o.geometry = o.geometry.clone(), p = g.attributes.position; o.updateWorldMatrix(true, false); m.copy(o.matrixWorld).invert(); const lods = g.userData.lods;
    for (let i = 0; i < p.count; i++) { const up = p.getY(i); if (up > 1.2) continue; a.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); const k = 1 - THREE.MathUtils.smoothstep(up, .5, 1.2); a.y += (G.terrain.height(a.x, a.z) + up - a.y) * k; a.applyMatrix4(m); p.setXYZ(i, a.x, a.y, a.z); }
    g.userData.lods = lods; g.computeBoundingSphere(); g.computeBoundingBox(); lodHooks(o, [22, 80]);
  });
}

/** Builds G.props (spawn, wayfarer...) and puts pods + the old rover on the map. */
export async function placeProps(G) {
  const props = G.props = G.props || {}; props.uniforms = kitUniforms; props.placed = {};
  const opt = async (path, o) => { try { return await loadKit(G, path, o); } catch (e) { console.warn('[props] missing', path, e.message); return null; } };
  const [kit, way] = await Promise.all([opt('models/props_kit.glb'), opt('models/wayfarer.glb', { ownDust: 0.35, zoom: 0.4, rig: true, lodAt: [60, 220], minor: 220 })]);
  props.kit = kit; props.wayfarer = way?.scene ?? null; props.wayfarerNodes = way?.nodes ?? {};
  props.names = kit ? kit.scene.children.flatMap(c => c.name ? [c.name] : []) : [];
  props.spawn = name => { const n = kit?.nodes[name]; if (!n) return null; const c = n.clone(true); c.position.set(0, 0, 0); c.nodes = {}; c.traverse(o => { if (o.name && !o.isMesh) c.nodes[o.name] = o; if (o.isMesh) lodHooks(o, name === 'cargo_pod' ? [22, 80] : [9, 30]); }); registerMinors(c, name === 'cargo_pod' ? 70 : 30); return c; };
  props.tick = () => tickMinors(G); kitLod.bias = { low: 1.8, medium: 1.3 }[G.quality] ?? 1;
  let sites = null; try { sites = await G.assets.json('data/sites.json'); } catch { /* terrain not baked yet */ }
  const h = (x, z) => G.terrain ? G.terrain.height(x, z) : 0, up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), q = new THREE.Quaternion();
  const put = (o, s, sink = 0, tilt = 0.7) => { o.position.set(s.x, h(s.x, s.z) - sink, s.z); if (G.terrain) { n.copy(G.terrain.normal(s.x, s.z, n) || n).lerp(up, 1 - tilt).normalize(); q.setFromUnitVectors(up, n); } o.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(up, s.yaw ?? (s.x * 1.7 + s.z) % 6.28)); G.scene.add(o); o.updateMatrixWorld(true); return o; };
  if (sites) {
    const pods = sites.pods || sites.cargoPods || sites.dropship || sites.pod || [];
    (Array.isArray(pods) ? pods : Object.values(pods)).slice(0, 3).forEach((s, i) => { const o = props.spawn('cargo_pod'); if (!o) return; put(o, s, 0.12); drape(G, o.getObjectByName('parachute')); o.name = 'pod_' + i; props.placed['pod_' + i] = freeze(o); G.colliders.push({ type: 'cyl', x: s.x, z: s.z, r: 1.35, y0: o.position.y - 1, y1: o.position.y + 3 }); });
    const s = sites.oldRover;
    if (s) try {
      const o = (await loadKit(G, 'models/oldrover.glb', { ownDust: 2.2, zoom: 1, lodAt: [16, 60] })).scene; put(o, s, 0.03, 0.9); o.name = 'oldrover'; props.placed.oldrover = freeze(o);
      G.colliders.push({ type: 'cyl', x: s.x, z: s.z, r: 1.5, y0: o.position.y - 1, y1: o.position.y + 2 });
    } catch (e) { console.warn('[props] oldrover', e.message); }
  }
  return props;
}
