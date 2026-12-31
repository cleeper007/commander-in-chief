// Visor HUD and screen router. Screens live in ui_screens.js, the map in ui_map.js, dish and radio in ui_radio.js.
import { createScreens } from './ui_screens.js';
import { createSetpieces } from './setpieces.js';

/** tiny DOM builder: h('div.cls', {attrs, onclick}, ...children) */
export function h(sel, props, ...kids) {
  const [tag, ...cls] = sel.split('.'); const e = document.createElement(tag || 'div'); if (cls.length) e.className = cls.join(' ');
  if (props != null && props !== false && (typeof props !== 'object' || props.nodeType || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const k in props) { const v = props[k]; if (v == null || v === false) continue; if (k.startsWith('on')) e[k] = v; else if (k === 'style') e.style.cssText = v; else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
  return e;
}
export const fill = (e, ...k) => { e.replaceChildren(...k.flat(4).filter(c => c != null && c !== false)); return e; };
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const fmtDist = m => m < 995 ? `${m < 100 ? Math.round(m) : Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
export const fmtHour = t => { const m = Math.floor(((t % 24) + 24) % 24 * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const CAIRN = '<svg class="cairn" viewBox="0 0 60 64" aria-hidden="true"><g fill="none" stroke="#f1eadc" stroke-width="2.6"><path d="M7 56c-3-7 4-14 14-14.500s29-2 32 5.500-2 13-13 13.500-30 2-33-4.500z"/><path d="M14 36c-2-6 3-11 12-11.500s19 0 20.500 6-3 9.500-11 10-19.500 1.500-21.500-4.500z"/><path d="M22 18c-1-5 3-8.500 8.500-8.500s9.500 2.500 9.500 7-3.500 7-9 7.300-8-1.500-9-5.800z"/></g><circle cx="31" cy="4" r="3" fill="#dbe35a"/></svg>';
const SAVE = 'solitary.settings';

export async function createUI(G) {
  const root = document.getElementById('ui') ?? document.body.appendChild(h('div', { id: 'ui' }));
  const U = { h, clamp, fmtDist, fmtHour, root, stack: [], settings: { quality: G.quality, sensitivity: 1, invert: false, master: .9, music: .7, sfx: 1, suit: .8, subtitles: 1, colour: false, calm: matchMedia('(prefers-reduced-motion:reduce)').matches, text: 1 } };
  const set = U.settings; try { Object.assign(set, JSON.parse(localStorage.getItem(SAVE) || '{}')); } catch { /* defaults */ }
  set.quality = 'auto'; try { set.quality = localStorage.getItem('solitary.quality') || 'auto'; } catch { /* automatic */ } // the player's own choice lives under its own key; otherwise main.js decides
  const S = () => G.survival, M = () => G.missions, sfx = n => { try { G.audio?.play?.(n); } catch { /* optional */ } };
  U.sfx = sfx;

  // ================================================================ HUD markup
  const ns = 'http://www.w3.org/2000/svg';
  const arc = (r, a0 = 4, a1 = 86) => { const p = a => [r * Math.sin(a * Math.PI / 180), 250 - r * Math.cos(a * Math.PI / 180)].map(v => v.toFixed(2)); return `M${p(a0)}A${r} ${r} 0 0 1 ${p(a1)}`; };
  const ARCS = [['o2', 224, 7, 'var(--bone)'], ['power', 208, 4, 'var(--lime)'], ['warmth', 197, 4, 'var(--heat)']];
  const vit = h('div.vitals'); vit.innerHTML = `<svg viewBox="0 0 250 250" aria-hidden="true">${ARCS.map(([k, r, w, c]) => `<path class="tr" d="${arc(r)}" stroke-width="${w}"/><path class="v" data-k="${k}" d="${arc(r)}" stroke-width="${w}" style="stroke:${c}" pathLength="100"/>`).join('')}<g class="nt"><path d="M0 0" stroke="#dbe35a" stroke-width="2.500"/></g></svg><div class="big num"><b style="font-weight:400"></b><sup>%</sup></div><div class="min num"></div><div class="ph num"></div>`;
  const vArc = Object.fromEntries([...vit.querySelectorAll('.v')].map(e => [e.dataset.k, e])), notch = vit.querySelector('.nt');
  const big = vit.querySelector('.big b'), mins = vit.querySelector('.min'), ph = vit.querySelector('.ph');
  ph.innerHTML = '<span><i style="background:var(--lime)"></i><b style="font-weight:400"></b></span><span><i style="background:var(--heat)"></i><b style="font-weight:400"></b></span>';
  const [pwT, whT] = ph.querySelectorAll('b');
  const keyRing = '<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="16"/><circle class="r" cx="18" cy="18" r="16" pathLength="100" stroke-dasharray="0 100"/></svg><span></span>';
  const el = {
    compass: h('canvas.compass'), goal: h('div.goal', { role: 'status' }), vit, low: h('div.alsolow'), clock: h('div.clock.num'), drive: h('div.drive.num', { hidden: true }),
    warn: h('div.warn.gone', { role: 'alert' }), caption: h('div.caption.gone', { 'aria-live': 'polite' }), toasts: h('div.toasts', { 'aria-live': 'polite' }),
    prompt: h('div.prompt.gone', h('div.key', { html: keyRing }), h('span.pt', h('b'), h('small', 'Hold'))), mark: h('div.mark.gone', { html: '<div><svg viewBox="0 0 22 22"><path d="M11 2l7 9-7 9-7-9z" fill="none" stroke="#dbe35a" stroke-width="2.200"/><circle cx="11" cy="11" r="2" fill="#dbe35a"/></svg><span class="num"></span></div>' }),
  };
  const touch = h('div.pads');
  const hud = h('div.hud.off', el.compass, el.goal, el.mark, el.vit, el.low, el.clock, el.drive, el.toasts, el.warn, el.caption, el.prompt, touch);
  root.append(hud);
  const ring = el.prompt.querySelector('.r'), keyT = el.prompt.querySelector('.key span'), pText = el.prompt.querySelector('.pt b'), pHint = el.prompt.querySelector('.pt small'), markT = el.mark.querySelector('span');

  // ================================================================ touch controls
  const T = {}, tb = (cls, label, on, off) => { const b = h('button.' + cls, { 'aria-label': label, html: { jump: 'Jump', run: 'Run', use: 'Hold', lamp: 'Lamp', menu: '<svg viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 8h16M5 13h16M5 18h16"/></svg>' }[cls] }); b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch { /* fine */ } on(b); }); for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, () => off?.(b)); touch.append(b); return T[cls] = b; };
  tb('use', 'Use', () => G.controller?.hold?.('interact', true), () => G.controller?.hold?.('interact', false)); T.use.hidden = true;
  tb('jump', 'Jump', () => { G.controller?.press?.('jump'); G.controller?.hold?.('jump', true); }, () => G.controller?.hold?.('jump', false));
  let run = false; tb('run', 'Run', b => { run = !run; b.classList.toggle('on', run); G.controller?.hold?.('run', run); });
  tb('lamp', 'Lamp', () => G.controller?.press?.('lamps')); tb('menu', 'Wrist computer', () => U.open('wrist'));
  const stick = h('div.stick', { hidden: true }, h('i')); touch.append(stick);
  const setTouch = v => document.body.classList.toggle('touch', v);
  if (matchMedia('(pointer:coarse)').matches) setTouch(true);
  addEventListener('touchstart', () => setTouch(true), { passive: true, once: true });

  // ================================================================ screens
  const PAUSE = new Set(['title', 'wrist', 'bench', 'sleep', 'pause', 'settings', 'controls', 'card', 'death', 'ending', 'new']);
  const screens = createScreens(G, U);
  const live = new Map(); // name -> {el, update, close, esc}
  U.isOpen = n => n ? live.has(n) : live.size > 0;
  U.top = () => [...live.values()].at(-1) ?? null;
  const sync = () => {
    const names = [...live.keys()];
    for (const s of live.values()) s.el.classList.toggle('under', s !== U.top()); G.paused = names.some(n => PAUSE.has(n)); G.controller && (G.controller.uiOpen = names.length > 0);
    hud.classList.toggle('off', !G.started || hide || names.some(n => n !== 'card' || true) || !!G.setpieces?.busy);
    if (names.length && document.pointerLockElement) document.exitPointerLock?.();
  };
  let hide = false; U.hideHud = v => { hide = v; sync(); }; U.sync = sync;
  U.open = (name, arg) => {
    if (live.has(name)) U.close(name, true); const s = screens[name]?.(arg); if (!s) return null;
    s.name = name; s.back = document.activeElement; live.set(name, s); s.el.classList.add('scr'); root.append(s.el); sync();
    if (!['title', 'card', 'radio'].includes(name)) sfx('open');
    requestAnimationFrame(() => (s.nofocus ? null : s.el.querySelector('[data-first]') ?? s.el.querySelector('button:not(:disabled),[tabindex="0"]'))?.focus({ preventScroll: true })); return s;
  };
  U.close = (name, quiet) => { const s = name ? live.get(name) : U.top(); if (!s) return; live.delete(s.name); s.close?.(); s.el.remove(); sync(); if (!quiet) sfx('close'); if (live.size) { const t = U.top(); (t.el.contains(s.back) ? s.back : t.el.querySelector('button:not(:disabled)'))?.focus?.({ preventScroll: true }); } else if (G.started) document.getElementById('view')?.focus?.({ preventScroll: true }); };
  U.closeAll = () => { for (const n of [...live.keys()].reverse()) U.close(n, true); };

  // one key handler for every screen: arrows walk the buttons, Escape goes back
  addEventListener('keydown', e => {
    const s = U.top(); if (!s) return; if (s.key?.(e)) { e.preventDefault(); e.stopPropagation(); return; }
    if (e.code === 'Escape' || (e.code === 'Tab' && s.name === 'wrist' && !e.shiftKey && !U.tabbing) ) { if (s.esc !== false) { e.preventDefault(); e.stopPropagation(); (s.esc ?? (() => U.close(s.name)))(); } return; }
    const d = { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 }[e.code]; const a = document.activeElement;
    if (d && !/INPUT|SELECT/.test(a?.tagName ?? '')) { const scope = a?.closest?.('[role=tablist]'); if (/Left|Right/.test(e.code) && !scope) return; const list = [...(scope ?? s.el).querySelectorAll('button:not(:disabled),input,select')].filter(b => b.offsetParent && (scope || !b.closest('[role=tablist]'))); if (!list.length) return; const i = list.indexOf(a); list[i < 0 ? 0 : (i + d + list.length) % list.length].focus(); if (scope) document.activeElement.click(); e.preventDefault(); e.stopPropagation(); }
  }, true);
  root.addEventListener('mouseover', e => { if (e.target.closest?.('button') && !e.target.closest('button').contains(e.relatedTarget)) sfx('hover'); });
  root.addEventListener('click', e => { if (e.target.closest?.('button')) sfx('click'); }, true);

  const playing = () => G.started && !U.isOpen() && !S()?.dead && !G.controller?.cineOn && !G.setpieces?.busy;
  const on = (n, f) => G.events.on(n, f);
  on('key:pause', () => { if (G.setpieces?.busy) return G.setpieces.skip?.(); if (playing() && !G.controller?.photoOn) U.open('pause'); });
  on('pointerunlock', () => { if (playing() && !G.controller?.photoOn && document.hasFocus()) setTimeout(() => { if (playing() && !document.pointerLockElement) U.open('pause'); }, 60); });
  for (const [k, tab] of [['wrist', 'tasks'], ['inventory', 'pack'], ['map', 'map'], ['log', 'log']]) on('key:' + k, () => { if (playing() && !G.controller?.photoOn) U.open('wrist', { tab }); });
  on('key:help', () => { if (playing()) U.open('controls'); });
  on('key:rover', () => { if (G.rover?.driving && playing()) G.rover.exit?.(); });
  on('photo', v => { v ? U.photo() : U.photoOff?.(); });
  addEventListener('blur', () => { if (playing() && !G.shot && !G.dev) U.open('pause'); });

  // ================================================================ events from the game
  const capQ = []; let cap = null, capT = 0;
  on('caption', c => { if (!set.subtitles || capQ.some(q => q.text === c.text)) return; capQ.push({ text: c.text, d: c.dur ?? Math.max(2.8, c.text.split(' ').length * .36), delay: c.delay ?? 0 }); });
  on('missionsReset', () => { capQ.length = 0; cap = null; el.caption.classList.add('gone'); goalT = 0; lastGoal = ''; });
  let warnT = 0; on('warn', w => { el.warn.textContent = w.text; el.warn.dataset.l = w.level; el.warn.classList.remove('gone'); warnT = 3 + w.level * 1.3; sfx(w.level > 2 ? 'alarm' : w.level > 1 ? 'alarm_low' : 'notify'); });
  const toast = (...k) => { const d = h('div', ...k); el.toasts.append(d); while (el.toasts.children.length > 5) el.toasts.firstChild.remove(); setTimeout(() => d.classList.add('gone'), 4200); setTimeout(() => d.remove(), 4900); };
  U.toast = toast; on('toast', t => toast(t.text));
  const nm = id => G.inventory?.ITEMS[id]?.name ?? id;
  on('pickup', p => toast(nm(p.id), p.n > 1 ? ` x${p.n}` : '', p.where === 'bed' ? h('span.dim', ', in the Mule') : ''));
  on('haul', p => toast(h('em', p.title), h('br'), Object.entries(p.items).map(([k, n]) => k === 'water' ? `${n} litres of water` : `${nm(k)}${n > 1 ? ' x' + n : ''}`).join(', ')));
  on('stowed', l => toast(h('span.dim', 'On the shelf: '), l.map(([k, n]) => `${nm(k)}${n > 1 ? ' x' + n : ''}`).join(', ')));
  on('crafted', r => { if (!U.isOpen('bench')) toast('Made: ', r.label ?? nm(Object.keys(r.makes)[0])); });
  on('log', () => { if (G.started && !U.isOpen()) toast(h('span.dim', 'New log entry')); });
  on('found', f => { toast(h('em', f.name)); capQ.push({ text: f.text, d: Math.max(6, f.text.split(' ').length * .34), delay: .2 }); sfx('objective'); });
  on('ui', u => { if (u.open === 'wrist') U.open('wrist', { tab: u.tab }); else U.open(u.open, u); });
  on('chapter', c => { if (c.sleep) return; toast(h('em', `Sol ${c.sol}`)); });
  on('death', d => { U.closeAll(); G.audio?.music?.(null); setTimeout(() => { G.post?.set?.({ fade: 0 }); U.open('death', d); }, G.shot ? 0 : 2600); });
  on('ending', e => { const go = () => { U.closeAll(); U.open('ending', e); }; e.kind === 'landed' && !G.shot ? setTimeout(go, 1800) : go(); });
  on('restored', () => { el.warn.classList.add('gone'); warnT = 0; });
  on('fx:wind', () => {});

  // ================================================================ settings
  U.saveSettings = () => { try { localStorage.setItem(SAVE, JSON.stringify({ ...set, quality: undefined })); } catch { /* private window */ } };
  U.apply = () => {
    document.body.classList.toggle('cb', !!set.colour); document.body.classList.toggle('calm', !!set.calm); root.style.setProperty('--ts', set.text); root.style.setProperty('--sub', set.subtitles || 1);
    const C = G.controller; if (C) { C.sensitivity = set.sensitivity; C.invertY = set.invert; C.shake = set.calm ? 0 : 1; }
    for (const b of ['master', 'music', 'sfx', 'suit']) try { G.audio?.volume?.(b, set[b]); } catch { /* optional */ }
  };
  U.setQuality = q => { // only ever called from the settings menu
    set.quality = q; let tier = q; try { q === 'auto' ? localStorage.removeItem('solitary.quality') : localStorage.setItem('solitary.quality', q); } catch { /* private window */ }
    if (q === 'auto') tier = G.autoQuality?.() ?? G.quality; if (tier && tier !== G.quality) { G.quality = tier; G.events.emit('quality', tier); G.resize?.(); }
  };
  on('notice', n => n?.text && toast(n.text));

  // ================================================================ per frame
  const cv = el.compass, cx = cv.getContext('2d'); let cw = 0, cR = { width: 0, height: 0 }, promptW = 200, promptL = '';
  const v3 = G.THREE ? new G.THREE.Vector3() : null, fw = G.THREE ? new G.THREE.Vector3() : null;
  const css = n => getComputedStyle(document.body).getPropertyValue(n).trim() || '#fff'; let COL = {};
  const recol = () => { const st = getComputedStyle(document.documentElement), b = getComputedStyle(document.body); for (const k of ['bone', 'lime', 'teal', 'heat', 'bad']) COL[k] = (b.getPropertyValue('--' + k) || st.getPropertyValue('--' + k)).trim(); };
  function compass(yaw) {
    const dpr = Math.min(2, devicePixelRatio); if (cw !== innerWidth * dpr || !cR.width) { cR = cv.getBoundingClientRect(); if (!cR.width) return; cw = innerWidth * dpr; cv.width = cR.width * dpr; cv.height = cR.height * dpr; }
    const W = cR.width, H = cR.height; if (!W) return; cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H); cx.textAlign = 'center'; cx.lineCap = 'butt';
    const span = W < 500 ? 80 : 110, X = a => { let d = ((a - yaw) % 360 + 540) % 360 - 180; return Math.abs(d) > span / 2 ? null : W / 2 + d / span * W; }, Y = x => 14 + 9 * ((x - W / 2) / (W / 2)) ** 2, A = x => clamp(1.25 * (1 - Math.abs(x - W / 2) / (W / 2)) * 1.6);
    cx.font = `${W < 500 ? 12 : 13}px B612, sans-serif`; cx.shadowColor = 'rgba(19,12,8,.9)'; cx.shadowBlur = 4;
    for (let a = 0; a < 360; a += 5) { const x = X(a); if (x == null) continue; const m = a % 45 === 0, y = Y(x); cx.globalAlpha = A(x) * (m ? 1 : a % 15 ? .38 : .65); cx.strokeStyle = COL.bone; cx.lineWidth = m ? 2 : 1.2; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x, y + (m ? 9 : a % 15 ? 4 : 6)); cx.stroke(); if (m || a % 15 === 0) { cx.fillStyle = COL.bone; cx.globalAlpha = A(x) * (m ? 1 : .55); if (m || W > 500) cx.fillText(m ? ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][a / 45] : a, x, y + 23); } }
    cx.globalAlpha = 1; cx.fillStyle = COL.bone; cx.beginPath(); cx.moveTo(W / 2, 10); cx.lineTo(W / 2 - 4, 3); cx.lineTo(W / 2 + 4, 3); cx.fill();
    const p = G.player?.pos; if (!p) return; const o = M()?.objective?.();
    const mk = (q, kind, main) => { const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d < (main ? 5 : 25)) return; let a = Math.atan2(dx, -dz) * 180 / Math.PI, x = X(a), edge = 0; if (x == null) { if (!main) return; const s = ((a - yaw) % 360 + 540) % 360 - 180; edge = Math.sign(s) || 1; x = W / 2 + edge * (W / 2 - 14); } const y = Y(x) + 34;
      cx.globalAlpha = main ? 1 : A(x) * .9; cx.lineWidth = 2; cx.strokeStyle = main ? COL.lime : COL.bone; cx.fillStyle = cx.strokeStyle; cx.beginPath();
      if (edge) { cx.moveTo(x - edge * 4, y - 6); cx.lineTo(x + edge * 5, y); cx.lineTo(x - edge * 4, y + 6); cx.fill(); }
      else if (kind === 'home') { for (const [w2, yy] of [[8, 4], [6, -.5], [3.6, -5]]) { cx.moveTo(x + w2, y + yy); cx.ellipse(x, y + yy, w2, 2, 0, 0, 7); } cx.fill(); }
      else if (kind === 'mule') { cx.rect(x - 7, y - 4, 14, 5); cx.fill(); cx.beginPath(); for (const k of [-5, 0, 5]) { cx.moveTo(x + k + 2, y + 3.5); cx.arc(x + k, y + 3.5, 2, 0, 7); } cx.fill(); }
      else { cx.moveTo(x, y - 7); cx.lineTo(x + 5.5, y); cx.lineTo(x, y + 7); cx.lineTo(x - 5.5, y); cx.closePath(); cx.stroke(); }
      cx.textAlign = edge > 0 ? 'right' : edge < 0 ? 'left' : 'center'; if (main) mainX = x; if (main || (Math.abs(x - W / 2) < W * .32 && Math.abs(x - mainX) > 54)) cx.fillText(fmtDist(d), edge ? x - edge * 12 : x, edge ? y + 5 : y + 21); cx.textAlign = 'center'; };
    let mainX = -999; if (o?.pos) mk(o.pos, 'goal', true); if (S() && !S().indoors) mk({ x: 0, z: 0 }, 'home'); const r2 = G.rover?.pos; if (r2 && !G.rover.driving && M()?.state?.idx > 3) mk(r2, 'mule'); cx.globalAlpha = 1;
  }
  const project = (q, y = 0) => { v3.set(q.x, (q.y ?? 0) + y, q.z).project(G.camera); return v3.z > 1 || v3.z < -1 ? null : { x: (v3.x * .5 + .5) * innerWidth, y: (-v3.y * .5 + .5) * innerHeight }; };

  let lastGoal = '', goalT = 0, slow = 0, promptId = null, peek = 0;
  U.showGoal = () => { goalT = 7; };
  const st = (e, v) => { if (e.__t !== v) { e.__t = v; e.textContent = v; } };
  function goal(dt) {
    const o = M()?.objective?.(); const key = o ? o.id + (o.n ? o.n[0] : '') : '';
    if (key !== lastGoal) { lastGoal = key; el.goal.replaceChildren(...(o ? [h('small', o.mission), o.text, o.n ? h('span.n.num', `${o.n[0]} of ${o.n[1]}${o.unit ? ' ' + o.unit : ''}`) : ''] : [])); goalT = 9; }
    const early = (M()?.state?.idx ?? 9) < 4; goalT -= dt; el.goal.classList.toggle('quiet', !o || (goalT < 0 && !early) || warnT > 0);
  }
  function vitals() {
    const s = S().s, low = [];
    const setA = (k, v, danger) => { const a = vArc[k]; a.setAttribute('stroke-dasharray', `${clamp(v, 0, 100).toFixed(1)} 100`); a.style.stroke = danger ? 'var(--bad)' : { o2: 'var(--bone)', power: 'var(--lime)', warmth: 'var(--heat)' }[k]; };
    setA('o2', s.o2, s.o2 < 15 || (s.o2 < S().returnMark && !S().indoors)); setA('power', s.power, s.power < 10); setA('warmth', s.warmth, s.warmth < 25);
    st(big, Math.ceil(s.o2)); const m = S().minutesOfAir(); st(mins, S().indoors && S().st.o2 > .01 ? 'On station air' : S().seated && S().roverAir > 0 ? `Mule air, ${Math.round(S().roverAir / 2.4)}%` : m >= 1.5 ? `${Math.round(m)} min of air` : `${Math.max(0, Math.round(m * 60 / 5) * 5)} s of air`);
    st(pwT, `Power ${Math.round(s.power)}`); st(whT, `Heat ${Math.round(s.warmth)}`);
    const rm = S().returnMark, showN = !S().indoors && !S().seated && S().airDist > 40; notch.style.opacity = showN ? 1 : 0;
    if (showN) { const a = (4 + 82 * clamp(rm / 100)) * Math.PI / 180, q = r => `${(r * Math.sin(a)).toFixed(1)} ${(250 - r * Math.cos(a)).toFixed(1)}`; notch.firstChild.setAttribute('d', `M${q(216)}L${q(238)}`); }
    if (s.integrity < 80 && !S().tutorialFloor) low.push(['Suit seal', Math.round(s.integrity) + '%', s.integrity < 60]); if (s.water < 30) low.push(['Thirsty', '', s.water < 15]); if (s.energy < 30) low.push(['Hungry', '', s.energy < 15]); if (s.rest < 22) low.push(['Worn out', '', 0]); if (G.inventory && G.inventory.mass() > 45) low.push([`Pack ${Math.round(G.inventory.mass())} kg`, '', 0]);
    const lk = low.join(); if (el.low.__k !== lk) { el.low.__k = lk; el.low.replaceChildren(...low.map(([a, b, c]) => h('div', c ? h('b', a) : a, b ? ' ' + b : ''))); }
    const ck = `${G.time.sol}|${fmtHour(G.time.hour)}|${Math.round(S().indoors ? -99 : S().temp)}`; if (el.clock.__k !== ck) { el.clock.__k = ck; el.clock.replaceChildren(h('b', `Sol ${G.time.sol}`), h('br'), h('span', fmtHour(G.time.hour)), h('br'), h('span', S().indoors ? `${S().st.pressure.toFixed(0)} kPa` : `${Math.round(S().temp)} °C`.replace('-', '\u2212'))); }
    const R = G.rover, dr = !!R?.driving; el.drive.hidden = !dr; if (dr) { const k = `${Math.round(Math.abs(R.speed) * 3.6)}|${Math.round(R.battery)}`; if (el.drive.__k !== k) { el.drive.__k = k; el.drive.replaceChildren(h('div.kmh', Math.round(Math.abs(R.speed) * 3.6), h('span', 'km/h')), h('p', `Battery ${Math.round(R.battery)}%, about ${(R.battery / 100 * (R.range && R.battery ? R.range / R.battery * 100 : 6200) / 1000).toFixed(1)} km`), h('p.faint', document.body.classList.contains('touch') ? '' : 'R to get out')); } }
  }
  function frost(dt) { // visor state goes to post and audio
    const s = S().s, inn = S().indoors; const cold = clamp((55 - s.warmth) / 55), thin = clamp((12 - s.o2) / 12), hurt = clamp((55 - s.condition) / 55);
    U.fr = (U.fr ?? 0) + ((inn ? 0 : cold * .9) - (U.fr ?? 0)) * Math.min(1, dt * 1.5); U.dm = (U.dm ?? 0) + (Math.max(thin * .8, hurt) - (U.dm ?? 0)) * Math.min(1, dt * 2.5);
    G.post?.set?.({ visorFrost: U.fr, damage: S().tutorialFloor ? Math.max(U.dm, .1) : U.dm });
    const A = G.audio; if (A?.set) { A.set('o2', s.o2 / 100); A.set('critical', s.o2 < 10 || s.condition < 35 || s.warmth < 12); A.set('exertion', G.player?.exertion ?? 0); A.set('pressure', inn ? clamp(S().st.pressure / 40) : 0); A.set('indoors', inn); }
    G.player?.setStatus?.(s.o2 / 100); if (G.player) { G.player.speedScale = S().speedMul; S().s.lamp = !!G.player.lamps; }
  }
  U.update = dtIn => {
    const dt = dtIn || G.time.dt || 0; for (const s of live.values()) s.update?.(dt);
    G.setpieces?.update?.(G.paused ? 0 : dt);
    if (!G.started || !S()) return;
    if (hud.classList.contains('off') !== !!(U.isOpen() || hide || G.setpieces?.busy)) sync();
    if (warnT > 0 && (warnT -= dt) <= 0) el.warn.classList.add('gone');
    if (cap) { if ((capT -= dt) <= 0) { cap = null; el.caption.classList.add('gone'); } } else if (capQ.length && !G.paused) { if ((capQ[0].delay -= dt) <= 0) { cap = capQ.shift(); capT = cap.d; el.caption.textContent = cap.text; el.caption.classList.remove('gone'); } }
    if (U.isOpen() || G.setpieces?.busy) { el.prompt.classList.add('gone'); return; }
    G.camera.getWorldDirection(fw); compass(Math.atan2(fw.x, -fw.z) * 180 / Math.PI);
    if ((slow += dt) > .1) { goal(slow); vitals(); frost(slow); slow = 0; }
    // prompt, pinned to the thing itself
    const p = G.controller?.prompt ?? null, isTouch = document.body.classList.contains('touch');
    if (p) {
      const q = project(p.pos); if (promptL !== p.label) { promptL = p.label; st(pText, p.label); promptW = el.prompt.offsetWidth || 200; } const w = promptW; const x = q ? clamp(q.x - 18, 14, innerWidth - w - 14) : innerWidth / 2 - w / 2, y = q ? clamp(q.y - 18, 150, innerHeight - (isTouch ? 260 : 210)) : innerHeight * .6;
      el.prompt.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; st(pText, p.label); st(keyT, G.controller?.input?.source === 'pad' ? 'X' : isTouch ? '' : 'E'); ring.setAttribute('stroke-dasharray', `${(p.progress * 100).toFixed(1)} 100`);
    }
    if ((p?.id ?? null) !== promptId) { promptId = p?.id ?? null; el.prompt.classList.toggle('gone', !p); pHint.hidden = !(p && p.hold > .2 && (M()?.state?.idx ?? 9) < 5); T.use.hidden = !p; T.use.textContent = p && p.hold > .2 ? 'Hold' : 'Use'; }
    // objective marker in the world
    const o = M()?.objective?.(), q = o?.pos && G.player ? project(o.pos, o.target === 'self_patch' ? 0 : 1) : null, d = o?.pos ? Math.hypot(o.pos.x - G.player.pos.x, o.pos.z - G.player.pos.z) : 0;
    const show = q && d > 4.5 && q.x > 20 && q.x < innerWidth - 20 && q.y > 130 && !(p && p.id === o.target); el.mark.classList.toggle('gone', !show); if (show) { el.mark.style.transform = `translate(${q.x.toFixed(1)}px,${clamp(q.y, 140, innerHeight - 160).toFixed(1)}px)`; st(markT, fmtDist(d)); el.mark.style.opacity = d < 9 ? .5 : 1; }
    if (isTouch) { const k = G.controller?.stick, a = k && k.id != null; stick.hidden = !a; if (a) { stick.style.transform = `translate(${k.x0}px,${k.y0}px)`; stick.firstChild.style.transform = `translate(${(k.x || 0) * 42}px,${(k.y || 0) * 42}px)`; } }
  };

  // ================================================================ start-up
  G.setpieces = await createSetpieces(G, U).catch(e => { console.error('[setpieces]', e); return null; });
  U.start = () => { G.started = true; U.closeAll(); sync(); goalT = 12; };
  on('ready', () => {
    recol(); U.apply(); recol(); const want = G.params.get('ui');
    if (G.shot && !want) { hud.classList.add('off'); return; }
    if (want) return forceState(want);
    if (S()?.hot) { try { S().restore(S().hot); return U.start(); } catch (e) { console.warn(e); } }
    G.started = false; U.open('title');
  });
  document.fonts?.ready?.then(() => { cw = 0; });

  U.force = forceState;
  function forceState(want) { // ?ui=hud|title|wrist|map|station|pack|suit|log|bench|sleep|dish|radio|death|ending|pause|settings|controls|card|new|photo   (&at=mission.step)
    const [name, arg] = want.split(':'); U.closeAll(); U.photoOff?.(); G.started = true;
    if (name === 'title' || name === 'new') { G.started = false; U.open('title'); if (name === 'new') U.open('new'); return; }
    M().newGame('survivor'); if (!G.params.has('at') && name === 'hud') { /* first minute */ } else M().debug.goto(G.params.get('at') ?? { dish: 'signal', radio: 'signal.talk', ending: 'landing' }[name] ?? 'airmail.pods');
    const s = S(); if (G.params.has('o2')) s.s.o2 = +G.params.get('o2'); if (G.params.has('x')) G.player?.teleport?.(+G.params.get('x'), null, +G.params.get('z'), +(G.params.get('yaw') ?? 0)); if (G.params.has('hour')) G.time.hour = +G.params.get('hour');
    s.computeReturn(); sync(); M().debug.log('wake'); for (const k of ['inside', 'breaches', 'power', 'oxygen', 'silence', 'water', 'greenhouse']) if (M().state.idx > 3) M().debug.log(k);
    if (name === 'hud') { if (arg === 'warn') s.warn('x', 'Turn back now. The nearest air is 3 minutes away at a walk.', 2, true); return; }
    if (name === 'death') return U.open('death', { cause: arg ?? 'air' }); if (name === 'ending') return U.open('ending', { kind: arg ?? 'landed', ...M().ENDINGS[arg ?? 'landed'], stats: { ...M().stats(), walked: 14210, driven: 9120, clay: 240, panels: 31, sols: 14, lowestO2: 7 } });
    if (name === 'card') return U.open('card', { sol: 216, text: 'Did the sums on water again. They came out the same. I do not know what I expected.', sleep: { hours: 9.4, ate: 1, d: { battery: -14, o2: .6, water: -2.1 } } });
    document.body.classList.toggle('photo', name === 'photo'); if (name === 'photo') return U.photo(); if (name === 'radio') return U.open('radio', { script: arg ?? 'contact', fast: true });
    if (['bench', 'sleep', 'station', 'pack'].includes(name)) { G.player?.teleport?.(-1.8, .7, -1.2, 0); s.indoors = true; }
    if (['map', 'station', 'suit', 'pack', 'log', 'tasks'].includes(name)) return U.open('wrist', { tab: name }); U.open(name, { tab: arg });
  }
  return U;
}
