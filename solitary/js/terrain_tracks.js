// Footprints and wheel ruts: a toroidal 24 m window (1.2 cm / texel) that follows the player. Old prints are remembered and
// redrawn when the window comes back to them. RG = slope, B = height (0.5 = undisturbed), A = disturbance.
import * as THREE from 'three';
const SIZE = 24, CELLS = 16, CELL = SIZE / CELLS, HALF = SIZE / 2;

function stampTexture() { // left half boot (right foot), right half wheel; heights in metres, then slopes
  const W = 512, H = 512, h = new Float32Array(W * H), a = new Float32Array(W * H), px = [.42 / 256, .42 / 512];
  let s = 1; const rnd = () => (s = Math.imul(s, 48271) % 2147483647, (s & 0xffffff) / 0xffffff); const nz = new Float32Array(128 * 128).map(() => rnd() - .5);
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, A = (a, b) => nz[(a & 127) + (b & 127) * 128]; return (A(i, j) * (1 - u) + A(i + 1, j) * u) * (1 - v) + (A(i, j + 1) * (1 - u) + A(i + 1, j + 1) * u) * v; };
  const ss = (e0, e1, x) => { x = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return x * x * (3 - 2 * x); };
  for (let j = 0; j < H; j++) for (let i = 0; i < 256; i++) { // boot, metres: x across (+out), y toward the toe
    const x = (i + .5 - 128) * px[0], y = -(j + .5 - 256) * px[1];
    // sole outline as union of ellipses; suit overboot is wide: 13.5 cm x 33 cm
    const fore = Math.hypot((x - .006) / .068, (y - .065) / .102) - 1, heel = Math.hypot((x + .004) / .054, (y + .105) / .062) - 1, mid = Math.max(Math.abs(x + .001) / .047 - 1, Math.abs(y + .03) / .09 - 1);
    let d = Math.min(fore * .068, heel * .054); d = Math.min(d, mid * .047); d += noise(i * .06, j * .06) * .006;
    const inside = 1 - ss(-.006, .004, d);
    const yy = y + .10 * Math.abs(x) * (y > -.05 ? 1 : 0); const bar = ((yy / .0235) % 1 + 1) % 1; const lug = ss(.10, .22, bar) * (1 - ss(.62, .76, bar)) * ss(.004, .010, -d) * (Math.abs(y + .035) < .014 ? 0 : 1) * (Math.abs(x) < .004 && y > -.02 ? 0 : 1);
    const rim = Math.exp(-Math.pow((d - .012) / .010, 2)) * (.6 + noise(i * .11 + 40, j * .055) * 1.6 + .4 * ss(-.1, .12, y));
    h[j * W + i] = -inside * (.013 + .004 * ss(.02, .13, y) + .004 * ss(-.08, -.15, y)) - lug * .008 + rim * .010 + noise(i * .3, j * .15) * .0022 * (inside + rim);
    a[j * W + i] = Math.max(inside, .85 * (1 - ss(.012, .034, d)));
  }
  for (let j = 0; j < H; j++) for (let i = 256; i < W; i++) { // wheel: .44 m wide, .44 m long repeat, chevron grousers
    const x = (i + .5 - 384) * .52 / 256, y = -(j + .5 - 256) * .50 / 512, d = Math.abs(x) - .19 + noise(i * .05, j * .03) * .012, inside = 1 - ss(-.012, .008, d);
    const c = (((y + Math.abs(x) * .35) / .0625) % 1 + 1) % 1, bar = ss(.0, .12, c) * (1 - ss(.22, .42, c)), rim = Math.exp(-Math.pow((d - .02) / .016, 2)) * (.8 + noise(i * .09, j * .05) * 1.6);
    h[j * W + i] = -inside * .016 - bar * inside * .013 + rim * .014 + noise(i * .25, j * .12) * .003 * inside; const end = 1 - ss(.225, .25, Math.abs(y)); a[j * W + i] = Math.max(inside, .8 * (1 - ss(.016, .05, d))) * end;
  }
  const out = new Uint8Array(W * H * 4), S = .25; // slope encoded *S
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const L = i < 256 ? 0 : 256, sx = i < 256 ? .42 / 256 : .52 / 256, sy = i < 256 ? .42 / 512 : .50 / 512, I = k => Math.min(L + 255, Math.max(L, k)), J = k => Math.min(H - 1, Math.max(0, k)), k = (j * W + i) * 4;
    const gx = (h[j * W + I(i + 1)] - h[j * W + I(i - 1)]) / (2 * sx), gy = -(h[J(j + 2) * W + i] - h[J(j - 2) * W + i]) / (4 * sy);
    out[k] = Math.min(255, Math.max(0, (gx * S * 1.0 + .5) * 255)); out[k + 1] = Math.min(255, Math.max(0, (gy * S + .5) * 255)); out[k + 2] = Math.min(255, Math.max(0, (h[j * W + i] / .06 + .5) * 255)); out[k + 3] = a[j * W + i] * 255;
  }
  const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.UnsignedByteType); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.flipY = false; t.needsUpdate = true; return t;
}

export function createTracks(G) {
  const RES = { low: 1024, medium: 1024, high: 2048, ultra: 2048 }[G.quality] ?? 2048, r = G.renderer;
  const rt = new THREE.WebGLRenderTarget(RES, RES, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
  const center = new THREE.Vector4(0, 0, HALF, SIZE), MAX = 4000, BATCH = 128, all = [], pending = []; let head = 0;
  const owner = new Int32Array(CELLS * CELLS * 2).fill(-99999);
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  const ia = new THREE.InstancedBufferAttribute(new Float32Array(BATCH * 4), 4), ib = new THREE.InstancedBufferAttribute(new Float32Array(BATCH * 4), 4); geo.setAttribute('aP', ia); geo.setAttribute('aK', ib);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uS: { value: stampTexture() }, uO: { value: new THREE.Vector4() } }, depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    vertexShader: `attribute vec4 aP, aK; uniform vec4 uO; varying vec2 vU; varying vec4 vR; varying float vK;
      void main(){ vec2 f = aP.zw, s = vec2(-f.y, f.x); vec2 w = aP.xy + s * position.x * aK.x * aK.z + f * position.y * aK.y; vU = vec2((position.x * .5 + .5) * .496 + .002 + aK.w * .5, .5 - position.y * .5); vR = vec4(s * aK.z, f); vK = aK.w; gl_Position = vec4((w - uO.xy) * uO.z * 2. - 1., 0., 1.); }`,
    fragmentShader: `uniform sampler2D uS; varying vec2 vU; varying vec4 vR; void main(){ vec4 t = texture2D(uS, vU); vec2 g = t.rg * 2. - 1.; g = (vR.xy * g.x + vR.zw * g.y); float a = t.a; gl_FragColor = vec4((g * .5 + .5) * a, t.b * a, a); }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; const scene = new THREE.Scene(), cam = new THREE.Camera(); scene.add(mesh);
  const px = RES / CELLS, cc = new THREE.Color(), sv = { cc: new THREE.Color() };
  const near = (s, cx, cz) => s.x + .4 > cx && s.x - .4 < cx + CELL && s.z + .4 > cz && s.z - .4 < cz + CELL;
  function draw(ix, iz, list, clear) { // world cell -> wrapped texture cell
    const tx = ((ix % CELLS) + CELLS) % CELLS, tz = ((iz % CELLS) + CELLS) % CELLS, ox = ix * CELL, oz = iz * CELL;
    rt.viewport.set(tx * px, tz * px, px, px); rt.scissor.set(tx * px, tz * px, px, px); rt.scissorTest = true; r.setRenderTarget(rt);
    if (clear) r.clear(true, false, false);
    const L = list.filter(s => near(s, ox, oz)); mat.uniforms.uO.value.set(ox, oz, 1 / CELL, 0);
    for (let k = 0; k < L.length; k += BATCH) {
      const n = Math.min(BATCH, L.length - k);
      for (let i = 0; i < n; i++) { const s = L[k + i]; ia.array.set([s.x, s.z, s.dx, s.dz], i * 4); ib.array.set(s.w ? [.26, .25, 1, 1] : [.21, .21, s.m, 0], i * 4); }
      ia.needsUpdate = ib.needsUpdate = true; geo.instanceCount = n; r.render(scene, cam);
    }
  }
  function add(x, z, dx, dz, kind = 'bootR') {
    const l = Math.hypot(dx, dz) || 1, s = { x, z, dx: dx / l, dz: dz / l, m: kind === 'bootL' ? -1 : 1, w: kind === 'wheel' ? 1 : 0 };
    if (s.w) for (let i = 1; i <= 16 && i <= all.length; i++) { const q = all[(head - i + all.length) % all.length]; if (q?.w && Math.hypot(q.x - x, q.z - z) < .3) return; }
    if (all.length < MAX) all.push(s); else all[head % MAX] = s; head = (head + 1) % MAX || (all.length < MAX ? all.length : 0); pending.push(s);
  }
  function update() {
    const p = G.player?.pos ?? G.rover?.pos ?? G.camera.position, seat = G.player?.object ? p : G.camera.position;
    const ci = Math.floor(seat.x / CELL), cj = Math.floor(seat.z / CELL); center.x = (ci + .5) * CELL; center.y = (cj + .5) * CELL;
    const dirty = [];
    for (let j = -CELLS / 2 + 1; j <= CELLS / 2; j++) for (let i = -CELLS / 2 + 1; i <= CELLS / 2; i++) {
      const x = ci + i, z = cj + j, k = ((((z % CELLS) + CELLS) % CELLS) * CELLS + (((x % CELLS) + CELLS) % CELLS)) * 2;
      if (owner[k] !== x || owner[k + 1] !== z) { owner[k] = x; owner[k + 1] = z; dirty.push(x, z); }
    }
    if (!dirty.length && !pending.length) return;
    const pt = r.getRenderTarget(), pa = r.autoClear, al = r.getClearAlpha(), pm = r.shadowMap.autoUpdate; r.getClearColor(sv.cc); r.autoClear = false; r.shadowMap.autoUpdate = false; r.setClearColor(cc.setRGB(.5, .5, .5, THREE.LinearSRGBColorSpace), 0);
    const g = rt.texture.generateMipmaps; rt.texture.generateMipmaps = false;
    for (let i = 0; i < dirty.length; i += 2) draw(dirty[i], dirty[i + 1], all, true);
    if (pending.length) { const seen = new Set(); for (const s of pending) for (const a of [-.4, .4]) for (const b of [-.4, .4]) { const x = Math.floor((s.x + a) / CELL), z = Math.floor((s.z + b) / CELL), key = x + ',' + z; if (seen.has(key)) continue; seen.add(key); const k = ((((z % CELLS) + CELLS) % CELLS) * CELLS + (((x % CELLS) + CELLS) % CELLS)) * 2; if (owner[k] === x && owner[k + 1] === z && !dirtyHas(dirty, x, z)) draw(x, z, pending, false); } pending.length = 0; }
    rt.texture.generateMipmaps = g; rt.scissorTest = false; rt.viewport.set(0, 0, RES, RES);
    r.setRenderTarget(rt); r.properties?.get; const gl = r.getContext(), tp = r.properties.get(rt.texture).__webglTexture; if (tp) { r.state.bindTexture(gl.TEXTURE_2D, tp); gl.generateMipmap(gl.TEXTURE_2D); r.state.unbindTexture(); }
    r.setRenderTarget(pt); r.autoClear = pa; r.shadowMap.autoUpdate = pm; r.setClearColor(sv.cc, al);
  }
  const dirtyHas = (d, x, z) => { for (let i = 0; i < d.length; i += 2) if (d[i] === x && d[i + 1] === z) return true; return false; };
  return { texture: rt.texture, center, add, update, list: all };
}
