// Asset loader. In dev it fetches raw files. In the published build, binary files
// are repacked as JS modules (window.__PACKED lists them) because raw binaries are not served to every viewer.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const BASE = new URL('../assets/', import.meta.url).href;

function b64ToBytes(s) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s);
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function createAssets({ renderer, onProgress = () => {} } = {}) {
  const packed = globalThis.__PACKED || null;
  const cache = new Map();
  let total = 0, done = 0;
  const track = (p, name) => { total++; onProgress(done, total, name); return p.finally(() => { done++; onProgress(done, total, name); }); };
  const once = (key, fn) => { if (!cache.has(key)) cache.set(key, track(fn(), key)); return cache.get(key); };

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  const A = {
    base: BASE,
    load(path) {
      return once('bin:' + path, async () => {
        const parts = packed && packed[path];
        if (parts) {
          const mods = await Promise.all(parts.map(p => import(new URL(p, BASE).href)));
          const chunks = mods.map(m => b64ToBytes(m.default));
          const n = chunks.reduce((a, c) => a + c.length, 0), out = new Uint8Array(n);
          let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
          return out.buffer;
        }
        const r = await fetch(BASE + path);
        if (!r.ok) throw new Error(`asset ${path}: HTTP ${r.status}`);
        return r.arrayBuffer();
      });
    },
    async inflate(path) { // deflate-raw compressed .bin
      const buf = await A.load(path);
      const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(s).arrayBuffer();
    },
    json(path) { return once('json:' + path, async () => { const r = await fetch(BASE + path); if (!r.ok) throw new Error(`asset ${path}: HTTP ${r.status}`); return r.json(); }); },
    async gltf(path) {
      const g = await once('gltf:' + path, async () => { const b = await A.load(path); return loader.parseAsync(b.slice(0), ''); });
      return { scene: SkeletonUtils.clone(g.scene), animations: g.animations, original: g };
    },
    tex(path, { srgb = false, repeat = false, aniso = 8, flipY = true, mips = true } = {}) {
      return once(`tex:${path}:${srgb}:${repeat}:${flipY}`, async () => {
        const img = await new THREE.ImageLoader().loadAsync(BASE + path);
        const t = new THREE.Texture(img);
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = Math.min(aniso, renderer ? renderer.capabilities.getMaxAnisotropy() : 8);
        t.flipY = flipY; t.generateMipmaps = mips;
        t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
        t.needsUpdate = true;
        return t;
      });
    },
  };
  return A;
}
