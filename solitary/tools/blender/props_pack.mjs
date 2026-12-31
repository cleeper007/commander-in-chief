// node props_pack.mjs in.glb out.glb bake.png|-   : attach the bake as occlusionTexture (UV1), dedupe, quantize, meshopt
import { createRequire } from 'node:module'; import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
const W = '/tmp/claude-0/s/263135059510/scratchpad/web/node_modules/'; const r = createRequire(W);
const imp = async n => import(pathToFileURL(r.resolve(n)).href);
const { NodeIO } = await imp('@gltf-transform/core'), { ALL_EXTENSIONS, EXTMeshoptCompression } = await imp('@gltf-transform/extensions'), { dedup, prune, weld, quantize, reorder } = await imp('@gltf-transform/functions'), { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier: MS } = await imp('meshoptimizer');
await MeshoptEncoder.ready; await MS.ready; await MeshoptDecoder.ready;
const [, , inp, out, bake] = process.argv; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(inp);
if (bake && bake !== '-') {
  const sharp = (() => { try { return r('sharp'); } catch { return null; } })(); let buf, mime = 'image/webp';
  const { execFileSync } = await import('node:child_process'); const w = bake.replace(/\.png$/, '.webp'); execFileSync('python3', ['-c', `from PIL import Image;(lambda im:im.resize((${process.env.BAKESIZE || 0} or im.width,)*2,Image.LANCZOS))(Image.open('${bake}').convert('RGB')).save('${w}',quality=${process.env.BAKEQ || 72},method=6)`]); buf = fs.readFileSync(w);
  const { EXTTextureWebP } = await imp('@gltf-transform/extensions'); doc.createExtension(EXTTextureWebP).setRequired(true);
  const t = doc.createTexture('bake').setImage(buf).setMimeType(mime); for (const m of doc.getRoot().listMaterials()) if (!/^(decal|glass|mesh|lamp|brakelamp|screen|solar|beacon|led|window|engine|lens|mirror)/.test(m.getName())) { m.setOcclusionTexture(t); m.getOcclusionTextureInfo().setTexCoord(1); }
}
await doc.transform(dedup({ keepUniqueNames: true }), prune({ keepAttributes: true, keepLeaves: true, keepSolidTextures: true }), weld(), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 9, quantizeTexcoord: 12 }));
// LODs: extra primitives that share the vertex buffers (userData.lod = 1, 2). env LOD0=error m, LOD1/LOD2=ratio:error m
const lodSpec = (process.env.LODS || '0.0006,.30:.012,.08:.05,.14:.02').split(','), sums = [0, 0, 0, 0];
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const pos = prim.getAttribute('POSITION'), n = pos.getCount(), P = new Float32Array(n * 3), e = [0, 0, 0]; for (let i = 0; i < n; i++) { pos.getElement(i, e); P.set(e, i * 3); }
  const nor = prim.getAttribute('NORMAL'), A = new Float32Array(n * 3); for (let i = 0; i < n; i++) { nor.getElement(i, e); A.set(e, i * 3); }
  const uv = prim.getAttribute('TEXCOORD_1'), B = new Float32Array(n * 5), e2 = [0, 0]; for (let i = 0; i < n; i++) { B.set(A.subarray(i * 3, i * 3 + 3), i * 5); if (uv) { uv.getElement(i, e2); B[i * 5 + 3] = e2[0]; B[i * 5 + 4] = e2[1]; } }
  const I = new Uint32Array(prim.getIndices().getArray()), sc = MS.getScale(P, 3) || 1, nm = prim.getMaterial()?.getName() || '', buf = doc.getRoot().listBuffers()[0];
  const mk = I => doc.createAccessor().setType('SCALAR').setArray(n > 65535 ? new Uint32Array(I) : new Uint16Array(I)).setBuffer(buf);
  // the node scale matters little here: parts are modelled in metres (quantisation scales are applied through the node)
  const node = mesh.listParents().find(p => p.propertyType === 'Node'), ws = node ? node.getWorldScale()[0] : 1, tol = m => Math.min(1, m / (sc * ws)), special = /^(decal|glass|solar|screen|lamp|led|window|mirror|brakelamp|beacon|lens|engine)/.test(nm);
  let base = I;
  if (!special && !/^mesh/.test(nm)) { const [r] = MS.simplifyWithAttributes(I, P, 3, A, 3, [.35, .35, .35], null, 0, tol(+lodSpec[0]), []); if (r.length) { base = r; prim.setIndices(mk(r)); } }
  sums[0] += base.length / 3;
  for (let l = 1; l <= 3; l++) {
    const [ratio, err] = lodSpec[l].split(':').map(Number); if (special && l === 1) { sums[1] += base.length / 3; continue; } if (special && !/^solar/.test(nm)) continue; // 3 = shadow only: positions matter, seams do not
    const tgt = Math.max(6, Math.floor(base.length / 3 * ratio) * 3); let [r] = l === 1 ? MS.simplifyWithAttributes(base, P, 3, B, 5, [.12, .12, .12, 1.2, 1.2], null, tgt, tol(err), ['Prune']) : MS.simplify(base, P, 3, tgt, tol(err), ['Prune', 'Permissive']);
    if (l > 1 && r.length > tgt * 1.6) { const [q] = MS.simplifySloppy(r, P, 3, null, tgt, tol(err * 1.5)); if (q.length > 12) r = q; }
    if (!r.length) continue; sums[l] += r.length / 3; const lp = prim.clone().setIndices(mk(r)).setExtras({ lod: l }); mesh.addPrimitive(lp);
  }
}
console.log('LOD tris (unique meshes)', sums.map(x => Math.round(x)).join(' / '));
await doc.transform(prune({ keepAttributes: true, keepLeaves: true, keepSolidTextures: true, keepExtras: true }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(out, doc); console.log('wrote', out, (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
