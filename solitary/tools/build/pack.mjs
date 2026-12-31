// node tools/build/pack.mjs [outDir]  -> publishable folder + files.json manifest for the artifact publisher
// .glb/.bin files are repacked as base64 JS modules (raw binaries are not served to public viewers).
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(new URL('../..', import.meta.url).pathname), out = path.resolve(process.argv[2] ?? path.join(root, 'dist'));
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const put = (rel, data) => { const f = path.join(out, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
// 1. trace JS imports from main.js
const seen = new Set(), queue = ['js/main.js'];
const vendor = p => p === 'three' ? 'vendor/three.module.js' : p.startsWith('three/addons/') ? 'vendor/addons/' + p.slice(13) : null;
while (queue.length) {
  const f = queue.pop(); if (seen.has(f)) continue; seen.add(f);
  if (!fs.existsSync(path.join(root, f))) { console.warn('missing module', f); seen.delete(f); continue; }
  const src = fs.readFileSync(path.join(root, f), 'utf8');
  for (const m of src.matchAll(/(?:from\s*|import\s*\(?\s*)["']([^"'\n]+)["']/g)) {
    const s = m[1]; const t = vendor(s) ?? (s.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(f), s)) : null);
    if (t && /\.m?js$/.test(t)) queue.push(t);
  }
  if (f === 'js/main.js') for (const m of src.matchAll(/'(\.\/[a-z]+\.js)'/g)) queue.push('js/' + m[1].slice(2));
}
for (const f of seen) put(f.replace(/\.mjs$/, '.js'), fs.readFileSync(path.join(root, f)));
put('vendor/THREE-LICENSE.txt', fs.readFileSync(path.join(root, 'vendor/THREE-LICENSE')));
for (const f of fs.readdirSync(path.join(root, 'css'))) put('css/' + f, fs.readFileSync(path.join(root, 'css', f)));
// 2. assets referenced by code (by file name), packed when binary
const code = [...seen].filter(f => f.startsWith('js/')).map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
const packed = {}, CH = 6 * 1024 * 1024 * 3 / 4, skipped = [], unnamed = [];
const walk = d => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]);
for (const f of walk('assets')) {
  const rel = f.slice(7), base = path.basename(f), stem = base.replace(/\.[^.]+$/, '');
  // file names can be built at runtime, so ship everything and only warn about files the code never names
  if (/\.(blend|py|npy|md)$/.test(f)) { skipped.push(f); continue; }
  if (!code.includes(base) && !code.includes(stem)) unnamed.push(f);
  const b = fs.readFileSync(path.join(root, f));
  if (/\.(glb|bin)$/.test(f)) {
    packed[rel] = [];
    for (let i = 0, k = 0; i < b.length; i += CH, k++) { const n = `packed/${rel.replace(/[/.]/g, '_')}_${k}.js`; put('assets/' + n, `export default "${b.subarray(i, i + CH).toString('base64')}";\n`); packed[rel].push(n); }
  } else put(f, b);
}
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
html = html.replace('<script type="importmap">', `<script>window.__PACKED=${JSON.stringify(packed)}</script>\n<script type="importmap">`);
put('index.html', html);
const files = (function w(d) { return fs.readdirSync(path.join(out, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? w(path.join(d, e.name)) : [path.join(d, e.name)]); })('.');
const total = files.reduce((a, f) => a + fs.statSync(path.join(out, f)).size, 0);
fs.writeFileSync(path.join(root, 'tools/build/files.json'), JSON.stringify(files.map(f => ({ as: f, path: path.join(out, f) })), null, 0));
console.log(files.length, 'files', (total / 1048576).toFixed(1), 'MiB'); console.log('skipped:', skipped.join(' ') || 'none', '| shipped but not named literally in code:', unnamed.join(' ') || 'none');
for (const [f, s] of files.map(f => [f, fs.statSync(path.join(out, f)).size]).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log((s / 1048576).toFixed(2), f);
