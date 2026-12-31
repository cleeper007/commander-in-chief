// node props_pack.mjs in.glb out.glb bake.png|-   : attach the bake as occlusionTexture (UV1), dedupe, quantize, meshopt
import { createRequire } from 'node:module'; import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
const W = '/tmp/claude-0/s/263135059510/scratchpad/web/node_modules/'; const r = createRequire(W);
const imp = async n => import(pathToFileURL(r.resolve(n)).href);
const { NodeIO } = await imp('@gltf-transform/core'), { ALL_EXTENSIONS, EXTMeshoptCompression } = await imp('@gltf-transform/extensions'), { dedup, prune, weld, quantize, reorder } = await imp('@gltf-transform/functions'), { MeshoptEncoder, MeshoptDecoder } = await imp('meshoptimizer');
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const [, , inp, out, bake] = process.argv; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(inp);
if (bake && bake !== '-') {
  const sharp = (() => { try { return r('sharp'); } catch { return null; } })(); let buf, mime = 'image/webp';
  const { execFileSync } = await import('node:child_process'); const w = bake.replace(/\.png$/, '.webp'); execFileSync('python3', ['-c', `from PIL import Image;Image.open('${bake}').convert('RGB').save('${w}',quality=${process.env.BAKEQ || 72},method=6)`]); buf = fs.readFileSync(w);
  const { EXTTextureWebP } = await imp('@gltf-transform/extensions'); doc.createExtension(EXTTextureWebP).setRequired(true);
  const t = doc.createTexture('bake').setImage(buf).setMimeType(mime); for (const m of doc.getRoot().listMaterials()) if (!/^(decal|glass|mesh|lamp|brakelamp|screen|solar|beacon|led|window|engine|lens|mirror)/.test(m.getName())) { m.setOcclusionTexture(t); m.getOcclusionTextureInfo().setTexCoord(1); }
}
await doc.transform(dedup({ keepUniqueNames: true }), prune({ keepAttributes: true, keepLeaves: true, keepSolidTextures: true }), weld(), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 9, quantizeTexcoord: 12 }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(out, doc); console.log('wrote', out, (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
