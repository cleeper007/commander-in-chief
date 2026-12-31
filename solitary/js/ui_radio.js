// Aiming the dish by hand, and the slow conversation that follows.
import { h, clamp } from './ui.js';
const D2R = Math.PI / 180;
const sep = (a, b) => Math.acos(clamp(Math.sin(a.el * D2R) * Math.sin(b.el * D2R) + Math.cos(a.el * D2R) * Math.cos(b.el * D2R) * Math.cos((a.az - b.az) * D2R), -1, 1)) / D2R;
/** power pattern of a 60 cm dish at 8.4 GHz: 4.2 degree beam, first ring about 17 dB down */
export function beam(off) { const u = off / 4.2 * 3.2; if (u < 1e-3) return 1; const v = u; const j = bess1(v) / v * 2; return j * j; }
function bess1(x) { // J1, Abramowitz and Stegun 9.4.4 and 9.4.6
  if (x < 3) { const t = (x / 3) ** 2; return x * (.5 + t * (-.56249997 + t * (.21093573 + t * (-.03954289 + t * (.00443319 + t * (-.00031761 + t * .00001109)))))); }
  const t = 3 / x, f = .79788456 + t * (.00000156 + t * (.01659667 + t * (.00017105 + t * (-.00249511 + t * (.00113653 - t * .00020033))))), th = x - 2.35619449 + t * (.12499612 + t * (.0000565 + t * (-.00637879 + t * (.00074348 + t * (.00079824 - t * .00029166))))); return f * Math.cos(th) / Math.sqrt(x);
}

export function createDish(G, U) {
  const cv = h('canvas'), stat = h('p'), touch = document.body.classList.contains('touch'); const cx = cv.getContext('2d');
  const el = h('div.dish', cv, h('div.read', h('h1', 'Find the ship'), stat), h('button.x', { onclick: () => U.close('dish') }, 'Step away'), h('p.hint', touch ? 'Drag to swing the dish. Hold still when the spike stands up.' : 'Drag, or W A S D, to swing the dish. Shift for fine steps. Hold still when the spike stands up.'));
  let rs = (G.time.sol * 9301 + 49297) % 233280; const rnd = () => (rs = (rs * 9301 + 49297) % 233280) / 233280;
  // wayfarer sits low in the north west; the prediction dates from before the airburst
  const pred = { az: 312, el: 27, w: 25, h: 12 }, ship = { az: pred.az + (rnd() - .5) * 32, el: pred.el + (rnd() - .5) * 13 };
  if (Math.hypot((ship.az - pred.az) / 16, (ship.el - pred.el) / 6.5) < .55) ship.az = pred.az + 11 * (rnd() < .5 ? -1 : 1);
  const d = G.sun?.dir, sun = d ? { az: (Math.atan2(d.x, -d.z) / D2R + 360) % 360, el: Math.asin(clamp(d.y, -1, 1)) / D2R } : { az: 200, el: 50 };
  const aim = { az: 284, el: 12, vaz: 0, vel: 0 }, keys = new Set(), trail = new Map(); let t = 0, sig = 0, lock = 0, done = 0, best = 0, saidSun = 0, saidLobe = 0, drag = null, W = 0, H = 0;
  const VIEW = { az0: 268, az1: 356, el0: 0, el1: 52 };
  const kd = e => { const k = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'f', ShiftRight: 'f' }[e.code]; if (k) { keys.add(k); return true; } return e.code === 'Space'; }, ku = e => { const k = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'f', ShiftRight: 'f' }[e.code]; if (k) keys.delete(k); }; addEventListener('keyup', ku);
  const spanX = () => W < 700 ? 52 : VIEW.az1 - VIEW.az0;
  const px = a => { const s = spanX(), c = W < 700 ? clamp(aim.az, VIEW.az0 + s / 2, VIEW.az1 - s / 2) : (VIEW.az0 + VIEW.az1) / 2; return W / 2 + (a - c) / s * W * .92; }, base = () => H * (H < 520 ? .7 : .66), ppd = () => W * .92 / spanX(), py = e => base() - e * Math.min(ppd(), (base() - (H < 520 ? 24 : 96)) / 46);
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY }; }); cv.addEventListener('pointermove', e => { if (!drag || done) return; aim.vaz += (e.clientX - drag.x) / ppd() * 5.5; aim.vel -= (e.clientY - drag.y) / ppd() * 5.5; drag = { x: e.clientX, y: e.clientY }; }); for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { drag = null; });
  const A = G.audio; try { A?.loop?.('radio_static', true, { vol: .5 }); A?.loop?.('radio_tone', true, { vol: .5 }); A?.loop?.('dish_motor', true, { vol: 0 }); } catch { /* optional */ }
  if (G.shot) { aim.az = ship.az + 1.3; aim.el = ship.el - .8; }
  function sample(dt) {
    const wob = .22; const s = { az: ship.az + Math.sin(t * .31) * wob, el: ship.el + Math.sin(t * .23 + 2) * wob * .7 }; sig = beam(sep(aim, s)); const ds = sep(aim, sun), solar = ds < 14 ? Math.exp(-((ds / 3.2) ** 2)) : 0; if (solar > .3 && !saidSun) { saidSun = 1; G.missions?.debug.say('sidesun'); }
    if (sig > .008 && sig < .03 && sep(aim, s) > 4.6 && !saidLobe && t > 6) { saidLobe = 1; G.missions?.debug.say('sidelobe'); }
    const k = `${Math.round(aim.az / 1.1)}_${Math.round(aim.el / 1.1)}`; trail.set(k, Math.max(trail.get(k) ?? 0, Math.max(0, 1 + Math.log10(Math.max(sig, 1e-3)) / 2.4))); best = Math.max(best, sig); return solar;
  }
  function draw(solar) {
    const r = el.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio); if (r.width < 40 || r.height < 160) return; if (W !== r.width || H !== r.height) { W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; } cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H); cx.font = '13px B612,sans-serif'; cx.textBaseline = 'middle'; cx.textAlign = 'center'; cx.shadowColor = 'rgba(19,12,8,.8)'; cx.shadowBlur = 5;
    const bone = a => `rgba(241,234,220,${a})`;
    for (let e = 0; e <= 45; e += 15) { cx.strokeStyle = bone(e ? .2 : .5); cx.lineWidth = 1; cx.beginPath(); cx.moveTo(W * .03, py(e)); cx.lineTo(W * .97, py(e)); cx.stroke(); cx.fillStyle = bone(.75); if (e) { cx.textAlign = 'right'; cx.fillText(`${e}°`, W * .97, py(e) - 10); cx.textAlign = 'center'; } }
    for (let a = 270; a <= 355; a += 15) { const x = px(a); if (x < 0 || x > W) continue; cx.strokeStyle = bone(.14); cx.beginPath(); cx.moveTo(x, py(0)); cx.lineTo(x, py(45)); cx.stroke(); cx.fillStyle = bone(.75); cx.fillText({ 270: 'W', 315: 'NW' }[a] ?? `${a}°`, x, py(0) + 16); }
    cx.setLineDash([5, 6]); cx.strokeStyle = bone(.6); cx.lineWidth = 1.4; cx.beginPath(); cx.ellipse(px(pred.az), py(pred.el), pred.w * ppd(), py(0) - py(pred.h), 0, 0, 7); cx.stroke(); cx.setLineDash([]); cx.fillStyle = bone(.85); cx.fillText(`Where they should be, by numbers ${Math.max(1, G.time.sol - 212)} sols old`, px(pred.az), py(pred.el + pred.h) - 14);
    cx.shadowBlur = 0; for (const [k, v] of trail) { const [a, e] = k.split('_').map(Number); cx.fillStyle = v > .02 ? `rgba(219,227,90,${.25 + v * .7})` : bone(.24); cx.beginPath(); cx.arc(px(a * 1.1), py(e * 1.1), 1.6 + v * 7, 0, 7); cx.fill(); }
    if (sun.az > 262 && sun.el > 0 && sun.el < 48) { cx.strokeStyle = bone(.8); cx.beginPath(); cx.arc(px(sun.az), py(sun.el), 9, 0, 7); cx.stroke(); cx.fillStyle = bone(.85); cx.fillText('Sun', px(sun.az), py(sun.el) + 22); }
    // beam ring
    const X = px(aim.az), Y = py(aim.el), R = Math.max(13, 2.1 * ppd()); cx.shadowBlur = 5; cx.lineWidth = 2; cx.strokeStyle = '#fffaf0'; cx.beginPath(); cx.arc(X, Y, R, 0, 7); cx.stroke(); for (const q of [0, 1, 2, 3]) { const c = Math.cos(q * 1.5708), s = Math.sin(q * 1.5708); cx.beginPath(); cx.moveTo(X + c * R, Y + s * R); cx.lineTo(X + c * (R + 9), Y + s * (R + 9)); cx.stroke(); }
    if (lock > 0) { cx.strokeStyle = '#dbe35a'; cx.lineWidth = 5; cx.beginPath(); cx.arc(X, Y, R + 5, -1.5708, -1.5708 + clamp(lock) * 6.2832); cx.stroke(); }
    // spectrum: noise floor with the carrier standing out of it
    const x0 = W * .06, x1 = W * .94, yb = H - (H < 520 ? 46 : W < 700 ? 92 : 62), hh = Math.min(H * .2, 150), n = 190, cen = .56 + .012 * Math.sin(t * .4), db = Math.max(0, 1 + Math.log10(Math.max(sig, 1e-3)) / 2.6); cx.lineWidth = 1.6; cx.strokeStyle = db > .75 ? '#dbe35a' : '#f1eadc'; cx.beginPath();
    for (let i = 0; i <= n; i++) { const f = i / n, no = (Math.sin(i * 12.99 + t * 37) * 43758.5 % 1 + 1) % 1, y = .06 + .1 * no * (1 - .5 * db) + solar * (.34 + .2 * no) + db * Math.exp(-(((f - cen) / .0085) ** 2)) * .92; const xx = x0 + (x1 - x0) * f, yy = yb - clamp(y) * hh; i ? cx.lineTo(xx, yy) : cx.moveTo(xx, yy); } cx.stroke(); cx.fillStyle = bone(.75); cx.textAlign = 'left'; cx.fillText('8.4 GHz', x0, yb + 14); cx.textAlign = 'right'; cx.fillText(sig > .001 ? `${(10 * Math.log10(sig)).toFixed(0).replace('-', '\u2212')} dB` : 'noise', x1, yb + 14);
  }
  return { el, nofocus: true, key: kd, close() { removeEventListener('keyup', ku); for (const n of ['radio_static', 'radio_tone', 'dish_motor']) A?.loop?.(n, false); if (G.survival) G.survival.ease = 1; G.setpieces?.dishCam?.(false); },
    update(dt) {
      if (!t) { G.setpieces?.dishCam?.(true); if (G.survival) G.survival.ease = .25; } t += dt; if (!done) { const f = keys.has('f') ? .28 : 1, acc = 60 * f; aim.vaz += ((keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0)) * acc * dt; aim.vel += ((keys.has('u') ? 1 : 0) - (keys.has('d') ? 1 : 0)) * acc * .8 * dt; const damp = Math.exp(-dt * 5.5); aim.vaz *= damp; aim.vel *= damp; aim.az = clamp(aim.az + aim.vaz * dt, VIEW.az0, VIEW.az1); aim.el = clamp(aim.el + aim.vel * dt, 1, 46); }
      const solar = sample(dt), sp = Math.hypot(aim.vaz, aim.vel); draw(solar); A?.set?.('signalStrength', clamp(1 + Math.log10(Math.max(sig, 1e-3)) / 2.6)); A?.loop?.('dish_motor', true, { vol: clamp(sp / 14) * .6 }); G.setpieces?.aimDish?.(aim.az, aim.el);
      const txt = done ? 'Carrier locked.' : sig > .5 ? 'That is them. Hold it there.' : sig > .05 ? 'Close. The spike should stand up.' : solar > .3 ? 'Only the sun.' : sig > .004 ? 'Something faint. An echo, or the edge of them.' : best > .05 ? 'Lost it. The bright dots remember where it was.' : 'Sweep the dashed patch of sky. The dish hears about four degrees at a time.'; if (stat.textContent !== txt) stat.textContent = txt;
      if (!done) { lock = sig > .5 && sp < 9 ? lock + dt / 2.4 : Math.max(0, lock - dt * .8); if (lock >= 1 && !G.shot) { done = .01; A?.play?.('radio_lock'); G.missions?.signal('aligned'); } } else if ((done += dt) > 1.8) { U.close('dish', true); U.open('radio', { script: 'contact' }); }
    } };
}

export function createRadio(G, U, { script = 'contact', fast = false } = {}) {
  const M = G.missions, src = M.RADIO[script], tape = h('div.tape', { 'aria-live': 'polite' }), pulse = h('i'), way = h('div.way', pulse, h('span', src.who), h('span', 'You')), ch = h('div.ch'), el = h('div.radio', { role: 'dialog', 'aria-label': 'Radio' }, h('div', tape, way, ch)); let queue = src.lines.slice(), dead = false; const timers = new Set(); let chosen = null;
  const wait = s => new Promise(r => { if (fast) return r(); let id; const go = () => { timers.delete(rec); r(); }; const rec = { left: s, go }; timers.add(rec); });
  const line = (cls, t) => { const p = h('p.' + cls, M.fill(t)); tape.append(p); while (tape.children.length > 9) tape.firstChild.remove(); return p; };
  const delay = clamp(M.range().delay, .8, 6); let fly = null;
  const send = (dir, dur) => { fly = { dir, t: 0, dur }; return wait(dur).then(() => { fly = null; pulse.style.opacity = 0; }); };
  const read = t => Math.max(1.6, t.split(' ').length * .26);
  const pick = opts => new Promise(r => { ch.replaceChildren(...opts.map((o, i) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return h('button.lnk', { onclick: () => { ch.replaceChildren(); r([v, t]); } }, M.fill(t)); })); if (fast) return; requestAnimationFrame(() => ch.querySelector('button')?.focus({ preventScroll: true })); });
  async function run() {
    await wait(.8); while (queue.length && !dead) { const q = queue.shift(); if (q.ready) { const n = M.readyN?.() ?? 5; if (n < q.ready[0] || n > q.ready[1]) continue; }
      if (q.sys) { line('sys', q.sys); await wait(1.8); }
      else if (q.them) { await send(-1, delay); G.audio?.play?.('transmission'); line('them', q.them); await wait(read(q.them)); }
      else if (q.us) { if (fast && !queue.some(k => k.us)) { await pick(q.us); return; } const [, t] = fast ? [0, q.us[0]] : await pick(q.us); line('us', t); G.audio?.play?.('radio_beep'); await wait(.5); await send(1, delay); }
      else if (q.cross) { line('them', q.cross[0]); line('us', q.cross[0]); await wait(1.6); await send(1, delay * .8); line('them', q.cross[1]); line('us', q.cross[1]); await wait(1.8); line('them', q.cross[2]); await wait(1.4); }
      else if (q.ask) { const [v, t] = await pick(q.ask); chosen = v; line('us', t); await wait(.5); await send(1, delay); queue.unshift(...src[v]); }
      else if (q.decide) { const [v, t] = await pick(q.decide); chosen = v; line('us', t); await wait(.6); await send(1, delay); queue.push(...src[v]); }
    }
    if (dead) return; await wait(1.2); ch.replaceChildren(h('button.btn', { onclick: () => { U.close('radio'); } }, script === 'burn' ? 'Sit down for a minute' : 'Put the radio down')); ch.firstChild.focus({ preventScroll: true }); fin = true;
  }
  let fin = false; G.setpieces?.dishCam?.(script === 'contact');
  const s = { el, esc: () => { if (fin) U.close('radio'); }, key: e => { if (e.code === 'Space' && !fin && !ch.children.length) { for (const r of timers) r.left = 0; return true; } },
    close() { dead = true; if (G.survival) G.survival.ease = 1; G.setpieces?.dishCam?.(false); if (fin) { if (script === 'contact') M.signal('contact'); else if (script === 'burn') M.signal('burn', chosen); else M.signal('call', chosen); } },
    update(dt) { if (G.survival) G.survival.ease = .15; for (const r of [...timers]) if ((r.left -= dt) <= 0) r.go(); if (fly) { fly.t += dt; const k = clamp(fly.t / fly.dur); pulse.style.opacity = 1; pulse.style.left = `${(fly.dir > 0 ? 1 - k : k) * 100}%`; } } };
  run(); return s;
}
