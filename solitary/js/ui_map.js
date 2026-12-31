// The map: a shaded relief plate computed once from the real terrain heights, with ink contours, and live marks on top.
import { h, clamp, fmtDist } from './ui.js';

export function createMap(G, U) {
  const HALF = 1950, N = innerWidth < 800 ? 700 : 1300; let plate = null, job = null;
  // The plate is built by a generator that yields often, so it can be spread over idle frames.
  function* build() {
    const W = N + 2, s = 2 * HALF / N, H = new Float32Array(W * W); let lo = 1e9, hi = -1e9;
    for (let j = 0; j < W; j++) { const z = -HALF + (j - .5) * s; for (let i = 0; i < W; i++) { const v = H[j * W + i] = G.terrain.height(-HALF + (i - .5) * s, z); if (v < lo) lo = v; if (v > hi) hi = v; } yield; }
    // contours follow a softened surface, otherwise every pebble draws its own ring on the flats
    const B = new Float32Array(W * W), tmp = new Float32Array(W * W), R = Math.round(17 / s);
    for (let j = 0; j < W; j++) { let a = 0, n = 0; const o = j * W; for (let k = 0; k < R; k++) { a += H[o + k]; n++; } for (let i = 0; i < W; i++) { if (i + R < W) { a += H[o + i + R]; n++; } if (i - R - 1 >= 0) { a -= H[o + i - R - 1]; n--; } tmp[o + i] = a / n; } if (!(j % 16)) yield; }
    { const a = new Float64Array(W); let n = 0; for (let k = 0; k < R; k++) { for (let i = 0; i < W; i++) a[i] += tmp[k * W + i]; n++; } for (let j = 0; j < W; j++) { if (j + R < W) { const q = (j + R) * W; for (let i = 0; i < W; i++) a[i] += tmp[q + i]; n++; } if (j - R - 1 >= 0) { const q = (j - R - 1) * W; for (let i = 0; i < W; i++) a[i] -= tmp[q + i]; n--; } for (let i = 0; i < W; i++) B[j * W + i] = a[i] / n + 4.3; if (!(j % 16)) yield; } }
    // equalised hypsometric tint, so the crater floor is not one flat tone
    const hist = new Float64Array(512); for (let i = 0; i < H.length; i += 3) hist[Math.min(511, Math.floor((H[i] - lo) / (hi - lo) * 512))]++; let c = 0, tot = H.length / 3; const rk = hist.map(v => (c += v) / tot);
    const stops = [[0, 74, 47, 33], [.3, 128, 82, 54], [.55, 176, 122, 83], [.8, 208, 163, 118], [1, 233, 203, 163]], tint = t => { let i = 0; while (i < stops.length - 2 && t > stops[i + 1][0]) i++; const a = stops[i], b = stops[i + 1], k = clamp((t - a[0]) / (b[0] - a[0])); return [1, 2, 3].map(q => a[q] + (b[q] - a[q]) * k); }, lut = Array.from({ length: 256 }, (_, i) => tint(i / 255));
    const cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d'), im = x.createImageData(N, N), d = im.data, L = [-.52, .66, -.54], lev = (o, st) => { const k = Math.floor(B[o] / st); return k !== Math.floor(B[o + 1] / st) || k !== Math.floor(B[o + W] / st); };
    for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) {
      const o = (j + 1) * W + i + 1, e = H[o], gx = (H[o + 1] - H[o - 1]) / (2 * s) * 2.1, gz = (H[o + W] - H[o - W]) / (2 * s) * 2.1, inv = 1 / Math.sqrt(1 + gx * gx + gz * gz);
      const sh = clamp((-gx * L[0] + L[1] - gz * L[2]) * inv / .99, 0, 1.35), t = (e - lo) / (hi - lo), col = lut[Math.round(clamp(.55 * rk[Math.min(511, Math.floor(t * 512))] + .45 * t) * 255)];
      const m = (.28 + .82 * sh) * (lev(o, 50) ? .5 : lev(o, 10) ? .76 : 1), p = (j * N + i) * 4; d[p] = col[0] * m; d[p + 1] = col[1] * m * .985; d[p + 2] = col[2] * m * .96; d[p + 3] = 255;
    } if (!(j % 8)) yield; }
    x.putImageData(im, 0, 0); plate = cv;
  }
  const slice = ms => { if (plate || !job) return; const t0 = performance.now(); while (performance.now() - t0 < ms) if (job.next().done) { job = null; break; } };
  G.events.on('ready', () => { if (!G.terrain?.height) return; job = build(); const ric = globalThis.requestIdleCallback, idle = d => { slice(ric && d?.timeRemaining ? Math.min(3, Math.max(1, d.timeRemaining())) : 2.5); if (job) ric ? ric(idle, { timeout: 400 }) : setTimeout(idle, 30); }; if (!G.shot || /map/.test(G.params.get('ui') ?? '')) idle(); });

  const view = { x: 0, z: 0, k: 1 };
  return { mount() {
    const cv = h('canvas'), leg = h('div.leg'), el = h('div.mapw', cv, leg, h('div.z', h('button', { 'aria-label': 'Zoom in', onclick: () => zoom(1.5) }, '+'), h('button', { 'aria-label': 'Zoom out', onclick: () => zoom(1 / 1.5) }, '\u2212'), h('button', { 'aria-label': 'Centre on me', onclick: () => { const p = G.player?.pos; if (p) { view.x = p.x; view.z = p.z; } } , html: '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.800"><circle cx="10" cy="10" r="5"/><path d="M10 1v5M10 14v5M1 10h5M14 10h5"/></svg>' })));
    const cx = cv.getContext('2d'); let W = 0, HH = 0, first = true;
    const zoom = (f, px = W / 2, py = HH / 2) => { const s0 = view.k, wx = view.x + (px - W / 2) / s0, wz = view.z + (py - HH / 2) / s0; view.k = clamp(s0 * f, Math.min(W, HH) / (2 * HALF) * .95, 4); view.x = clamp(wx - (px - W / 2) / view.k, -HALF, HALF); view.z = clamp(wz - (py - HH / 2) / view.k, -HALF, HALF); };
    const ptr = new Map(); let pin = 0;
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, e); el.style.cursor = 'grabbing'; }); cv.addEventListener('pointerup', e => { ptr.delete(e.pointerId); pin = 0; el.style.cursor = ''; }); cv.addEventListener('pointercancel', e => { ptr.delete(e.pointerId); pin = 0; });
    cv.addEventListener('pointermove', e => { const o = ptr.get(e.pointerId); if (!o) return; if (ptr.size === 1) { view.x = clamp(view.x - (e.clientX - o.clientX) / view.k, -HALF, HALF); view.z = clamp(view.z - (e.clientY - o.clientY) / view.k, -HALF, HALF); } ptr.set(e.pointerId, e); if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), r = cv.getBoundingClientRect(); if (pin) zoom(d / pin, (a.clientX + b.clientX) / 2 - r.left, (a.clientY + b.clientY) / 2 - r.top); pin = d; } });
    cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * .0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    function fit() { const r = el.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio); if (!r.width) return; W = r.width; HH = r.height; cv.width = W * dpr; cv.height = HH * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); if (first) { first = false; const p = G.player?.pos ?? { x: 0, z: 0 }, o = G.missions?.objective?.()?.pos; let x0 = Math.min(0, p.x), x1 = Math.max(0, p.x), z0 = Math.min(0, p.z), z1 = Math.max(0, p.z); if (o) { x0 = Math.min(x0, o.x); x1 = Math.max(x1, o.x); z0 = Math.min(z0, o.z); z1 = Math.max(z1, o.z); } view.x = (x0 + x1) / 2; view.z = (z0 + z1) / 2; view.k = clamp(Math.min(W / (x1 - x0 + 420), HH / (z1 - z0 + 420)), Math.min(W, HH) / (2 * HALF), 1.3); } }
    const X = x => W / 2 + (x - view.x) * view.k, Z = z => HH / 2 + (z - view.z) * view.k;
    function draw() {
      if (!W) return fit(); cx.fillStyle = '#1a110b'; cx.fillRect(0, 0, W, HH);
      if (plate) { cx.imageSmoothingQuality = 'high'; cx.drawImage(plate, X(-HALF), Z(-HALF), 2 * HALF * view.k, 2 * HALF * view.k); } else { slice(G.shot ? 9000 : 14); cx.fillStyle = '#f1eadc'; cx.font = '16px B612,sans-serif'; cx.fillText('Drawing the relief', 20, 34); }
      cx.font = '14px B612,sans-serif'; cx.textBaseline = 'middle'; const halo = (t, x, y, al = 'left', col = '#fffaf0') => { cx.textAlign = al; cx.lineWidth = 4; cx.strokeStyle = 'rgba(26,17,11,.82)'; cx.lineJoin = 'round'; cx.strokeText(t, x, y); cx.fillStyle = col; cx.fillText(t, x, y); };
      const M = G.missions, st = M?.state, S = G.survival, p = G.player?.pos; if (!M) return;
      // how far half a tank goes, out and back, from the station
      const perM = 1.25 / 2.9 / 50 * 12.5 * (S?.diff.drain ?? 1), R = 44 / perM ; cx.setLineDash([6, 7]); cx.lineWidth = 1.6; cx.strokeStyle = 'rgba(255,250,240,.75)'; cx.beginPath(); cx.arc(X(0), Z(0), R * view.k, 0, 7); cx.stroke(); cx.setLineDash([]);
      if (R * view.k > 60) halo('There and back on one tank', X(0), Z(R) + 14, 'center', '#f1eadc');
      const dot = (q, label, o = {}) => { const x = X(q.x), y = Z(q.z); if (x < -80 || y < -40 || x > W + 80 || y > HH + 40) return; cx.lineWidth = 2.4; cx.strokeStyle = '#1a110b'; cx.fillStyle = o.col ?? '#f1eadc'; cx.beginPath(); if (o.sq) cx.rect(x - 5, y - 5, 10, 10); else if (o.dia) { cx.moveTo(x, y - 9); cx.lineTo(x + 7, y); cx.lineTo(x, y + 9); cx.lineTo(x - 7, y); cx.closePath(); } else cx.arc(x, y, o.r ?? 4.5, 0, 7); cx.stroke(); cx.fill(); if (label) halo(label, x + 12, y, 'left', o.col ?? '#fffaf0'); };
      if (st.idx >= 10 && !st.flags.contact) { cx.beginPath(); M.site.route.forEach((q, i) => i ? cx.lineTo(X(q.x), Z(q.z)) : cx.moveTo(X(q.x), Z(q.z))); cx.lineWidth = 5; cx.strokeStyle = 'rgba(26,17,11,.6)'; cx.stroke(); cx.lineWidth = 2; cx.strokeStyle = '#dbe35a'; cx.stroke(); }
      dot({ x: 0, z: 0 }, 'Cairn Station', { sq: 1 }); if (view.k > .25) dot({ x: -70, z: 60 }, view.k > .5 ? 'Landing pad' : '', { r: 3.5 });
      if (st.idx >= 4) M.site.clay.forEach((q, i) => dot(q, i === 0 || view.k > .45 ? 'Clay' : '', { col: '#7cc8c0' })); if (st.idx >= 6) M.site.pods.forEach((q, i) => { if (!st.pods[i]) dot(q, `Pod ${i + 1}`, { col: '#f2c08a' }); }); if (st.idx >= 7 && !st.flags.ampTaken) dot(M.SOUNDER, 'Ground sounder', { col: '#f2c08a' }); if (st.found.includes('oldrover')) dot(M.site.oldRover, 'Old rover');
      if (st.flags.pantry === 1) dot(M.PANTRY, 'Pantry', { col: '#f2c08a' }); if (st.flags.pantry) for (const c of M.CORES) if (!st.cores.includes(c.id)) { const q = M.posOf(c.id); if (q) dot(q, view.k > .3 ? 'Core site' : '', { r: 3, col: '#cfd6c4' }); }
      if (st.idx >= 9) dot(M.site.relaySite, st.flags.relayUp ? 'Relay' : 'Relay site'); for (const v of M.PLACES) if (st.found.includes(v.id) && v.pos) dot(v.pos, view.k > .3 ? v.name : '', { r: 3 });
      if (G.rover?.pos) dot(G.rover.pos, Math.hypot(G.rover.pos.x, G.rover.pos.z) * view.k > 46 ? 'The Mule' : '', { sq: 1, col: '#cfd6c4' }); const o = M.objective?.(); if (o?.pos) dot(o.pos, null, { dia: 1, col: '#dbe35a' });
      if (p) { const a = G.player.yaw || 0; cx.save(); cx.translate(X(p.x), Z(p.z)); cx.rotate(Math.PI - a); cx.beginPath(); cx.moveTo(0, -11); cx.lineTo(7, 8); cx.lineTo(0, 4); cx.lineTo(-7, 8); cx.closePath(); cx.lineWidth = 3; cx.strokeStyle = '#1a110b'; cx.stroke(); cx.fillStyle = '#fffaf0'; cx.fill(); cx.restore(); }
      // scale bar and north
      const m = [50, 100, 200, 500, 1000].find(v => v * view.k > 70) ?? 1000, bx = 16, by = HH - 46; cx.fillStyle = 'rgba(26,17,11,.6)'; cx.fillRect(bx - 2, by - 3, m * view.k + 4, 7); cx.fillStyle = '#fffaf0'; cx.fillRect(bx, by - 1, m * view.k, 3); leg.textContent = `${fmtDist(m)}. Contours every 10 m. North is up.`;
    }
    const ro = new ResizeObserver(() => fit()); ro.observe(el);
    return { el, fit, update: draw, close: () => ro.disconnect() };
  } };
}
