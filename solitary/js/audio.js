// All sound in SOLITARY is synthesised here: no samples, no requests. Owner: FX. API in docs/NOTES-fx.md
// Pure functions turn numbers into Float32Arrays (they also run in Node for tools/fx/listen.mjs); createAudio mixes them.
const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const SR = 32000;

/* ------------------------------------------------------------------ dsp kit ----------------------- */
class Rng { constructor(s = 1) { this.s = s * 2654435761 >>> 0; } n() { let t = this.s = (this.s + 0x6D2B79F5) | 0; t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; } r(a, b) { return a + (b - a) * this.n(); } s1() { return this.n() * 2 - 1; } }
const buf = sec => new Float32Array(Math.max(1, sec * SR | 0));
const white = (sec, R) => { const o = buf(sec); for (let i = 0; i < o.length; i++) o[i] = R.s1(); return o; };
function pink(sec, R) { const o = buf(sec); let a = 0, b = 0, c = 0, d = 0; for (let i = 0; i < o.length; i++) { const w = R.s1(); a = .997 * a + w * .029; b = .985 * b + w * .032; c = .95 * c + w * .048; d = .82 * d + w * .08; o[i] = (a + b + c + d + w * .03) * 2.2; } return o; }
function brown(sec, R) { const o = buf(sec); let a = 0; for (let i = 0; i < o.length; i++) { a = a * .9985 + R.s1() * .055; o[i] = a; } return o; }
/** state variable filter, f may be a number or fn(t seconds). type lp|hp|bp */
function filt(x, type, f, q = .7, out = x) {
  let a = 0, b = 0; const fn = typeof f === 'function'; let g = 0, k = 1 / q, a1 = 0, a2 = 0, a3 = 0;
  const set = hz => { g = Math.tan(Math.PI * Math.min(hz, SR * .47) / SR); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; }; if (!fn) set(f);
  for (let i = 0; i < x.length; i++) { if (fn && (i & 31) === 0) set(f(i / SR)); const v0 = x[i], v3 = v0 - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b; out[i] = type === 'lp' ? v2 : type === 'bp' ? v1 * k : v0 - k * v1 - v2; }
  return out;
}
const env = (x, fn) => { for (let i = 0; i < x.length; i++) x[i] *= fn(i / SR); return x; };
const gain = (x, g) => { for (let i = 0; i < x.length; i++) x[i] *= g; return x; };
const add = (o, x, at = 0, g = 1) => { const k = at * SR | 0, n = Math.min(x.length, o.length - k); for (let i = 0; i < n; i++) o[k + i] += x[i] * g; return o; };
const ad = (a, d, p = 1) => t => t < a ? t / a : Math.exp(-(t - a) / d) ** p;
const norm = (x, pk = .9) => { let m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); return m > 0 ? gain(x, pk / m) : x; };
const fadeEnds = (x, a = .003, b = .02) => { const A = a * SR | 0, B = b * SR | 0, n = x.length; for (let i = 0; i < A && i < n; i++) x[i] *= i / A; for (let i = 0; i < B && i < n; i++) x[n - 1 - i] *= i / B; return x; };
const sat = (x, d) => { const k = 1 / Math.tanh(d); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * d) * k; return x; };
/** decaying sine bank: modes [[hz, amp, decay s, pitch drop], ...] */
function modes(o, at, list, g = 1, R = null) { for (const [f0, a, d, drop = 0] of list) { const n0 = at * SR | 0, N = Math.min(o.length - n0, d * 7 * SR | 0), f = f0 * (R ? 1 + R.s1() * .015 : 1); let ph = R ? R.n() * .3 : 0; for (let i = 0; i < N; i++) { const t = i / SR; ph += TAU * f * (1 + drop * Math.exp(-t * 60)) / SR; o[n0 + i] += Math.sin(ph) * a * g * Math.exp(-t / d) * Math.min(1, i / 24); } } return o; }
/** seamless loop: overlap-add the tail onto the head with equal power */
function loopify(x, sec) { const f = sec * SR | 0, n = x.length - f, o = x.slice(0, n); for (let i = 0; i < f; i++) { const t = i / f; o[i] = x[i] * Math.sin(t * Math.PI / 2) + x[n + i] * Math.cos(t * Math.PI / 2); } return o; }
/** a shower of short band-passed ticks: the sound of grains */
function grainsOf(sec, R, { rate, f0, f1, d0 = .0006, d1 = .003, amp = 1, pow = 3, q = 2, shape = () => 1 }) {
  const o = buf(sec); let t = 0; while (true) { t += -Math.log(1 - R.n()) / rate; if (t >= sec) break; const e = shape(t); if (e <= 0 || R.n() > e) continue; const n0 = t * SR | 0, f = f0 * Math.pow(f1 / f0, R.n()), d = R.r(d0, d1), a = amp * Math.pow(R.n(), pow) * (0.3 + .7 * e), N = Math.min(o.length - n0, d * 6 * SR | 0), w = TAU * f / SR, ph = R.n() * 6; const k = Math.exp(-1 / (d * SR)); let g = a, nz = 0; for (let i = 0; i < N; i++) { nz = nz * .4 + R.s1() * .6; o[n0 + i] += (Math.sin(ph + w * i) * (1 - 1 / q) + nz / q) * g * Math.min(1, i / 5); g *= k; } } return o;
}
const saw = (f, sec, det = 0) => { const o = buf(sec), fn = typeof f === 'function'; let p = det; for (let i = 0; i < o.length; i++) { const d = (fn ? f(i / SR) : f) / SR; p += d; if (p >= 1) p -= 1; let v = 2 * p - 1; if (p < d) { const t = p / d; v -= t + t - t * t - 1; } else if (p > 1 - d) { const t = (p - 1) / d; v -= t * t + t + t + 1; } o[i] = v; } return o; };

/* ------------------------------------------------------------------ one shots: name -> [variants, fn(R)] */
const thud = (o, at, f, d, g, R) => modes(o, at, [[f, 1, d, .9], [f * 1.9, .35, d * .5, .5], [f * 3.1, .12, d * .3]], g, R);
function footstep(R, s) {
  const o = buf(.62), roll = R.r(.085, .13);
  const S = { // rate, f0, f1, lowpass, thud Hz, thud gain, grain gain, scuff gain
    sand: [2600, 700, 3600, 2500, 62, .55, .50, .55], gravel: [900, 1100, 5200, 5200, 70, .6, .95, .3], bedrock: [260, 1500, 5200, 4200, 88, .95, .45, .30], pad: [1300, 900, 4200, 3600, 76, .8, .55, .35], metal: [90, 2200, 6000, 7000, 96, .8, .15, .16] }[s];
  thud(o, .004, S[4] * R.r(.92, 1.08), .045, S[5], R); thud(o, roll, S[4] * .8, .035, S[5] * .4, R);
  const heel = t => Math.exp(-Math.pow((t - .025) / .022, 2)) + .9 * Math.exp(-Math.pow((t - roll - .03) / .045, 2)) + .35 * Math.exp(-Math.pow((t - roll - .13) / .06, 2));
  const g = grainsOf(.6, R, { rate: S[0], f0: S[1], f1: S[2], d0: .0005, d1: s === 'gravel' ? .005 : .002, shape: heel, pow: s === 'sand' ? 2 : 4, q: s === 'sand' ? 1.3 : 3 }); add(o, filt(g, 'lp', S[3], .6), 0, S[6] * (s === 'gravel' ? 1.5 : 1));
  const n = filt(filt(white(.6, R), 'bp', t => S[3] * (.35 + .25 * Math.sin(t * 9 + 1)), .7), 'lp', S[3], .6); add(o, env(n, t => heel(t) * .8), 0, S[7]);
  if (s === 'gravel') for (let i = 0; i < 3; i++) { const f = R.r(1400, 3200); modes(o, R.r(.02, .24), [[f, .12, .012], [f * 1.63, .07, .008]], R.r(.3, 1), R); }
  if (s === 'metal') { modes(o, .003, [[182, .30, .16], [311, .26, .13], [523, .20, .11], [842, .15, .08], [1390, .10, .06], [2210, .06, .04]], .8, R); modes(o, roll, [[205, .16, .1], [476, .12, .08], [1180, .06, .04]], .7, R); }
  const cl = filt(pink(.6, R), 'bp', 700, .8); add(o, env(cl, t => .10 * Math.exp(-Math.pow((t - .16) / .09, 2))), 0, .6); // suit fabric
  return fadeEnds(norm(sat(o, 1.2), .8), .001, .05);
}
function breath(R, kind, heavy) { // kind in|out. pink noise through vocal-tract formants inside a small hard bubble
  const T = kind === 'in' ? lerp(1.55, .72, heavy) * R.r(.92, 1.1) : lerp(1.95, .82, heavy) * R.r(.92, 1.1), n = pink(T + .12, R), w = white(T + .12, R), o = buf(T + .12), F = kind === 'in' ? [[520, 3, .8], [1450, 4, .75], [2700, 4, .5]] : [[430, 2.5, 1], [1050, 3.5, .55], [2350, 4, .22]];
  const wob = R.n() * 9, src = buf(T + .12); for (let i = 0; i < src.length; i++) src[i] = n[i] * .8 + w[i] * (kind === 'in' ? .30 : .12);
  for (const [f, q, a] of F) add(o, filt(src.slice(), 'bp', t => f * (1 + .10 * Math.sin(t / T * Math.PI + wob) + (kind === 'in' ? .12 * t / T : -.10 * t / T)) * (1 + heavy * .08), q), 0, a);
  if (heavy > .5) { const v = filt(saw(t => (kind === 'in' ? 0 : 118 * (1 - .15 * t / T)) + .01, T + .1), 'bp', 480, 2); env(v, t => (kind === 'in' ? 0 : .05) * Math.sin(Math.PI * clamp(t / T)) ** 2); add(o, v, 0, 1); }
  const pk = kind === 'in' ? .62 : .24; env(o, t => { const u = clamp(t / T); return (u < pk ? smooth(0, pk, u) : 1 - smooth(pk, 1, u) ** .8) * (1 + .18 * Math.sin(t * 23 + wob) * heavy); });
  if (kind === 'in') modes(o, T * .98, [[640, .05, .008], [1730, .025, .005]], .6, R); // demand valve closing
  filt(o, 'hp', 170, .7); return fadeEnds(norm(o, .7), .01, .06);
}
function clank(R, base, bright, d, g = 1) { const r = [1, 1.51, 2.26, 2.93, 3.67, 4.86, 6.13, 7.71, 9.4], o = buf(d * 6 + .1); modes(o, .002, r.map((k, i) => [base * k * R.r(.985, 1.015), (1 / (1 + i * lerp(.9, .25, bright))) * R.r(.6, 1), d / (1 + i * .35)]), g * .5, R); add(o, env(filt(white(.05, R), 'bp', base * 6, .8), ad(.0005, .006)), 0, .5 * g); return o; }
const swish = (R, sec, f, q, e) => env(filt(white(sec, R), 'bp', f, q), e);
const tone = (sec, f, e, h = [1]) => { const o = buf(sec); let p = 0; const fn = typeof f === 'function'; for (let i = 0; i < o.length; i++) { const t = i / SR; p += TAU * (fn ? f(t) : f) / SR; let v = 0; for (let k = 0; k < h.length; k++) if (h[k]) v += h[k] * Math.sin(p * (k + 1)); o[i] = v * e(t); } return o; };
const chime = (o, at, hz, g, d = .5) => modes(o, at, [[hz, 1, d], [hz * 2.01, .22, d * .5], [hz * 3.98, .10, d * .2], [hz * 6.9, .03, d * .07]], g);
const boomR = (R, sec, fLo, fHi, dec) => env(filt(brown(sec, R), 'lp', t => fLo + (fHi - fLo) * Math.exp(-t * 3), .8), t => Math.min(1, t * 200) * Math.exp(-t / dec) * (1 + .5 * Math.sin(t * 7.3) * Math.sin(t * 3.1)));

export const SHOTS = {
  step_sand: [5, R => footstep(R, 'sand')], step_gravel: [5, R => footstep(R, 'gravel')], step_bedrock: [4, R => footstep(R, 'bedrock')], step_pad: [4, R => footstep(R, 'pad')], step_metal: [5, R => footstep(R, 'metal')],
  land: [3, R => { const o = buf(1); thud(o, .003, 47, .09, 1.1, R); thud(o, .05, 60, .05, .4, R); add(o, filt(grainsOf(.9, R, { rate: 3200, f0: 600, f1: 3400, d1: .003, shape: t => Math.exp(-t * 9) + .35 * Math.exp(-Math.pow((t - .35) / .16, 2)), pow: 2 }), 'lp', 2600), 0, .9); add(o, swish(R, .5, 900, .6, ad(.004, .07)), 0, .7); add(o, creak(R, .4), .06, .22); return fadeEnds(norm(sat(o, 1.5), .9)); }],
  jump: [2, R => { const o = buf(.55); add(o, swish(R, .5, 800, .7, t => Math.sin(clamp(t / .32) * Math.PI) ** 2), 0, .5); thud(o, .01, 58, .04, .5, R); add(o, creak(R, .3), .02, .3); add(o, filt(grainsOf(.4, R, { rate: 1500, f0: 700, f1: 3000, shape: t => Math.exp(-t * 14) }), 'lp', 2400), 0, .6); return fadeEnds(norm(o, .6)); }],
  suit_creak: [4, R => fadeEnds(norm(creak(R, R.r(.35, .8)), .5), .01, .05)],
  rustle: [4, R => { const T = R.r(.35, .7), o = swish(R, T, t => 1100 + 500 * Math.sin(t * 13), .5, t => Math.sin(clamp(t / T) * Math.PI) * (0.6 + .4 * Math.sin(t * 37 + R.s % 5))); filt(o, 'lp', 3000); return fadeEnds(norm(o, .4), .02, .06); }],
  pickup: [2, R => { const o = buf(.45); add(o, swish(R, .2, 1600, .8, ad(.01, .05)), 0, .4); modes(o, .03, [[420, .4, .02], [1130, .25, .014], [2350, .1, .008]], .9, R); thud(o, .035, 110, .025, .5, R); return fadeEnds(norm(o, .6)); }],
  place: [2, R => { const o = buf(.6); thud(o, .002, 92, .04, .8, R); add(o, clank(R, 380, .3, .03), .003, .5); add(o, clank(R, 520, .4, .02), .075, .25); return fadeEnds(norm(o, .7)); }],
  drop: [2, R => { const o = buf(.9); thud(o, .002, 66, .07, 1, R); add(o, clank(R, 230, .3, .07), .004, .6); thud(o, .19, 82, .04, .4, R); add(o, clank(R, 260, .3, .05), .192, .25); add(o, grainsOf(.4, R, { rate: 900, f0: 900, f1: 3500, shape: t => Math.exp(-t * 12) }), .01, .5); return fadeEnds(norm(o, .8)); }],
  hammer: [4, R => { const o = buf(.9); thud(o, .001, 120, .03, .9, R); modes(o, .001, [[912, .5, .11], [2374, .4, .09], [3820, .25, .05], [5930, .12, .03]], R.r(.6, .8), R); add(o, env(filt(white(.03, R), 'hp', 2500), ad(.0004, .004)), 0, .5); modes(o, .11, [[912, .05, .06], [2374, .04, .05]], .7, R); return fadeEnds(norm(sat(o, 1.6), .85)); }],
  rock: [3, R => { const o = buf(.7); thud(o, .002, 130, .025, .7, R); modes(o, .002, [[1240, .4, .014], [2130, .35, .01], [3480, .2, .007]], 1, R); add(o, grainsOf(.6, R, { rate: 420, f0: 900, f1: 4800, d1: .006, shape: t => Math.exp(-t * 8), pow: 3 }), .02, 1.1); return fadeEnds(norm(o, .75)); }],
  clean: [3, R => { const o = buf(1); for (let k = 0; k < 2; k++) add(o, swish(R, .45, t => 1500 + 2600 * t / .42, .6, t => Math.sin(clamp(t / .42) * Math.PI) ** 1.4), k * .47, .7); add(o, filt(grainsOf(1, R, { rate: 1600, f0: 1800, f1: 6000, shape: t => .5 + .5 * Math.sin(t * 13) }), 'lp', 5200), 0, .35); return fadeEnds(norm(o, .5), .01, .08); }],
  door: [2, R => { const o = buf(2.1), w = saw(t => 52 + 150 * smooth(0, .35, t) * (1 - .75 * smooth(1.05, 1.45, t)), 1.5, .2); filt(w, 'bp', t => 420 + 500 * smooth(0, .4, t), 1.4); env(w, t => smooth(0, .06, t) * (1 - smooth(1.35, 1.48, t)) * (.8 + .2 * Math.sin(t * 90))); add(o, w, .12, .28); add(o, swish(R, 1.4, 1500, .5, t => .35 * smooth(0, .1, t) * (1 - smooth(1, 1.35, t))), .1, .5); add(o, clank(R, 190, .3, .05), 0, .55); add(o, clank(R, 118, .25, .11), 1.52, .9); thud(o, 1.52, 58, .07, .9, R); add(o, swish(R, .4, 2600, .6, ad(.01, .1)), 1.6, .3); return fadeEnds(norm(o, .75), .001, .1); }],
  airlock_clunk: [2, R => { const o = buf(2.6); add(o, clank(R, 71, .15, .32), 0, 1); add(o, clank(R, 163, .3, .16), .005, .7); thud(o, 0, 41, .14, 1.1, R); add(o, clank(R, 240, .4, .06), .24, .4); add(o, clank(R, 212, .4, .07), .41, .5); thud(o, .41, 70, .05, .5, R); return fadeEnds(norm(sat(o, 1.4), .9), .0005, .3); }],
  airlock_hiss: [1, R => { const T = 5.2, o = filt(white(T, R), 'bp', t => 5200 * Math.exp(-t * .42) + 500, .55), a = filt(pink(T, R), 'bp', t => 900 * Math.exp(-t * .3) + 160, .8); env(o, t => smooth(0, .05, t) * Math.exp(-t * .62) * (1 + .08 * Math.sin(t * 60))); add(o, env(a, t => smooth(0, .2, t) * Math.exp(-t * .5)), 0, .8); add(o, clank(R, 520, .6, .03), .005, .35); return fadeEnds(norm(o, .7), .002, .6); }],
  valve: [2, R => { const o = buf(1.2); add(o, clank(R, 620, .5, .025), 0, .5); add(o, swish(R, .9, t => 4600 * Math.exp(-t * 2) + 900, .7, ad(.01, .22)), .05, .9); add(o, clank(R, 540, .5, .02), .82, .5); return fadeEnds(norm(o, .6), .001, .05); }],
  patch: [2, R => { const o = buf(1.7); add(o, swish(R, .5, t => 2300 + 1800 * t, 1.1, t => smooth(0, .03, t) * (1 - smooth(.3, .45, t)) * (.6 + .4 * Math.sin(t * 160))), 0, .6); add(o, swish(R, .7, 700, .6, t => Math.sin(clamp(t / .6) * Math.PI)), .5, .5); thud(o, .55, 85, .05, .5, R); thud(o, .8, 90, .05, .4, R); add(o, swish(R, .5, t => 3500 * Math.exp(-t * 6) + 300, .8, ad(.005, .1)), 1.05, .5); return fadeEnds(norm(o, .6), .003, .08); }],
  breaker: [2, R => { const o = buf(.5); add(o, clank(R, 310, .5, .025), 0, 1); add(o, clank(R, 480, .5, .018), .022, .6); thud(o, .002, 125, .025, .7, R); return fadeEnds(norm(o, .75)); }],
  power_up: [1, R => { const o = buf(3.4); add(o, clank(R, 270, .4, .04), 0, .6); thud(o, .003, 72, .05, .6, R); const w = saw(t => 25 + 75 * (1 - Math.exp(-t * 1.6)), 3, .1); filt(w, 'lp', t => 160 + 900 * smooth(0, 1.6, t), 1.1); env(w, t => smooth(0, .5, t) * (1 - smooth(1.6, 2.9, t))); add(o, w, .15, .42); add(o, swish(R, 2.8, t => 300 + 900 * smooth(0, 1.5, t), .7, t => .5 * smooth(0, 1.2, t) * (1 - smooth(1.7, 2.7, t))), .2, .5); chime(o, 1.35, 587.3, .10, .35); chime(o, 1.5, 880, .10, .5); return fadeEnds(norm(o, .7), .001, .2); }],
  power_down: [1, R => { const o = buf(2.8); const w = saw(t => 100 * Math.exp(-t * .9) + 18, 2.6, .1); filt(w, 'lp', t => 900 * Math.exp(-t * 1.4) + 90, 1.1); env(w, t => smooth(0, .02, t) * Math.exp(-t * 1.05)); add(o, w, .02, .6); add(o, swish(R, 2, t => 1200 * Math.exp(-t * 1.5) + 150, .7, t => Math.exp(-t * 1.6) * .5), 0, .5); add(o, clank(R, 240, .35, .05), 0, .7); return fadeEnds(norm(o, .7), .001, .3); }],
  water_pour: [2, R => { const T = 2.3, o = buf(T); let t = .05; while (t < T - .3) { const f0 = R.r(380, 1500), d = R.r(.012, .05), n = d * 5 * SR | 0, k = t * SR | 0, a = R.r(.1, .5); let p = 0; for (let i = 0; i < n && k + i < o.length; i++) { const u = i / SR; p += TAU * f0 * (1 + u * R.r(4, 7)) / SR; o[k + i] += Math.sin(p) * a * Math.exp(-u / d) * Math.min(1, i / 20); } t += R.r(.004, .028); } add(o, swish(R, T, 2600, .6, () => .22), 0, 1); env(o, t => smooth(0, .15, t) * (1 - smooth(T - .6, T - .05, t))); return fadeEnds(norm(o, .5)); }],
  plant: [2, R => { const o = buf(1.3); add(o, filt(grainsOf(1.2, R, { rate: 1500, f0: 350, f1: 1900, d1: .005, shape: t => Math.exp(-Math.pow((t - .15) / .09, 2)) + Math.exp(-Math.pow((t - .55) / .12, 2)) + .6 * Math.exp(-Math.pow((t - .95) / .1, 2)), pow: 2 }), 'lp', 1700), 0, 1.2); thud(o, .53, 88, .04, .4, R); thud(o, .93, 84, .04, .5, R); return fadeEnds(norm(o, .55)); }],
  zip: [1, R => { const o = swish(R, .5, t => 1400 + 3000 * t / .45, 1.2, t => smooth(0, .03, t) * (1 - smooth(.4, .47, t)) * (.5 + .5 * Math.sin(t * TAU * (55 + 90 * t)))); return fadeEnds(norm(o, .4)); }],
  // interface: small, dry, physical. A thumb on good switchgear.
  click: [2, R => { const o = buf(.12); modes(o, .001, [[1850, .5, .005], [3300, .3, .003], [410, .5, .012]], 1, R); return fadeEnds(norm(o, .5)); }], hover: [1, R => { const o = buf(.06); modes(o, .001, [[2600, .4, .003], [900, .3, .006]], 1); return fadeEnds(norm(o, .16)); }], back: [1, R => { const o = buf(.16); modes(o, .001, [[1240, .5, .007], [300, .5, .016]], 1); modes(o, .045, [[980, .3, .006]], 1); return fadeEnds(norm(o, .4)); }],
  open: [1, R => { const o = buf(.5); add(o, swish(R, .3, t => 700 + 3000 * t, .8, t => Math.sin(clamp(t / .2) * Math.PI) ** 2), 0, .22); modes(o, .02, [[1650, .3, .006], [380, .5, .018]], .8); chime(o, .06, 659.3, .10, .12); return fadeEnds(norm(o, .4)); }], close: [1, R => { const o = buf(.4); add(o, swish(R, .3, t => 1500 - 3000 * t, .8, t => Math.sin(clamp(t / .18) * Math.PI) ** 2), 0, .22); modes(o, .07, [[1150, .4, .007], [260, .6, .02]], .8); return fadeEnds(norm(o, .36)); }],
  notify: [1, R => { const o = buf(1.5); chime(o, 0, 587.33, .5, .28); chime(o, .13, 880, .5, .42); return fadeEnds(norm(filt(o, 'lp', 5000), .42), .002, .2); }], objective: [1, R => { const o = buf(3); chime(o, 0, 440, .4, .5); chime(o, .16, 587.33, .42, .6); chime(o, .34, 659.26, .45, .8); chime(o, .34, 329.6, .25, .9); return fadeEnds(norm(filt(o, 'lp', 4600), .45), .002, .4); }], log: [1, R => { const o = buf(.9); modes(o, 0, [[1500, .3, .004]], 1); for (let i = 0; i < 3; i++) chime(o, .03 + i * .055, [784, 988, 784][i], .2, .05); return fadeEnds(norm(filt(o, 'lp', 4200), .3)); }], error: [1, R => { const o = buf(.6); for (const at of [0, .15]) add(o, tone(.12, 196, ad(.004, .05), [1, .35, .2, .08]), at, .7); return fadeEnds(norm(filt(o, 'lp', 1500), .42)); }],
  // alarms: a soft reed, two notes, a breath between. Heard often, so it must not nag.
  alarm: [1, R => { const o = buf(2.9), r = (at, f) => { const x = tone(.42, f, t => smooth(0, .018, t) * Math.exp(-t * 2.4) * (1 - smooth(.33, .42, t)), [1, .42, .30, .12, .09, .03]); add(o, x, at, .6); }; for (const k of [0, 1.25]) { r(k, 739.99); r(k + .2, 554.37); r(k + .52, 739.99); r(k + .72, 554.37); } filt(o, 'lp', 3200); return fadeEnds(norm(o, .5), .002, .15); }], alarm_low: [1, R => { const o = buf(2.2); for (const k of [0, .7]) add(o, tone(.5, 370, t => smooth(0, .03, t) * Math.exp(-t * 4) * (1 - smooth(.4, .5, t)), [1, .35, .18, .05]), k, .7); return fadeEnds(norm(filt(o, 'lp', 2000), .42), .002, .2); }],
  radio_beep: [1, R => { const o = buf(.4); add(o, tone(.13, 1525, t => smooth(0, .004, t) * (1 - smooth(.11, .13, t))), .02, .5); add(o, env(filt(white(.35, R), 'bp', 1700, .7), t => .22 * (1 - smooth(.15, .3, t))), 0, 1); return fadeEnds(norm(o, .34), .004, .05); }], radio_burst: [3, R => { const o = env(filt(filt(white(.7, R), 'bp', 1500, .5), 'hp', 350), t => (R.s & 1 ? .8 : 1) * Math.exp(-t * 4) * (.6 + .4 * Math.sin(t * 70))); add(o, grainsOf(.6, R, { rate: 90, f0: 600, f1: 3000, d1: .003 }), 0, 1); return fadeEnds(norm(o, .4)); }],
  radio_lock: [1, R => { const o = buf(2.4); [659.26, 783.99, 987.77].forEach((f, i) => chime(o, i * .11, f, .35, .35)); chime(o, .36, 1174.66, .5, .8); add(o, env(filt(white(1, R), 'bp', 1500, .7), t => .10 * Math.exp(-t * 3)), 0, 1); return fadeEnds(norm(filt(o, 'lp', 5200), .45), .002, .3); }],
  transmission: [2, R => { const T = 2.1, o = buf(T); let t = .12, p = 0; const ev = []; while (t < T - .35) { const d = R.r(.035, .11); ev.push([t, d, [1105, 1300, 1495, 1690][R.n() * 4 | 0]]); t += d + (R.n() < .16 ? .09 : 0); } for (const [a, d, f] of ev) add(o, tone(d, f, u => smooth(0, .004, u) * (1 - smooth(d - .005, d, u)), [1, .06]), a, .28); add(o, env(filt(filt(white(T, R), 'bp', 1450, .6), 'hp', 380), t => (smooth(0, .02, t) * (1 - smooth(T - .12, T - .02, t))) * .30), 0, 1); add(o, grainsOf(T, R, { rate: 26, f0: 500, f1: 2600, d1: .004 }), 0, .4); add(o, env(filt(white(.12, R), 'bp', 1700, .7), ad(.001, .03)), T - .14, .5); return fadeEnds(norm(o, .32), .003, .02); }],
  meteor_entry: [1, R => { const T = 2.4, o = filt(pink(T, R), 'bp', t => 220 + 1500 * smooth(0, 1.6, t), .9); env(o, t => Math.pow(clamp(t / 1.65), 2.6) * (1 - smooth(1.68, 1.9, t)) * (1 + .3 * Math.sin(t * 41))); add(o, env(filt(brown(T, R), 'lp', 180), t => Math.pow(clamp(t / 1.7), 2) * (1 - smooth(1.7, 2, t))), 0, 1.3); return fadeEnds(norm(o, .7), .05, .2); }],
  airburst: [1, R => { const T = 8, o = buf(T); thud(o, .01, 31, .5, 1.3, R); for (const [a, g] of [[0, 1], [.09, .7], [.21, .5]]) { const x = env(filt(white(.3, R), 'lp', 1500, .7), ad(.0008, .03)); add(o, x, a, g * .9); thud(o, a, 52, .16, g * .8, R); } add(o, boomR(R, T, 46, 420, 1.7), 0, 2.2); add(o, boomR(R, T - 1.1, 40, 170, 1.9), 1.1, 1.2); add(o, boomR(R, T - 2.6, 36, 110, 2.0), 2.6, .7); add(o, filt(grainsOf(5, R, { rate: 60, f0: 200, f1: 1800, d0: .004, d1: .02, shape: t => Math.exp(-t * .8), pow: 4 }), 'lp', 1300), .4, .8); return fadeEnds(norm(sat(o, 1.8), .97), .0004, 1); }],
  sonic_boom: [1, R => { const o = buf(5); for (const a of [0, .17]) { thud(o, a, 38, .22, 1, R); add(o, env(filt(white(.2, R), 'lp', 900), ad(.0008, .025)), a, .8); } add(o, boomR(R, 4.7, 40, 240, 1.2), .02, 1.6); return fadeEnds(norm(sat(o, 1.6), .95), .0004, .6); }],
  impact: [4, R => { const o = buf(2.4); thud(o, .002, R.r(38, 52), .16, 1.2, R); add(o, env(filt(white(.12, R), 'lp', 1900), ad(.0006, .014)), 0, .9); add(o, boomR(R, 2.2, 50, 380, .42), 0, 1.6); add(o, filt(grainsOf(2.2, R, { rate: 700, f0: 500, f1: 3600, d1: .006, shape: t => .9 * Math.exp(-Math.pow((t - .75) / .5, 2)), pow: 3 }), 'lp', 2600), .1, .8); return fadeEnds(norm(sat(o, 1.6), .92), .0005, .3); }],
  thunder: [3, R => { const T = 4.5, o = buf(T); add(o, grainsOf(1.1, R, { rate: 260, f0: 1200, f1: 7000, d0: .0004, d1: .002, shape: t => Math.exp(-t * 4) * (Math.sin(t * 40) > -.2 ? 1 : .1), pow: 5 }), 0, .8); add(o, boomR(R, T, 48, 210, 1.3), .05, 1.3); add(o, boomR(R, T - .8, 40, 120, 1.2), .8, .8); return fadeEnds(norm(o, .8), .002, .8); }],
  rover_start: [1, R => { const o = buf(2); add(o, clank(R, 210, .4, .05), 0, .6); const w = saw(t => 40 + 230 * smooth(.1, 1, t) - 90 * smooth(1, 1.7, t), 1.9, .3); filt(w, 'bp', t => 300 + 500 * smooth(0, 1, t), 1.3); env(w, t => smooth(.08, .5, t) * (1 - smooth(1.2, 1.85, t))); add(o, w, .05, .5); thud(o, .02, 78, .05, .5, R); chime(o, .9, 740, .05, .2); return fadeEnds(norm(o, .6), .001, .2); }], rover_stop: [1, R => { const o = buf(1.4); const w = saw(t => 180 * Math.exp(-t * 2.6) + 20, 1.2, .3); filt(w, 'lp', 700, 1); env(w, t => Math.exp(-t * 3)); add(o, w, 0, .5); add(o, clank(R, 180, .35, .07), .5, .7); thud(o, .5, 64, .06, .6, R); return fadeEnds(norm(o, .6), .003, .2); }],
  rover_bump: [4, R => { const o = buf(.9); thud(o, .002, R.r(52, 70), .07, 1, R); add(o, clank(R, R.r(150, 230), .3, .06), .004, .55); for (let i = 0; i < 3; i++) add(o, clank(R, R.r(400, 900), .5, .018), R.r(.04, .3), R.r(.1, .3)); return fadeEnds(norm(o, .75), .001, .1); }],
  mast_clank: [2, R => { const o = buf(3.2); add(o, clank(R, 142, .5, .42), 0, .9); add(o, clank(R, 196, .5, .3), .012, .5); thud(o, .002, 60, .08, .8, R); add(o, creak(R, .7), .35, .25); return fadeEnds(norm(o, .8), .001, .4); }],
  heartbeat: [1, R => { const o = buf(.7); modes(o, .004, [[52, 1, .055, .6], [97, .25, .03]], 1); modes(o, .27, [[64, .7, .042, .5], [120, .18, .02]], 1); return fadeEnds(norm(filt(o, 'lp', 220), .8), .004, .1); }],
  gasp: [2, R => { const x = breath(R, 'in', 1); return norm(x, .9); }], cough: [2, R => { const o = buf(.9); for (const a of [0, .33]) { add(o, env(filt(white(.28, R), 'bp', 900, 1.2), ad(.004, .05)), a, 1); add(o, env(filt(saw(150 * R.r(.9, 1.1), .25), 'bp', 620, 1.5), ad(.01, .05)), a, .5); } return fadeEnds(norm(o, .6)); }],
  eat: [1, R => { const o = buf(1.6); add(o, swish(R, .3, 3200, .8, t => smooth(0, .02, t) * (1 - smooth(.15, .28, t))), 0, .4); for (const a of [.45, .8, 1.15]) add(o, filt(grainsOf(.2, R, { rate: 500, f0: 300, f1: 1400, d1: .005, shape: t => Math.exp(-t * 16) }), 'lp', 1300), a, .8); return fadeEnds(norm(o, .4)); }], wake: [1, R => { const o = buf(3); const b = breath(R, 'in', .75); add(o, b, 0, .8); add(o, breath(R, 'out', .6), 1.0, .6); return fadeEnds(o, .01, .2); }],
  hull_tick: [5, R => { const o = buf(.7); modes(o, .002, [[R.r(700, 1900), .5, .012], [R.r(240, 420), .5, .05]], 1, R); if (R.n() < .5) modes(o, R.r(.05, .2), [[R.r(700, 1600), .3, .01], [320, .2, .03]], 1, R); return fadeEnds(norm(o, .4)); }], grain_hit: [6, R => { const o = buf(.12); modes(o, .0005, [[R.r(2100, 4200), .5, .0022], [R.r(900, 1500), .35, .006], [410, .2, .012]], 1, R); return fadeEnds(norm(o, .4), .0002, .02); }],
};
function creak(R, sec) { // stick-slip: pulses whose spacing wanders, ringing a soft composite shell
  const o = buf(sec); let t = 0; const f0 = R.r(38, 80), w = R.r(3, 8), ph = R.n() * 6; while (t < sec - .02) { const u = t / sec, f = f0 * (1 + .55 * Math.sin(ph + t * w)) * (1 + .3 * R.s1()); const a = Math.sin(Math.PI * u) * R.r(.5, 1); modes(o, t, [[R.r(520, 620), .5 * a, .005], [1180, .3 * a, .003], [2100, .12 * a, .002]], 1); t += 1 / f; } return filt(o, 'lp', 2200);
}

/* ------------------------------------------------------------------ loops -------------------------- */
const slow = (R, sec, n = 5) => { const a = Array.from({ length: n }, (_, i) => [(i + 1) / sec * TAU, R.n() * 6, 1 / (i + 1)]); return t => { let v = 0, s = 0; for (const [w, p, g] of a) { v += Math.sin(w * t + p) * g; s += g; } return v / s; }; }; // periodic over sec
export const LOOPS = {
  wind_low: R => { const x = filt(pink(11.5, R), 'lp', 260, .6); filt(x, 'hp', 45); return norm(loopify(x, 1.5), .7); },
  wind_mid: R => { const m = slow(R, 10, 7), x = filt(pink(11.5, R), 'bp', t => 420 * Math.pow(2, .55 * m(t)), 1.1); return norm(loopify(x, 1.5), .7); },
  wind_edge: R => { const m = slow(R, 10, 9), a = slow(R, 10, 6), x = filt(pink(11.5, R), 'bp', t => 640 * Math.pow(2, .5 * m(t)), 7); env(x, t => .35 + .65 * smooth(-.2, .8, a(t))); return norm(loopify(x, 1.5), .6); },
  storm: R => { const m = slow(R, 12, 9), x = filt(brown(13.5, R), 'lp', t => 300 * Math.pow(2, .7 * m(t)), .8), y = filt(pink(13.5, R), 'bp', t => 700 * Math.pow(2, .5 * m(t * 1)), .8); env(x, t => .75 + .35 * m(t)); add(x, y, 0, .5); return norm(sat(loopify(x, 1.5), 1.2), .8); },
  sandhiss: R => { const a = slow(R, 8, 11), g = grainsOf(9, R, { rate: 5200, f0: 2200, f1: 9000, d0: .0002, d1: .0012, pow: 5, q: 2 }), n = filt(white(9, R), 'hp', 3200); add(g, n, 0, .045); env(g, t => .45 + .55 * smooth(-.4, .8, a(t))); return norm(loopify(g, 1), .7); },
  helmet_hits: R => { const o = buf(9), a = slow(R, 8, 13); let t = 0; while (t < 8.9) { t += -Math.log(1 - R.n()) / (20 + 150 * Math.pow(smooth(-.5, .9, a(t % 8)), 2)); if (t > 8.9) break; modes(o, t, [[R.r(1700, 4300), .5, .0018], [R.r(800, 1500), .4, .005], [390, .25, .012]], .15 + Math.pow(R.n(), 4)); } return norm(loopify(o, 1), .7); },
  fan: R => { const o = buf(6), h = [[116, .5], [232, .28], [348, .2], [464, .07], [696, .05], [58, .22], [1392, .012]]; for (let i = 0; i < o.length; i++) { const t = i / SR; let v = 0; for (const [f, a] of h) v += a * Math.sin(TAU * f * t + .5 * Math.sin(TAU * t / 6 * 3)); o[i] = v * .5; } const n = filt(pink(7, R), 'bp', 780, .6); add(o, loopify(n, 1), 0, .30); return norm(o, .5); },
  room: R => { const o = buf(8), h = [[50, .55], [100, .4], [150, .12], [200, .16], [300, .07], [400, .03]]; for (let i = 0; i < o.length; i++) { const t = i / SR; let v = 0; for (const [f, a] of h) v += a * Math.sin(TAU * f * t) * (1 + .12 * Math.sin(TAU * t / 8 * 3 + f)); o[i] = v * .35; } const n = filt(pink(9, R), 'lp', 520, .6); add(o, loopify(n, 1), 0, .55); return norm(o, .5); },
  greenhouse: R => { const o = loopify(filt(pink(9, R), 'bp', 420, .5), 1); gain(o, .4); let t = .2; while (t < 7.7) { const f = R.r(700, 1500), k = t * SR | 0; for (let i = 0, p = 0; i < 1400 && k + i < o.length; i++) { p += TAU * f * (1 + i / SR * 9) / SR; o[k + i] += Math.sin(p) * .10 * Math.exp(-i / 260) * Math.min(1, i / 20); } t += R.r(.15, .9); } return norm(o, .4); },
  oxygenator: R => { const o = buf(4), n = loopify(filt(pink(5, R), 'bp', 900, .6), 1); for (let i = 0; i < o.length; i++) { const t = i / SR, c = (t % 1) / 1; o[i] = Math.sin(TAU * 60 * t) * .25 + Math.sin(TAU * 120 * t) * .15 + n[i] * (.25 + .9 * Math.sin(Math.PI * clamp(c / .55)) ** 2 + .5 * Math.sin(Math.PI * clamp((c - .6) / .35)) ** 2); } for (let k = 0; k < 4; k++) modes(o, k + .56, [[480, .25, .012], [1300, .12, .006]], 1); return norm(o, .5); },
  pump: R => { const o = buf(3), n = loopify(filt(pink(4, R), 'bp', 620, .7), 1); for (let i = 0; i < o.length; i++) { const t = i / SR, s = Math.sin(TAU * 8 * t); let v = 0; for (let h = 1; h < 9; h++) v += Math.sin(TAU * 48 * h * t + h) / (h * 1.2); o[i] = v * .32 * (1 + .25 * s) + n[i] * (.35 + .5 * Math.max(0, s)); } return norm(filt(o, 'lp', 2200), .6); },
  steam: R => { const a = slow(R, 5, 14), x = filt(white(6, R), 'bp', 2400, .5); add(x, filt(pink(6, R), 'bp', 500, .8), 0, .6); env(x, t => .7 + .3 * a(t)); return norm(loopify(x, 1), .5); },
  vent: R => { const a = slow(R, 5, 23), x = filt(white(6, R), 'bp', t => 3600 + 700 * a(t), .8); add(x, filt(white(6, R), 'bp', 1450, 6), 0, .22); env(x, t => .8 + .2 * a(t)); return norm(loopify(x, 1), .6); },
  drill: R => { const T = 3, o = buf(T), a = slow(R, T, 9), n = filt(white(T, R), 'bp', 1900, .7); let p = 0, ph = 0; for (let i = 0; i < o.length; i++) { const t = i / SR, f = 96 + 0 * a(t); p += f / SR; p -= p | 0; ph += TAU * 27 / SR; const hit = Math.pow(.5 + .5 * Math.sin(ph), 9); o[i] = (2 * p - 1) * .35 + Math.sin(p * TAU * 6) * .12 + n[i] * (.25 + 1.1 * hit) * (.8 + .3 * a(t)); } const g = grainsOf(T, R, { rate: 600, f0: 700, f1: 3600, d1: .004, pow: 3 }); add(o, g, 0, .8); for (let k = 0; k < 81; k++) thud(o, k / 27, 74, .010, .35, R); return norm(sat(filt(o, 'lp', 3800), 1.5), .8); },
  weld: R => { const T = 4, o = buf(T), n = filt(white(T, R), 'hp', 1500), a = slow(R, T, 19); for (let i = 0; i < o.length; i++) { const t = i / SR, b = Math.abs(Math.sin(TAU * 60 * t)); o[i] = n[i] * (.12 + .5 * Math.pow(b, 6)) * (.7 + .4 * a(t)) + Math.sin(TAU * 120 * t) * .12 + Math.sin(TAU * 240 * t) * .08; } add(o, grainsOf(T, R, { rate: 130, f0: 1400, f1: 7000, d0: .0004, d1: .003, pow: 4 }), 0, 1); return norm(o, .6); },
  radio_static: R => { const T = 8, a = slow(R, T, 17), x = filt(filt(white(T + 1, R), 'bp', 1400, .5), 'hp', 330); add(x, grainsOf(T + 1, R, { rate: 32, f0: 500, f1: 2800, d1: .005, pow: 4 }), 0, .9); const o = loopify(x, 1); env(o, t => .75 + .25 * a(t)); let p = 0; const m = slow(R, T, 5); for (let i = 0; i < o.length; i++) { const t = i / SR; p += TAU * (900 + 520 * m(t)) / SR; o[i] += Math.sin(p) * .035 * smooth(.1, .7, a(t)); } return norm(o, .5); },
  radio_tone: R => { const T = 4, o = buf(T), seq = [659.26, 0, 659.26, 783.99, 0, 987.77, 783.99, 0]; seq.forEach((f, i) => { if (f) add(o, tone(.46, f, t => smooth(0, .02, t) * Math.exp(-t * 1.5) * (1 - smooth(.38, .45, t)), [1, .25, .08]), i * .5, .5); }); return norm(o, .5); },
  dish_motor: R => { const T = 2, o = buf(T), n = loopify(filt(pink(T + 1, R), 'bp', 1500, .8), 1); for (let i = 0; i < o.length; i++) { const t = i / SR; let v = 0; for (const [f, g] of [[86, .4], [172, .3], [344, .22], [1032, .1], [2064, .05]]) v += Math.sin(TAU * f * t) * g; o[i] = v * (.8 + .2 * Math.sin(TAU * 21.5 * t)) + n[i] * .2; } return norm(o, .45); },
  rover_whine: R => { const T = 2, o = buf(T); for (let i = 0; i < o.length; i++) { const t = i / SR; let v = 0; for (const [f, g] of [[110, .5], [220, .22], [440, .35], [660, .2], [880, .3], [1320, .13], [1760, .10], [2640, .05]]) v += Math.sin(TAU * f * t + .6 * Math.sin(TAU * 11 * t) * (f / 1760)) * g; o[i] = v * .4 * (1 + .12 * Math.sin(TAU * 22 * t)); } return norm(o, .6); },
  rover_ground: R => { const T = 5, a = slow(R, T, 21), g = grainsOf(T + 1, R, { rate: 1900, f0: 260, f1: 2600, d0: .001, d1: .006, pow: 4 }), b = filt(brown(T + 1, R), 'lp', 190); add(g, b, 0, 1.1); const o = loopify(g, 1); env(o, t => .7 + .35 * a(t)); return norm(filt(o, 'lp', 2600), .75); },
  retro: R => { const T = 6, a = slow(R, T, 31), x = filt(brown(T + 1, R), 'lp', 420, .7), y = filt(pink(T + 1, R), 'bp', 850, .5), c = grainsOf(T + 1, R, { rate: 420, f0: 90, f1: 900, d0: .002, d1: .010, pow: 5 }); add(x, y, 0, .5); add(x, filt(c, 'lp', 1400), 0, .9); const o = loopify(x, 1); env(o, t => .85 + .2 * a(t)); return norm(sat(o, 2), .9); },
  alarm: R => { const s = SHOTS.alarm[1](R), o = buf(4.4); return add(o, s); },
};

/* ------------------------------------------------------------------ instruments ------------------- */
export const mhz = m => 440 * Math.pow(2, (m - 69) / 12);
/** felt piano: stiff-string partials with two-stage decay, soft hammer, wood thump */
function piano(m, R, sec = 6) {
  const f = mhz(m), o = buf(sec), B = .00022 * Math.pow(2, (m - 48) / 14), dec = 5.2 * Math.pow(2, -(m - 45) / 17), hp = .13; const N = Math.min(18, 5200 / f | 0);
  for (let s = 0; s < 2; s++) for (let k = 1; k <= N; k++) { const fk = f * k * Math.sqrt(1 + B * k * k) * (1 + (s ? .00055 : -.0003) * (1 + .3 * R.s1())); if (fk > 6000) break; const a = Math.abs(Math.sin(Math.PI * k * hp)) / Math.pow(k, 1.05) * Math.exp(-fk / 1500) * (s ? .7 : 1), d1 = dec / (1 + .22 * (k - 1)) * .28, d2 = dec / (1 + .10 * (k - 1)); let re = 0, im = 0; const w = TAU * fk / SR, c = Math.cos(w), n = Math.sin(w), ph = R.n() * .8; re = Math.sin(ph); im = Math.cos(ph); const e1 = Math.exp(-1 / (d1 * SR)), e2 = Math.exp(-1 / (d2 * SR)); let g1 = a * .62, g2 = a * .38; for (let i = 0; i < o.length; i++) { const r = re * c + im * n; im = im * c - re * n; re = r; o[i] += re * (g1 + g2); g1 *= e1; g2 *= e2; } }
  const at = .006 + .004 * (72 - m) / 30; env(o, t => smooth(0, at, t)); const h = env(filt(pink(.12, R), 'lp', 480, .8), ad(.002, .018)); add(o, h, 0, .10); modes(o, 0, [[92, .05, .03], [171, .035, .02]], 1);
  return fadeEnds(norm(o, .8), .0005, .8);
}
/** string section: seven detuned bows, seamless loop */
function strings(m, R, sec = 6) { const f = mhz(m), o = buf(sec + 1.5); for (let v = 0; v < 7; v++) { const c = R.s1() * 7, w = R.r(4.6, 5.9), p = R.n() * 6, dr = R.r(.2, .5), d = R.n() * 6; add(o, saw(t => f * Math.pow(2, (c + 5 * Math.sin(TAU * w * t + p) * (.6 + .4 * Math.sin(dr * TAU * t + d)) + 4 * Math.sin(dr * TAU * t)) / 1200), sec + 1.5, R.n()), 0, .2); } const n = filt(white(sec + 1.5, R), 'bp', Math.min(f * 5, 5000), 1); add(o, n, 0, .05); filt(o, 'lp', Math.min(5200, 900 + f * 3), .6); return norm(loopify(o, 1.5), .6); }
function bell(m, R) { const f = mhz(m), o = buf(6); let p = 0, q = 0; for (let i = 0; i < o.length; i++) { const t = i / SR; q += TAU * f * 3.501 / SR; p += TAU * f / SR; o[i] = Math.sin(p + Math.sin(q) * .9 * Math.exp(-t * 2.6)) * Math.exp(-t * .9) * smooth(0, .02, t) + .25 * Math.sin(p * 2.003) * Math.exp(-t * 1.6); } return fadeEnds(norm(o, .6), .002, 1); }
function pluck(m, R) { // muted string for the working ostinato
  const f = mhz(m), o = buf(2.2), N = Math.min(14, 4500 / f | 0); for (let k = 1; k <= N; k++) { const a = Math.sin(Math.PI * k * .21) / k * Math.exp(-k * .22), d = .55 / (1 + k * .42) * Math.pow(2, -(m - 57) / 24), w = TAU * f * k * (1 + .0001 * k * k) / SR; for (let i = 0; i < o.length; i++) { const t = i / SR; if (t > d * 8) break; o[i] += a * Math.sin(w * i) * Math.exp(-t / d); } } env(o, t => smooth(0, .003, t)); return fadeEnds(norm(o, .7), .001, .2); }
export const INST = { piano: { lo: 33, hi: 93, step: 4, fn: piano }, strings: { lo: 36, hi: 84, step: 6, fn: strings }, bell: { lo: 69, hi: 93, step: 6, fn: bell }, pluck: { lo: 45, hi: 81, step: 6, fn: pluck } };

/* ------------------------------------------------------------------ score -------------------------- */
// The Cairn theme: three stones and a reach. Rising fourth, a step, then a fall that never quite lands until the finale.
// notes: [beat, midi, length, velocity]
const D4 = 62;
const THEME = [
  [[0, 57, 1, .55], [1, 62, 1, .6], [2, 64, 2, .72], [5, 61, 1.5, .5], [6.5, 57, .5, .4], [7, 59, 4, .55]],
  [[0, 57, 1, .5], [1, 62, 1, .6], [2, 66, 2.5, .75], [5, 64, 1.5, .55], [6.5, 62, .5, .42], [7, 57, 4, .5]],
  [[0, 59, 1, .5], [1, 62, 1, .6], [2, 67, 2.5, .78], [5, 66, 1, .6], [6, 64, 1, .55], [7, 62, 1, .5], [8, 59, 3, .45]],
  [[0, 64, 1, .55], [1, 61, 1, .5], [2, 57, 1, .5], [3, 59, 1.5, .55], [4.5, 61, .5, .4], [5, 62, 6, .55]],
];
const up = (p, n) => p.map(([b, m, l, v]) => [b, m + n, l, v]);
// chords as voicings, 4 bars of 3 beats per theme phrase (12 beats)
const H = {
  home: [[38, 57, 62, 66, 69], 'D'], cs: [[37, 57, 61, 64, 69]], bm: [[35, 54, 59, 62, 69]], g: [[31, 55, 59, 62, 66]], fs: [[42, 57, 62, 66]], em: [[40, 55, 59, 62, 66]], asus: [[33, 57, 62, 64, 71]], a: [[33, 57, 61, 64, 69]], glyd: [[31, 55, 59, 61, 66]], fm: [[42, 54, 57, 61, 64]], bbm: [[34, 53, 58, 62, 65]], c9: [[36, 55, 60, 62, 64]], gm: [[31, 55, 58, 62, 65]],
};
const ch = k => H[k][0];
/** each mood: bpm, bars-worth of beats, build(k = cycle index, R) -> {len beats, ev:[inst, beat, midi, len, vel, pan]}, gap seconds, gains */
export const MOODS = {
  title: { bpm: 58, gap: [5, 8], vol: 0.7, wet: .42, build(k) {
    const ev = [], prog = ['home', 'cs', 'bm', 'g', 'fs', 'glyd', 'em', 'asus', 'g', 'fs', 'em', 'bm', 'asus', 'a', 'home', 'home'];
    prog.forEach((c, i) => { const v = ch(c); v.slice(1).forEach((m, j) => ev.push(['strings', 8 + i * 3, m - (j > 1 ? 0 : 0), 3.6, .22 + .05 * Math.sin(i / 16 * Math.PI), (j - 1.5) * .3])); ev.push(['strings', 8 + i * 3, v[0], 3.6, .30, 0]); if (i % 2 === 0) ev.push(['piano', 8 + i * 3, v[0], 6, .34, -.2]); ev.push(['piano', 9 + i * 3, v[2], 3, .20, -.12], ['piano', 10 + i * 3, v[3] ?? v[2], 3, .17, .1]); });
    THEME.forEach((p, i) => p.forEach(([b, m, l, v]) => ev.push(['piano', 8 + i * 12 + b, m + 12, l, v, .08])));
    if (k % 2) THEME.forEach((p, i) => p.forEach(([b, m, l, v]) => l >= 1.5 && ev.push(['strings', 8 + i * 12 + b, m, l + .6, v * .40, -.35])));
    ev.push(['bell', 0, 81, 4, .12, .4], ['bell', 4, 76, 4, .10, -.4]); return { len: 62, ev }; } },
  calm: { bpm: 50, gap: [38, 80], vol: 1.2, wet: .5, build(k, R) {
    const ev = [], pr = [['home', 'g', 'bm', 'asus'], ['g', 'home', 'em', 'bm'], ['bm', 'glyd', 'home', 'fs']][k % 3], p = THEME[[0, 2, 1, 3][k % 4]];
    pr.forEach((c, i) => { const v = ch(c); ev.push(['strings', i * 6, v[1], 7, .17, -.3], ['strings', i * 6, v[2], 7, .15, .3], ['strings', i * 6 + 2, v[4] ?? v[3], 5, .10, .1], ['piano', i * 6, v[0], 6, .26, -.15]); });
    p.forEach(([b, m, l, v]) => ev.push(['piano', 3 + b * 1.25, m + 12, l, v * .74, .1])); if (R.n() < .6) ev.push(['bell', 19, 81 + [0, 2, -5][k % 3], 4, .08, .5]); return { len: 28, ev }; } },
  work: { bpm: 74, gap: [16, 34], vol: 1.25, wet: .3, build(k, R) {
    const ev = [], pr = [['home', 'glyd', 'bm', 'em'], ['g', 'fs', 'em', 'asus'], ['bm', 'g', 'home', 'cs']][k % 3], pat = [0, 2, 1, 3, 2, 4, 1, 3];
    for (let r = 0; r < 2; r++) pr.forEach((c, i) => { const v = ch(c).slice(1).concat(ch(c)[1] + 12), b0 = (r * 4 + i) * 4; for (let e = 0; e < 8; e++) if (R.n() < .88) ev.push(['pluck', b0 + e / 2, v[pat[e] % v.length] + (e === 5 ? 12 : 0), 1, (.30 + (e % 4 === 0 ? .12 : 0)) * smooth(-1, 6, b0) * (1 - .6 * smooth(26, 32, b0 + e / 2)), Math.sin(b0 + e) * .4]); ev.push(['strings', b0, ch(c)[0] + 12, 4.4, .16, 0], ['strings', b0, v[1], 4.4, .11, .3]); if (r && i % 2 === 0) THEME[(k + i) % 4].slice(0, 3).forEach(([b, m, l, vv]) => ev.push(['piano', b0 + b, m + 12, l, vv * .55, .15])); });
    return { len: 34, ev }; } },
  night: { bpm: 44, gap: [30, 70], vol: 1.25, wet: .6, build(k, R) {
    const ev = [], pr = [['bm', 'g', 'em', 'fm'], ['em', 'bm', 'glyd', 'bm']][k % 2]; pr.forEach((c, i) => { const v = ch(c); ev.push(['strings', i * 6, v[0] + 12, 7, .16, -.2], ['strings', i * 6 + 1, v[2], 6, .11, .35], ['piano', i * 6, v[0] + 12, 6, .24, -.1], ['piano', i * 6 + 3, v[3], 4, .20, .12]); ev.push(['bell', i * 6 + 2 + (i & 1), v[2] + 24, 4, .11, (i & 1 ? .6 : -.6)]); if (R.n() < .7) ev.push(['bell', i * 6 + 4.5, v[3] + 24, 4, .08, .3]); });
    [[1, 66], [4, 64], [7, 62], [9, 59], [16, 64], [19, 61], [21, 59]].forEach(([b, m]) => ev.push(['piano', b, m + 12, 3, .30, .1])); return { len: 28, ev }; } },
  tension: { bpm: 66, gap: [1, 4], vol: 1.25, wet: .4, build(k, R) {
    const ev = []; [[38, 57, 62, 63], [38, 58, 62, 65], [37, 56, 61, 64], [38, 57, 60, 63]].forEach((v, i) => { v.forEach((m, j) => ev.push(['strings', i * 8, m, 9, j ? .13 : .24, (j - 1.5) * .35])); for (let b = 0; b < 8; b++) { ev.push(['pluck', i * 8 + b, 50 - (b % 4 === 3 ? 0 : 5), 1, b % 4 === 0 ? .30 : .16, -.1]); if (b % 2) ev.push(['pluck', i * 8 + b + .5, 45, 1, .12, .2]); } });
    THEME[k % 2].slice(0, 3).forEach(([b, m, l, v]) => ev.push(['piano', 10 + b * 1.5, m + (b === 2 ? -1 : 0), l, v * .6, .2])); ev.push(['bell', 25, 75, 4, .07, -.5]); return { len: 32, ev }; } },
  storm: { bpm: 60, gap: [2, 5], vol: 1.05, wet: .45, build(k, R) {
    const ev = []; [[26, 38, 45, 51], [26, 38, 46, 53], [25, 37, 44, 52], [26, 38, 45, 50]].forEach((v, i) => { v.forEach((m, j) => ev.push(['strings', i * 8, Math.max(m + 12, 36), 9.5, j < 2 ? .30 : .16, (j - 1.5) * .3])); for (const b of [0, 1.5, 4, 5.5]) ev.push(['piano', i * 8 + b, 38 - (i === 2 ? 1 : 0), 3, b % 4 ? .22 : .38, 0]); }); [[17, 62], [19, 60], [21, 57]].forEach(([b, m]) => ev.push(['strings', b, m, 2.4, .16, .3])); return { len: 32, ev }; } },
  hope: { bpm: 63, gap: [14, 30], vol: 0.74, wet: .42, build(k, R) {
    const ev = [], pr = ['g', 'home', 'em', 'bm', 'g', 'fs', 'asus', 'a']; pr.forEach((c, i) => { const v = ch(c); v.forEach((m, j) => ev.push(['strings', i * 6, m + (j === 0 ? 12 : 0), 6.8, .16 + .11 * i / 8, (j - 2) * .28])); for (let e = 0; e < 6; e++) ev.push(['pluck', i * 6 + e, v[1 + (e * 2) % (v.length - 1)] + 12, 1, .15 + .05 * i / 8, Math.sin(e * 2) * .5]); ev.push(['piano', i * 6, v[0], 5, .32, -.1]); });
    [THEME[0], THEME[1], THEME[2], THEME[3]].forEach((p, i) => p.forEach(([b, m, l, v]) => { ev.push(['piano', i * 12 + b, m + 12, l, v, .05]); if (i > 1) ev.push(['strings', i * 12 + b, m + 12, l + .5, v * .32, .3]); })); ev.push(['bell', 47, 86, 4, .12, .4], ['bell', 48, 81, 4, .1, -.3]); return { len: 52, ev }; } },
  finale: { bpm: 66, gap: [6, 9], vol: 0.74, wet: .42, build(k, R) {
    const ev = [], pr = ['home', 'cs', 'bm', 'g', 'fs', 'g', 'em', 'asus', 'g', 'a', 'bm', 'em', 'g', 'a', 'home', 'home'];
    for (let r = 0; r < 3; r++) pr.forEach((c, i) => { const v = ch(c), b0 = r * 48 + i * 3, g = .13 + r * .06 + .04 * Math.sin(i / 16 * Math.PI); if (r > 0 || i > 3) v.forEach((m, j) => { ev.push(['strings', b0, m + (j === 0 && r < 2 ? 12 : 0), 3.7, g * (j ? 1 : 1.3), (j - 2) * .3]); }); if (r === 2) ev.push(['strings', b0, v[3] + 12, 3.7, g * .6, .5]); ev.push(['piano', b0, v[0], 4, .28 + r * .06, -.15]); for (const e of r > 0 ? [.5, 1, 1.5, 2, 2.5] : [1, 2]) ev.push([r > 0 ? 'pluck' : 'piano', b0 + e, v[1 + (e * 2 | 0) % (v.length - 1)] + (r > 1 ? 12 : 0), 1.5, r > 0 ? .20 : .17, Math.sin(e * 5) * .45]); });
    for (let r = 0; r < 3; r++) THEME.forEach((p, i) => p.forEach(([b, m, l, v]) => { ev.push(['piano', r * 48 + i * 12 + b, m + 12, l, v * (.85 + r * .1), .05]); if (r > 0) ev.push(['strings', r * 48 + i * 12 + b, m + (r > 1 ? 12 : 0), l + .5, v * (.26 + r * .10), -.2]); if (r > 1 && l > 1.4) ev.push(['bell', r * 48 + i * 12 + b, m + 24, 3, .12, .4]); }));
    ev.push(['piano', 144, 38, 8, .4, 0], ['piano', 144, 57, 8, .35, 0], ['piano', 144.1, 66, 8, .35, 0], ['piano', 144.2, 74, 8, .4, .1], ['strings', 144, 50, 9, .3, -.2], ['strings', 144, 57, 9, .25, .2], ['strings', 144, 66, 9, .22, 0], ['bell', 146, 86, 4, .12, .3]); return { len: 156, ev }; } },
};

/* ------------------------------------------------------------------ mixer ------------------------- */
// name -> [bus, gain, pitch spread]. bus: air (outside, thin air, helmet filter), body (conducted through boots, hands and suit), suit (inside the helmet), ui, radio
const MIX = {
  step_sand: ['body', .34, .08], step_gravel: ['body', .36, .08], step_bedrock: ['body', .34, .07], step_pad: ['body', .33, .07], step_metal: ['body', .38, .06], land: ['body', .75, .05], jump: ['body', .4, .06], suit_creak: ['body', .16, .15], rustle: ['body', .13, .12], pickup: ['body', .4, .06], place: ['body', .5, .05], drop: ['body', .6, .05], hammer: ['body', .6, .05], rock: ['body', .6, .1], clean: ['body', .42, .08], patch: ['body', .5, .04], plant: ['body', .5, .05], zip: ['body', .3, .05], eat: ['suit', .4, 0], breaker: ['air', .7, .04],
  door: ['air', .7, .03], airlock_clunk: ['air', .95, .03], airlock_hiss: ['air', .75, 0], valve: ['suit', .4, .04], power_up: ['air', .75, 0], power_down: ['air', .75, 0], water_pour: ['air', .5, .05], mast_clank: ['air', .9, .04], hull_tick: ['air', .30, .2],
  click: ['ui', .32, .02], hover: ['ui', .22, .03], back: ['ui', .3, 0], open: ['ui', .32, 0], close: ['ui', .3, 0], notify: ['ui', .36, 0], objective: ['ui', .42, 0], log: ['ui', .3, 0], error: ['ui', .34, 0], alarm: ['ui', .34, 0], alarm_low: ['ui', .32, 0],
  radio_beep: ['radio', .5, 0], radio_burst: ['radio', .5, .05], radio_lock: ['radio', .7, 0], transmission: ['radio', .6, 0],
  sonic_boom: ['air', 1.4, .02], airburst: ['boom', 1.15, 0], impact: ['boom', .8, .1], meteor_entry: ['boom', .5, 0], thunder: ['boom', .6, .1], rover_start: ['air', .7, 0], rover_stop: ['air', .7, 0], rover_bump: ['body', .5, .12], heartbeat: ['suit', .5, 0], gasp: ['suit', .55, .04], cough: ['suit', .5, .04], wake: ['suit', .55, 0], grain_hit: ['suit', .2, .2],
};
const LMIX = { drill: ['body', .42], weld: ['air', .55], steam: ['air', .5], vent: ['air', .6], pump: ['air', .55], radio_static: ['radio', .34], radio_tone: ['radio', .5], dish_motor: ['body', .3], retro: ['boom', .62], alarm: ['ui', .3], greenhouse: ['air', .35], oxygenator: ['air', .4], rover_whine: ['body', .16], rover_ground: ['body', .5], wind_low: ['wind', 1], wind_mid: ['wind', 1], wind_edge: ['wind', 1], storm: ['wind', 1], sandhiss: ['wind', 1], helmet_hits: ['suit', 1], fan: ['suit', 1], room: ['air', 1] };
const ALIAS = { step: 'step_sand', land_hard: 'land', dig: 'plant', scrape: 'clean', whoosh: 'rustle', beep: 'click', select: 'click', success: 'objective', warn: 'alarm_low', warning: 'alarm_low', craft: 'place', water: 'water_pour', drink: 'eat', boom: 'sonic_boom', save: 'log', page: 'click', tick: 'hover' };

export function renderKey(key) { const [k, n, v] = key.split('|'); const R = new Rng((k.charCodeAt(0) * 31 + n.length * 17 + n.charCodeAt(0) * 7 + n.charCodeAt(n.length - 1)) * 13 + +v * 101 + 1); return k === 's' ? SHOTS[n][1](R) : k === 'l' ? LOOPS[n](R) : INST[n].fn(+v, R); }
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) globalThis.onmessage = e => { const data = renderKey(e.data); globalThis.postMessage({ key: e.data, data }, [data.buffer]); };

export async function createAudio(G, { ctx: given = null } = {}) {
  let ctx = given, N = null, muted = false, hiddenPause = false; const raw = new Map(), bufs = new Map(), warm = [];
  const P = { signalStrength: 0, exertion: null, o2: null, pressure: null, roverSpeed: 0, roverLoad: 0, critical: null, indoors: null, throttle: 0 };
  const vol = { master: .9, sfx: .9, music: .7, suit: .8 }; try { Object.assign(vol, JSON.parse(localStorage.getItem('solitary.volume') ?? '{}')); } catch { /* private mode */ }
  const rand = given ? (() => { const r = new Rng(77); return () => r.n(); })() : Math.random;
  const pcm = key => { let b = raw.get(key); if (!b) { b = renderKey(key); raw.set(key, b); } return b; };
  const buffer = key => { let b = bufs.get(key); if (!b) { const d = pcm(key); b = ctx.createBuffer(1, d.length, SR); b.copyToChannel(d, 0); bufs.set(key, b); raw.delete(key); } return b; };
  // essentials are rendered while the game loads, the rest in idle moments
  const first = ['l|wind_low|0', 'l|wind_mid|0', 'l|fan|0', 'l|room|0', 's|click|0', 's|hover|0'], rest = [];
  for (let m = INST.piano.lo + 12; m <= 81; m += 4) rest.push('i|piano|' + m); for (let m = INST.strings.lo; m <= 72; m += 6) rest.push('i|strings|' + m);
  for (const n in SHOTS) for (let v = 0; v < SHOTS[n][0]; v++) rest.push(`s|${n}|${v}`); for (const n in LOOPS) rest.push(`l|${n}|0`); for (const n of ['pluck', 'bell']) for (let m = INST[n].lo; m <= INST[n].hi; m += INST[n].step) rest.push(`i|${n}|${m}`);
  if (!given) {
    for (const k of first) { pcm(k); await new Promise(r => setTimeout(r)); }
    // a worker running this same file renders the rest; if the page forbids workers, do it in idle time
    let w = null; const next = () => { while (rest.length && (raw.has(rest[0]) || bufs.has(rest[0]))) rest.shift(); return rest.shift(); };
    const idle = globalThis.requestIdleCallback ?? (f => setTimeout(f, 60)), slowWay = () => { w = null; const go = () => { const k = next(); if (k) { pcm(k); idle(go, { timeout: 400 }); } }; idle(go); };
    try { w = new Worker(new URL(import.meta.url), { type: 'module' }); let seen = false; w.onmessage = e => { seen = true; const { key, data } = e.data; if (data && !bufs.has(key)) raw.set(key, data); const k = next(); if (k) w.postMessage(k); else { w.terminate(); w = null; } }; w.onerror = e => { e.preventDefault?.(); if (w) { w.terminate(); slowWay(); } }; const k0 = next(); w.postMessage(k0); setTimeout(() => { if (!seen && w) { w.terminate(); rest.unshift(k0); slowWay(); } }, 6000); } catch { slowWay(); }
  }

  /* --- graph */
  const g = (v, to) => { const n = ctx.createGain(); n.gain.value = v; to && n.connect(to); return n; };
  const bq = (type, f, q, to, gn) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; if (gn !== undefined) n.gain.value = gn; to && n.connect(to); return n; };
  function impulse(sec, build) { const len = sec * ctx.sampleRate | 0, b = ctx.createBuffer(2, len, ctx.sampleRate); for (let c = 0; c < 2; c++) build(b.getChannelData(c), new Rng(c + 5), ctx.sampleRate); return b; }
  const conv = (b, to) => { const n = ctx.createConvolver(); n.buffer = b; n.connect(to); return n; };
  function build() {
    const o = ctx.destination; const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -5; lim.ratio.value = 16; lim.knee.value = 4; lim.attack.value = .002; lim.release.value = .18; lim.connect(o);
    const master = g(vol.master, lim), glue = ctx.createDynamicsCompressor(); glue.threshold.value = -20; glue.ratio.value = 2.2; glue.knee.value = 18; glue.attack.value = .02; glue.release.value = .3; glue.connect(master);
    const sfx = g(vol.sfx, glue), suitV = g(vol.suit, glue), musicV = g(vol.music, master), duck = g(1, musicV), pauseLP = bq('lowpass', 18000, .5, duck);
    // inside of the helmet: 20 cm bubble, a few very short dense reflections with a honk near 400 Hz and 1.1 kHz
    const hel = conv(impulse(.12, (d, R, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (R.s1() * Math.exp(-t * 85) + .5 * Math.sin(TAU * 395 * t) * Math.exp(-t * 70) + .25 * Math.sin(TAU * 1130 * t) * Math.exp(-t * 110)) * .10; } }), sfx), helS = g(1, hel);
    const suitIn = g(1), suitDry = g(.8, suitV), suitWet = g(.9, helS); suitIn.connect(suitDry); suitIn.connect(suitWet);
    // station: a small hard-walled drum full of equipment
    const roomIn = g(0, conv(impulse(.9, (d, R, sr) => { let l = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; l += (R.s1() - l) * lerp(.55, .12, clamp(t / .6)); d[i] = l * Math.exp(-t * 7.5) * (t < .004 ? 0 : 1) * .14; } for (const [ms, a] of [[9, .3], [14, .24], [21, .2], [33, .14]]) d[(ms + R.r(0, 1.5)) / 1000 * sr | 0] += a * .4; }), sfx));
    // outside air is thin: little arrives, and almost nothing above 900 Hz. Pressure opens the filter.
    const helmLP2 = bq('lowpass', 900, .5, sfx), helmLP = bq('lowpass', 900, .6, helmLP2), air = g(1, helmLP); air.connect(roomIn); const airHel = g(.35, helS); helmLP.connect(airHel);
    const body = bq('lowpass', 2100, .5, sfx), bodyIn = bq('peaking', 150, .8, body, 4), bodyWet = g(.25, helS); body.connect(bodyWet); bodyIn.connect(roomIn);
    const wind = bq('lowpass', 1100, .4, sfx), boom = bq('lowpass', 1600, .5, sfx), ui = g(.8, sfx), radioHP = bq('highpass', 380, .7, null), radioLP = bq('lowpass', 3100, .8, suitV), radio = radioHP; radioHP.connect(radioLP);
    // music hall: long, dark, decorrelated
    const hall = conv(impulse(5.5, (d, R, sr) => { let a = 0, b = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, w = R.s1(), k = lerp(.42, .045, clamp(t / 3.2)); a += (w - a) * k; b += (a - b) * .006; d[i] = (a - b) * Math.exp(-t * 1.25) * smooth(0, .035, t) * .13; } }), pauseLP), mus = bq('highpass', 34, .5, pauseLP), wet = g(1, hall);
    N = { master, glue, sfx, suitV, musicV, duck, pauseLP, suitIn, roomIn, helmLP, helmLP2, air, body: bodyIn, bodyLP: body, wind, boom, ui, radio, mus, wet, bus: { air, body: bodyIn, suit: suitIn, ui, radio, wind, boom } };
  }

  /* --- voices */
  const live = new Set(), loops = new Map(); const last = new Map();
  const ears = { x: 0, y: 0, z: 0, rx: 1, rz: 0 }; // player position, camera right
  function spatial(p) { const dx = p.x - ears.x, dy = p.y - ears.y, dz = p.z - ears.z, d = Math.hypot(dx, dy, dz); return { d, pan: d > .5 ? clamp((dx * ears.rx + dz * ears.rz) / d * smooth(.4, 3, d) * .75, -1, 1) : 0 }; }
  function voice(b, bus, vol0, rate, pos, at, loop) {
    const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; s.loop = !!loop; const a = g(vol0), lp = pos ? bq('lowpass', 16000, .5) : null, pn = pos ? ctx.createStereoPanner() : null; if (pos) { s.connect(lp); lp.connect(a); a.connect(pn); pn.connect(bus); } else { s.connect(a); a.connect(bus); }
    const v = { s, a, lp, pn, v: vol0, pos: pos ? { x: pos.x, y: pos.y, z: pos.z } : null, end: 0 }; if (pos) place(v, 0); s.start(at, loop ? rand() * b.duration * .9 : 0); live.add(v); s.onended = () => { live.delete(v); s.disconnect(); a.disconnect(); lp?.disconnect(); pn?.disconnect(); }; return v;
  }
  function place(v, tc) { const { d, pan } = spatial(v.pos), k = (v.ref ?? 2.4) / Math.max(v.ref ?? 2.4, d), t = ctx.currentTime, set = (p, x) => tc ? p.setTargetAtTime(x, t, tc) : p.setValueAtTime(x, t); set(v.a.gain, v.v * Math.pow(k, 1.15)); set(v.lp.frequency, clamp(15000 / (1 + d * .11), 260, 15000)); set(v.pn.pan, pan); }
  function play(name, o = {}) {
    const none = { stop() {} }; if (!ctx || !N || ctx.state === 'closed') return none; let n = name;
    if (n === 'step' || n === 'footstep') n = 'step_' + (SHOTS['step_' + (o.surface ?? surfaceAt())] ? (o.surface ?? surfaceAt()) : 'sand'); n = SHOTS[n] ? n : ALIAS[n] ?? null; if (!n) return none;
    const [bus, gn, sp] = MIX[n] ?? ['air', .5, .04], now = ctx.currentTime; if (now - (last.get(n) ?? -9) < .045 && !given) return none; last.set(n, now);
    const nv = SHOTS[n][0], v = nv > 1 ? rand() * nv | 0 : 0; const big = bus === 'boom'; const pos = o.pos && !big && o.pos.x !== undefined ? o.pos : null;
    let vol0 = gn * (o.vol ?? 1); if (big && o.pos) vol0 *= Math.pow(18 / Math.max(18, spatial(o.pos).d), .8);
    if (live.size > 48) return none; const x = voice(buffer(`s|${n}|${v}`), N.bus[bus], vol0, (o.rate ?? 1) * (1 + (rand() * 2 - 1) * sp), pos, now + (o.delay ?? 0) + (o.at ?? 0), false);
    if (big) duckMusic(n === 'airburst' ? .15 : .5, n === 'airburst' ? 5 : 1.4); else if (n === 'transmission' || n === 'alarm') duckMusic(.55, 2);
    return { stop(f = .08) { try { x.a.gain.setTargetAtTime(0, ctx.currentTime, f / 3); x.s.stop(ctx.currentTime + f * 2); } catch { /* ended */ } } };
  }
  function duckMusic(to, sec) { const p = N.duck.gain, t = ctx.currentTime; p.cancelScheduledValues(t); p.setTargetAtTime(to, t, .08); p.setTargetAtTime(1, t + sec, 1.6); }
  const surfaceAt = () => { const p = G.player?.pos; if (!p) return 'sand'; if (G.player.indoors || isIn()) return 'metal'; return G.player.surfaceAt?.(p.x, p.z) ?? G.terrain?.surface?.(p.x, p.z) ?? 'sand'; };
  const isIn = () => P.indoors ?? G.player?.indoors ?? G.survival?.indoors ?? false;
  const wanted = new Map(); // loops asked for before the context exists
  function loop(name, on, o = {}) {
    if (name === 'rover') { wanted.set('rover', on); return; }
    if (!LOOPS[name]) return; if (on) wanted.set(name, { ...o, pos: o.pos ? { x: o.pos.x, y: o.pos.y, z: o.pos.z } : null }); else wanted.delete(name); if (!ctx || !N) return;
    let L = loops.get(name); const [bus, gn] = LMIX[name] ?? ['air', .5];
    if (!on) { if (L) { loops.delete(name); const t = ctx.currentTime; L.a.gain.cancelScheduledValues(t); L.a.gain.setTargetAtTime(0, t, .09); L.s.stop(t + .6); } return; }
    if (!L) { L = voice(buffer(`l|${name}|0`), N.bus[bus], 0, 1, bus === 'boom' ? null : o.pos ?? null, ctx.currentTime, true); L.gn = gn; loops.set(name, L); }
    L.want = o.vol ?? 1; L.v = gn * L.want; if (o.pos && L.pos) { L.pos.x = o.pos.x; L.pos.y = o.pos.y; L.pos.z = o.pos.z; } L.far = bus === 'boom' && o.pos ? { x: o.pos.x, y: o.pos.y, z: o.pos.z } : null; if (L.pos) place(L, .05); else L.a.gain.setTargetAtTime(L.v, ctx.currentTime, .06); if (o.rate) L.s.playbackRate.setTargetAtTime(o.rate, ctx.currentTime, .1);
  }
  const auto = {}; const bed = (name, v, rate = 1, tc = .35) => { let L = auto[name]; if (!L) { if (v < .002) return; L = auto[name] = voice(buffer(`l|${name}|0`), N.bus[LMIX[name][0]], 0, 1, null, ctx.currentTime, true); } const t = ctx.currentTime; L.a.gain.setTargetAtTime(v, t, tc); L.s.playbackRate.setTargetAtTime(rate, t, tc); if (v < .002) { if (!L.zero) L.zero = t; else if (t - L.zero > 8) { L.s.stop(); delete auto[name]; } } else L.zero = 0; };

  /* --- music */
  let mood = null, player = null; const fades = [];
  function sample(inst, m) { const I = INST[inst]; const k = clamp(Math.round((m - I.lo) / I.step) * I.step + I.lo, I.lo, I.hi); return [buffer(`i|${inst}|${k}`), Math.pow(2, (m - k) / 12)]; }
  function note(pl, [inst, , m, len, v, pan = 0], at, spb) {
    const [b, r] = sample(inst, m), s = ctx.createBufferSource(), a = g(0), pn = ctx.createStereoPanner(); s.buffer = b; s.playbackRate.value = r; pn.pan.value = clamp(pan, -1, 1); let head = s;
    const dur = len * spb; let end;
    if (inst === 'strings') { s.loop = true; const f = bq('lowpass', 500 + v * 5200 + mhz(m) * 1.2, .4); s.connect(f); head = f; const at0 = Math.min(1.1, dur * .45); a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(v * .5, at + at0); a.gain.setValueAtTime(v * .5, at + Math.max(at0, dur * .72)); a.gain.linearRampToValueAtTime(0, at + dur + 1.3); end = at + dur + 1.4; s.start(at, rand() * 4); }
    else { const f = bq('lowpass', inst === 'piano' ? 700 + v * v * 6500 : inst === 'pluck' ? 1100 + v * 4000 : 5000, .3); s.connect(f); head = f; const G0 = { piano: .95, pluck: .7, bell: .8 }[inst]; a.gain.setValueAtTime(v * G0, at); end = at + (inst === 'piano' ? Math.max(dur + 1.6, 3.2) : b.duration / r); if (inst === 'piano') { a.gain.setValueAtTime(v * G0, at + Math.max(dur, 1.4)); a.gain.setTargetAtTime(0, at + Math.max(dur, 1.4), .7); } s.start(at); }
    head.connect(a); a.connect(pn); pn.connect(pl.out); s.stop(end); s.onended = () => { s.disconnect(); a.disconnect(); pn.disconnect(); head.disconnect(); };
  }
  function music(m, { fade = null, now = false } = {}) {
    if (m !== null && !MOODS[m]) return; if (m === mood) return; mood = m; if (!ctx || !N) return;
    if (player) { const o = player.out.gain, t = ctx.currentTime, f = fade ?? (m === null ? 5 : 3.5); o.cancelScheduledValues(t); o.setValueAtTime(o.value, t); o.linearRampToValueAtTime(0, t + f); const q = player; q.dead = true; fades.push([t + f + 6, q]); player = null; }
    if (m) startMood(m, now);
  }
  function startMood(m) { const M = MOODS[m], out = g(M.vol, N.mus), send = g(M.wet, N.wet); out.connect(send); player = { m, M, out, send, k: 0, R: new Rng((G.time?.sol ?? 1) * 7 + m.length), next: ctx.currentTime + (m === 'calm' || m === 'work' || m === 'night' ? (startMood.used ? 4 : 1.2) : .25), q: [], i: 0, end: 0 }; startMood.used = true; }
  function pump() {
    const t = ctx.currentTime; for (let i = fades.length - 1; i >= 0; i--) if (t > fades[i][0]) { fades[i][1].out.disconnect(); fades[i][1].send.disconnect(); fades.splice(i, 1); }
    const p = player; if (!p) return; const spb = 60 / p.M.bpm;
    if (p.i >= p.q.length && t > p.next - 1.2) { const c = p.M.build(p.k++, p.R); p.q = c.ev.sort((a, b) => a[1] - b[1]); p.i = 0; p.t0 = Math.max(p.next, t + .1); p.next = p.t0 + c.len * spb + p.R.r(...p.M.gap); }
    let n = 0; while (p.i < p.q.length && p.t0 + p.q[p.i][1] * spb < t + 1.0 && n++ < 14) { const e = p.q[p.i++], h = (p.R.n() - .5) * .016; note(p, e, Math.max(t + .01, p.t0 + e[1] * spb + h), spb); }
  }

  /* --- automatic beds */
  let br = { t: 1.2, phase: 'out' }, hb = 0, creakT = 5, tickT = 6, gust = 0, exS = 0, prS = 0, bumpT = 0, wasAlt = 0, slowT = 0, breathing = 0;
  function beds(dt) {
    const t = ctx.currentTime, env0 = G.env ?? {}, pl = G.player, s = G.survival?.s, dust = clamp(env0.dust ?? 0), w = env0.wind ? Math.hypot(env0.wind.x, env0.wind.z) : 4, inn = isIn() ? 1 : 0, paused = !!G.paused, title = mood === 'title';
    // ears: at the player, panned with the camera
    const c = G.camera, e = c?.matrixWorld?.elements; if (e) { ears.rx = e[0]; ears.rz = e[2]; } const pp = pl?.pos && !title ? pl.pos : c?.position; if (pp) { ears.x = pp.x; ears.y = pp.y + (pl?.pos ? 1.5 : 0); ears.z = pp.z; }
    const station = clamp((G.survival?.st?.pressure ?? 40) / 100 + .35), pr = P.pressure ?? (inn ? station : 0); prS += (pr - prS) * (1 - Math.exp(-dt * .9));
    const st = (p, v, k = .15) => p.setTargetAtTime(v, t, k); st(N.helmLP.frequency, 520 * Math.pow(17, prS)); st(N.helmLP2.frequency, 900 * Math.pow(12, prS)); st(N.air.gain, lerp(.62, 1, prS)); st(N.roomIn.gain, inn * lerp(.15, .8, prS)); st(N.bodyLP.frequency, lerp(1900, 4200, prS)); st(N.wind.frequency, inn ? 320 : lerp(850, 2600, dust));
    st(N.sfx.gain, vol.sfx * (paused ? 0 : 1), .08); st(N.suitV.gain, vol.suit * (paused ? 0 : 1), .08); st(N.pauseLP.frequency, paused ? 1100 : 18000, .2); st(N.musicV.gain, vol.music * (paused ? .6 : 1), .2); st(N.master.gain, muted ? 0 : vol.master, .08);
    if (paused) return;
    // wind. Six millibar moves little, so it is mostly felt low in the suit, with a thin edge tone at the neck ring
    gust += ((w - 3) / 9 - gust) * (1 - Math.exp(-dt * 1.6)); const gu = clamp(gust, .05, 3), hab = inn ? .28 : 1, dv = G.fx?.devilProximity ?? 0;
    bed('wind_low', hab * (.055 + .13 * Math.pow(gu, 1.2) + dv * .3) * (1 - .3 * dust), .85 + .22 * Math.min(gu, 2)); bed('wind_mid', hab * (.02 + .09 * Math.pow(gu, 1.6) + dv * .3), .8 + .35 * Math.min(gu, 2)); bed('wind_edge', hab * (inn ? .3 : 1) * .10 * smooth(.3, 1.6, gu), .8 + .28 * Math.min(gu, 2));
    bed('storm', smooth(.15, .95, dust) * (inn ? .20 : .46) * (.75 + .22 * gu), .8 + .16 * Math.min(gu, 2.4)); bed('sandhiss', inn ? 0 : smooth(.12, .9, dust) * .24 * (.5 + .4 * gu) + dv * .25 + .03 * smooth(.6, 1.4, gu), 1); bed('helmet_hits', inn || pl?.seated ? 0 : smooth(.25, .9, dust) * .15 + dv * .2, 1);
    // suit
    const useSuit = title ? 0 : 1; bed('fan', useSuit * (s && s.power <= 0 ? 0 : .034), 1); bed('room', inn * (G.survival?.st?.blackout ? .012 : .10) * lerp(.4, 1, prS), 1);
    const o2 = P.o2 ?? (s ? s.o2 / 100 : 1), ex = P.exertion ?? pl?.exertion ?? 0; exS += (ex - exS) * (1 - Math.exp(-dt * (ex > exS ? .45 : .16))); const crit = P.critical ?? (s ? Math.min(s.o2, s.power + 4, s.warmth + 2) < 12 : false), low = smooth(.25, .04, o2), need = clamp(Math.max(exS, low * .9)), dead = pl?.dead || G.survival?.dead;
    if (useSuit && !dead) {
      br.t -= dt; if (br.t <= 0) { // breathe: two buffers per cycle, tempo and effort from the body
        const hv = need > .72 ? 2 : need > .33 ? 1 : 0, inh = br.phase === 'out'; br.phase = inh ? 'in' : 'out'; const len = lerp(inh ? 1.5 : 2.6, inh ? .62 : .78, need) * (.92 + rand() * .18) * (low > .5 && rand() < .2 ? .6 : 1), key = `b|${br.phase}|${hv}${rand() * 2 | 0}`; const b = breathBuf(key), v = voice(b, N.suitIn, lerp(.055, .34, Math.pow(need, .85)) * (inh ? 1 : .85), clamp(b.duration / (len * .95), .8, 1.35), null, t, false); br.v = v; br.t = len + (inh ? .06 : lerp(.9, .02, need)); breathing = br.phase === 'out' ? 1 : 0;
      }
      if (crit) { hb -= dt; if (hb <= 0) { hb = lerp(.95, .58, Math.max(low, exS)); play('heartbeat', { vol: .7 + .5 * low }); } }
      creakT -= dt * (1 + (pl?.speed ?? 0) * .5); if (creakT < 0) { creakT = 5 + rand() * 12; if (rand() < .6 && (pl?.speed ?? 0) > .3) play('suit_creak', { vol: .5 + rand() * .5 }); else play('rustle', { vol: .4 + rand() * .4 }); }
    }
    if (inn) { tickT -= dt; if (tickT < 0) { tickT = 7 + rand() * 25; const a = rand() * 6; play('hull_tick', { pos: { x: Math.cos(a) * 4, y: 3, z: Math.sin(a) * 4 }, vol: .4 + rand() * .6 }); } }
    // rover
    const rv = wanted.get('rover') ? 1 : 0, sp = Math.abs(P.roverSpeed || 0); bed('rover_whine', rv * (.02 + .10 * smooth(.1, 5, sp) + .09 * P.roverLoad), .32 + sp * .155 + P.roverLoad * .05, .12); bed('rover_ground', rv * .55 * smooth(.2, 7, sp), .7 + sp * .06, .15);
    if (rv && sp > 1.2) { bumpT -= dt * sp; if (bumpT < 0) { bumpT = 5 + rand() * 22; play('rover_bump', { vol: .10 + rand() * .25 * smooth(1, 7, sp) }); } }
    // follow params
    const rs = loops.get('radio_static'), rt = loops.get('radio_tone'), k = clamp(P.signalStrength); if (rs) st(rs.a.gain, LMIX.radio_static[1] * (rs.want ?? 1) * lerp(1, .12, k * k)); if (rt) { st(rt.a.gain, LMIX.radio_tone[1] * (rt.want ?? 1) * Math.pow(k, 1.6)); st(rt.s.playbackRate, 1, .2); }
    const re = loops.get('retro'); if (re) { const d = re.far ? spatial(re.far).d : 60, th = P.throttle; st(re.a.gain, LMIX.retro[1] * (re.want ?? 1) * th * Math.pow(26 / Math.max(26, d), .7), .1); st(re.s.playbackRate, .8 + .3 * th, .1); }
    slowT -= dt; if (slowT < 0) { slowT = .12; for (const v of live) if (v.pos) place(v, .08); }
  }
  const breathBuf = key => { let b = bufs.get(key); if (!b) { const [, kd, h] = key.split('|'); const d = breath(new Rng(key.charCodeAt(key.length - 1) * 91 + kd.length * 7 + h * 3), kd, [0, .5, 1][+h[0]]); b = ctx.createBuffer(1, d.length, SR); b.copyToChannel(d, 0); bufs.set(key, b); } return b; };

  /* --- life cycle */
  function start() { build(); const m = mood; mood = null; if (m) music(m); for (const [n, o] of wanted) if (n !== 'rover') loop(n, true, o); }
  function unlock() {
    if (given) return; try { if (!ctx) { const C = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (!C) return; ctx = new C({ latencyHint: 'interactive' }); start(); } if (ctx.state !== 'running' && !hiddenPause) ctx.resume().catch(() => {}); } catch (e) { console.warn('[audio]', e); }
  }
  if (given) start(); else {
    for (const ev of ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click']) addEventListener(ev, unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { hiddenPause = document.hidden; if (!ctx) return; if (hiddenPause) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {}); });
  }
  const say = (n, o) => { try { play(n, o); } catch (e) { console.warn('[audio]', n, e); } };
  G.events?.on('footstep', d => say('step', { surface: isIn() || d?.surface === 'metal' ? 'metal' : d?.surface, vol: lerp(.45, 1.15, clamp(d?.strength ?? .7, 0, 1.4)) }));
  G.events?.on('interactEvent', d => { const e = d?.event; if (e === 'hit') say('hammer', { vol: .8 }); });
  return {
    play, loop, music, unlock, params: P, names: { play: Object.keys(SHOTS), loop: Object.keys(LOOPS).concat('rover'), moods: Object.keys(MOODS) },
    set(k, v) { P[k] = v; }, volume(b, v) { if (v === undefined) return vol[b]; vol[b] = clamp(v); try { localStorage.setItem('solitary.volume', JSON.stringify(vol)); } catch { /* private mode */ } },
    get context() { return ctx; }, get nodes() { return N; }, get mood() { return mood; }, get breath() { return breathing; }, mute(m) { muted = m; },
    update(dt) { if (!ctx || !N) return; if (!given && ctx.state !== 'running') return; const d = Math.min(.1, dt || G.time?.dt || .016); try { beds(d); pump(); } catch (e) { if (!beds.err) { beds.err = 1; console.error('[audio]', e); } } },
  };
}
