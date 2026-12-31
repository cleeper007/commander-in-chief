// node tools/perf.mjs [--q high,low] [--views station,interior,cliff,storm] [--frames 24] [--json out.json] [--root dir] [--verbose 1] [--params "a=b"] [--only sky,terrain,...]
// Counts what a frame costs instead of timing a CPU renderer: real play cadence (shadow cascades refresh on their own schedule),
// per owner and per pass draw calls and triangles, full-screen passes, texture memory, uploads, readbacks, CPU ms per module, allocations.
// Draw calls are recorded and then skipped (--draw 1 to really draw), so a run takes well under a minute per quality level.
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import fs from 'node:fs';
const { chromium } = createRequire('/opt/node-tools/node_modules/')('playwright-core');
const o = {}, a = process.argv.slice(2); for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) o[a[i].slice(2)] = a[++i];
const VIEWS = {
  station: { x: 3, z: 19, yaw: 180, hour: 10 }, morning: { x: 3, z: 19, yaw: 180, hour: 7.6 }, interior: { x: 0, z: 1.2, yaw: 180, hour: 10 }, greenhouse: { x: 12, z: 0, yaw: 90, hour: 10 },
  cliff: { x: -156, z: -362, yaw: 160, hour: 15.5 }, boulders: { x: -110, z: -90, yaw: 250, hour: 15.5 }, storm: { x: 3, z: 19, yaw: 180, hour: 13, dust: .85 }, night: { x: 3, z: 19, yaw: 180, hour: 22 },
};
const qs = (o.q ?? 'high').split(','), views = (o.views ?? 'station,interior,cliff,storm').split(','), N = +(o.frames ?? 24), out = {};
const W = +(o.w ?? 480), H = +(o.h ?? 270), port = 8900 + process.pid % 90;

function probe(DRAW) { // runs in the page before anything else
  const S = window.__P = { on: false, frames: [], cur: null, tag: null, tex: new Map(), bufs: new Map(), progW: new Map(), up: {}, err: 0 }, P = WebGL2RenderingContext.prototype;
  const bpp = f => ({ 0x8058: 4, 0x8C43: 4, 0x881A: 8, 0x8814: 16, 0x822F: 4, 0x822D: 2, 0x8229: 1, 0x822B: 2, 0x81A6: 4, 0x8CAC: 4, 0x81A5: 2, 0x88F0: 4, 0x8C3A: 4, 0x822E: 4, 0x8230: 8, 0x1908: 4, 0x8059: 4, 0x8051: 3, 0x8C41: 3 }[f] ?? 4);
  const cur = {}; let vp = [0, 0, 0, 0], fb = null, prog = null, unit = 0; const bound = new Map();
  const wrap = (n, f) => { const g = P[n]; P[n] = function (...x) { return f.call(this, g, x); }; };
  wrap('viewport', function (g, x) { vp = x; return g.apply(this, x); });
  wrap('useProgram', function (g, x) { if (S.cur && x[0] !== prog) S.cur.progSwitch++; prog = x[0]; return g.apply(this, x); });
  wrap('activeTexture', function (g, x) { unit = x[0]; return g.apply(this, x); });
  wrap('bindTexture', function (g, x) { bound.set(x[0], x[1]); return g.apply(this, x); });
  const texAdd = (t, b, w, h, d, f, lv) => { const T = bound.get(t); if (T) S.tex.set(T, { b, w, h, d, f, lv }); };
  const sumMip = (w, h, d, lv, b, arr) => { let s = 0; for (let i = 0; i < lv; i++) { s += w * h * d * b; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); if (!arr) d = Math.max(1, d >> 1); } return s; };
  wrap('texStorage2D', function (g, x) { const [t, l, f, w, h] = x, tt = t === 0x8513 ? 0x8513 : t; texAdd(tt, sumMip(w, h, 1, l, bpp(f), 1) * (t === 0x8513 ? 6 : 1), w, h, 1, f, l); if (!DRAW) { x[1] = 1; x[3] = x[4] = 4; } return g.apply(this, x); });
  wrap('texStorage3D', function (g, x) { const [t, l, f, w, h, d] = x; texAdd(t, sumMip(w, h, d, l, bpp(f), t === 0x8C1A), w, h, d, f, l); if (!DRAW) { x[1] = 1; x[3] = x[4] = 4; } return g.apply(this, x); });
  wrap('texImage2D', function (g, x) { if (x[1] === 0) { const im = x.length < 9 ? x[5] : null, w = im ? im.width : x[3], h = im ? im.height : x[4]; texAdd(x[0], w * h * bpp(x[2]), w, h, 1, x[2], 1); } if (!DRAW && x[1] !== undefined && x.length >= 6 && !(x.length >= 9 && x[3] * x[4] < 4096)) return; return g.apply(this, x); });
  wrap('deleteTexture', function (g, x) { S.tex.delete(x[0]); return g.apply(this, x); });
  wrap('renderbufferStorageMultisample', function (g, x) { S.tex.set('rb' + S.tex.size, { b: x[3] * x[4] * bpp(x[2]) * x[1], w: x[3], h: x[4], d: x[1], f: x[2], lv: 1, name: 'msaa' }); if (!DRAW) x[3] = x[4] = 4; return g.apply(this, x); });
  wrap('generateMipmap', function (g, x) { if (S.cur) { S.cur.mips++; } if (DRAW) return g.apply(this, x); });
  const mark = (k, n) => { if (!S.cur) return; const u = S.cur.up[(S.mod ?? '?') + ' ' + k + ' ' + (S.tag?.owner ?? '')] ??= [0, 0]; u[0]++; u[1] += n; };
  for (const n of ['bufferData', 'bufferSubData']) wrap(n, function (g, x) { const d = n === 'bufferData' ? x[1] : x[2]; const len = typeof d === 'number' ? d : (x.length > (n === 'bufferData' ? 4 : 4) - 0 && x[4] ? x[4] * (d.BYTES_PER_ELEMENT ?? 1) : d?.byteLength ?? 0); mark(n, len); return g.apply(this, x); });
  for (const n of ['texSubImage2D', 'texSubImage3D']) wrap(n, function (g, x) { const d = x[x.length - 1]; mark(n, n === 'texSubImage2D' ? (x.length >= 9 ? x[4] * x[5] * 4 : 0) : x[5] * x[6] * x[7] * 4); if (DRAW) return g.apply(this, x); });
  for (const n of ['readPixels', 'getBufferSubData', 'finish', 'clientWaitSync']) wrap(n, function (g, x) { if (S.cur) S.cur.read[n] = (S.cur.read[n] ?? 0) + 1; return g.apply(this, x); });
  const rec = (mode, count, inst) => {
    const f = S.cur; if (!f) return; const tris = mode === 4 ? count / 3 * inst : mode === 5 ? (count - 2) * inst : 0; f.calls++; f.tris += tris; f.verts += count * inst;
    const t = S.tag, pass = t ? t.pass : 'raw', own = t ? t.owner : '?', k = pass + '|' + own + '|' + (t?.mat ?? ''); const e = f.by[k] ??= [0, 0]; e[0]++; e[1] += tris;
    if (t && count <= 3 && inst === 1 && t.fs) f.fs.push([t.mat, vp[2], vp[3], prog]);
  };
  const draws = { drawArrays: x => rec(x[0], x[2], 1), drawElements: x => rec(x[0], x[1], 1), drawArraysInstanced: x => rec(x[0], x[2], x[3]), drawElementsInstanced: x => rec(x[0], x[1], x[4]), drawRangeElements: x => rec(x[0], x[3], 1) };
  for (const n in draws) wrap(n, function (g, x) { draws[n](x); if (DRAW) return g.apply(this, x); });
  S.attach = G => {
    const r = G.renderer, rb = r.renderBufferDirect, named = new Map(), P0 = o => { if (named.has(o)) return named.get(o); let n = null; for (let p = o; p && p !== G.scene; p = p.parent) { if (p.name && p !== o) n = p.name; if (p === G.player?.object) { n = 'player'; break; } if (p === G.rover?.object) { n = 'rover'; break; } if (/^(station|rocks|props|setpieces|rover|oldrover)$/i.test(p.name)) { n = p.name; if (p.parent && p !== o) { let c = o; while (c.parent !== p) c = c.parent; n += '/' + (c.name || '?').replace(/_\d+$/, ''); } break; } } if (!n) n = o.name || o.parent?.name || o.material?.name || o.type; named.set(o, n); return n; };
    r.renderBufferDirect = function (cam, scene, geo, mat, obj, grp) {
      const sh = scene === null, fs = obj.geometry?.attributes?.position?.count === 3 && !sh; let pass;
      if (sh) { const cs = G.sky?.shadows?.cascades, i = cs ? cs.findIndex(c => c.cam === cam) : -1; pass = i >= 0 ? 'shadow' + i : 'spotShadow'; } else pass = cam === G.camera ? 'main' : fs ? 'fullscreen' : 'other';
      const own = P0(obj); S.tag = { pass, owner: own, mat: mat.name || mat.type.replace('Mesh', '').replace('Material', ''), fs };
      if (fs && !mat.name) S.tag.mat = S.fsName?.(mat) ?? S.tag.mat; if (S.cur) S.cur.mats.add(mat); if (S.cur && pass === 'main' && !fs) S.cur.mainMats.add(mat);
      rb.call(this, cam, scene, geo, mat, obj, grp); S.tag = null;
    };
    S.cpu = {}; const time = (o, k, n) => { if (!o?.[k]) return; const f = o[k]; o[k] = function (...x) { const pm = S.mod; S.mod = n; const t = performance.now(); try { return f.apply(this, x); } finally { const d = performance.now() - t; if (S.cur) S.cur.cpu[n] = (S.cur.cpu[n] ?? 0) + d; S.mod = pm; } }; };
    for (const n of ['sky', 'terrain', 'rocks', 'world', 'fx', 'player', 'controller', 'rover', 'audio', 'inventory', 'survival', 'missions', 'ui']) time(G[n], 'update', n); time(G.fx, 'render', 'fx.render'); time(G.post, 'render', 'post.render (all GL submit)');
    // shader weight from the translated source
    const gl = r.getContext(), ext = gl.getExtension('WEBGL_debug_shaders');
    S.weigh = prog => { if (S.progW.has(prog)) return S.progW.get(prog); const f = gl.getAttachedShaders(prog)?.find(s => gl.getShaderParameter(s, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER); const w = f ? weigh(gl.getShaderSource(f), ext?.getTranslatedShaderSource(f) ?? '') : null; S.progW.set(prog, w); return w; };
  };
  function pre(s) { // tiny GLSL preprocessor, enough for three's chunks
    const D = {}, st = [], out = [], ev = e => { e = e.replace(/defined\s*\(?\s*(\w+)\s*\)?/g, (_, n) => n in D ? 1 : 0).replace(/[A-Za-z_]\w*/g, n => { let v = n, k = 0; while (v in D && k++ < 5) v = D[v]; return /^-?[\d.]+$/.test(v) ? v : 0; }); try { return !!Function('return (' + e + ')')(); } catch { return false; } };
    for (const l of s.split('\n')) { const m = /^\s*#\s*(\w+)\s*(.*)$/.exec(l), on = st.every(x => x.on); if (!m) { if (on) out.push(l); continue; } const [, d, r] = m;
      if (d === 'ifdef' || d === 'ifndef') { const v = (r.trim().split(/\s/)[0] in D) === (d === 'ifdef'); st.push({ on: v, any: v }); } else if (d === 'if') { const v = on && ev(r); st.push({ on: v, any: v }); } else if (d === 'elif') { const t = st[st.length - 1]; t.on = !t.any && ev(r); t.any ||= t.on; } else if (d === 'else') { const t = st[st.length - 1]; t.on = !t.any; t.any = true; } else if (d === 'endif') st.pop();
      else if (on && d === 'define') { const q = /^(\w+)(\([^)]*\))?\s*(.*)$/.exec(r); if (q && !q[2]) D[q[1]] = q[3].trim(); } }
    let c = out.join('\n'); for (const k in D) if (/^-?[\d.]+$/.test(D[k])) c = c.replace(new RegExp('\\b' + k + '\\b', 'g'), D[k]); return c;
  }
  S.fsName = m => { const f = m.fragmentShader ?? '', d = m.defines ?? {}; for (const [n, t] of [['AO', 'AO_SLICES' in d], ['TAA', /uHist/.test(f)], ['sharpen', /uSharp/.test(f)], ['bloomDown', /uFirst/.test(f)], ['bloomUp', /uMix/.test(f)], ['adapt', /uRate/.test(f)], ['shafts', 'SH_N' in d], ['composite', /uGrade/.test(f)], ['motionBlur', /uAmt/.test(f) && /uReproj/.test(f)], ['dof', 'DOF_N' in d], ['dofPre', /best = 1e9/.test(f)], ['dofMix', /uDof/.test(f)], ['aoBlur', /uAO/.test(f)], ['lum', /log2\(l\)/.test(f)]]) if (t) return n; };
  function weigh(src, tr) { // rough static cost: texture reads and arithmetic, loops with constant bounds multiplied out, both sides of branches counted
    const code = pre(src.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')), fns = {}, re = /(?:^|\n)\s*(?:highp |mediump |lowp )?(?:void|float|int|bool|uint|[biu]?vec[234]|mat[234]|\w+)\s+(\w+)\s*\(([^)]*)\)\s*\{/g; let m;
    while ((m = re.exec(code))) { let d = 1, i = re.lastIndex; while (d && i < code.length) { const c = code[i++]; if (c === '{') d++; else if (c === '}') d--; } fns[m[1]] = code.slice(re.lastIndex, i - 1); re.lastIndex = i - 1; }
    const memo = {}; const body = (s, depth) => { let t = 0, op = 0, i = 0; const loop = /for\s*\(\s*(?:highp |mediump )?int\s+\w+\s*=\s*(-?\d+)\s*;[^;]*?(<=|<|>=|>)\s*(-?\d+|\w+)[^;]*;[^)]*\)\s*(\{)?/g; let L, rest = '', last = 0;
      while ((L = loop.exec(s))) { let j = loop.lastIndex, n = Math.abs((/^-?\d+$/.test(L[3]) ? +L[3] : 8) - +L[1]) + (L[2].includes('=') ? 1 : 0); let e = j; if (L[4]) { let d = 1; while (d && e < s.length) { const c = s[e++]; if (c === '{') d++; else if (c === '}') d--; } } else { e = s.indexOf(';', j) + 1; } const b = body(s.slice(j, e), depth + 1); t += b[0] * n; op += b[1] * n; rest += s.slice(last, L.index); last = e; loop.lastIndex = e; }
      rest += s.slice(last); t += (rest.match(/\b(texture\w*|texelFetch\w*|textureLod\w*)\s*\(/g) ?? []).filter(x => !/textureSize/.test(x)).length; op += (rest.match(/[*/+]|(?<!e)-(?!\d)|\b(sin|cos|exp|exp2|log|log2|pow|sqrt|inversesqrt|dot|cross|normalize|mix|clamp|smoothstep|length|min|max|floor|fract|acos|atan)\b/g) ?? []).length + 3 * (rest.match(/\b(sin|cos|exp|exp2|log|log2|pow|acos|atan)\b/g) ?? []).length;
      for (const f in fns) { const c = (rest.match(new RegExp('\\b' + f + '\\s*\\(', 'g')) ?? []).length; if (c && f !== 'main') { const w = fw(f); t += w[0] * c; op += w[1] * c; } } return [t, op]; };
    const busy = new Set(), fw = f => { if (memo[f]) return memo[f]; if (busy.has(f)) return [0, 0]; busy.add(f); const r = body(fns[f], 0); busy.delete(f); return memo[f] = r; };
    const e = Object.keys(fns).find(k => /main$/.test(k)); const w = e ? fw(e) : [0, 0]; return { tex: w[0], op: w[1], samplers: (code.match(/uniform\s+(?:highp |mediump |lowp )?(?:sampler|isampler|usampler)\w*/g) ?? []).length };
  }
  S.begin = () => { S.cur = { calls: 0, tris: 0, verts: 0, by: {}, fs: [], up: {}, read: {}, cpu: {}, mips: 0, progSwitch: 0, mats: new Set(), mainMats: new Set() }; };
  S.end = () => { const c = S.cur; S.cur = null; return c; };
}

// estimated work of the full-screen passes scaled to 1920x1080
const post1080 = r => { const k = 1920 * 1080 / (r.buffer[0] * r.buffer[1]); let t = 0, op = 0; for (const f of r.fs) if (f.name !== 'sky' && f.w * f.h > 5000) { const px = f.n * f.w * f.h * k; t += px * f.tex; op += px * f.op; } return [t / 1e6, op / 1e9]; };
async function measure(p, view, v) { // place, settle, then record N frames of normal play
  return p.evaluate(async ({ v, N }) => {
    const S = window.__P, G = window.G, dt = 1 / 60; G.shot = false; if (G.sky?.shadows) G.sky.shadows.everyFrame = false; G.time.hour = v.hour; G.time.scale = 0; G.env.dust = v.dust ?? 0;
    const y = v.yaw * Math.PI / 180; G.player?.teleport?.(v.x, v.y ?? null, v.z, y); if (G.controller) { if ('yaw' in G.controller) G.controller.yaw = y; }
    G.sky?.refresh?.(); G.rocks && (G.rocks.update()); const max = v.dust ? 260 : 90;
    for (let i = 0; i < max; i++) { G.step(dt); if (i % 30 === 29) await new Promise(r => setTimeout(r, 0)); }
    const F = [], mainM = new Set(); const heap0 = performance.memory?.usedJSHeapSize ?? 0;
    for (let i = 0; i < N; i++) { S.begin(); const t = performance.now(); G.step(dt); const c = S.end(); c.ms = performance.now() - t; for (const m of c.mainMats) mainM.add(m); F.push(c); if (i % 8 === 7) await new Promise(r => setTimeout(r, 0)); }
    const heap = (performance.memory?.usedJSHeapSize ?? 0) - heap0;
    const avg = f => F.reduce((s, c) => s + f(c), 0) / N, by = {}, cpu = {}, up = {}, read = {};
    for (const c of F) { for (const k in c.by) { const e = by[k] ??= [0, 0]; e[0] += c.by[k][0] / N; e[1] += c.by[k][1] / N; } for (const k in c.cpu) { const e = cpu[k] ??= [0, 0]; e[0] += c.cpu[k] / N; e[1] = Math.max(e[1], c.cpu[k]); } for (const k in c.up) { const e = up[k] ??= [0, 0]; e[0] += c.up[k][0] / N; e[1] += c.up[k][1] / N; } for (const k in c.read) read[k] = (read[k] ?? 0) + c.read[k] / N; }
    const fs = {}; for (const c of F) for (const [n, w, h, pr] of c.fs) { const k = n + ' ' + w + 'x' + h, e = fs[k] ??= { n: 0, w, h, name: n, ...S.weigh(pr) }; e.n += 1 / N; }
    const mats = [...mainM].map(m => { const pr = G.renderer.properties.get(m).currentProgram?.program; return pr ? { name: m.name || m.type, ...S.weigh(pr) } : null; }).filter(Boolean);
    const cp = G.camera.position; return { calls: avg(c => c.calls), tris: avg(c => c.tris), maxCalls: Math.max(...F.map(c => c.calls)), maxTris: Math.max(...F.map(c => c.tris)), ms: avg(c => c.ms), progSwitch: avg(c => c.progSwitch), mips: avg(c => c.mips), by, cpu, up, read, fs: Object.values(fs), mats, heap: heap / N, programs: G.renderer.info.programs.length, buffer: [G.renderer.domElement.width, G.renderer.domElement.height], cam: [cp.x, cp.y, cp.z].map(x => +x.toFixed(1)), pos: G.player?.pos ? [G.player.pos.x, G.player.pos.y, G.player.pos.z].map(x => +x.toFixed(1)) : null, state: G.player?.state, lights: (() => { const l = []; G.scene.traverseVisible(o => o.isLight && l.push(o.type + (o.castShadow ? '*' : ''))); return l.join(' '); })() };
  }, { v, N });
}
const texReport = () => { // name textures through material uniforms and maps
  const G = window.G, S = window.__P, pr = G.renderer.properties, names = new Map(); const put = (t, n) => { if (!t?.isTexture) return; const g = pr.get(t).__webglTexture; if (g && !names.has(g)) names.set(g, n + (t.name ? ':' + t.name : '')); };
  G.scene.traverse(o => { for (const m of [].concat(o.material ?? [])) { const own = o.name || o.parent?.name || ''; for (const k in m) put(m[k], own + '.' + k); const u = pr.get(m).uniforms ?? m.uniforms; for (const k in u ?? {}) { const v = u[k]?.value; put(v, k); if (Array.isArray(v)) v.forEach((t, i) => put(t, k + i)); } } });
  const T = G.post?.targets ?? {}; for (const k in T) [].concat(T[k]).forEach((t, i) => { put(t?.texture, 'post.' + k + i); put(t?.depthTexture, 'post.depth'); }); put(G.sky?.light?.shadow?.map?.texture, 'sunShadow.color'); put(G.sky?.light?.shadow?.map?.depthTexture, 'sunShadow.depth');
  const L = [...S.tex].map(([g, t]) => ({ ...t, name: t.name ?? names.get(g) ?? '(unnamed)' })); return { total: L.reduce((s, t) => s + t.b, 0), n: L.length, top: L.sort((a, b) => b.b - a.b).slice(0, 26).map(t => ({ mb: +(t.b / 1048576).toFixed(1), size: `${t.w}x${t.h}${t.d > 1 ? 'x' + t.d : ''}`, lv: t.lv, name: t.name })) };
};

const srv = spawn(process.execPath, [new URL('./serve.mjs', import.meta.url).pathname, o.root ?? new URL('..', import.meta.url).pathname, port], { stdio: 'ignore' });
for (let i = 0; i < 80; i++) { try { await fetch(`http://127.0.0.1:${port}/index.html`); break; } catch { await new Promise(r => setTimeout(r, 200)); } }
const fmt = (x, n = 0) => x.toLocaleString('en-US', { maximumFractionDigits: n, minimumFractionDigits: n }), pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n);
const { browserSlot } = await import('./slots.mjs'); await browserSlot(); // shared limit on this box
const rows = []; const free = () => +/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1] / 1048576;
for (let i = 0; i < 60 && free() < 3; i++) { if (!i) console.log('waiting for 3 GB of free memory'); await new Promise(r => setTimeout(r, 3000)); }
try {
  for (const q of qs) {
    const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
    try {
      const p = await b.newPage({ viewport: { width: W, height: H } }); p.setDefaultTimeout(240000); const t0 = Date.now();
      p.on('console', m => m.type() === 'error' && console.log('[err]', m.text().slice(0, 400))); p.on('pageerror', e => console.log('[pageerror]', String(e.stack).slice(0, 500)));
      await p.addInitScript(`(${probe})(${!!+o.draw})`);
      await p.goto(`http://127.0.0.1:${port}/index.html?shot=1&warm=2&nodrs=1&q=${q}&x=3&z=19&hour=10${o.only ? '&only=' + o.only : ''}${o.params ? '&' + o.params : ''}`);
      await p.waitForFunction('window.__ready===true', null, { polling: 200 }); const boot = ((Date.now() - t0) / 1000).toFixed(1);
      await p.evaluate(() => window.__P.attach(window.G)); out[q] = { boot };
      console.log(`\n================ q=${q}   boot ${boot}s`);
      const cdp = +(o.alloc ?? 0) ? await p.context().newCDPSession(p) : null;
      for (const vn of views) {
        const v = VIEWS[vn]; if (cdp) await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
        const r = out[q][vn] = await measure(p, vn, v); rows.push([q, vn, r]);
        console.log(`\n--- ${q} / ${vn}   avg ${fmt(r.calls)} calls, ${fmt(r.tris / 1e3)} k tris   worst frame ${fmt(r.maxCalls)} calls, ${fmt(r.maxTris / 1e3)} k   programs ${r.programs}, switches ${fmt(r.progSwitch)}, cam ${r.cam}, feet ${r.pos}, ${r.state}`);
        const pass = {}, own = {}; for (const k in r.by) { const [ps, ow] = k.split('|'), [c, t] = r.by[k]; for (const [m, n] of [[pass, ps], [own, ow.split('/')[0]]]) { const e = m[n] ??= [0, 0]; e[0] += c; e[1] += t; } }
        const line = m => Object.entries(m).sort((x, y) => y[1][1] - x[1][1] || y[1][0] - x[1][0]).filter(e => e[1][0] > .4).map(([k, e]) => `${k} ${fmt(e[0], e[0] < 10 ? 1 : 0)}c/${fmt(e[1] / 1e3)}k`).join('  ');
        console.log('passes: ' + line(pass)); console.log('owners: ' + line(own));
        console.log('top draws:'); for (const [k, e] of Object.entries(r.by).sort((x, y) => y[1][1] - x[1][1]).slice(0, +(o.top ?? 16))) console.log(`  ${pad(k, 62)} ${lp(fmt(e[0], 1), 6)} c ${lp(fmt(e[1] / 1e3, 1), 8)} k`);
        console.log('full screen: ' + r.fs.sort((x, y) => y.n * y.w * y.h * (y.tex * 4 + y.op) - x.n * x.w * x.h * (x.tex * 4 + x.op)).map(f => `${f.name} ${f.w}x${f.h} x${fmt(f.n, 1)} (${f.tex}t ${f.op}op)`).join(', '));
        { const [t, op] = post1080(r); console.log(`post total at 1080p: ${fmt(t)} M texture reads, ${fmt(op, 2)} G ops per frame`); }
        console.log('CPU ms (avg/max): ' + Object.entries(r.cpu).sort((x, y) => y[1][0] - x[1][0]).filter(e => e[1][1] > .03).map(([k, e]) => `${k} ${e[0].toFixed(2)}/${e[1].toFixed(1)}`).join('  ') + `   total ${r.ms.toFixed(1)}   heap ${fmt(r.heap / 1024)} KB/frame`);
        console.log('uploads: ' + (Object.entries(r.up).sort((x, y) => y[1][1] - x[1][1]).slice(0, 10).map(([k, e]) => `${k} x${e[0].toFixed(1)} ${fmt(e[1] / 1024, 1)}KB`).join(', ') || 'none') + `   readbacks: ${JSON.stringify(r.read)}   mip gens ${r.mips.toFixed(1)}   lights: ${r.lights}`);
        if (cdp) { const { profile } = await cdp.send('HeapProfiler.stopSampling'), f = {}; (function w(n) { const s = n.selfSize; if (s) { const k = `${n.callFrame.functionName || 'anon'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`; f[k] = (f[k] ?? 0) + s; } n.children.forEach(w); })(profile.head); console.log('allocations: ' + Object.entries(f).filter(([k]) => !/perf|^\(/.test(k)).sort((x, y) => y[1] - x[1]).slice(0, 14).map(([k, s]) => `${k} ${fmt(s / 1024)}KB`).join(', ')); }
      }
      const seen = new Map(); for (const vn of views) for (const m of out[q][vn].mats) seen.set(m.name, m); console.log('\nsurface shader weight (static, both branch sides): ' + [...seen.values()].sort((x, y) => (y.tex * 4 + y.op) - (x.tex * 4 + x.op)).slice(0, 14).map(m => `${m.name} ${m.tex}t ${m.op}op ${m.samplers}smp`).join(', '));
      const t = out[q].textures = await p.evaluate(texReport); console.log(`textures: ${t.n}, ${fmt(t.total / 1048576)} MB at ${W}x${H} (targets grow with resolution)`); console.log(t.top.map(x => `  ${lp(x.mb, 6)} MB ${pad(x.size, 14)} ${x.name}`).join('\n'));
    } finally { await b.close(); }
  }
  console.log('\n| quality | view | calls avg | calls worst | k tris avg | k tris worst | post Mtexel @1080p | JS ms |\n|---|---|---|---|---|---|---|---|'); for (const [q, v, r] of rows) console.log(`| ${q} | ${v} | ${fmt(r.calls)} | ${r.maxCalls} | ${fmt(r.tris / 1e3)} | ${fmt(r.maxTris / 1e3)} | ${fmt(post1080(r)[0])} | ${r.ms.toFixed(1)} |`);
  if (o.json) fs.writeFileSync(o.json, JSON.stringify(out, (k, v) => v instanceof Set ? undefined : v));
} finally { srv.kill(); }
