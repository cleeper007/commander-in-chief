// Plays the whole story headlessly against the real survival, inventory and mission code.
//   node tools/test_game.mjs [--diff story|survivor|brutal] [--end go|no] [--fuzz N] [--trace]
// Walking, driving and holding cost simulated time, so the printed minutes are honest play time without idling.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
// the repository root is CommonJS, the game is ES modules
registerHooks({ load(url, ctx, next) { return url.includes('/solitary/js/') ? { format: 'module', shortCircuit: true, source: readFileSync(new URL(url)) } : next(url, ctx); } });
const argv = process.argv.slice(2), opt = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true; };
const trace = opt('trace', false);
const mem = {}; globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const here = new URL('../js/', import.meta.url);
const { createInventory, RECIPES } = await import(new URL('inventory.js', here)); const { createSurvival, indoorsAt } = await import(new URL('survival.js', here)); const { createMissions } = await import(new URL('missions.js', here));
let sites = {}; try { sites = JSON.parse(readFileSync(new URL('../assets/data/sites.json', import.meta.url))); } catch { /* fallbacks */ }
const assert = (c, m) => { if (!c) { const e = new Error('ASSERT ' + m); throw e; } };

function emitter() { const m = new Map(); return { on(n, f) { (m.get(n) ?? m.set(n, []).get(n)).push(f); return () => {}; }, emit(n, d) { for (const f of [...(m.get(n) ?? [])]) f(d); } }; }
async function make() {
  const G = { params: new URLSearchParams(), events: emitter(), interactables: [], colliders: [], floors: [], env: { dust: 0 }, time: { elapsed: 0, dt: 0, sol: 212, hour: 8, scale: 1, hoursPerSecond: 24 / 1200 }, terrain: { height: () => 0, sites } };
  G.player = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 0, enabled: true, teleport(x, y, z) { Object.assign(this.pos, { x, y, z }); }, play() {}, stop() {}, seat() {} };
  G.rover = { pos: { x: 14, y: 0, z: 16 }, yaw: 0, battery: 82, speed: 0, driving: false, place(x, z) { this.pos.x = x; this.pos.z = z; }, serialize() { return { x: this.pos.x, z: this.pos.z, yaw: 0, battery: this.battery }; }, restore(d) { this.place(d.x, d.z); this.battery = d.battery; } };
  G.inventory = await createInventory(G); G.survival = await createSurvival(G); G.missions = await createMissions(G); return G;
}

class Bot {
  constructor(G) { this.G = G; this.t = 0; this.log = []; this.deaths = []; this.warns = {}; this.minO2 = 100; this.sleeps = 0;
    G.events.on('death', d => this.deaths.push(d.cause)); G.events.on('warn', w => { this.warns[w.id] = (this.warns[w.id] || 0) + 1; if (trace) console.log(`   ! ${w.text}`); });
    G.events.on('ending', e => { this.ending = e; }); G.events.on('ui', u => { this.ui = u; });
    G.events.on('mission', m => { if (m.state === 'done') this.mark(m.id); });
    if (trace) { G.events.on('objective', o => o && console.log(`${this.when()} ${o.id}: ${o.text}`)); G.events.on('caption', c => console.log(`      "${c.text}"`)); } }
  when() { return `[${(this.t / 60).toFixed(1).padStart(5)} min, sol ${this.G.time.sol} ${this.G.time.hour.toFixed(1).padStart(4)}]`; }
  mark(id) { const s = this.G.survival; this.log.push(`${this.when()} done ${id.padEnd(9)} suit ${s.s.o2.toFixed(0)}/${s.s.power.toFixed(0)}/${s.s.warmth.toFixed(0)} food ${s.food} water ${s.st.water.toFixed(0)} o2 ${s.st.o2.toFixed(1)} bat ${s.st.battery.toFixed(0)}/${s.st.batteryCap}`); }
  tick(dt) { const G = this.G; this.t += dt; G.time.hour += dt * G.time.hoursPerSecond; while (G.time.hour >= 24) { G.time.hour -= 24; G.time.sol++; G.events.emit('sol', G.time.sol); } G.survival.update(dt); G.missions.update(dt); if (G.survival.s.o2 < this.minO2 && G.missions.state.idx > 0) { this.minO2 = G.survival.s.o2; this.minAt = this.when(); } if (G.survival.dead) throw new Error(`died: ${G.survival.dead} at ${this.when()} during ${G.missions.objective()?.id ?? '?'}`); }
  wait(s) { for (let k = 0; k < s; k += .2) this.tick(.2); }
  travel(p, v = 3.3, stop = 1.4) { const P = this.G.player; for (let n = 0; n < 40000; n++) { const dx = p.x - P.pos.x, dz = p.z - P.pos.z, d = Math.hypot(dx, dz); if (d < stop) break; const s = Math.min(d, v * .2); P.pos.x += dx / d * s; P.pos.z += dz / d * s; P.speed = v; if (this.G.rover.driving) { this.G.rover.place(P.pos.x, P.pos.z); this.G.rover.speed = v; this.G.rover.battery -= v * .2 / 62; } this.tick(.2); } P.speed = 0; this.G.rover.speed = 0; }
  go(p, stop) { const G = this.G, P = G.player.pos, far = Math.hypot(p.x - P.x, p.z - P.z); if (far > 110 && !G.missions.state.noRover && G.missions.state.idx > 3) { this.travel(G.rover.pos, 3.3, 2); this.wait(2); G.rover.driving = true; G.events.emit('roverEnter'); this.travel(p, 4.6, 7); G.rover.driving = false; this.wait(2); } this.travel(p, 3.3, stop); }
  item(id) { return this.G.interactables.find(k => k.id === id); }
  use(id) { const it = this.item(id); assert(it, 'missing interactable ' + id); const pos = this.G.missions.posOf(id); this.go(pos); assert(it.enabled(), `${id} not usable at ${this.G.missions.objective()?.id} (${it.label})`); this.wait(1.2 + (it.hold || 0)); this.G.events.emit('use', { id }); this.G.missions.update(.25); }
  craft(id) { const v = this.G.inventory, r = RECIPES.find(x => x.id === id); this.go(this.G.missions.posOf('workbench')); this.wait(3); for (let n = 0; n < 12 && v.blocked(r); n++) { const why = v.blocked(r); assert(/offcuts|sheet/.test(why), `cannot craft ${id}: ${why}`); this.use('mast'); this.use('mast'); this.go(this.G.missions.posOf('workbench')); this.wait(2); } this.wait(r.time + 1.5); assert(v.craft(r), 'craft failed ' + id); this.G.missions.update(.25); }
  home() { this.go({ x: 0, z: 2 }, .6); this.wait(8); }
  sleep(hours, nap) { const G = this.G, s = G.survival; this.go(G.missions.posOf('bed')); for (let k = 0; k < 40 && s.canSleep(); k++) this.wait(5); assert(!s.canSleep(), 'cannot sleep: ' + s.canSleep() + JSON.stringify([G.player.pos, s.seated, s.sleeping, s.dead, G.rover.driving, G.missions.state.running])); this.sleeps++; const r = s.sleep(hours ?? s.hoursUntil(7), { nap }); if (r.woke && trace) console.log('     woke', r.woke, r.hours); this.wait(6); if (s.dead) throw new Error('died asleep ' + s.dead); return r; }
  upkeep() { // what a sensible player does between objectives
    const G = this.G, s = G.survival, M = G.missions, o = M.objective(); if (M.state.idx < 4) return;
    const busy = /storm|burn|landing|six/.test(o?.id ?? ''); const long = /airmail|climb|donor/.test(o?.id ?? '');
    if (!busy && (G.time.hour > 19.3 || G.time.hour < 5.5 || s.s.rest < 14 || (long && G.time.hour > 14.5))) this.sleep();
    if (!/^storm/.test(o?.id ?? '') && s.st.breaches.some(x => x)) { if (!G.inventory.reach('patch')) this.craft('patch'); this.use('breach_' + s.st.breaches.findIndex(x => x)); }
    if (s.st.water < 9 && !busy && s.st.oven.left <= 0 && M.state.idx > 4) { let n = 0; while (G.inventory.total('clay') < 6 && n++ < 8) this.use('clay_0'); this.go(G.missions.posOf('rover'), 2); this.driveHome(); this.use('oven'); }
    if (s.s.integrity < 80 && G.inventory.count('patch')) G.inventory.use('patch');
    if (s.s.o2 < 35 && !s.indoors) { if (!G.inventory.use('bottle')) this.home(); }
  }
  driveHome() { const G = this.G; if (Math.hypot(G.rover.pos.x, G.rover.pos.z) > 40) { this.go(G.rover.pos, 2); G.rover.driving = true; G.events.emit('roverEnter'); this.travel({ x: 14, z: 16 }, 4.6, 2); G.rover.driving = false; this.wait(2); } }
  /** sols 219 to 223: calls, repairs, then whatever the wall says is missing */
  six() { const G = this.G, M = G.missions, s = G.survival, v = G.inventory, st = s.st; this.nap ??= 0;
    const on = st.on, set = (k, x) => { if (on[k] !== x) s.toggle(k); }; // a sensible evening: heat first, then whatever the battery can carry to dawn
    if (G.time.hour > 17.8 || G.time.hour < 6) { this.home(); set('heat', true); for (const k of ['oxygenator', 'greenhouse']) if (s.forecast().flat != null) { set(k, false); this.shed = 1; } return this.sleep(); }
    if (this.shed) { this.shed = 0; this.home(); set('greenhouse', true); set('oxygenator', true); }
    if ((s.s.power < 45 || s.s.warmth < 60 || s.s.condition < 60) && G.time.hour < 15) { this.home(); return this.wait(30); }
    if (!v.made.cellpack && !v.blocked(RECIPES.find(r => r.id === 'cellpack'))) return this.craft('cellpack');
    if (M.callReady()) { this.use('console'); assert(/^call_/.test(this.ui?.script), 'call did not open'); const k = this.ui.script; this.wait(55); M.signal('call', { call_0: 'stack', call_1: null, call_2: 'lamps', call_3: 'bread' }[k]); this.calls = (this.calls || 0) + 1; return; }
    if (M.state.flags.tripped || !st.on.oxygenator && !st.blackout) { this.use('oxygenator'); return; }
    const b = st.breaches.findIndex(x => x); if (b >= 0) { if (!v.reach('patch')) this.craft('patch'); return this.use('breach_' + b); }
    const need = M.ready().filter(k => !k.ok).map(k => k.id); (this.sixlog ??= []).push(`${this.when()} need ${need} g ${st.planters.map(p => p.g.toFixed(2) + '/' + p.health.toFixed(1))} food ${s.food} water ${st.water.toFixed(0)} o2 ${st.o2.toFixed(1)} bat ${st.battery.toFixed(0)} on ${Object.keys(st.on).filter(k => st.on[k])}`);
    if (need.includes('power')) return this.use('panel_' + st.panels.findIndex(p => !p.up));
    const d = st.panels.findIndex(p => p.up && p.dust > .3); if (d >= 0) return this.use('panel_' + d);
    if (need.includes('beds')) return this.craft('bunks'); const ripe = st.planters.findIndex(p => p.g >= .9); if (ripe >= 0) return this.use('planter_' + ripe);
    if (M.state.flags.pantry === 1) return this.use('pantry'); if (M.state.flags.pantry && !M.state.cores.includes('core_0')) return this.use('core_0');
    if (need.includes('water') && st.oven.left <= 0 && G.time.hour < 15) { let n = 0; while (v.total('clay') < 6 && n++ < 8) this.use('clay_0'); this.go(M.posOf('rover'), 2); this.driveHome(); return this.use('oven'); }
    return this.sleep(); }
  act() { const G = this.G, M = G.missions, o = M.objective(), id = o.id, t = o.target;
    if (id === 'pressure.kits') return this.craft('patch'); if (id === 'oxygen.gasket') return this.craft('gasket');
    if (id === 'relay.mast') return this.craft('mast'); if (id === 'relay.build') return this.craft('relay'); if (id === 'pad.lamps') return this.craft('beacon');
    if (id === 'six.ready') return this.six(); if (id === 'airburst.fill') return this.wait(3); if (id === 'airmail.mule') { this.go(G.rover.pos, 2); G.rover.driving = true; G.events.emit('roverEnter'); this.wait(1); G.rover.driving = false; return; }
    if (id === 'storm.home') { this.driveHome(); return this.home(); }
    if (id === 'storm.shed') { this.use('console'); for (const k of ['greenhouse', 'oven', 'oxygenator']) if (G.survival.st.on[k]) G.survival.toggle(k); return this.wait(2); }
    if (id === 'storm.seam' && !G.inventory.reach('patch')) return this.craft('patch');
    if (id === 'storm.dig') { for (const k of ['greenhouse', 'oxygenator']) if (!G.survival.st.on[k]) G.survival.toggle(k); }
    if (id === 'signal.align') { this.go(M.posOf('dish')); this.wait(60); return M.signal('aligned'); } if (id === 'signal.talk') { this.wait(80); return M.signal('contact'); }
    if (id === 'signal.home') { this.driveHome(); return this.home(); }
    if (id === 'burn.answer') { this.use('console'); assert(this.ui?.script === 'burn', 'burn radio did not open'); this.wait(50); return M.signal('burn', opt('end', 'go') === 'no' ? 'no' : 'go'); }
    if (id === 'landing.back') return this.go({ x: 0, z: 14 }); if (id === 'landing.watch') return this.wait(3); if (id === 'landing.greet') return this.go({ x: -66, z: 56 }, 3);
    if (t === 'bed') { const k = M.skipTo(); if (k) { const h = (k.sol - G.time.sol) * 24 + k.hour - G.time.hour; return this.sleep(Math.max(1, h)); } return this.sleep(); }
    if (id.startsWith('water.dig')) { return this.use('clay_0'); } if (id === 'water.cook') { this.driveHome(); }
    if (t === 'door_outer') return this.home(); if (typeof t === 'string') return this.use(t); if (t) { this.go(t, 8); return this.wait(.5); } this.wait(1); }
  play() { const M = this.G.missions; let last = '', same = 0; for (let n = 0; n < 900 && !M.state.ended; n++) { this.upkeep(); const o = M.objective(); if (!o) break; const key = o.id + JSON.stringify(o.n ?? ''); same = key === last ? same + 1 : 0; last = key; assert(same < 60, 'stuck at ' + o.id); this.act(); } assert(M.state.ended, 'no ending'); }
}

async function run(diff) {
  const G = await make(), b = new Bot(G); G.missions.newGame(diff); assert(G.missions.objective()?.id === 'airburst.seal', 'first objective');
  G.player.pos.x = -11; G.player.pos.z = 34; b.wait(18);
  let ok = true; try { b.play(); } catch (e) { ok = false; console.log('FAIL', diff, e.message); if (trace) console.log(e.stack); }
  console.log(b.log.join('\n')); const s = G.missions.stats();
  if (trace) console.log(b.sixlog?.join('\n')); console.log(`${ok ? 'PASS' : 'FAIL'} ${diff}: ending=${b.ending?.kind} sol ${G.time.sol}, ${(b.t / 60).toFixed(0)} min of pure play, ${b.sleeps} sleeps, walked ${(s.walked / 1000).toFixed(1)} km, drove ${(s.driven / 1000).toFixed(1)} km, ready ${s.ready}/5, calls ${b.calls ?? 0}, cores ${s.cores}, lowest air ${b.minO2.toFixed(0)}% ${b.minAt}, warnings ${JSON.stringify(b.warns)}`);
  return ok;
}

let fail = 0;
if (opt('fuzz', false)) { // random button mashing, then check that the story can still be finished
  for (let r = 0; r < +opt('fuzz', 5); r++) { let seed = 7919 * (r + 1); const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const G = await make(), b = new Bot(G); G.missions.newGame('survivor'); const ids = [...G.interactables].map(i => i.id); let used = 0;
    const list = G.missions.list; if (r) G.missions.debug.goto(list[Math.floor(rnd() * (list.length - 2))].id);
    const from = G.missions.objective().id; G.survival.god = true;
    try { for (let n = 0; n < 500; n++) { const it = G.interactables[Math.floor(rnd() * G.interactables.length)]; if (it.enabled?.() && !/pod|bed/.test(it.id)) { const p = G.missions.posOf(it.id); Object.assign(G.player.pos, { x: p.x, z: p.z }); b.wait(.6); G.events.emit('use', { id: it.id }); used++; } if (rnd() < .3) { const rc = RECIPES[Math.floor(rnd() * RECIPES.length)]; G.inventory.craft(rc); } if (rnd() < .1) G.inventory.use(['patch', 'bottle', 'heater', 'ration'][Math.floor(rnd() * 4)]); if (rnd() < .1) G.survival.toggle(['heat', 'oxygenator', 'greenhouse'][Math.floor(rnd() * 3)]); }
      G.survival.god = false; Object.assign(G.survival.s, { o2: 100, power: 100, warmth: 100, condition: 100, integrity: 100, energy: 100, water: 100 }); G.survival.st.o2 = Math.max(3, G.survival.st.o2); G.missions.state.flags.contact || (G.time.sol = Math.min(G.time.sol, 219)); G.survival.st.on.oxygenator = G.survival.st.on.heat = true; b.play(); console.log(`PASS fuzz ${r} from ${from}, ${used} random uses`); } catch (e) { fail++; console.log(`FAIL fuzz ${r} from ${from}: ${e.message}\n${e.stack.split('\n').slice(1, 4).join('\n')}`); } }
} else {
  for (const d of opt('diff', false) ? [opt('diff')] : ['survivor', 'story', 'brutal']) if (!await run(d)) fail++;
  // the first repair can never strand her: enough polymer on the shelf, and a way back after wasting all of it
  try {
    const patch = RECIPES.find(r => r.id === 'patch'), K = async () => { const G = await make(), b = new Bot(G); G.missions.newGame('brutal'); G.missions.debug.goto('pressure'); return { G, b, v: G.inventory, id: () => G.missions.objective()?.id, at: () => G.missions.objective()?.target }; };
    { const G = await make(), v = G.inventory; G.missions.newGame('survivor'); const kits = v.reach('patch') + v.reach('polymer') * patch.makes.patch; assert(kits >= 4, `a new game starts with material for ${kits} patch kits, needs 1 for the glove and 3 for the walls`); }
    { const k = await K(); assert(k.id() === 'pressure.kits', 'starts at kits, not ' + k.id()); k.v.store.polymer = k.v.pack.polymer = 0; k.v.pack.patch = k.v.store.patch = 0; k.G.missions.update(.3);
      assert(k.at() === 'mast' && /mast/.test(k.G.missions.objective().text), 'with nothing left the objective must point at the mast'); assert(k.b.item('mast').enabled() && k.b.item('mast').label, 'the mast can be cut');
      for (let n = 0; n < 9 && k.id() === 'pressure.kits'; n++) k.b.craft('patch'); for (let i = 0; i < 3; i++) k.b.use('breach_' + i); k.b.wait(1); assert(k.G.missions.current().id !== 'pressure', 'pressure finishes from an empty shelf'); }
    console.log('PASS cannot get stuck on patch kits, stocked shelf or empty');
  } catch (e) { fail++; console.log('FAIL patch kits:', e.message, e.stack.split('\n')[2]); }
  try { // the sounder supplies the amplifier in two steps, and the old rover never supplies anything
    const G = await make(), b = new Bot(G), v = G.inventory; G.missions.newGame('survivor'); G.missions.debug.goto('donor'); const sum = () => JSON.stringify([v.pack, v.store, v.bed, v.tools]), had = sum();
    b.use('oldrover'); assert(sum() === had && G.missions.objective().id === 'donor.ping', 'the old rover must not give items or advance the story'); assert(!b.item('oldrover').enabled(), 'the rover is looked at once');
    b.use('sounder'); assert(!v.total('amp') && G.missions.objective().id === 'donor.amp', 'ping first'); b.use('sounder'); b.wait(1); assert(v.total('amp') === 1 && G.missions.current().id === 'relay', 'amplifier from the sounder'); const c = v.total('cell'); b.use('sounder_cell'); assert(v.total('cell') === c + 3, 'three cells'); console.log('PASS sounder gives the amplifier, old rover gives nothing');
  } catch (e) { fail++; console.log('FAIL sounder:', e.message, e.stack.split('\n')[2]); }
  // every mission can be reached and settled on its own, and survives a save round trip
  const G = await make(); for (const m of G.missions.list) { G.missions.newGame('survivor'); G.missions.debug.goto(m.id); assert(G.missions.objective(), 'objective ' + m.id); const a = JSON.stringify(G.missions.save()); G.survival.checkpoint('test'); G.missions.debug.complete(); assert(G.survival.rewind(-1), 'rewind'); assert(JSON.stringify(G.missions.save()) === a, 'save round trip ' + m.id); }
  console.log(`PASS goto, complete and rewind on ${G.missions.list.length} missions, ${G.missions.debug.list().length} steps`);
}
process.exit(fail ? 1 : 0);
