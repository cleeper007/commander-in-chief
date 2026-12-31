// Pack, station store and rover bed, plus the workbench recipes.
// No DOM and no three.js here so the story bot can run it in plain Node.

// mass in kg (Earth mass; the suit complains about inertia, not weight)
export const ITEMS = {
  // carried consumables
  patch:   { name: 'Patch kit', mass: 1, kind: 'use', use: 'Seal the suit', note: 'Two-part sealant and a square of laminate. Works on suits, walls and optimism.' },
  bottle:  { name: 'Air bottle', mass: 5, kind: 'use', use: 'Swap the bottle', note: 'Puts 45% back in the suit tank. Clip it on before you need it.' },
  ration:  { name: 'Meal tube', mass: 0.6, kind: 'use', use: 'Eat', note: 'Squeezes through the helmet port. Flavour is printed on the side as a legal formality.' },
  heater:  { name: 'Heat pack', mass: 1, kind: 'use', use: 'Crack it open', note: 'Iron powder and its own oxidiser. Forty minutes of July.' },
  // materials
  alloy:   { name: 'Aluminium offcuts', mass: 2, kind: 'part', note: 'Formerly several things.' },
  polymer: { name: 'Polymer sheet', mass: 1, kind: 'part', note: 'Flexible to minus ninety. Which is why the walls are made of it.' },
  cable:   { name: 'Cable', mass: 1.5, kind: 'part', note: 'Silver-plated copper, twelve metres to the coil.' },
  cell:    { name: 'Battery cell', mass: 1.5, kind: 'part', note: 'Lithium ion, low-temperature electrolyte.' },
  lamp:    { name: 'Lamp module', mass: 0.8, kind: 'part', note: 'A very bright diode with a very small lens.' },
  clay:    { name: 'Bag of clay', mass: 20, kind: 'bulk', note: 'Hydrated clay, about a tenth water by weight. Two litres a bag, once cooked.' },
  // story parts
  board:   { name: 'Transmitter board', mass: 1, kind: 'story', note: 'X band. Flown in as a spare, which makes it the best packed object on Mars.' },
  amp:     { name: 'Power amplifier', mass: 3, kind: 'story', note: 'Out of the ground sounder on the rim. Built for talking to sand.' },
  dish:    { name: 'Folding dish', mass: 6, kind: 'story', note: 'Sixty centimetres across once it stops sulking.' },
  mast:    { name: 'Relay mast', mass: 6, kind: 'story', note: 'Three legs, one joint, no wobble worth mentioning.' },
  relay:   { name: 'Relay', mass: 16, kind: 'story', note: 'Mast, dish, radio. Sixteen kilos of saying hello.' },
  gasket:  { name: 'Cell gasket', mass: 0.3, kind: 'story', note: 'Keeps 800 degree carbon dioxide where it belongs.' },
  core:    { name: 'Rock core', mass: 0.4, kind: 'story', note: 'Eight centimetres of lake. Addressed to Dr Haddad.' },
  beacon:  { name: 'Pad beacon', mass: 3, kind: 'story', note: 'Lamp, cell, spike. Visible from orbit if orbit is being polite.' },
  // tools (no mass bookkeeping: they live on the belt)
  scoop:   { name: 'Sample scoop', mass: 0, kind: 'tool', note: 'A shovel with a grant.' },
  brush:   { name: 'Soft brush', mass: 0, kind: 'tool', note: 'For panels. Also for dignity, on the way back in.' },
  welder:  { name: 'Friction welder', mass: 0, kind: 'tool', note: 'Joins aluminium without melting it.' },
  drill:   { name: 'Core drill', mass: 0, kind: 'tool', note: 'Doubles the clay you can lift in one go.' },
  frame:   { name: 'Load frame', mass: 0, kind: 'tool', note: 'Hip belt and struts. Another thirty kilos in the pack.' },
};

// time = seconds of holding at the bench. Ingredients come from the pack, the store, or the rover if it is parked at home.
export const RECIPES = [
  { id: 'gasket',  makes: { gasket: 1 },  needs: { polymer: 1 }, time: 3, once: true, story: true, why: 'The oxygenator will not hold a seal without one.' },
  { id: 'patch',   makes: { patch: 2 },   needs: { polymer: 1 }, time: 2, why: 'Suit punctures and wall breaches.' },
  { id: 'bottle',  makes: { bottle: 1 },  needs: { alloy: 1, polymer: 1 }, station: { o2: 0.25 }, time: 3, why: 'Extends a walk by almost half a tank.' },
  { id: 'heater',  makes: { heater: 2 },  needs: { alloy: 1 }, time: 2, why: 'Warmth when the suit battery has quit.' },
  { id: 'frame',   makes: { frame: 1 },   needs: { alloy: 3, cable: 1 }, time: 4, once: true, why: 'Carry thirty more kilos.' },
  { id: 'drill',   makes: { drill: 1 },   needs: { alloy: 2, cell: 1 }, time: 4, once: true, why: 'Two bags of clay for each dig.' },
  { id: 'cellpack', effect: 'battery', label: 'Battery extension', needs: { cell: 3, cable: 1 }, time: 4, once: true, why: 'Twelve more kilowatt hours in the station bank.' },
  { id: 'bunks',   effect: 'bunks', label: 'Five bunks', needs: { polymer: 3, alloy: 2 }, time: 5, once: true, story: true, why: 'Five people are coming a very long way to not sleep on the floor.' },
  { id: 'mast',    makes: { mast: 1 },    needs: { alloy: 3 }, time: 4, once: true, story: true, why: 'Something for the dish to stand on.' },
  { id: 'relay',   makes: { relay: 1 },   needs: { mast: 1, dish: 1, board: 1, amp: 1, cell: 1, cable: 1 }, time: 6, once: true, story: true, why: 'The whole point.' },
  { id: 'beacon',  makes: { beacon: 2 },  needs: { lamp: 2, cell: 1, alloy: 1 }, time: 3, story: true, max: 6, why: 'Six of them mark the pad.' },
];
export const recipeName = r => r.label ?? ITEMS[Object.keys(r.makes)[0]].name;

export async function createInventory(G) {
  const inv = {
    ITEMS, RECIPES,
    pack: {}, store: {}, bed: {}, tools: { scoop: 1, brush: 1, welder: 1 }, made: {},
    get capacity() { return this.tools.frame ? 90 : 60; },
    mass(b = this.pack) { let m = 0; for (const k in b) m += ITEMS[k].mass * b[k]; return m; },
    bedCapacity: 200,
    // rover within reach of the player (loading) or of the station (its bed counts as store)
    roverNear() { const r = G.rover?.pos, p = G.player?.pos; return !!(r && p && Math.hypot(r.x - p.x, r.z - p.z) < 14); },
    roverHome() { const r = G.rover?.pos; return !!(r && Math.hypot(r.x, r.z) < 45); },
    count(id) { return ITEMS[id]?.kind === 'tool' ? (this.tools[id] ? 1 : 0) : (this.pack[id] || 0); },
    /** everything the workbench can reach */
    reach(id) { return this.count(id) + (this.store[id] || 0) + (this.roverHome() ? this.bed[id] || 0 : 0); },
    total(id) { return this.count(id) + (this.store[id] || 0) + (this.bed[id] || 0); },
    /** returns 'pack' | 'bed' | 'tool' | null when there is no room */
    add(id, n = 1, { force = false, quiet = false } = {}) {
      const d = ITEMS[id]; if (!d) return null;
      const bedRoom = () => this.roverNear() && this.mass(this.bed) + d.mass * n <= this.bedCapacity;
      let where = null;
      if (d.kind === 'tool') { this.tools[id] = 1; where = 'tool'; }
      else if (d.kind === 'bulk' && bedRoom()) where = 'bed';
      else if (force || this.mass() + d.mass * n <= this.capacity) where = 'pack';
      else if (bedRoom()) where = 'bed';
      if (where === 'pack' || where === 'bed') this[where][id] = (this[where][id] || 0) + n;
      if (where && !quiet) G.events.emit('pickup', { id, n, where });
      return where;
    },
    addAll(obj, opts) { for (const k in obj) this.add(k, obj[k], opts); },
    remove(id, n = 1) { if ((this.pack[id] || 0) < n) return false; this.pack[id] -= n; if (!this.pack[id]) delete this.pack[id]; return true; },
    /** take from pack, then store, then rover bed */
    take(id, n = 1) {
      if (this.reach(id) < n) return false;
      for (const b of [this.pack, this.store, this.bed]) { const k = Math.min(n, b[id] || 0); if (k) { b[id] -= k; n -= k; if (!b[id]) delete b[id]; } if (!n) break; }
      return true;
    },
    /** walking indoors empties materials from the pack onto the shelf. Worn consumables and story loads stay on. */
    stow() {
      const keep = { bottle: 2, patch: 4, heater: 2, ration: 2 };
      for (const k in keep) { const n = (this.pack[k] || 0) - keep[k]; if (n > 0) { this.pack[k] = keep[k]; this.store[k] = (this.store[k] || 0) + n; } }
      const moved = [], shift = (b) => { for (const k of Object.keys(b)) if (b === this.bed || ['part', 'bulk'].includes(ITEMS[k].kind)) { this.store[k] = (this.store[k] || 0) + b[k]; moved.push([k, b[k]]); delete b[k]; } };
      shift(this.pack); if (this.roverHome()) shift(this.bed);
      if (moved.length) G.events.emit('stowed', moved);
      return moved;
    },
    /** shelf to pack (dir 1) or pack to shelf (dir -1), indoors only */
    move(id, dir) {
      const [a, b] = dir > 0 ? [this.store, this.pack] : [this.pack, this.store];
      if (!a[id]) return 'None left.'; if (dir > 0 && this.mass() + ITEMS[id].mass > this.capacity) return 'The pack is full.';
      if (!--a[id]) delete a[id]; b[id] = (b[id] || 0) + 1; return null;
    },
    blocked(r) { // null when craftable, otherwise a short reason
      if (r.once && this.made[r.id]) return 'Already built';
      if (r.max && (this.made[r.id] || 0) * Object.values(r.makes)[0] >= r.max) return 'That is all six';
      for (const k in r.needs) if (this.reach(k) < r.needs[k]) return `Need ${ITEMS[k].name.toLowerCase()}`;
      if (r.station?.o2 && G.survival && G.survival.st.o2 < r.station.o2 + 0.3) return 'Station air is too low to fill it';
      return null;
    },
    craft(r) {
      if (typeof r === 'string') r = RECIPES.find(x => x.id === r);
      if (!r || this.blocked(r)) return false;
      for (const k in r.needs) this.take(k, r.needs[k]);
      if (r.station?.o2 && G.survival) G.survival.st.o2 -= r.station.o2;
      if (r.makes) this.addAll(r.makes, { force: true, quiet: true });
      this.made[r.id] = (this.made[r.id] || 0) + 1;
      if (r.effect === 'battery' && G.survival) G.survival.st.batteryCap += 12;
      if (r.effect === 'bunks' && G.survival) G.survival.st.bunks = true;
      if (G.survival?.indoors) this.stow();
      G.events.emit('crafted', r);
      return true;
    },
    use(id) {
      if (ITEMS[id]?.kind !== 'use' || !G.survival) return false;
      const shelf = !this.count(id) && G.survival.indoors && this.store[id] > 0; if (!this.count(id) && !shelf) return false;
      const why = G.survival.canUse(id);
      if (why) { G.events.emit('toast', { text: why }); return false; }
      if (shelf) { if (!--this.store[id]) delete this.store[id]; } else this.remove(id); G.survival.applyItem(id); G.events.emit('itemUsed', id);
      return true;
    },
    save() { return JSON.parse(JSON.stringify({ pack: this.pack, store: this.store, bed: this.bed, tools: this.tools, made: this.made })); },
    load(d) { for (const k of ['pack', 'store', 'bed', 'tools', 'made']) this[k] = { ...(d?.[k] ?? {}) }; },
    reset() { this.load({ pack: { patch: 1 }, store: { ration: 6, alloy: 1, polymer: 2 }, bed: {}, tools: { scoop: 1, brush: 1, welder: 1 } }); },
    update() {},
  };
  inv.reset();
  return inv;
}
