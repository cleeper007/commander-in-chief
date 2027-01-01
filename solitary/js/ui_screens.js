// Title, menus, wrist computer, workbench, sleep, cards, death and ending.
import { h, fill, clamp, fmtHour, fmtDist, CAIRN } from './ui.js';
import { createMap } from './ui_map.js';
import { createDish, createRadio } from './ui_radio.js';
import { recipeName } from './inventory.js';

const TICK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><path d="M2.500 8.500l3.500 4 7.500-9"/></svg>', RING = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.600"><circle cx="8" cy="8" r="5.500"/></svg>', NOW = '<svg viewBox="0 0 16 16" fill="none" stroke="#dbe35a" stroke-width="2"><path d="M8 1.500l5 6.500-5 6.500-5-6.500z"/></svg>';
const KEYS = [['W A S D', 'Walk'], ['Shift', 'Long skipping run'], ['Space', 'Jump'], ['Mouse', 'Move it to look around. Click to capture it, wheel to zoom'], ['Hold E', 'Use whatever is in front of you'], ['F or Tab', 'Wrist computer'], ['M', 'Map'], ['J', 'Log'], ['L', 'Suit lamps'], ['R', 'Get out of the Mule'], ['V', 'Switch shoulder'], ['P', 'Photo mode'], ['H', 'This page'], ['Esc', 'Pause']];
const TOUCH = [['Left thumb', 'Walk'], ['Right thumb', 'Look'], ['Hold', 'Use whatever is in front of you'], ['Run, Jump, Lamp', 'As labelled'], ['Three lines', 'Wrist computer']];

export function createScreens(G, U) {
  const S = () => G.survival, M = () => G.missions, I = () => G.inventory, isTouch = () => document.body.classList.contains('touch');
  const lnk = (text, onclick, small, props = {}) => h('button.lnk', { onclick, ...props }, text, small ? h('small', small) : null);
  const when = d => `Sol ${d.sol}, ${fmtHour(d.hour)}`;
  const map = createMap(G, U);
  const n1 = v => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, ''), sgn = v => `${v < 0 ? '\u2212' : '+'}${n1(Math.abs(v))}`;

  // ------------------------------------------------------------------ title
  function title() {
    G.setpieces?.titleCam?.(true); G.audio?.music?.('title'); const has = S()?.hasSave?.(), cur = has ? S().disk().current : null;
    const el = h('div.title', h('div', { html: CAIRN }), h('h1', 'Solitary'), h('p.say', 'Jezero Crater, Mars. One caretaker, one station, and a ship that needs to hear a voice by Sol 224.'),
      h('nav', { 'aria-label': 'Main menu' }, has ? lnk('Continue', () => { const pts = S().disk(); U.fadeTo(() => { S().continueGame(); U.start(); }); }, `${when(cur)}, ${S().DIFF[cur.difficulty]?.name}`, { 'data-first': true }) : null,
        lnk('New game', () => U.open('new'), null, has ? {} : { 'data-first': true }), lnk('Settings', () => U.open('settings')), lnk('Controls', () => U.open('controls'))),
      h('p.foot', 'Terrain from HiRISE orbital data.', h('br'), 'Headphones help.'));
    return { el, esc: () => {}, close: () => G.setpieces?.titleCam?.(false) };
  }
  U.fadeTo = (fn, t = 700) => { const v = h('div.scr', { style: `background:rgb(19,12,8);opacity:0;transition:opacity ${t}ms;animation:none;z-index:40` }); U.root.append(v); requestAnimationFrame(() => requestAnimationFrame(() => { v.style.opacity = 1; })); setTimeout(() => { try { fn(); } catch (e) { console.error(e); } v.style.opacity = 0; setTimeout(() => v.remove(), t + 60); }, t + 40); };
  function newGame() {
    const go = d => { S()?.clearSave?.(); U.fadeTo(async () => { U.closeAll(); G.started = true; U.sync(); try { if (G.setpieces?.intro) await G.setpieces.intro(d); else M().newGame(d); } catch (e) { console.error(e); if (!M().state.running) M().newGame(d); } U.start(); }); };
    const D = S()?.DIFF ?? {}; const el = h('div.sheet.dark', h('div', h('h1', 'How hard should Mars be?'), S()?.hasSave?.() ? h('p.why', 'Starting again replaces the saved game.') : null, Object.keys(D).map(k => lnk(D[k].name, () => go(k), D[k].note, k === 'survivor' ? { 'data-first': true } : {})), h('div', { style: 'margin-top:22px' }, lnk('Back', () => U.close('new')))));
    return { el };
  }

  // ------------------------------------------------------------------ pause, settings, controls
  function pause() {
    const el = h('div.sheet.dark', h('div', h('h1', 'Paused'), h('p.why', M()?.objective?.()?.text ?? ''), lnk('Resume', () => U.close('pause'), null, { 'data-first': true }), lnk('Settings', () => U.open('settings')), lnk('Controls', () => U.open('controls')), lnk('Photo mode', () => { U.close('pause'); setTimeout(() => G.controller?.photo?.(true), 60); }), S()?.points?.().length ? lnk('Rewind', () => U.open('rewind'), 'Go back to an earlier morning') : null,
      lnk('Save and quit to title', () => { S()?.save?.(); G.started = false; M().state.running = false; U.closeAll(); U.open('title'); }, S()?.s.condition > 60 ? null : 'You are in trouble. This keeps the last safe save.')));
    return { el, key: e => e.code === 'KeyP' && false };
  }
  function rewind() {
    const pts = S().points().map((p, i) => ({ p, i })).reverse();
    return { el: h('div.sheet.dark', h('div', h('h1', 'Rewind'), h('p.why', 'Each time you sleep, the station keeps a copy.'), pts.map(({ p, i }, k) => lnk(when(p), () => U.fadeTo(() => { S().rewind(i); U.start(); }), p.title, k ? {} : { 'data-first': true })), h('div', { style: 'margin-top:18px' }, lnk('Back', () => U.close('rewind'))))) };
  }
  function settings() {
    const s = U.settings, done = () => { U.apply(); U.saveSettings(); };
    const sel = (k, label, opts) => h('label.opt', h('span', label), h('select', { onchange: e => { const v = e.target.value; s[k] = isNaN(+v) || v === '' ? v : +v; done(); } }, opts.map(([v, t]) => h('option', { value: v, selected: String(s[k]) === String(v) }, t))));
    const rng = (k, label, a, b) => { const i = h('input', { type: 'range', min: a, max: b, step: .05, value: s[k] }); const p = () => i.style.setProperty('--p', `${(i.value - a) / (b - a) * 100}%`); i.oninput = () => { s[k] = +i.value; p(); done(); }; p(); return h('label.opt', h('span', label), i); };
    const sw = (k, label) => { const b = h('button.sw', { role: 'switch', 'aria-checked': String(!!s[k]) }, h('span', label), h('i')); b.onclick = () => { s[k] = !s[k]; b.setAttribute('aria-checked', String(s[k])); done(); }; return h('div', { style: 'border-bottom:1px solid var(--line);min-height:52px;display:grid;align-items:center' }, b); };
    const diff = G.started && S() ? h('label.opt', h('span', 'Difficulty'), h('select', { onchange: e => { S().difficulty = e.target.value; } }, Object.entries(S().DIFF).map(([k, d]) => h('option', { value: k, selected: S().difficulty === k }, d.name)))) : null;
    return { el: h('div.sheet.dark', { style: 'align-content:start' }, h('div', { style: 'width:min(980px,100%)' }, h('h1', 'Settings'), h('div.set',
      h('label.opt', h('span', 'Picture quality'), h('select', { onchange: e => U.setQuality(e.target.value) }, [['auto', 'Automatic'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']].map(([v, t]) => h('option', { value: v, selected: s.quality === v }, t)))), rng('master', 'Volume', 0, 1),
      rng('sensitivity', 'Look speed', .2, 2.5), rng('music', 'Music', 0, 1), sw('invert', 'Invert vertical look'), rng('sfx', 'Effects', 0, 1),
      sel('text', 'Text size', [[.9, 'Small'], [1, 'Normal'], [1.15, 'Large'], [1.3, 'Largest']]), rng('suit', 'Breathing and suit noise', 0, 1),
      sel('subtitles', 'Subtitles', [[0, 'Off'], [1, 'Normal'], [1.25, 'Large']]), sw('colour', 'Colour-blind safe gauges'), sw('calm', 'Reduce motion and shake'), diff),
      h('div', { style: 'margin-top:24px' }, h('button.btn', { onclick: () => U.close('settings'), 'data-first': true }, 'Done')))) };
  }
  const controls = () => ({ el: h('div.sheet.dark', { style: 'align-content:start' }, h('div', { style: 'width:min(880px,100%)' }, h('h1', 'Controls'), h('div.keys', (isTouch() ? TOUCH : KEYS).map(([k, t]) => h('div', h('kbd', k), h('span', t)))), h('p.why', { style: 'margin-top:22px' }, 'The notch on the air gauge is what you need to walk to the nearest air. Turn round before the arc reaches it.'), h('button.btn', { onclick: () => U.close('controls') }, 'Done'))) });

  // ------------------------------------------------------------------ wrist computer
  const TABS = [['tasks', 'Tasks'], ['station', 'Station'], ['suit', 'Suit'], ['pack', 'Pack'], ['log', 'Log'], ['map', 'Map']];
  let lastTab = 'tasks';
  function wrist(arg) {
    const pane = h('div.pane', { role: 'tabpanel', tabindex: -1 }), bar = h('div.tabs', { role: 'tablist' }); let cur = null, disp = null;
    const show = t => { lastTab = cur = t; disp?.close?.(); for (const b of bar.children) b.setAttribute?.('aria-selected', String(b.dataset?.t === t)); disp = panes[t](pane) ?? null; pane.scrollTop = 0; };
    for (const [t, name] of TABS) bar.append(h('button', { role: 'tab', 'data-t': t, onclick: () => show(t) }, name));
    bar.append(h('span.sp'), h('button.cl', { onclick: () => U.close('wrist'), 'aria-label': 'Close' }, 'Close'));
    const start = arg?.tab ?? lastTab; show(start); bar.querySelector(`[data-t=${start}]`)?.setAttribute('data-first', '');
    const HOT = { KeyM: 'map', KeyJ: 'log', KeyI: 'pack', KeyF: 'close' };
    return { el: h('div.wrist.dark', bar, pane), close: () => disp?.close?.(), update: dt => disp?.update?.(dt), key: e => { const k = HOT[e.code]; if (k && !e.repeat) { if (k === 'close' || k === cur) U.close('wrist'); else show(k); return true; } const n = +e.key; if (n >= 1 && n <= 6) { show(TABS[n - 1][0]); return true; } } };
  }
  const panes = {
    tasks(p) {
      const o = M().objective(), m = M().current(), k = M().state.step, st = M().state; const steps = m && !st.ended ? m.steps.map((s, i) => { const n = i === k ? s.n?.() : null; return h('li.' + (i < k ? 'done' : i === k ? 'now' : 'todo'), h('span', { html: i < k ? TICK : i === k ? NOW : RING }), h('span', typeof s.text === 'function' ? s.text() : s.text), h('span.n.num', n ? `${n[0]} of ${n[1]}${s.unit ? ' ' + s.unit : ''}` : '')); }) : [];
      const left = (224 - G.time.sol) * 24 + 12 - G.time.hour, contact = st.flags.contact, tgt = contact ? 'Wayfarer lands' : 'Wayfarer decides', end = contact ? 226 : 224;
      const f = clamp((G.time.sol - 212 + G.time.hour / 24) / 14);
      const place = [...M().PLACES, ...M().FINDS, ...(st.flags.pantry ? M().CORES : [])], got = place.filter(x => st.found.includes(x.id) || st.cores?.includes(x.id));
      const board = M().board?.() ?? [], rd = ['pad', 'six', 'burn'].includes(m?.id) && !st.ended ? M().ready() : null;
      const extra = [rd ? [h('h3', { style: 'margin-top:26px' }, `Ready for six, ${rd.filter(x => x.ok).length} of 5`), rd.map(x => h('div.row', h('span', x.text), h('span.num', { style: x.ok ? 'color:var(--lime)' : '' }, x.ok ? 'Done' : `${n1(x.have)} of ${x.need}${x.unit ? ' ' + x.unit : ''}`)))] : null,
        board.length ? [h('h3', { style: 'margin-top:26px' }, 'If there is time'), board.slice(0, 7).map(b => h('div.row', h('span', b.text), h('span.num.dim', b.d != null && b.d > 25 ? fmtDist(b.d) : ''), b.note ? h('p', b.note) : null))] : null];
      fill(p, h('div.cols', h('section', h('h2', st.ended ? 'Nothing left on the list' : m?.title ?? 'All quiet'), h('ol.steps', steps), o?.pos && G.player ? h('p.dim', { style: 'margin-top:14px' }, `${fmtDist(Math.hypot(o.pos.x - G.player.pos.x, o.pos.z - G.player.pos.z))} from here.`) : null, extra),
        h('section', h('h3', tgt), h('div.three', { style: 'grid-template-columns:1fr;margin-bottom:8px' }, h('div', h('b.num', st.ended ? 'Done' : contact ? `Sol ${end}` : left > 48 ? `${Math.floor(left / 24)} sols, ${Math.floor(left % 24)} hours` : `${Math.max(0, Math.floor(left))} hours`), h('span', contact ? 'They heard you.' : S().difficulty === 'story' ? 'On Story the burn waits for you.' : 'Noon on Sol 224. The relay has to be talking by then.'))),
          h('div.gauge', { style: 'margin:14px 0 6px' }, h('i', { style: `width:${f * 100}%` }), h('u', { style: `left:${12.5 / 14 * 100}%` })), h('div', { style: 'display:flex;justify-content:space-between;font-size:14px', class: 'dim' }, h('span', 'Sol 212'), h('span', 'Sol 226')),
          h('h3', { style: 'margin-top:34px' }, `Places and finds, ${got.length} of ${place.length}`), got.length ? h('div', got.map(x => h('div.row', h('span', x.name)))) : h('p.dim', 'Nothing yet. There are overlooks, old notes and a few things other people left behind.'))));
    },
    station(p) {
      const draw = () => {
        const s = S(), st = s.st, f = s.forecast(), sol = s.solarKW(), load = s.loadKW(), up = st.panels.filter(x => x.up).length, act = document.activeElement?.dataset?.k;
        const sw = (k, name, kw, off) => { const b = h('button.sw', { role: 'switch', 'aria-checked': String(!!st.on[k] && !off), disabled: !!off, 'data-k': k }, h('span', name), h('em.num', off ?? `${kw.toFixed(1)} kW`), h('i')); b.onclick = () => { s.toggle(k); U.sfx('breaker'); draw(); }; return b; };
        const L = s.RATE.load;
        const say = st.blackout ? 'Power is out. Everything waits for the sun.' : f.flat != null ? `At this rate the battery is flat at ${fmtHour(f.flat)}.` : f.min < st.batteryCap * .25 ? `Tight. It dips to ${Math.round(f.min)} kWh around ${fmtHour(f.minAt)}.` : 'The battery lasts the night at this rate.';
        // battery forecast, next 26 hours
        const pts = []; { let b = st.battery; for (let q = 0; q <= 26; q += .5) { pts.push(b); const t = (G.time.hour + q) % 24; b = clamp(b + (s.solarKW(t) - load) * .5, 0, st.batteryCap); } }
        const W = 420, H = 92, X = i => i / 52 * W, Y = v => H - 6 - v / st.batteryCap * (H - 14), d = pts.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
        const night = (a, b) => b > a ? `<rect x="${X(a * 2).toFixed(1)}" y="0" width="${((b - a) * 2 / 52 * W).toFixed(1)}" height="${H}" fill="rgba(241,234,220,.07)"/>` : ''; const dusk = (18 - G.time.hour + 24) % 24, dawn = (6 - G.time.hour + 24) % 24, nights = dusk > dawn ? [night(0, dawn), night(dusk, 26)] : [night(dusk, Math.min(26, dawn))];
        const open = st.breaches.filter(b => b).length, mid = (6 - G.time.hour + 24) % 24;
        const tank = (name, v, cap, unit, sols, note) => h('div.row', h('span', name), h('span.num', `${n1(v)} ${unit}`), h('div.gauge', h('i', { style: `width:${clamp(v / cap) * 100}%${sols < 1.5 ? ';background:var(--bad)' : ''}` })), h('p', note ?? `Enough for ${n1(sols)} sols`));
        fill(p, h('div.cols', h('section', h('h2', say), h('div.three', h('div', h('b.num', `${n1(st.battery)}`), h('span', `kWh of ${st.batteryCap}`)), h('div', h('b.num', n1(sol)), h('span', 'kW from the sun')), h('div', h('b.num', n1(load)), h('span', 'kW going out'))),
            h('div', { html: `<svg viewBox="0 0 ${W} ${H + 20}" style="width:100%;max-width:560px;display:block;margin:0 0 20px" role="img" aria-label="Battery forecast for the next 26 hours">${nights.join('')}<path d="M0 ${H - 6}H${W}" stroke="rgba(241,234,220,.3)"/><path d="${d}L${W} ${H - 6}L0 ${H - 6}z" fill="rgba(219,227,90,.13)"/><path d="${d}" fill="none" stroke="var(--lime)" stroke-width="2"/><text x="0" y="${H + 14}" fill="rgba(241,234,220,.75)" font-size="12.500">now</text><text x="${X(mid * 2)}" y="${H + 14}" fill="rgba(241,234,220,.75)" font-size="12.500" text-anchor="middle">${mid > 2 && mid < 24 ? 'dawn' : ''}</text></svg>` }),
            h('h3', 'What is running'), h('div', sw('heat', 'Cabin heat', L.heat), sw('oxygenator', 'Oxygenator', L.oxygenator, st.oxygenatorOk ? null : 'needs a gasket'), sw('greenhouse', 'Greenhouse lamps and heat', L.greenhouse), sw('oven', st.oven.left > 0 ? `Water oven, ${n1(st.oven.left)} h left` : 'Water oven', L.oven, st.oven.left > 0 ? null : 'empty'), h('div.sw', h('span', 'Pumps and fans'), h('em', `${L.base.toFixed(1)} kW, always on`)))),
          h('section', h('h3', 'Stores'), tank('Oxygen', st.o2, st.o2Cap, 'kg', s.solsOf('o2'), `${n1(s.solsOf('o2'))} sols of breathing. A suit fill takes half a kilo.`), tank('Water', st.water, st.waterCap, 'litres', s.solsOf('water')), tank('Food', s.food, 14, s.food === 1 ? 'meal' : 'meals', s.food),
            h('div.row', h('span', 'Cabin pressure'), h('span.num', `${Math.round(st.pressure)} kPa`), h('p', open ? `${open} breach${open > 1 ? 'es' : ''} open. Losing pressure.` : 'Sealed. About forty percent of sea level is normal here.')),
            h('h3', { style: 'margin-top:26px' }, `Solar field, ${up} of 8 standing`), h('div.fields', st.panels.map((q, i) => h('div' + (q.up ? '' : '.dn'), { title: `Panel ${i + 1}: ${q.up ? Math.round(s.panelEff(q) * 100) + '%' : 'down'}` }, h('i', { style: `height:${s.panelEff(q) * 100}%` })))), h('p.dim', { style: 'font-size:14px;margin-top:8px' }, 'Fill shows output. Dust is the missing part.'),
            h('h3', { style: 'margin-top:26px' }, 'Greenhouse'), h('div.fields', { style: 'grid-template-columns:repeat(6,1fr)' }, st.planters.map((q, i) => h('div', { title: `Tray ${i + 1}: ${Math.round(q.g * 100)}% grown` }, h('i', { style: `height:${q.g * 100}%;background:${q.health < .6 ? 'var(--heat)' : '#9dbb62'}` })))), h('p.dim', { style: 'font-size:14px;margin-top:8px' }, st.planters.some(q => q.g > 0) ? 'Ready to cut when the tray is full.' : 'Nothing planted.'))));
        if (act) p.querySelector(`[data-k=${act}]`)?.focus();
      }; draw();
    },
    suit(p) {
      const s = S().s, r = S(), row = (name, v, note, mark) => h('div.row', h('span', name), h('span.num', `${Math.round(v)}%`), h('div.gauge', h('i', { style: `width:${v}%${v < 25 ? ';background:var(--bad)' : ''}` }), mark ? h('u', { style: `left:${mark}%` }) : null), h('p', note));
      fill(p, h('div.cols', h('section', h('h2', s.condition < 50 ? 'You are hurt. Rest indoors.' : 'Suit and body'),
        row('Air', s.o2, r.indoors ? 'On station air.' : `${Math.max(1, Math.round(r.minutesOfAir()))} minutes at this pace.${r.returnMark > 2 ? ` The nearest air takes ${Math.round(r.returnMark)}%.` : ''}`, r.indoors ? 0 : r.returnMark), row('Suit battery', s.power, r.indoors ? 'Charging.' : `Cold nights and lamps drain it faster. Outside it is ${Math.round(r.temp)} °C.`.replace('-', '\u2212')), row('Heat', s.warmth, s.power > 0 ? 'Holds while the suit battery lasts.' : 'The heaters are off.'), row('Seal', s.integrity, s.integrity > 95 ? 'Tight.' : 'Leaking a little. A patch kit fixes it.')),
        h('section', { style: 'padding-top:6px' }, row('Food', s.energy, 'One meal is worth a bit over half.'), row('Water', s.water, 'The suit refills indoors from the station tank.'), row('Rest', s.rest, 'Below a fifth, everything is slower.'), row('Condition', s.condition, 'Falls only when something above is empty, or you do.'), G.rover ? h('div', { style: 'margin-top:20px' }, h('h3', 'The Mule'), row('Battery', G.rover.battery ?? 0, 'Charges when parked at the station.'), row('Spare air', r.roverAir / 2.4, 'You breathe this while driving.')) : null)));
    },
    pack(p) {
      const draw = () => {
        const v = I(), D = v.ITEMS, s = S(), inn = s.indoors;
        const item = (id, n, from) => { const d = D[id], acts = []; if (d.kind === 'use' && (from === 'pack' || inn)) acts.push(h('button', { onclick: () => { v.use(id); draw(); } }, d.use)); if (inn && d.kind === 'use') acts.push(h('button', { onclick: () => { const e = v.move(id, from === 'pack' ? -1 : 1); if (e) U.toast(e); draw(); } }, from === 'pack' ? 'Leave on the shelf' : 'Take one')); return h('div.row', h('span', d.name + (n > 1 ? ` x${n}` : '')), h('span.num.dim', d.mass ? `${n1(d.mass * n)} kg` : ''), h('p', d.note), acts.length ? h('div.acts', acts) : null); };
        const list = (b, from) => Object.keys(b).map(k => item(k, b[k], from)); const m = v.mass(), has = o => Object.keys(o).length;
        fill(p, h('div.cols', h('section', h('h2', `Pack, ${n1(m)} of ${v.capacity} kg`), h('div.gauge', { style: 'margin-bottom:14px' }, h('i', { style: `width:${clamp(m / v.capacity) * 100}%` })), has(v.pack) ? list(v.pack, 'pack') : h('p.dim', 'Empty. Materials go on the shelf by themselves when you come indoors.'), h('h3', { style: 'margin-top:26px' }, 'On the belt'), h('p.dim', Object.keys(v.tools).map(k => D[k].name).join(', '))),
          h('section', h('h3', 'On the shelf'), has(v.store) ? list(v.store, 'store') : h('p.dim', 'Bare.'), has(v.bed) ? [h('h3', { style: 'margin-top:26px' }, 'In the Mule'), list(v.bed, 'bed')] : null)));
      }; draw();
    },
    log(p) {
      const L = M().state.log.slice().reverse(), art = h('article'), list = h('div.list'); const show = (e, b) => { art.replaceChildren(h('h2', M().LOG[e.k][0]), h('p', M().LOG[e.k][1])); for (const c of list.children) c.setAttribute('aria-current', String(c === b)); };
      L.forEach(e => { const b = lnk(M().LOG[e.k][0], () => show(e, b)); list.append(b); });
      const F = [...M().PLACES, ...M().FINDS, ...M().CORES].filter(x => M().state.found.includes(x.id) || M().state.cores?.includes(x.id)); if (F.length) { list.append(h('h3', { style: 'margin-top:20px' }, 'Places and finds')); F.forEach(x => { const b = lnk(x.name, () => { art.replaceChildren(h('h2', x.name), h('p', x.text)); for (const c of list.children) c.setAttribute('aria-current', String(c === b)); }); list.append(b); }); }
      fill(p, h('div.logs', list, art)); if (L[0]) show(L[0], list.children[0]); else art.append(h('p', 'Nothing written yet.'));
    },
    map(p) { const m = map.mount(); p.replaceChildren(m.el); m.fit(); return m; },
  };

  // ------------------------------------------------------------------ workbench
  function bench() {
    const v = I(), D = v.ITEMS, list = h('div.list'), det = h('div.det'); const story = M().objective()?.id ?? '';
    const want = { 'pressure.kits': 'patch', 'oxygen.gasket': 'gasket', 'relay.mast': 'mast', 'relay.build': 'relay', 'pad.lamps': 'beacon', 'storm.seam': 'patch' }[story];
    const reached = r => !r.story || r.id === 'gasket' || (r.id === 'beacon' || r.id === 'bunks' ? M().state.flags.contact : M().state.idx >= 7); const vis = () => v.RECIPES.filter(r => reached(r) && !(r.once && v.made[r.id])).sort((a, b) => (b.id === want) - (a.id === want));
    let sel = vis()[0], prog = 0, holding = false, bar = null, btn = null;
    const draw = () => { const f = document.activeElement?.dataset?.r; list.replaceChildren(...vis().map(r => { const b = v.blocked(r); return h('button.lnk' + (b ? '' : '.can'), { 'data-r': r.id, 'aria-current': String(r === sel), onclick: () => { sel = r; draw(); } }, h('span', recipeName(r)), h('em', r.id === want && !b ? 'Needed now' : b ?? 'Ready')); })); if (f) list.querySelector(`[data-r=${f}]`)?.focus();
      const b = v.blocked(sel), n = sel.makes ? Object.values(sel.makes)[0] : 1; bar = h('span.hold'); btn = h('button.btn.make', { disabled: !!b }, bar, h('span', b ?? 'Hold to make')); btn.onpointerdown = e => { e.preventDefault(); btn.focus(); holding = true; }; btn.oncontextmenu = e => e.preventDefault();
      fill(det, h('h2', recipeName(sel) + (n > 1 ? ` x${n}` : '')), h('p.why.book', { style: 'font-size:18px;color:var(--bone2);margin-bottom:18px' }, sel.why), Object.entries(sel.needs).map(([k, q]) => h('div.row', h('span', D[k].name), h('span.num', { style: v.reach(k) < q ? 'color:var(--bad)' : '' }, `${v.reach(k)} of ${q}`))), sel.station?.o2 ? h('div.row', h('span', 'Station oxygen'), h('span.num', `${sel.station.o2} kg`)) : null, btn, h('p.faint', { style: 'margin-top:16px;font-size:14px' }, 'Short of aluminium or polymer? The fallen mast is mostly both.')); };
    draw(); const up = () => { holding = false; }; addEventListener('pointerup', up); addEventListener('pointercancel', up); let kh = false; const ku = e => { if (['KeyE', 'Enter', 'Space'].includes(e.code)) kh = false; }; addEventListener('keyup', ku); let snd = null;
    return { el: h('div.bench.dark', h('div', { style: 'min-height:0;display:grid;grid-template-rows:auto minmax(0,1fr)' }, h('h1', 'Workbench'), list), det, h('button.x', { onclick: () => U.close('bench') }, 'Close')), close() { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); removeEventListener('keyup', ku); G.audio?.loop?.('weld', false); G.missions.update(.21); },
      key(e) { if (e.code === 'KeyE' || ((e.code === 'Enter' || e.code === 'Space') && document.activeElement === btn)) { kh = true; return true; } },
      update(dt) { const on = (holding || kh) && !v.blocked(sel); if (on !== snd) { snd = on; G.audio?.loop?.('weld', on, { vol: .4 }); } prog = on ? prog + dt / sel.time : Math.max(0, prog - dt * 3); if (bar) bar.style.transform = `scaleX(${clamp(prog)})`; if (prog >= 1) { prog = 0; holding = kh = false; if (v.craft(sel)) { S().stats.crafted++; U.sfx('place'); U.toast('Made: ', recipeName(sel)); if (sel.id === want) { U.close('bench'); return; } if (!vis().includes(sel)) sel = vis()[0]; } draw(); } } };
  }

  // ------------------------------------------------------------------ sleep and cards
  function sleep() {
    const s = S(), no = s.canSleep(), k = M().skipTo(), toMorning = s.hoursUntil(7), f = s.forecast();
    const go = (hrs, nap) => { const n0 = M().state.log.length; let ch = null; const off = G.events.on('chapter', c => { if (c.sleep) ch = c; }); U.close('sleep', true); U.fadeTo(() => { const r = s.sleep(hrs, { nap }); off(); if (s.dead) return; const nl = M().state.log.slice(n0).at(-1); const e = nl && M().LOG[nl.k]; if (r.to > r.from) U.open('card', { sol: r.to, text: e ? e[1] : ch?.text, sleep: r }); else { U.sync(); U.toast(r.woke ?? `Rested ${n1(r.hours)} hours.`); } U.showGoal(); }, 900); };
    const long = k ? (k.sol - G.time.sol) * 24 + k.hour - G.time.hour : 0;
    const el = h('div.sheet.dark', h('div', h('h1', 'Bunk'), h('p.why', no ?? (f.flat != null ? `The battery will be flat at ${fmtHour(f.flat)}. You could switch something off first.` : 'Battery is good for the night.')),
      no ? null : [long > 1 ? lnk(k.sol - G.time.sol > 1 ? `Sleep through to Sol ${k.sol}` : 'Sleep until morning', () => go(long), k.sol - G.time.sol > 2 ? 'Quiet sols. You will do the chores: brush, cook clay, cut greens.' : null, { 'data-first': true }) : null, long > 1 && k.sol - G.time.sol <= 1 ? null : lnk('Sleep until morning', () => go(toMorning), `Wake at 07:00, in ${n1(toMorning)} hours. One meal, about two litres of water.`, long > 1 ? {} : { 'data-first': true }), lnk('Lie down for two hours', () => go(2, true), 'Lets the sun move or the oven finish.')],
      s.food > 0 && s.s.energy < 85 ? lnk('Eat something first', () => { if (I().use('ration')) U.open('sleep'); }, `${s.food} meal${s.food === 1 ? '' : 's'} on the shelf.`) : null, h('div', { style: 'margin-top:22px' }, lnk('Get up', () => U.close('sleep'), null, no ? { 'data-first': true } : {}))));
    return { el };
  }
  function card(c) {
    const r = c.sleep, d = r?.d, ch = r?.chores; let t = 0; const led = r ? h('p.led.st', h('span', 'Battery ', h('b.num', sgn(d.battery)), ' kWh'), h('span', 'Oxygen ', h('b.num', sgn(d.o2)), ' kg'), h('span', 'Water ', h('b.num', sgn(d.water)), ' litres'), r.ate ? h('span', 'Meals eaten ', h('b.num', r.ate)) : null, ch?.meals ? h('span', 'Greens cut ', h('b.num', ch.meals)) : null) : null;
    const done = () => { if (t > .6 || G.shot) U.close('card'); G.audio?.play?.('wake'); };
    const today = r && !r.woke ? M().board?.().slice(0, 3) ?? [] : [];
    const el = h('div.card', { onclick: done, role: 'dialog', 'aria-label': `Sol ${c.sol}` }, h('div', h('h1.st', `Sol ${c.sol}`), h('p.txt.st', r?.woke ? r.woke : c.text ?? ''), led, today.length ? h('div.today.st', h('h3', 'If there is time today'), today.map(b => h('p', b.text))) : null, h('p.go.st', isTouch() ? 'Tap to get up' : 'Any key to get up')));
    return { el, update: dt => { t += dt; }, key: e => { if (!e.repeat) done(); return true; }, esc: done };
  }

  // ------------------------------------------------------------------ death and ending
  function death({ cause }) {
    const [t, why] = M().DEATH[cause] ?? M().DEATH.air, pts = S().points(), last = pts.at(-1);
    const el = h('div.death', { role: 'dialog' }, h('div', h('h1', t), h('p.why', why), h('div.acts2', last ? h('button.btn', { 'data-first': true, onclick: () => U.fadeTo(() => { S().rewind(-1); G.audio?.music?.('calm'); U.start(); }) }, `Rewind to ${when(last)}`) : null, pts.length > 1 ? h('button.btn.ghost', { onclick: () => U.open('rewind') }, 'Go back further') : null, h('button.btn.ghost', { onclick: () => { S().dead = null; M().state.running = false; G.started = false; if (G.player) { G.player.dead = false; G.player.stop?.(); } U.closeAll(); U.open('title'); } }, 'Title'))));
    return { el, esc: () => {} };
  }
  function ending(e) {
    const s = e.stats, km = m => `${(m / 1000).toFixed(1)} km`; G.audio?.music?.('finale');
    const rows = [['Sols alone', s.sols], ['Walked', km(s.walked)], ['Driven', km(s.driven)], ['Clay dug', `${Math.round(s.clay)} kg`], ['Oxygen made', `${n1(s.o2)} kg`], ['Panels brushed', s.panels], ['Lowest suit air', `${Math.round(s.lowestO2)}%`], ['Things found', `${s.found} of ${s.finds}`], ['Ready for six', `${s.ready ?? 0} of 5`], ['Rock cores', `${s.cores ?? 0} of 3`], ['Rewinds', s.rewinds], ['Difficulty', s.difficulty]];
    const el = h('div.end', { role: 'dialog' }, h('div', h('h1', e.title), h('div.txt', e.lines.map(l => h('p', l))), h('dl.num', rows.map(([a, b]) => h('div', h('dt', a), h('dd', b)))), h('div.acts2', { style: 'display:flex;gap:14px;flex-wrap:wrap' }, h('button.btn', { 'data-first': true, onclick: () => { M().continueEndless(); U.close('ending'); U.toast('Stay as long as you like.'); } }, 'Stay on'), h('button.btn.ghost', { onclick: () => { M().continueEndless(); M().state.running = false; G.started = false; U.closeAll(); U.open('title'); } }, 'Title'))));
    return { el, esc: () => {} };
  }

  // ------------------------------------------------------------------ photo chrome
  U.photo = () => {
    U.photoOff?.(); const C = G.controller?.ph ?? { fov: 40, aperture: .3, roll: 0, hour: 14 }; const sl = (k, t, a, b, st) => { const i = h('input', { type: 'range', min: a, max: b, step: st, value: C[k] ?? (a + b) / 2 }); i.style.setProperty('--p', '50%'); i.oninput = () => { C[k] = +i.value; if (k === 'hour') G.time.hour = +i.value; }; return h('label.opt', { style: 'display:block;border:0;min-height:0' }, t, i); };
    const el = h('div.ptools', sl('fov', 'Lens', 12, 90, 1), sl('aperture', 'Aperture', 0, 1, .02), sl('roll', 'Roll', -.5, .5, .01), sl('hour', 'Time of sol', 0, 24, .05), h('p.sp', 'Drag to orbit, W A S D to slide, wheel to move in. Hide this with your screenshot key: it goes when you press P.')); el.append(h('button.done', { onclick: () => { G.controller?.photo?.(false); U.photoOff?.(); } }, 'Leave photo mode')); U.root.append(el); U.photoOff = () => { el.remove(); U.photoOff = null; };
  };
  return { title, new: newGame, pause, rewind, settings, controls, wrist, bench, sleep, card, death, ending, dish: a => createDish(G, U, a), radio: a => createRadio(G, U, a) };
}
