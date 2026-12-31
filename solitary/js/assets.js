// Asset loader. In dev it fetches raw files. In the published build, binary files
// are repacked as JS modules (window.__PACKED lists them) because raw binaries are not served to every viewer.
// Works without WebAssembly, without blob: fetches and without storage, since the page may run in a locked-down frame.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const BASE = new URL('../assets/', import.meta.url).href;
const SAFARI = /^((?!chrome|chromium|android).)*safari/i.test(navigator.userAgent), BITMAPS = !SAFARI && typeof createImageBitmap === 'function';
const RAW = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

function b64ToBytes(s) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s);
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
async function twice(f) { try { return await f(); } catch { await wait(600); return f(); } } // one retry for a dropped connection

let decoder = null; // WebAssembly needs 'wasm-unsafe-eval' in a strict CSP; the plain JS decoder reads the same files a little slower
const meshopt = () => decoder ??= (async () => { try { if (!MeshoptDecoder.supported) throw 0; await MeshoptDecoder.ready; return MeshoptDecoder; } catch { console.warn('[assets] WebAssembly unavailable, using the JS mesh decoder'); return (await import('three/addons/libs/meshopt_decoder_js.js')).MeshoptDecoder; } })();

// SkeletonUtils clones one Skeleton per skinned mesh: identical ones would each upload the same bone texture every frame
function shareSkeletons(root) {
  const seen = []; root.traverse(o => {
    if (!o.isSkinnedMesh) return; const s = o.skeleton;
    const q = seen.find(k => k.bones.length === s.bones.length && k.bones.every((b, i) => b === s.bones[i]) && k.boneInverses.every((m, i) => m.equals(s.boneInverses[i]))); if (q) o.skeleton = q; else seen.push(s);
  }); return root;
}

export function createAssets({ renderer, quality = 'high', onProgress = () => {} } = {}) {
  const packed = globalThis.__PACKED || null, cache = new Map(), bitmaps = [];
  let total = 0, done = 0; const weight = new Map(), counted = new Set();
  // progress counts kilobytes for files announced with expect(); anything else counts as a small file
  const track = (path, p) => { if (counted.has(path)) return p; counted.add(path); const w = weight.get(path) ?? 40; if (!weight.has(path)) total += w; return p.finally(() => { done += w; onProgress(done, total, path); }); };
  const once = (key, fn) => { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); };
  const maxTex = path => quality === 'low' ? 1024 : quality === 'medium' && !/astronaut/.test(path) ? 1024 : 8192;
  const bitmap = async (src, path, opts = {}) => {
    const b = await createImageBitmap(src, { ...RAW, ...opts }), m = maxTex(path); if (Math.max(b.width, b.height) <= m) return b;
    const k = m / Math.max(b.width, b.height); const s = await createImageBitmap(b, { ...RAW, resizeWidth: Math.round(b.width * k), resizeHeight: Math.round(b.height * k), resizeQuality: 'medium' }); b.close(); return s;
  };

  const loader = new GLTFLoader(); let current = '';
  loader.register(parser => { // decode embedded images straight from memory: no blob: URL to fetch, so no CSP rule to trip over
    const path = current, stock = parser.loadImageSource.bind(parser);
    parser.loadImageSource = (i, l) => {
      const def = parser.json.images[i]; if (!BITMAPS || def.bufferView === undefined) return stock(i, l);
      if (parser.sourceCache[i]) return parser.sourceCache[i].then(t => t.clone());
      return parser.sourceCache[i] = parser.getDependency('bufferView', def.bufferView).then(v => bitmap(new Blob([v], { type: def.mimeType }), path)).then(b => { const t = new THREE.Texture(b); t.needsUpdate = true; t.userData.mimeType = def.mimeType; bitmaps.push(t); return t; });
    };
    return { name: 'SOL_images' };
  });

  const A = {
    base: BASE,
    expect(list) { for (const [p, kb] of list) if (!weight.has(p)) { weight.set(p, kb); total += kb; } },
    /** start downloads early; whoever asks later shares the same promise */
    prefetch(list) { A.expect(list); for (const [p] of list) (/\.(glb|bin)$/.test(p) ? A.load(p) : /\.json$/.test(p) ? A.json(p) : /\.(webp|png|jpg)$/.test(p) ? A.image(p) : Promise.resolve()).catch(() => {}); },
    load(path) {
      return once('bin:' + path, () => track(path, (async () => {
        const parts = packed && packed[path];
        if (parts) {
          const chunks = await Promise.all(parts.map(async p => b64ToBytes((await import(new URL(p, BASE).href)).default)));
          if (chunks.length === 1 && chunks[0].byteLength === chunks[0].buffer.byteLength) return chunks[0].buffer;
          const n = chunks.reduce((a, c) => a + c.length, 0), out = new Uint8Array(n);
          let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
          return out.buffer;
        }
        return twice(async () => { const r = await fetch(BASE + path); if (!r.ok) throw new Error(`asset ${path}: HTTP ${r.status}`); return r.arrayBuffer(); });
      })()));
    },
    async inflate(path) { // deflate-raw compressed .bin
      const buf = await A.load(path); cache.delete('bin:' + path);
      const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(s).arrayBuffer();
    },
    json(path) { return once('json:' + path, () => track(path, twice(async () => { const r = await fetch(BASE + path); if (!r.ok) throw new Error(`asset ${path}: HTTP ${r.status}`); return r.json(); }))); },
    async gltf(path) {
      const g = await once('gltf:' + path, async () => {
        const [b, d] = await Promise.all([A.load(path), meshopt()]); loader.setMeshoptDecoder(d); current = path; // read synchronously by the plugin above
        const g = await loader.parseAsync(b, ''); cache.delete('bin:' + path); return g;
      });
      return { scene: shareSkeletons(SkeletonUtils.clone(g.scene)), animations: g.animations, original: g };
    },
    image(path) { return once('img:' + path, () => track(path, twice(async () => { const i = await new THREE.ImageLoader().loadAsync(BASE + path); await i.decode?.().catch(() => {}); return i; }))); },
    tex(path, { srgb = false, repeat = false, aniso = 8, flipY = true, mips = true } = {}) {
      return once(`tex:${path}:${srgb}:${repeat}:${flipY}`, async () => {
        let img = await A.image(path); const own = /station_|kit_decals/.test(path); // textures nobody reads back on the CPU: decode off the main thread, shrink on weak GPUs
        if (own && BITMAPS) try { img = await bitmap(img, path, flipY ? { imageOrientation: 'flipY' } : {}); cache.delete('img:' + path); } catch { /* keep the element */ }
        const t = new THREE.Texture(img); if ('close' in img) bitmaps.push(t);
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = Math.min(aniso, renderer ? renderer.capabilities.getMaxAnisotropy() : 8);
        t.flipY = flipY; t.generateMipmaps = mips;
        t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
        t.needsUpdate = true;
        return t;
      });
    },
    /** once everything is on the GPU: drop decoded pixels and element copies (hundreds of MB) */
    release() {
      let mb = 0; for (const t of bitmaps.splice(0)) { const p = renderer?.properties.get(t), b = t.image; if (!p?.__webglTexture || p.__version !== t.version || !b?.close) { bitmaps.push(t); continue; } mb += b.width * b.height * 4 / 1048576; b.close(); }
      for (const k of [...cache.keys()]) if (/^(img|bin):/.test(k)) cache.delete(k); return Math.round(mb);
    },
    get progress() { return total ? done / total : 0; },
  };
  return A;
}
