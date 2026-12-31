// Story state machine, interactables and scripted moments. No DOM, no three.js import.
// UI is driven only through events: 'objective','chapter','caption','log','toast','ui','ending','found','missed'.
import { LOG, SAY, PLACES, FINDS, CORES, RADIO, DEATH, ENDINGS, COLOUR, POOL } from './story.js';

const HOME = { x: 0, z: 9 };
const ANCHOR = { // used when world.js has not registered the interactable. Contract positions.
  bed: [-2.6, .7, -2.4], console: [2.6, .7, -2.6], workbench: [-9, .7, -1.4], oxygenator: [2.9, .7, 2.4], battery: [-10.8, .7, 1.4], locker: [2, .7, 3], water_tank: [-11.1, .7, 1.2], oven: [24, 0, 20], mast: [-16, 0, -8],
  breach_0: [-3.6, .7, 1.8], breach_1: [12, .7, -2.2], breach_2: [-7.2, .7, 1.7], door_outer: [0, 0, 8.4],
  ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`planter_${i}`, [8.4 + i * 1.7, .7, i % 2 ? 1.5 : -1.5]])),
  ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`panel_${i}`, [-12 + (i % 4) * 8, 0, i < 4 ? -27 : -37]])),
};
const PAD = { x: -70, z: 60, r: 12 };
const FALL_SITES = { clay: [[-205, 118], [-230, -80], [180, 210]], pods: [[245, -150], [-150, -290], [430, 260]], oldRover: [-300, 235], relay: [-420, -420], ripples: [320, 60], route: [[-330, -60], [-352, -140], [-372, -215], [-390, -290], [-405, -355]] };

export async function createMissions(G) {
  const emit = (n, d) => G.events.emit(n, d), sv = () => G.survival, st = () => G.survival.st, inv = () => G.inventory;
  const sfx = (n, o) => { try { G.audio?.play?.(n, o); } catch { /* optional */ } };
  const fx = (k, p, o) => { try { G.fx?.burst?.(k, p, o); } catch { /* optional */ } };
  const V = (x, y, z) => (G.THREE ? new G.THREE.Vector3(x, y, z) : { x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; } });
  const gy = (x, z) => { try { return G.terrain?.height?.(x, z) ?? 0; } catch { return 0; } };
  const toast = (text, o) => emit('toast', { text, ...o });

  // ------------------------------------------------------------------ places
  const raw = G.terrain?.sites ?? {};
  const pt = v => !v ? null : Array.isArray(v) ? (v.length > 2 ? { x: v[0], z: v[2] } : { x: v[0], z: v[1] }) : { x: v.x, z: v.z };
  const pick = (...names) => { for (const n of names) if (raw[n]) return raw[n]; return null; };
  const listOf = (v, fb) => { const a = Array.isArray(v) ? v : v ? Object.values(v) : null; const out = (a ?? []).map(pt).filter(p => p && isFinite(p.x) && isFinite(p.z)); return out.length ? out : fb.map(pt); };
  const near = a => a.slice().sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z));
  const site = {
    clay: near(listOf(pick('hydratedClay', 'clay'), FALL_SITES.clay)),
    pods: near(listOf(pick('pods', 'cargoPods', 'podSites', 'dropship', 'cargo'), FALL_SITES.pods)).slice(0, 3),
    oldRover: pt(pick('oldRover')) ?? pt(FALL_SITES.oldRover),
    relaySite: pt(pick('relaySite', 'relay')) ?? pt(FALL_SITES.relay),
    ripples: pt([].concat(pick('ripples') ?? [])[0]) ?? pt(FALL_SITES.ripples),
    route: listOf(pick('routeUp', 'route'), FALL_SITES.route),
  };
  while (site.pods.length < 3) site.pods.push(pt(FALL_SITES.pods[site.pods.length]));
  const PANTRY = { x: -318, z: 292 };
  const SOUNDER = { x: 579, z: 444 }; // flat spot on the rim of Little Bowl, 8 m from the overlook
  const EXTRA = { overhang: [-268, -78], littleBowlRim: [582, 436], anvilBase: [-986, 1392], spurView: [550, -930] };
  const at = v => { if (typeof v !== 'string') return pt(v); const [n, d] = v.split('+'), p = site[n] ?? pt(raw[n]) ?? pt(EXTRA[n]); return { x: p.x + (d ? d * .8 : 0), z: p.z + (d ? d * .6 : 0) }; };

  // ------------------------------------------------------------------ state
  const blank = () => ({ running: false, idx: 0, step: 0, flags: {}, done: [], log: [], found: [], said: {}, stationOnline: false, endless: false, route: 0, debris: [1, 1, 1, 1, 1], beacons: [0, 0, 0, 0, 0, 0], pods: [0, 0, 0], landing: null, ended: null, missed: false, lastSol: 212, calls: 0, callSol: 0, cores: [] });
  const M = { state: blank(), site, RADIO, DEATH, ENDINGS, PLACES, FINDS, CORES, PANTRY, SOUNDER, LOG };
  const S = () => M.state, F = () => M.state.flags;
  const say = (k, delay = 0) => { if (!SAY[k] || S().said[k]) return; S().said[k] = 1; emit('caption', { text: SAY[k], key: k, delay }); };
  const log = k => { if (!LOG[k] || S().log.some(l => l.k === k)) return; S().log.push({ k, sol: G.time.sol, hour: G.time.hour }); emit('log', { key: k, title: LOG[k][0], text: LOG[k][1] }); };
  const count = (arr, f) => arr.reduce((a, v) => a + (f(v) ? 1 : 0), 0);
  const dist = p => { const q = G.player?.pos; return q ? Math.hypot(q.x - p.x, q.z - p.z) : 1e9; };
  const upN = () => count(st().panels, p => p.up), cleanN = () => count(st().panels, p => p.up && p.dust < .3), openN = () => count(st().breaches, b => b);
  const beaconPos = i => { const a = i / 6 * Math.PI * 2 + .26; return { x: PAD.x + Math.cos(a) * 13.4, z: PAD.z + Math.sin(a) * 13.4 }; };
  const debrisPos = [[-74, 55], [-65, 64], [-61.5, 54], [-77, 66], [-69, 68.5]].map(pt);
  const nearestOf = (ids) => { let b = null, bd = 1e9; for (const id of ids) { const p = M.posOf(id); if (!p) continue; const d = dist(p); if (d < bd) { bd = d; b = id; } } return b; };

  // ------------------------------------------------------------------ missions
  // step: {id, text, at(): id|{x,z}|null, n(): [have, need], done(): bool, enter()}
  const all = (n, f) => Array.from({ length: n }, (_, i) => i).filter(f);
  const morningSleep = (id, text, extra = {}) => ({ id, text, at: () => 'bed', done: () => !!F()['slept_' + id], enter: () => { F().awaitSleep = id; }, ...extra });
  const shortKits = () => inv().reach('patch') < openN() && !inv().reach('polymer');
  const MISSIONS = [
    { id: 'airburst', title: 'Airburst', sol: 212, steps: [
      { id: 'seal', text: 'Seal the tear in your glove', at: () => 'self_patch', done: () => sv().s.integrity > 95 },
      { id: 'inside', text: 'Get to the airlock', at: () => 'door_outer', done: () => sv().indoors, enter: () => say('sealed', 1) },
      { id: 'fill', text: 'Let the suit tank fill', done: () => sv().s.o2 > 90, enter: () => { say('inside', .6); sv().tutorialFloor = 0; } },
    ], end: () => { sv().tutorialFloor = 0; log('inside'); }, settle: () => { const s = sv().s; s.integrity = 100; s.o2 = 100; s.power = 100; inv().pack.patch = 0; delete inv().pack.patch; sv().tutorialFloor = 0; } },

    { id: 'pressure', title: 'Holding pressure', sol: 212, steps: [
      { id: 'kits', text: () => shortKits() ? 'Out of polymer. Cut some from the fallen mast' : 'Make patch kits at the workbench', at: () => shortKits() ? 'mast' : 'workbench', n: () => [inv().reach('patch'), openN()], done: () => inv().reach('patch') >= openN() },
      { id: 'patch', text: 'Patch the breaches', at: () => nearestOf(all(3, i => st().breaches[i]).map(i => 'breach_' + i)), n: () => [3 - openN(), 3], done: () => openN() === 0 },
    ], end: () => log('breaches'), settle: () => { st().breaches = [0, 0, 0]; st().pressure = Math.max(st().pressure, 24); inv().store.polymer = Math.max(1, (inv().store.polymer || 0) - 1); inv().made.patch = 1; inv().pack.patch = 1; } },

    { id: 'power', title: 'Dust and sunlight', sol: 212, steps: [
      { id: 'raise', text: 'Stand the fallen panels back up', at: () => nearestOf(all(8, i => !st().panels[i].up).map(i => 'panel_' + i)), n: () => [Math.min(6, upN()), 6], done: () => upN() >= 6, enter: () => say('field2') },
      { id: 'brush', text: 'Brush the dust off six panels', at: () => nearestOf(all(8, i => st().panels[i].up && st().panels[i].dust >= .3).map(i => 'panel_' + i)), n: () => [Math.min(6, cleanN()), 6], done: () => cleanN() >= 6 },
    ], end: () => { say('powerok'); log('power'); }, settle: () => { let n = 0; for (const p of st().panels) { if (!p.up && n < 3) { p.up = 1; n++; } if (p.up) p.dust = .05; } } },

    { id: 'oxygen', title: 'Making air', sol: 212, steps: [
      { id: 'gasket', text: () => inv().reach('polymer') ? 'Make a cell gasket at the workbench' : 'Cut polymer from the fallen mast for a gasket', at: () => inv().reach('polymer') ? 'workbench' : 'mast', done: () => inv().reach('gasket') > 0 || st().oxygenatorOk },
      { id: 'fit', text: 'Fit it and restart the oxygenator', at: () => 'oxygenator', done: () => st().oxygenatorOk },
      { id: 'look', text: 'Read the station console', at: () => 'console', done: () => !!F().console, enter: () => { F().console = 0; } },
      morningSleep('n212', 'Sleep. You have earned one', { enter: () => { F().awaitSleep = 'n212'; S().stationOnline = true; log('silence'); } }),
    ], settle: () => { st().oxygenatorOk = true; st().on.oxygenator = true; inv().made.gasket = 1; F().slept_n212 = 1; F().console = 1; S().stationOnline = true; st().o2 = Math.max(st().o2, 2.2); st().battery = Math.max(st().battery, 20); sv().s.rest = 95; } },

    { id: 'water', title: 'Ten percent water', sol: 213, steps: [
      { id: 'dig', text: 'Dig three bags of clay', at: () => 'clay_0', n: () => [Math.min(3, inv().total('clay')), 3], done: () => inv().total('clay') >= 3 || st().oven.bags >= 3 },
      { id: 'cook', text: 'Load the water oven', at: () => 'oven', n: () => [Math.min(3, st().oven.bags), 3], done: () => st().oven.bags >= 3 || !!F().cooked },
    ], end: () => { F().cooked = 1; log('water'); }, settle: () => { F().cooked = 1; st().water = Math.min(60, st().water + 5); } },

    { id: 'mustard', title: 'Mustard', sol: 213, steps: [
      { id: 'plant', text: 'Rinse and replant the greenhouse trays', at: () => nearestOf(all(6, i => !st().planters[i].g).map(i => 'planter_' + i)), n: () => [count(st().planters, p => p.g > 0), 6], done: () => count(st().planters, p => p.g > 0) >= 6 },
    ], end: () => { say('plant6'); log('greenhouse'); }, settle: () => { st().on.greenhouse = true; st().planters.forEach(p => { p.g = Math.max(p.g, .35); }); } },

    { id: 'airmail', title: 'Airmail', sol: 214, steps: [
      { id: 'mule', text: 'Take the Mule', at: () => 'rover', done: () => !G.rover || sv().seated || !!F().drove || count(S().pods, p => p) > 0 },
      { id: 'pods', text: 'Open the three cargo pods', at: () => nearestOf(all(3, i => !S().pods[i]).map(i => 'pod_' + i)), n: () => [count(S().pods, p => p), 3], done: () => S().pods.every(p => p) },
    ], end: () => log('pods'), settle: () => { F().drove = 1; for (let i = 0; i < 3; i++) if (!S().pods[i]) openPod(i, true); } },

    { id: 'donor', title: 'Echo sounder', sol: 215, steps: [
      { id: 'ping', text: 'Find the ground sounder at Little Bowl and fire it once', at: () => 'sounder', done: () => !!F().pinged || inv().total('amp') > 0 || !!inv().made.relay },
      { id: 'amp', text: 'Take the power amplifier out of the sounder', at: () => 'sounder', done: () => inv().total('amp') > 0 || !!inv().made.relay },
    ], end: () => { say('ampq', 1.5); log('amp'); }, settle: () => { F().pinged = 1; F().ampTaken = 1; if (!inv().total('amp') && !inv().made.relay) inv().store.amp = 1; } },

    { id: 'relay', title: 'A crab that went to university', sol: 216, steps: [
      { id: 'mast', text: 'Build the relay mast at the workbench', at: () => inv().reach('alloy') < 3 ? 'mast' : 'workbench', n: () => [Math.min(3, inv().reach('alloy')), 3], unit: 'offcuts', done: () => inv().total('mast') > 0 || !!inv().made.relay },
      { id: 'build', text: 'Assemble the relay', at: () => 'workbench', done: () => inv().total('relay') > 0 || !!inv().made.relay },
    ], end: () => { say('relay'); log('relay'); }, settle: () => { const v = inv(); for (const k of ['mast', 'dish', 'board', 'amp']) { delete v.pack[k]; delete v.store[k]; delete v.bed[k]; } v.made.mast = v.made.relay = 1; v.pack.relay = 1; v.store.cell = Math.max(1, (v.store.cell || 1) - 1); } },

    { id: 'storm', title: 'Weather', sol: 217, steps: [
      { id: 'home', text: 'Get yourself and the Mule home', at: () => inv().roverHome() || !G.rover ? 'door_outer' : 'rover', done: () => (inv().roverHome() || !G.rover?.pos) && sv().indoors, enter: () => { sv().setStorm(.95, 3); say('storm', 2); log('storm0'); G.audio?.music?.('storm'); } },
      { id: 'shed', text: 'Bring the station under one kilowatt', at: () => 'console', n: () => [+sv().loadKW().toFixed(1), 1], unit: 'kW', done: () => sv().loadKW() <= 1.0, enter: () => say('shedq', .5) },
      morningSleep('storm1', 'Sleep through what you can', { enter: () => { F().awaitSleep = 'storm1'; say('shed'); } }),
      { id: 'seam', text: 'Patch the greenhouse seam', at: () => 'breach_1', done: () => openN() === 0, enter: () => { st().breaches[1] = 1; st().pressure = Math.min(st().pressure, 21); sv().applyWorld(); sfx('alarm'); say('seam', 1); log('storm1'); if (inv().reach('patch') < 1 && inv().reach('polymer') < 1) inv().store.polymer = 1; } },
      { id: 'link', text: 'Run a cable to the Mule\'s battery', at: () => 'link', done: () => st().linked, enter: () => { st().battery = Math.min(st().battery, 3.5); say('stormout', 4); } },
      morningSleep('storm2', 'Wait it out', { skipTo: () => { const s = G.time.sol; return { sol: Math.max(s + 1, Math.min(s + 2, 221)), hour: 7 }; }, enter: () => { F().awaitSleep = 'storm2'; say('link'); log('storm2'); } }),
      { id: 'dig', text: 'Dig the panels out', at: () => nearestOf(all(8, i => st().panels[i].up && st().panels[i].dust >= .3).map(i => 'panel_' + i)), n: () => [Math.min(6, cleanN()), 6], done: () => cleanN() >= 6, enter: () => { sv().setStorm(.12, .8); if (G.env && !G.shot) G.env.dust = Math.min(G.env.dust, .4); st().linked = false; st().panels.forEach(p => { if (p.up) p.dust = Math.max(p.dust, .72); }); sv().applyWorld(); say('after', 1); log('storm3'); G.audio?.music?.('hope'); } },
    ], end: () => { st().linked = false; }, settle: () => { sv().setStorm(.05, .1); if (G.env) G.env.dust = .08; F().slept_storm1 = F().slept_storm2 = 1; st().breaches = [0, 0, 0]; st().linked = false; st().panels.forEach(p => { if (p.up) p.dust = .1; }); st().battery = Math.max(st().battery, 18); } },

    { id: 'climb', title: 'Line of sight', sol: 219, steps: [
      { id: 'foot', text: 'Carry the relay to the foot of the delta', at: () => site.route[0], done: () => routeIndex() >= 0 },
      { id: 'up', text: 'Follow the route up the cliff', at: () => site.route[Math.min(S().route + 1, site.route.length - 1)] ?? site.relaySite, done: () => dist(site.relaySite) < 30, enter: () => { say('cliff'); G.audio?.music?.('tension'); }, tick: () => { const i = routeIndex(); if (i > S().route) { S().route = i; if (i >= site.route.length / 2) say('half'); } } },
      { id: 'plant', text: 'Set the relay up at the edge', at: () => 'relay_site', done: () => !!F().relayUp, enter: () => say('top') },
    ], end: () => { say('planted', 1); log('climb'); }, settle: () => { delete inv().pack.relay; delete inv().store.relay; F().relayUp = 1; S().route = site.route.length - 1; } },

    { id: 'signal', title: 'One small ship', sol: 219, steps: [
      { id: 'align', text: 'Find Wayfarer with the dish', at: () => 'dish', done: () => !!F().aligned },
      { id: 'talk', text: 'Answer them', at: () => 'dish', done: () => !!F().contact },
      { id: 'home', text: 'Get home', at: () => 'door_outer', done: () => sv().indoors, enter: () => { log('contact'); G.audio?.music?.('hope'); } },
    ], settle: () => { F().aligned = F().contact = 1; } },

    { id: 'pad', title: 'The list', sol: 221, steps: [
      { id: 'clear', text: 'Drag the debris off the landing pad', at: () => nearestOf(all(5, i => S().debris[i]).map(i => 'debris_' + i)), n: () => [count(S().debris, d => !d), 5], done: () => S().debris.every(d => !d) },
      { id: 'lamps', text: 'Build six pad beacons', at: () => inv().reach('alloy') < 1 ? 'mast' : 'workbench', n: () => [Math.min(6, beaconsHeld()), 6], done: () => beaconsHeld() >= 6 },
    ], end: () => log('pad'), settle: () => { S().debris = [0, 0, 0, 0, 0]; const need = 6 - beaconsHeld(); if (need > 0) inv().pack.beacon = (inv().pack.beacon || 0) + need; inv().made.beacon = 3; for (const k of ['lamp']) { delete inv().store[k]; delete inv().bed[k]; } } },

    { id: 'six', title: 'Room for six', sol: 221, steps: [
      { id: 'ready', text: 'Get the station ready for six', at: () => M.ready().find(k => !k.ok)?.at ?? 'bed', n: () => [M.readyN(), 5], done: () => M.readyN() >= 5 || G.time.sol >= 224, enter: () => { say('six', 1); log('six'); G.audio?.music?.('work'); } },
    ], end: () => { if (M.readyN() >= 5) say('ready5'); }, settle: () => { Object.assign(st(), { o2: Math.max(st().o2, 5.2), water: Math.max(st().water, 38), bunks: true, batteryCap: Math.max(st().batteryCap, 54) }); sv().food = Math.max(sv().food, 12); st().panels.forEach(p => { p.up = 1; }); } },

    { id: 'burn', title: 'Go or no go', sol: 224, steps: [
      { id: 'wait', text: 'Sleep through to Sol 224', at: () => 'bed', done: () => G.time.sol >= 224, skipTo: { sol: 224, hour: 9 } },
      { id: 'answer', text: 'Answer Wayfarer at the console', at: () => 'console', done: () => !!F().burn, enter: () => G.audio?.music?.('tension') },
    ], end: () => log(F().burn === 'no' ? 'noburn' : 'burn'), settle: () => { F().burn ??= 'go'; } },

    { id: 'landing', title: 'Somewhere flat', sol: 226, steps: [
      { id: 'wait2', text: 'Rest until Wayfarer comes down on Sol 226', at: () => 'bed', done: () => G.time.sol >= 226 || F().burn === 'no', skipTo: { sol: 226, hour: 14.5 } },
      { id: 'place', text: 'Set six beacons round the pad', at: () => nearestOf(all(6, i => !S().beacons[i]).map(i => 'beacon_' + i)), n: () => [count(S().beacons, b => b), 6], done: () => S().beacons.every(b => b) || F().burn === 'no', enter: () => { if (F().burn === 'no') return; sv().setStorm(.42, 3); log('landing'); G.audio?.music?.('finale'); } },
      { id: 'back', text: 'Get well back from the pad', at: () => HOME, done: () => dist(PAD) > 48 || F().burn === 'no', enter: () => { if (F().burn !== 'no') say('beacons'); } },
      { id: 'watch', text: 'Watch the sky', at: () => PAD, done: () => !!F().landed || F().burn === 'no', enter: () => { if (F().burn !== 'no') { S().landing = -14; say('incoming', .5); emit('cine', { id: 'landing', pos: PAD }); } } },
      { id: 'greet', text: 'Go and say hello', at: () => PAD, done: () => dist(PAD) < 13 || F().burn === 'no' },
    ], end: () => {}, settle: () => { S().beacons = [1, 1, 1, 1, 1, 1]; F().landed = 1; } },
  ];
  for (const v of PLACES) v.pos = at(v.at);
  M.list = MISSIONS;
  const beaconsHeld = () => inv().total('beacon') + count(S().beacons, b => b);
  const routeIndex = () => { let k = -1; site.route.forEach((p, i) => { if (dist(p) < (i ? 16 : 34)) k = i; }); return k; };

  // ------------------------------------------------------------------ getting ready for six, and what else is worth doing
  M.ready = () => { const s = st(), f = sv().food, ripe = s.planters.findIndex(p => p.g >= .9), down = s.panels.findIndex(p => !p.up); return [
    { id: 'air', text: 'Oxygen in the tank', have: s.o2, need: 5, unit: 'kg', ok: s.o2 >= 4.95, at: 'oxygenator' },
    { id: 'water', text: 'Water in the tank', have: s.water, need: 36, unit: 'litres', ok: s.water >= 35.5, at: clayAtHand() ? 'oven' : 'clay_0' },
    { id: 'food', text: 'Meals on the shelf', have: f, need: 10, unit: '', ok: f >= 10, at: ripe >= 0 ? 'planter_' + ripe : F().pantry === 1 ? 'pantry' : 'console' },
    { id: 'power', text: 'All eight panels up', have: upN(), need: 8, unit: '', ok: upN() >= 8, at: down >= 0 ? 'panel_' + down : 'console' },
    { id: 'beds', text: 'Five bunks', have: s.bunks ? 1 : 0, need: 1, unit: '', ok: !!s.bunks, at: 'workbench' },
  ]; };
  M.readyN = () => count(M.ready(), k => k.ok);
  M.callReady = () => !!F().contact && !F().burn && S().calls < 4 && G.time.sol > S().callSol && G.time.sol < 226 && !isStep('burn', 'answer');
  const D = id => { const p = M.posOf(id); return p ? dist(p) : null; };
  /** optional and upcoming jobs for the Tasks page and the morning card, most useful first */
  M.board = () => {
    if (!S().running || S().idx < 4 || S().ended && !S().endless) return []; const s = st(), out = [], add = (text, id, note) => out.push({ text, note, d: id ? D(id) : null });
    const dusty = count(s.panels, p => p.up && p.dust >= .3), down = 8 - upN(), ripe = count(s.planters, p => p.g >= .9), open = openN(), now = cur()?.id;
    if (open && now !== 'pressure') add('Find and patch the leak', 'breach_' + s.breaches.findIndex(b => b), 'The cabin loses pressure until you do.');
    if (F().tripped) add('Reset the oxygenator', 'oxygenator', 'It makes nothing until you do.');
    if (M.callReady()) add('Call Wayfarer from the console', 'console', 'One call a sol.');
    if (dusty > 1) add(`Brush ${dusty} dusty panels`, null, `The field is making ${Math.round(sv().solarPerSol(0) / Math.max(1, 8 * sv().panelPeak()) * 100)}% of what it could.`);
    if (down && now !== 'power') add(`Stand up ${down} fallen panel${down > 1 ? 's' : ''}`, null, 'About eight kilowatt hours a sol, each.');
    if (ripe) add(`Cut ${ripe} tray${ripe > 1 ? 's' : ''} of mustard`, null, 'One meal a tray. It grows back.');
    if (s.oven.left <= 0 && s.water < 22 && F().cooked) add('Dig and cook more clay', 'clay_0', 'Two litres a bag, six bags to a load.');
    if (step()?.id !== 'pods') for (let i = 0; i < 3; i++) if (!S().pods[i]) add(['Open the nearest cargo pod', 'Open the cargo pod in the south', 'Open the cargo pod in the far east'][i], 'pod_' + i);
    if (cur()?.id !== 'donor' && !F().ampTaken && !inv().total('amp') && !inv().made.relay) add('Find the sounder at Little Bowl', 'sounder', 'The first crew left it there. It has a power amplifier in it.');
    if (S().idx > 6 && !S().found.includes('oldrover')) add('See the old rover', 'oldrover', 'No reason. It is just a long time since it had a visitor.');
    if (F().pantry === 1) add('Dig up the winter pantry', 'pantry', 'Eight meals, if the note is right.');
    if (F().pantry && S().cores.length < 3) add(`Rock cores for Dr Haddad, ${S().cores.length} of 3`, null, 'Lake floor, cliff foot, river gravel.');
    if (!inv().tools.drill && !inv().blocked(inv().RECIPES.find(q => q.id === 'drill'))) add('Build the core drill', 'workbench', 'Two bags of clay for each dig.');
    return out;
  };

  // things that go wrong, one at a time, on sols that would otherwise be quiet
  const devil = key => { const up = all(8, i => st().panels[i].up); if (up.length < 6) return false; for (const i of [up[1], up[up.length - 2]]) st().panels[i].up = 0; st().panels.forEach(p => { p.dust = p.up ? Math.min(p.dust, .06) : .4; }); sv().applyWorld(); sfx('mast_clank'); emit('warn', { id: 'devil', text: 'Two solar panels are down.', level: 1 }); say(key, .5); return true; };
  const swirl = scale => { try { const c = M.posOf('panel_2'), d = M.posOf('panel_5'), x = (c.x + d.x) / 2, z = (c.z + d.z) / 2; G.fx?.dustDevil?.(x - 34, z - 28, { scale, life: 34, vx: 2.6, vz: 2.2 }); sfx('notify'); } catch { /* optional */ } };
  const byDay = () => G.time.hour > 10.3 && G.time.hour < 15.5 && (G.env?.dust ?? 0) < .3 && Math.hypot(G.player.pos.x, G.player.pos.z) < 260;
  const INC = [
    { id: 'devil1', sol: 215, awake: 1, when: byDay, pre: () => swirl(1.1), go: () => devil('devil1') },
    { id: 'trip1', sol: 216, go: () => { if (!st().oxygenatorOk || !st().on.oxygenator) return false; st().on.oxygenator = false; F().tripped = 1; say('stacktrip', 1.5); return true; } },
    { id: 'leak1', sol: 220, when: () => F().contact, go: () => { if (openN()) return false; st().breaches[2] = .25; if (inv().reach('patch') < 1 && inv().reach('polymer') < 1) inv().store.polymer = 1; sfx('alarm_low'); say('leak1', 1.5); return true; } },
    { id: 'devil2', sol: 222, awake: 1, when: () => F().contact && byDay(), pre: () => swirl(1.4), go: () => devil('devil2') },
  ];
  let incT = null; const calm = () => S().idx >= 5 && !['storm', 'signal', 'landing'].includes(cur()?.id) && !isStep('burn', 'answer') && G.time.sol < 224;
  function incidents(waking, el = 0) {
    if (!calm() || S().ended) return; if (incT) { if ((incT.t -= el) <= 0) { const k = incT.k; incT = null; if (k.go()) sv().applyWorld(); } return; }
    for (const k of INC) { if (F()['inc_' + k.id] || G.time.sol < k.sol || !!k.awake === !!waking || (k.when && !k.when())) continue; F()['inc_' + k.id] = 1; if (k.pre) { k.pre(); incT = { k, t: 13 }; } else if (k.go()) sv().applyWorld(); return; }
  }

  const POD = [
    { ration: 5, polymer: 3, cable: 2, cell: 2, water: 10 },
    { dish: 1, board: 1, alloy: 4, cell: 3 },
    { lamp: 6, cell: 5, alloy: 3, cable: 2, bottle: 2 },
  ];
  function openPod(i, quiet) {
    S().pods[i] = 1; const v = inv();
    for (const [k, n] of Object.entries(POD[i])) {
      if (k === 'water') { st().water = Math.min(st().waterCap, st().water + n); continue; }
      if (k === 'ration') { v.store.ration = (v.store.ration || 0) + n; continue; }
      if (quiet) v.store[k] = (v.store[k] || 0) + n; else if (['dish', 'board', 'bottle'].includes(k) || !v.roverNear()) v.add(k, n, { force: true, quiet: true }); else v.bed[k] = (v.bed[k] || 0) + n;
    }
    if (!quiet) emit('haul', { title: `Pod ${i + 1}`, items: POD[i] });
  }

  // ------------------------------------------------------------------ interactables
  const own = new Map(), bound = new Map();
  const cur = () => MISSIONS[S().idx], step = () => cur()?.steps[S().step];
  const isStep = (m, s) => cur()?.id === m && (!s || step()?.id === s);
  const reachedMission = id => S().idx >= MISSIONS.findIndex(m => m.id === id);
  const ACT = {
    self_patch: { label: () => isStep('airburst', 'seal') ? 'Seal the glove' : null, hold: 1.8, anim: 'interact', radius: 2.2, use() { if (inv().count('patch')) inv().remove('patch'); sv().s.integrity = 100; sfx('patch'); } },
    workbench: { label: () => 'Workbench', use: () => emit('ui', { open: 'bench' }) },
    console: { label: () => isStep('burn', 'answer') ? 'Answer Wayfarer' : M.callReady() ? 'Call Wayfarer' : 'Station console', use() { if (isStep('burn', 'answer')) emit('ui', { open: 'radio', script: 'burn' }); else if (M.callReady()) emit('ui', { open: 'radio', script: 'call_' + S().calls }); else { F().console = 1; emit('ui', { open: 'wrist', tab: 'station' }); } } },
    bed: { label: () => 'Bunk', use: () => emit('ui', { open: 'sleep' }) },
    locker: { label: () => 'Suit locker', use: () => emit('ui', { open: 'wrist', tab: 'pack' }) },
    water_tank: { label: () => `Water tank, ${st().water.toFixed(0)} litres`, use: () => emit('ui', { open: 'wrist', tab: 'station' }) },
    battery: { label: () => 'Power board', use() { F().console = 1; emit('ui', { open: 'wrist', tab: 'station' }); } },
    oxygenator: { label: () => !st().oxygenatorOk ? (inv().reach('gasket') ? 'Fit the gasket' : 'Oxygenator needs a cell gasket') : st().on.oxygenator ? 'Stop the oxygenator' : F().tripped ? 'Reset the breaker' : 'Start the oxygenator', hold: () => st().oxygenatorOk ? .5 : inv().reach('gasket') ? 3.2 : 0, anim: 'interact',
      use(it) { if (st().oxygenatorOk) { const on = sv().toggle('oxygenator'); F().tripped = 0; sfx(on ? 'power_up' : 'power_down', { pos: it.pos }); return; } if (!inv().reach('gasket')) return toast('A cell gasket. One polymer sheet at the workbench.'); inv().take('gasket'); st().oxygenatorOk = true; st().on.oxygenator = true; sfx('power_up', { pos: it.pos }); say('oxyok', 1.2); log('oxygen'); sv().applyWorld(); } },
    oven: { label: () => { const o = st().oven, bags = clayAtHand(); if (o.left > 0) return st().on.oven ? `Oven is cooking, ${o.left.toFixed(1)} h left` : 'Start the oven'; return bags ? `Load ${Math.min(6, bags)} bag${bags > 1 ? 's' : ''} of clay` : 'The oven wants clay'; }, hold: () => st().oven.left > 0 || !clayAtHand() ? 0 : 2.4, anim: 'interact',
      use(it) { const o = st().oven, n = Math.min(6, clayAtHand()); if (o.left > 0) { if (!st().on.oven) { st().on.oven = true; sfx('power_up', { pos: it.pos }); } else toast('Leave it be. Water goes straight to the station tank.'); return; } if (!n) return toast('Hydrated clay, twenty kilos to the bag. The map marks the beds.'); takeClay(n); o.bags = n; o.left = 3; st().on.oven = true; sfx('drop', { pos: it.pos }); sfx('power_up', { pos: it.pos, delay: .6 }); say('oven', .8); F().cooked = 1; sv().stats.clay += n * 20; sv().applyWorld(); } },
    mast: { label: () => 'Cut salvage from the mast', hold: 3.4, anim: 'weld', use(it) { const v = inv(); if (v.mass() + 3 > v.capacity) return toast('Pack is full. Stow it indoors first.'); v.add('alloy', 1); v.add('polymer', 1); sfx('mast_clank', { pos: it.pos }); fx('sparks', it.pos); } },
    link: { label: () => isStep('storm', 'link') ? 'Run the cable to the station' : null, hold: 3.4, anim: 'interact', radius: 3.4, use(it) { const r = G.rover, pct = r?.battery ?? 60; const give = Math.max(9, pct / 100 * 20); st().battery = Math.min(st().batteryCap, st().battery + give); if (r) r.battery = Math.max(12, pct - 55); st().linked = true; st().blackout = false; sfx('breaker', { pos: it.pos }); toast(`The Mule gave ${give.toFixed(0)} kilowatt hours.`); sv().applyWorld(); } },
    sounder_cell: { at: { x: SOUNDER.x - 1.5, z: SOUNDER.z + .9 }, label: () => (F().ampTaken || inv().made.relay) && !F().cellsTaken && S().idx > 4 ? 'Take the last three cells' : null, hold: 3.2, anim: 'interact', radius: 2.6, use(it) { F().cellsTaken = 1; inv().add('cell', 3, { force: true }); sfx('power_down', { pos: it.pos }); say('ampcell', .5); } },
    sounder: { at: SOUNDER, label: () => F().ampTaken || inv().made.relay || inv().total('amp') ? null : F().pinged ? 'Take the power amplifier' : reachedMission('donor') ? 'Fire the sounder' : null, hold: () => F().pinged ? 4.2 : 1.2, anim: () => F().pinged ? 'weld' : 'interact', radius: 3, use(it) {
      if (!F().pinged) { F().pinged = 1; ping(it.pos); return; }
      F().ampTaken = 1; inv().add('amp', 1, { force: true }); fx('sparks', it.pos); sfx('pickup'); } },
    pantry: { at: PANTRY, label: () => F().pantry === 1 ? 'Dig up the pantry' : null, hold: 3.6, anim: 'pickup_ground', radius: 3, use(it) { F().pantry = 2; inv().store.ration = (inv().store.ration || 0) + 8; inv().add('cell', 1, { force: true }); fx('dust', it.pos); sfx('drop', { pos: it.pos }); say('pantry', .4); log('pantry'); emit('haul', { title: 'Winter pantry', items: { ration: 8, cell: 1 } }); } },
    oldrover: { label: () => S().found.includes('oldrover') ? null : 'Look at the old rover', hold: .6, anim: 'look_up', radius: 3.4, use: () => find(PLACES.find(p => p.look)) },
    relay_site: { label: () => inv().count('relay') && !F().relayUp ? 'Set up the relay' : null, hold: 4, anim: 'kneel_work', radius: 3.4, use(it) { inv().remove('relay'); F().relayUp = 1; sfx('mast_clank', { pos: it.pos }); fx('dust', it.pos); } },
    dish: { label: () => F().relayUp ? (F().aligned && !F().contact ? 'Answer Wayfarer' : F().contact ? null : 'Aim the dish') : null, radius: 3.2, use: () => emit('ui', F().aligned ? { open: 'radio', script: 'contact' } : { open: 'dish' }) },
  };
  const clayAtHand = () => inv().count('clay') + (inv().store.clay || 0) + (inv().roverHome() ? inv().bed.clay || 0 : 0);
  const takeClay = n => inv().take('clay', n);
  for (let i = 0; i < 8; i++) ACT['panel_' + i] = {
    label: () => { const p = st().panels[i]; return !p.up ? 'Stand the panel up' : p.dust > .18 ? `Brush the panel, ${Math.round(p.dust * 100)}% covered` : null; }, hold: () => st().panels[i].up ? 1.9 : 2.6, anim: () => st().panels[i].up ? 'interact' : 'push', radius: 3,
    use(it) { const p = st().panels[i]; if (!p.up) { p.up = 1; p.dust = .12; sfx('mast_clank', { pos: it.pos }); fx('dust', it.pos); } else { p.dust = 0; sfx('clean', { pos: it.pos }); fx('sift', it.pos); } sv().stats.panels++; sv().applyWorld(); } };
  for (let i = 0; i < 3; i++) ACT['breach_' + i] = {
    label: () => !st().breaches[i] ? null : inv().reach('patch') ? 'Patch the breach' : 'Breach. Needs a patch kit', hold: () => inv().reach('patch') ? 2.6 : 0, anim: 'interact', radius: 2.4,
    use(it) { if (!inv().reach('patch')) return toast('No patch kits left. One polymer sheet makes two at the workbench.'); inv().take('patch'); st().breaches[i] = 0; sfx('patch', { pos: it.pos }); const n = 3 - openN(); if (S().idx <= 1) say('patched' + n, .4); sv().applyWorld(); } };
  for (let i = 0; i < 6; i++) ACT['planter_' + i] = {
    label: () => { const p = st().planters[i]; if (p.g >= .9) return 'Harvest mustard greens'; if (p.g > 0 || !reachedMission('mustard')) return null; return st().breaches[1] ? 'Too thin in here to plant' : st().water < .7 ? 'Not enough water to rinse the soil' : 'Rinse and replant'; },
    hold: 2, anim: 'plant', radius: 1.7,
    use(it) { const p = st().planters[i]; if (p.g >= .9) { p.g = .25; sv().food++; toast('One meal of greens. It grows back.'); sfx('pickup'); } else if (!st().breaches[1] && st().water >= .7) { st().water -= .6; p.g = .35; p.health = 1; if (st().planters.every(q => q.g > 0) && !isStep('storm')) st().on.greenhouse = true; sfx('water_pour', { pos: it.pos }); sfx('plant', { pos: it.pos, delay: .5 }); say('plant1'); } sv().applyWorld(); } };
  site.clay.forEach((c, i) => { ACT['clay_' + i] = { at: c, label: () => reachedMission('water') ? 'Dig clay' : null, hold: () => inv().tools.drill ? 2.4 : 3, anim: () => inv().tools.drill ? 'drill' : 'pickup_ground', radius: 4.5,
    use(it) { const v = inv(); let got = 0; for (let k = 0; k < (v.tools.drill ? 2 : 1); k++) if (v.add('clay', 1)) got++; if (!got) return toast(G.rover ? 'Nowhere to put it. Park the Mule close and it goes in the bed.' : 'The pack is full.'); fx('drill', G.player?.pos ?? it.pos); sfx('drop', { pos: it.pos }); say('clay1'); if (v.total('clay') >= 3) say('clay3', .6); } }; });
  site.pods.forEach((p, i) => { ACT['pod_' + i] = { at: p, label: () => S().pods[i] ? null : 'Open the cargo pod', hold: 2.6, anim: 'interact', radius: 3.4, use(it) { openPod(i); sfx('airlock_clunk', { pos: it.pos }); fx('dust', it.pos); say('pod' + i, .6); } }; });
  debrisPos.forEach((p, i) => { ACT['debris_' + i] = { at: p, label: () => S().debris[i] && reachedMission('pad') ? 'Drag it clear' : null, hold: 2.4, anim: 'push', radius: 2.6, use(it) { S().debris[i] = 0; fx('dust', it.pos); sfx('rock', { pos: it.pos }); say('debris'); } }; });
  for (let i = 0; i < 6; i++) ACT['beacon_' + i] = { at: beaconPos(i), label: () => isStep('landing', 'place') && !S().beacons[i] ? (inv().total('beacon') ? 'Set a beacon' : 'No beacon in the pack') : null, hold: 1.8, anim: 'hammer', radius: 2.4, use(it) { const v = inv(); if (!v.total('beacon')) return; for (const b of [v.pack, v.bed, v.store]) if (b.beacon) { if (!--b.beacon) delete b.beacon; break; } S().beacons[i] = 1; sfx('hammer', { pos: it.pos }); sfx('power_up', { pos: it.pos, delay: .3 }); fx('dust', it.pos); } };
  CORES.forEach(c => { ACT[c.id] = { at: at(c.at), label: () => F().pantry && !S().cores.includes(c.id) ? 'Drill a core' : null, hold: 3.2, anim: 'drill', radius: 2.8, use(it) { S().cores.push(c.id); inv().add('core', 1, { force: true, quiet: true }); fx('drill', it.pos); emit('found', c); if (S().cores.length === 1) log('cores'); } }; });
  FINDS.forEach(f => { ACT[f.id] = { at: at(f.at), label: () => S().found.includes(f.id) ? null : f.kind === 'tube' ? 'Pick up the tube' : 'Read the note', hold: .4, anim: 'pickup_ground', radius: 2.4, use: () => find(f) }; });

  // hammer plate and radio pulse together; the ground answers about a second later, and only her boots hear it
  function ping(pos) { const thump = (k, d) => { sfx('land_hard', { vol: k, delay: d }); setTimeout(() => { if (!G.paused) { G.controller?.addTrauma?.(.45 * k); fx('sift', pos); } }, d * 1000); }; say('ping'); thump(1, 0); thump(.35, 1.1); say('pinged', 1.6); }

  function find(f) { if (S().found.includes(f.id)) return; S().found.push(f.id); sfx('log'); emit('found', f); }

  function ensure() {
    for (const [id, a] of Object.entries(ACT)) {
      let it = null; try { it = G.world?.get?.(id) ?? null; } catch { it = null; }
      it ??= G.interactables.find(k => k.id === id) ?? null;
      if (!it) {
        const p = a.at ?? ANCHOR[id] ?? (id === 'oldrover' ? site.oldRover : id === 'relay_site' || id === 'dish' ? site.relaySite : [0, -50, 0]);
        const x = p.x ?? p[0], z = p.z ?? (p.length > 2 ? p[2] : p[1]);
        it = { id, pos: V(x, (a.at || !ANCHOR[id] ? gy(x, z) : p[1]) + .9, z), radius: a.radius ?? 2, onUse() {}, mine: true };
        G.interactables.push(it);
      }
      own.set(id, it); bound.set(id, a);
      const get = (k, f) => Object.defineProperty(it, k, { configurable: true, enumerable: true, get: f, set() {} });
      const val = v => typeof v === 'function' ? v() : v;
      get('label', () => a.label() ?? '');
      get('hold', () => val(a.hold) ?? 0);
      if (a.anim) get('anim', () => val(a.anim));
      it.enabled = () => S().running && !sv().dead && a.label() != null;
    }
    const r = G.interactables.find(k => k.id === 'rover');
    if (r && !r.gamePatched) { const was = r.enabled; r.gamePatched = true; r.enabled = () => !isStep('storm', 'link') && !isStep('airburst') && was(); own.set('rover', r); }
  }
  M.posOf = id => { if (id == null) return null; if (typeof id === 'object') return id; if (id === 'rover') return G.rover?.pos ?? null; const it = own.get(id) ?? G.interactables.find(k => k.id === id); if (it) return it.pos; const a = ANCHOR[id]; return a ? { x: a[0], y: a[1], z: a[2] } : null; };
  M.use = id => { const a = bound.get(id), it = own.get(id); if (!a || !S().running || sv().dead || a.label() == null) return false; a.use(it); check(); return true; };
  G.events.on('use', d => M.use(d?.id));

  // ------------------------------------------------------------------ flow
  M.current = () => cur() ?? null; M.step = () => S().running && !S().ended ? step() ?? null : null;
  M.objective = () => { const s = M.step(); if (!s) return null; const n = s.n?.(); const target = s.at?.() ?? null; return { id: `${cur().id}.${s.id}`, mission: cur().title, text: typeof s.text === 'function' ? s.text() : s.text, n, unit: s.unit, target, pos: M.posOf(target) }; };
  M.sleepBlock = () => { if (!S().running) return null; if (isStep('burn', 'answer')) return 'Wayfarer is waiting for an answer.'; if (isStep('landing') && G.time.sol >= 226) return 'They are nearly here.'; if (S().idx === 0) return 'Not yet.'; return null; };
  M.skipTo = () => { const k = M.step()?.skipTo; return (typeof k === 'function' ? k() : k) ?? null; };
  function enter() { const s = step(); if (!s) return; s.enter?.(); emit('objective', M.objective()); }
  function advance() {
    const m = cur(), s = S(); s.step++;
    if (s.step < m.steps.length) { sfx('objective'); enter(); return; }
    m.end?.(); s.done.push(m.id); sfx('objective'); emit('mission', { id: m.id, title: m.title, state: 'done' });
    s.idx++; s.step = 0;
    if (s.idx >= MISSIONS.length) return finish();
    emit('mission', { id: cur().id, title: cur().title, state: 'start' }); enter();
    if (sv().s.condition > 50) sv().save?.();
  }
  let guard = 0;
  function check() { if (guard || !S().running || S().ended || sv().dead) return; guard = 1; try { let k = 0; while (step() && step().done() && k++ < 12) advance(); } finally { guard = 0; } }
  function finish() {
    const kind = F().burn === 'no' ? 'alone' : 'landed';
    S().ended = kind; log('end'); const E = ENDINGS[kind], extra = [];
    if (kind === 'landed') { const n = M.readyN(); extra.push(COLOUR.ready[n >= 4 ? 2 : n >= 2 ? 1 : 0]); if (COLOUR[F().wish]) extra.push(COLOUR[F().wish]); if (S().cores.length) extra.push(COLOUR.core); }
    if (F().pinged) extra.push(COLOUR.sounder);
    emit('ending', { kind, title: E.title, lines: [...E.lines, ...extra], stats: M.stats() });
  }
  M.continueEndless = () => { S().endless = true; S().ended = S().ended ?? 'landed'; sv().setStorm(.08, 4); G.audio?.music?.('calm'); sv().save(); };
  M.stats = () => ({ ...sv().stats, sols: G.time.sol - 212, found: S().found.length, finds: FINDS.length + PLACES.length, cores: S().cores.length, ready: M.readyN(), difficulty: sv().diff.name, crafted: Object.values(inv().made).reduce((a, b) => a + b, 0) });
  M.signal = (name, v = 1) => { // from the UI
    if (name === 'aligned') { F().aligned = 1; say('lock'); emit('fxAligned'); }
    if (name === 'contact') { F().contact = 1; S().callSol = G.time.sol; }
    if (name === 'call') { S().calls++; S().callSol = G.time.sol; if (['stack', 'solar', 'lamps'].includes(v)) st().perk = { ...st().perk, [v]: 1 }; if (['orange', 'bread', 'hatch'].includes(v)) F().wish = v; if (S().calls === 2) F().pantry ??= 1; sv().applyWorld(); }
    if (name === 'burn') F().burn = v;
    check();
  };
  /** km and light seconds to the ship, three kilometres a second of closing speed */
  M.range = () => { const sols = Math.max(.02, 226 - G.time.sol - (G.time.hour - 14.5) / 24); const km = sols * 88775 * 3.1 + 9000; return { km, delay: Math.max(.4, km / 299792) }; };
  M.fill = t => { const r = M.range(); return t.replace(/\{(\w+)\}/g, (_, k) => ({ dist: (r.km / 1e6).toFixed(1), delay: r.delay.toFixed(1), press: st().pressure.toFixed(0), water: st().water.toFixed(0), air: st().o2.toFixed(1) })[k] ?? ''); };

  G.events.on('slept', r => {
    if (r.to > r.from || r.hours >= 5) { const k = F().awaitSleep; if (k) { F()['slept_' + k] = 1; F().awaitSleep = null; } }
    if (r.to > r.from) { const m = LOG[cur()?.id]; emit('chapter', { sol: r.to, title: null, text: POOL[r.to % POOL.length], sleep: r }); }
    if (r.to > r.from && r.hours < 26) incidents(true); check();
  });
  G.events.on('chapter', () => {});
  G.events.on('wilt', () => say('wilt')); G.events.on('crafted', c => { if (c.id === 'bunks') say('bunks', .6); });
  G.events.on('roverEnter', () => { F().drove = 1; say('mule', .5); check(); });
  G.events.on('oven', d => { say('ovendone'); toast(`${d.litres} litres to the station tank.`); });

  M.newGame = (difficulty = 'survivor') => {
    M.state = blank(); S().running = true;
    G.time.sol = 212; if (!G.params?.has?.('hour')) G.time.hour = 13.4;
    sv().reset(difficulty); sv().tutorialFloor = difficulty === 'brutal' ? 5 : 14;
    if (G.rover?.place) try { G.rover.place(14, 16, 0); G.rover.battery = 82; } catch (e) { console.warn(e); }
    ensure(); sv().applyWorld();
    const x = -11, z = 34; try { G.player?.teleport?.(x, gy(x, z), z, Math.atan2(-x, -z + 9)); } catch (e) { console.warn(e); }
    emit('newgame', { difficulty, spawn: { x, z } }); emit('missionsReset'); log('wake'); enter(); sv().checkpoint?.('start');
  };

  // ------------------------------------------------------------------ frame
  let acc = 0, sayT = 0;
  M.update = dt => {
    if (!dt || !S().running || sv().dead) return;
    const p = G.player?.pos; if (!p) return;
    const self = own.get('self_patch'); if (self?.mine) self.pos.set(p.x, p.y + 1.15, p.z);
    const lk = own.get('link'); if (lk?.mine) { const r = G.rover?.pos ?? { x: 10, y: 0, z: 12 }; lk.pos.set(r.x, r.y + 1, r.z); }
    if (S().landing != null) { S().landing += dt; if (S().landing > 8 && !F().landed) { F().landed = 1; S().landing = 8.01; emit('touchdown'); } }
    if ((acc += dt) < .2) return; const el = acc; acc = 0; sayT += el;
    step()?.tick?.(); incidents(false, el); check(); if (S().ended && !S().endless) return;
    if (G.time.sol !== S().lastSol) { S().lastSol = G.time.sol; if (!sv().sleeping) emit('chapter', { sol: G.time.sol, text: null }); }
    // ambient remarks
    const h = G.time.hour, out = !sv().indoors, dust = G.env?.dust ?? 0;
    if (S().idx > 0 && out && dust < .4) { if (h > 17.35 && h < 18.3) say('sunset'); if (h > 19.5) { say('night'); say('lamp', 6); } if (G.fx?.devils?.some?.(d => Math.hypot((d.pos?.x ?? 1e9) - p.x, (d.pos?.z ?? 0) - p.z) < 160)) say('devil'); }
    for (const v of PLACES) if (!v.look && !S().found.includes(v.id)) { const q = at(v.at); if (q && dist(q) < (v.id === 'view_3' ? 24 : 32) && !sv().seated) find(v); }
    // the deadline
    if (!F().contact && sv().difficulty !== 'story') {
      const left = (224 - G.time.sol) * 24 + 12 - h;
      if (left < 48 && !F().warn48) { F().warn48 = 1; emit('warn', { id: 'burn', text: 'Two sols until Wayfarer decides. The relay has to be up before noon on Sol 224.', level: 2 }); }
      if (left < 12 && !F().warn12) { F().warn12 = 1; emit('warn', { id: 'burn', text: 'Hours left until the burn decision.', level: 3 }); }
      if (left <= 0 && !S().missed) { S().missed = true; sv().dead = 'missed'; emit('death', { cause: 'missed' }); }
    }
    if (isStep('burn', 'answer') && h > 12 && !F().nagged) { F().nagged = 1; emit('warn', { id: 'burn2', text: 'Wayfarer is on the station radio, waiting.', level: 2 }); }
  };

  // ------------------------------------------------------------------ save, test hooks
  M.save = () => JSON.parse(JSON.stringify(S()));
  M.load = d => { M.state = { ...blank(), ...JSON.parse(JSON.stringify(d ?? {})), running: true, landing: null }; S().missed = false; ensure(); const s = step(); if (s?.id === 'watch') s.enter(); emit('missionsReset'); emit('objective', M.objective()); };
  M.debug = {
    list: () => MISSIONS.flatMap(m => m.steps.map(s => `${m.id}.${s.id}`)),
    /** jump to a mission (or mission.step) with everything before it settled */
    goto(id) {
      const [mid, sid] = String(id).split('.'), i = MISSIONS.findIndex(m => m.id === mid); if (i < 0) throw new Error('no mission ' + id);
      const d = sv().difficulty; M.state = blank(); S().running = true; sv().reset(d); ensure();
      for (let k = 0; k < i; k++) { S().idx = k; MISSIONS[k].settle?.(); S().done.push(MISSIONS[k].id); }
      S().idx = i; S().step = Math.max(0, MISSIONS[i].steps.findIndex(s => s.id === sid)); if (!sid) S().step = 0;
      const sol = MISSIONS[i].sol; G.time.sol = sol; S().lastSol = sol; G.time.hour = i ? 8 : 13.4;
      if (i > 0) { Object.assign(sv().s, { o2: 100, power: 100, warmth: 100, energy: 80, water: 90, rest: 95, integrity: 100, condition: 100 }); st().o2 = Math.max(st().o2, 3); }
      sv().applyWorld(); emit('missionsReset'); enter(); return M.objective();
    },
    complete() { const m = cur(); if (!m) return null; m.settle?.(); S().step = m.steps.length - 1; guard = 1; advance(); guard = 0; sv().applyWorld(); return M.objective(); },
    say, log, find, get state() { return S(); },
  };
  G.events.on('ready', () => { if (S().running) ensure(); });
  return M;
}
