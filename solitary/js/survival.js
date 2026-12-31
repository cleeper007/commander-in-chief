// Suit, body and station simulation, storms, sleep, checkpoints and saving.
// No DOM and no three.js imports: tools/test_game.mjs runs this in plain Node.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const KEY = 'solitary.save', VERSION = 3;

export const DIFF = {
  story:    { name: 'Story',    drain: 0.6,  solar: 1.2,  note: 'Slower gauges. The burn waits for you.' },
  survivor: { name: 'Survivor', drain: 1.0,  solar: 1.0,  note: 'The intended walk. Plan each trip.' },
  brutal:   { name: 'Brutal',   drain: 1.35, solar: 0.86, note: 'Thin margins. Only the last sleep is kept.' },
};

// All rates are per game hour. One game hour is 50 s of play.
export const RATE = {
  o2: { rest: 6.5, walk: 9.5, lope: 12.5, sprint: 21 }, leak: 32,
  powerDay: 4.5, powerCold: 8.5, lamp: 2.5,
  energy: 2.6, water: 3.0, rest: 3.4,
  panelKW: 1.0,
  load: { base: 0.3, heat: 0.5, oxygenator: 0.9, greenhouse: 0.4, oven: 2.0 },
  o2make: 0.09, breathe: 0.035, tank: 0.5, waterPer100: 2.6, waterPlant: 0.12,
  ovenHours: 3, litresPerBag: 2,
};

const newSuit = () => ({ o2: 34, power: 58, warmth: 88, energy: 70, water: 62, rest: 82, integrity: 42, condition: 82, lamp: false });
const newStation = () => ({
  battery: 24, batteryCap: 42, o2: 1.7, o2Cap: 8, water: 15, waterCap: 60, pressure: 9,
  on: { heat: true, oxygenator: false, greenhouse: false, oven: false },
  oxygenatorOk: false, solarNow: 0, blackout: false, linked: false,
  breaches: [1, 1, 1],
  // up: on its frame. dust: 0 clean .. 1 buried
  panels: [[1, .25], [0, .8], [0, .7], [1, .45], [0, .8], [1, .6], [0, .9], [0, .75]].map(([up, dust]) => ({ up, dust })),
  planters: Array.from({ length: 6 }, () => ({ g: 0, health: 1 })),
  oven: { bags: 0, left: 0 }, bunks: false, perk: {}, greens: 0,
});

export function indoorsAt(x, z) {
  return Math.hypot(x, z) < 4.9 || (Math.abs(x) < 1.35 && z > 4 && z < 7.5) || (x > 4 && x < 6.6 && Math.abs(z) < 1.1)
    || (x >= 6.4 && x < 18.5 && Math.abs(z) < 2.85) || (x > -6.2 && x < -4 && Math.abs(z) < 1.1) || (x >= -12.1 && x <= -6 && Math.abs(z) < 2.3);
}

export function temperature(hour, dust = 0) { // deg C, ground-level air
  // coldest just before dawn (05:00), warmest early afternoon (13:30)
  const rise = 8.5, h = ((hour - 5) % 24 + 24) % 24;
  const k = h < rise ? 0.5 - 0.5 * Math.cos(Math.PI * h / rise) : 0.5 + 0.5 * Math.cos(Math.PI * Math.pow((h - rise) / (24 - rise), 0.72));
  const lo = -80 + 22 * dust, hi = -8 - 20 * dust; // storms flatten the daily swing
  return lo + (hi - lo) * k;
}

export async function createSurvival(G) {
  const emit = (n, d) => G.events.emit(n, d);
  const flags = {}; // warning hysteresis
  const asleepNow = () => S.sleeping;
  let autosave = 0, hypoxia = 0, wasIn = null, stormWarned = 0;

  const S = {
    s: newSuit(), st: newStation(), difficulty: 'survivor', roverAir: 240, dead: null, sleeping: false, god: false,
    tutorialFloor: 0, storm: { target: 0, rate: 0.5 },
    stats: { walked: 0, driven: 0, clay: 0, water: 0, o2: 0, panels: 0, crafted: 0, rewinds: 0, meals: 0, lowestO2: 100, coldest: 0, started: 0 },
    indoors: false, seated: false, ease: 1, temp: -20, o2Rate: 8, returnMark: 0, homeDist: 0, speedMul: 1, RATE, DIFF, indoorsAt, temperature,
    get diff() { return DIFF[S.difficulty] ?? DIFF.survivor; },
    get food() { return G.inventory?.store?.ration || 0; },
    set food(v) { if (G.inventory) G.inventory.store.ration = v; },

    // ---------------------------------------------------------------- derived station numbers
    panelEff(p) { return p.up ? 1 - 0.85 * p.dust : 0.04; },
    solarKW(hour = G.time.hour, dust = G.env?.dust ?? 0) {
      const el = Math.sin(Math.PI * (hour - 6) / 12); if (el <= 0) return 0;
      const f = S.st.panels.reduce((a, p) => a + S.panelEff(p), 0);
      return f * RATE.panelKW * (S.st.perk?.solar ? 1.1 : 1) * Math.pow(el, 0.85) * (1 - 0.94 * Math.min(1, dust * 1.05)) * S.diff.solar;
    },
    loadKW() { const o = S.st.on, L = RATE.load; let k = L.base; if (S.st.blackout) return 0; if (o.heat) k += L.heat; if (S.oxyRunning()) k += L.oxygenator; if (o.greenhouse) k += L.greenhouse * (S.st.perk?.lamps ? 2 : 1); if (S.st.oven.left > 0 && o.oven) k += L.oven; return k; },
    oxyRunning() { const st = S.st; return !!(st.oxygenatorOk && st.on.oxygenator && !st.blackout && st.o2 < st.o2Cap - 0.01); },
    /** expected harvest for a whole sol at the current field state, kWh */
    solarPerSol(dust = G.env?.dust ?? 0) { let e = 0; for (let h = 6; h < 18; h += 0.5) e += S.solarKW(h + 0.25, dust) * 0.5; return e; },
    /** one clean panel's harvest over a sol, kWh */
    panelPeak() { let e = 0; for (let h = 6; h < 18; h += 0.5) e += Math.pow(Math.sin(Math.PI * (h + 0.25 - 6) / 12), 0.85) * 0.5; return e * RATE.panelKW * S.diff.solar * (S.st.perk?.solar ? 1.1 : 1); },
    loadPerSol() { return S.loadKW() * 24; },
    solsOf(kind) { const st = S.st; return { water: st.water / 2.4, food: S.food, o2: st.o2 / 0.84 }[kind]; },
    minutesOfAir() { return S.s.o2 / Math.max(1, S.o2Rate) * 50 / 60; },

    toggle(id) { const o = S.st.on; if (id === 'oxygenator' && !S.st.oxygenatorOk) return false; o[id] = !o[id]; emit('load', { id, on: o[id] }); S.applyWorld(); return o[id]; },

    // ---------------------------------------------------------------- one simulation step
    station(h) {
      const st = S.st, d = G.env?.dust ?? 0;
      st.solarNow = S.solarKW();
      const inKW = st.solarNow, outKW = S.loadKW();
      st.battery = clamp(st.battery + (inKW - outKW) * h, 0, st.batteryCap);
      if (st.battery <= 0.02 && outKW > inKW && !st.blackout) { st.blackout = true; emit('blackout', true); S.warn('blackout', 'Station power is out. Nothing runs until the battery sees some sun.', 3); }
      if (st.blackout && st.battery > 1.5) { st.blackout = false; emit('blackout', false); emit('toast', { text: 'Station power is back.' }); }
      const live = !st.blackout;
      if (S.oxyRunning()) { const m = RATE.o2make * (st.perk?.stack ? 1.333 : 1) * h; st.o2 = Math.min(st.o2Cap, st.o2 + m); S.stats.o2 += m; }
      const open = st.breaches.reduce((a, b) => a + b, 0);
      st.o2 = Math.max(0, st.o2 - open * 0.03 * h * S.diff.drain);
      st.pressure = open ? Math.max(0.7, st.pressure - open * 5 * h) : live ? Math.min(40, st.pressure + 14 * h) : Math.max(8, st.pressure - 0.8 * h);
      for (const p of st.panels) p.dust = clamp(p.dust + (0.035 + 0.42 * Math.max(0, d - 0.3)) * h / 24);
      // oven
      if (st.oven.left > 0 && st.on.oven && live) {
        st.oven.left -= h;
        if (st.oven.left <= 0) { const l = st.oven.bags * RATE.litresPerBag; st.oven.left = 0; st.oven.bags = 0; st.water = Math.min(st.waterCap, st.water + l); S.stats.water += l; st.on.oven = false; emit('oven', { litres: l }); S.applyWorld(); }
      }
      // greenhouse: slow, honest growth. Transplants start part grown.
      let planted = 0;
      for (const p of st.planters) if (p.g > 0) {
        planted++;
        const ok = live && st.on.greenhouse && st.water > 0.2 && st.pressure > 12;
        if (ok) { p.g = Math.min(1, p.g + 0.115 * (st.perk?.lamps ? 2 : 1) * h / 24); p.health = Math.min(1, p.health + 0.5 * h / 24); }
        else { p.health = Math.max(0.15, p.health - 0.35 * h / 24); if (p.health < 0.7) { p.g = Math.max(0.08, p.g - 0.14 * h / 24); if (!asleepNow() && p.health < 0.66) emit('wilt'); } }
      }
      st.water = Math.max(0, st.water - planted * RATE.waterPlant * h / 24);
    },
    body(h, act) {
      const s = S.s, k = S.diff.drain, st = S.st, R = RATE;
      const asleep = act === 'sleep';
      const seated = S.seated, inside = S.indoors;
      let rate = asleep ? 5 : act === 'sprint' ? R.o2.sprint : act === 'lope' ? R.o2.lope : act === 'walk' ? R.o2.walk : R.o2.rest;
      const load = G.inventory ? G.inventory.mass() / 260 : 0;
      rate = (rate * (1 + (act === 'rest' || asleep ? 0 : load)) + (100 - s.integrity) / 100 * R.leak * (s.integrity < 97 ? 1 : 0)) * k;
      S.o2Rate += (rate - S.o2Rate) * Math.min(1, h * 40);
      const stationAir = inside && st.o2 > 0.01;
      if (stationAir) {
        const need = 100 - s.o2, got = Math.min(need, 700 * h, st.o2 / R.tank * 100);
        s.o2 += got; st.o2 = Math.max(0, st.o2 - got / 100 * R.tank - R.breathe * h * (S.difficulty === 'brutal' ? 1.2 : 1));
      } else if (seated && S.roverAir > 0) {
        const got = Math.min(100 - s.o2, 60 * h); s.o2 += got; S.roverAir = Math.max(0, S.roverAir - got - rate * h * 0.7);
      } else s.o2 = Math.max(S.tutorialFloor, s.o2 - rate * h);
      if (s.o2 < S.stats.lowestO2 && !S.tutorialFloor) S.stats.lowestO2 = s.o2;

      // suit power and warmth
      const cold = clamp((-22 - S.temp) / 58);
      S.powerRate = (R.powerDay + R.powerCold * cold + (s.lamp ? R.lamp : 0)) * k;
      if (inside && !st.blackout) { const got = Math.min(100 - s.power, 260 * h); s.power += got; st.battery = Math.max(0, st.battery - got * 0.008); }
      else if (seated && (G.rover?.battery ?? 100) > 1) s.power = Math.min(100, s.power + 90 * h);
      else s.power = Math.max(0, s.power - S.powerRate * h);
      const cabinWarm = inside && !st.blackout && st.on.heat;
      if (cabinWarm) s.warmth = Math.min(100, s.warmth + 70 * h);
      else if (s.power > 0) { const top = S.temp < -70 && !inside && !seated ? 72 : 100; s.warmth += clamp(top - s.warmth, -5 * h, 14 * h); }
      else s.warmth = Math.max(0, s.warmth - (9 + 32 * cold) * (inside ? 0.35 : 1) * k * h);

      // food, water, fatigue
      const work = act === 'sprint' ? 1.6 : act === 'lope' ? 1.25 : asleep ? 0.55 : 1;
      s.energy = Math.max(0, s.energy - R.energy * work * k * h);
      s.water = Math.max(0, s.water - R.water * work * k * h);
      if (inside && st.water > 0 && s.water < 99) { const got = Math.min(100 - s.water, 300 * h, st.water / R.waterPer100 * 100); s.water += got; st.water = Math.max(0, st.water - got / 100 * R.waterPer100); }
      if (asleep) s.rest = Math.min(100, s.rest + (cabinWarm && st.pressure > 10 ? 13 : 8) * h);
      else s.rest = Math.max(0, s.rest - R.rest * k * h * (s.rest < 25 ? 0.6 : 1));
      if ((G.env?.dust ?? 0) > 0.6 && !inside && !seated) s.integrity = Math.max(20, s.integrity - 5 * k * h);

      // condition: the only thing that kills
      let dmg = 0, cause = null;
      const hit = (r, c) => { if (r > 0) { dmg += r; cause ??= c; } };
      if (s.o2 <= 0) hit(210, 'air');
      if (s.warmth <= 0) hit(90, 'cold');
      if (s.water <= 0) hit(7, 'water');
      if (s.energy <= 0) hit(4, 'food');
      if (dmg) s.condition = Math.max(0, s.condition - dmg * h * (S.difficulty === 'story' ? 0.6 : 1));
      else s.condition = Math.min(100, s.condition + (inside || asleep ? 22 : 7) * h);
      if (s.condition <= 0 && !S.dead && !S.god) S.die(cause ?? 'fall');
      S.speedMul = clamp(1 - (s.rest < 20 ? 0.12 : 0) - (s.energy < 10 ? 0.12 : 0) - (s.warmth < 25 ? 0.15 : 0) - Math.max(0, load - 0.2) * 0.6, 0.6, 1);
    },
    /** advance the clock while asleep or skipping. The normal clock is advanced by main.js. */
    clock(h) { G.time.hour += h; while (G.time.hour >= 24) { G.time.hour -= 24; G.time.sol++; emit('sol', G.time.sol); } },

    // ---------------------------------------------------------------- sleep
    canSleep() {
      if (!S.indoors) return 'Not out here.';
      if (S.st.pressure < 6) return 'The cabin is nearly vacuum. Patch the breaches first.';
      if (S.st.o2 < 0.35) return 'Not enough station air to sleep through.';
      const block = G.missions?.sleepBlock?.(); if (block) return block;
      return null;
    },
    hoursUntil(h) { let d = h - G.time.hour; if (d <= 0.05) d += 24; return d; },
    /** simulate `hours` indoors. Returns a summary the UI prints on the chapter card. */
    sleep(hours, { nap = false } = {}) {
      const long = hours > 26, chores = { water: 0, meals: 0 }; let day = 0; // several sols in one go: she keeps the place running
      const a = { battery: S.st.battery, o2: S.st.o2, water: S.st.water, food: S.food, sol: G.time.sol };
      S.sleeping = true; S.seated = false; S.indoors = true;
      let done = 0, woke = null, ate = 0;
      const eat = () => { if (S.s.energy < 62 && S.food > 0) { S.food--; ate++; S.stats.meals++; S.s.energy = Math.min(100, S.s.energy + 55); } };
      eat();
      while (done < hours - 1e-6) {
        const h = Math.min(0.25, hours - done);
        S.temp = temperature(G.time.hour, G.env?.dust ?? 0);
        S.stormStep(h); S.station(h); S.body(h, nap ? 'rest' : (done % 24 < 9 ? 'sleep' : 'rest'));
        S.clock(h); done += h;
        if (long && (day += h) >= 24) { day = 0;
          for (const p of S.st.panels) if (p.up) p.dust = Math.min(p.dust, 0.06);
          for (const p of S.st.planters) if (p.g >= 0.9) { p.g = 0.25; S.food++; chores.meals++; }
          if (S.st.water < 9) { S.st.water += 6; chores.water += 6; S.stats.water += 6; S.stats.clay += 60; }
          if (S.st.oxygenatorOk && !S.oxyRunning() && S.st.o2 < 3) S.st.on.oxygenator = true;
        }
        if (S.s.energy < 40) eat();
        if (long) { S.s.energy = Math.max(12, S.s.energy); S.s.water = Math.max(20, S.s.water); }
        if (S.dead) break;
        if (S.st.o2 <= 0.12 && a.o2 > 0.12) { woke = 'The low air alarm woke you.'; break; }
        if (!long && hours > 14 && S.s.water < 12 && S.st.water <= 0.01) { woke = 'You woke up thirsty, and the tank is dry.'; break; }
      }
      if (!nap) eat();
      S.sleeping = false;
      const r = { hours: done, woke, ate, chores: long ? chores : null, from: a.sol, to: G.time.sol, d: { battery: S.st.battery - a.battery, o2: S.st.o2 - a.o2, water: S.st.water - a.water } };
      emit('slept', r); S.applyWorld();
      if (!S.dead && !nap) S.checkpoint('sleep');
      return r;
    },

    /** hour of the sol the battery runs flat at the present settings, or null within the next 26 hours */
    forecast() {
      const L = S.loadKW(); let b = S.st.battery, min = b, minAt = G.time.hour;
      for (let h = 0; h < 26; h += 0.25) { const t = (G.time.hour + h) % 24; b = Math.min(S.st.batteryCap, b + (S.solarKW(t) - L) * 0.25); if (b < min) { min = b; minAt = t; } if (b <= 0) return { flat: t, inHours: h, min: 0 }; }
      return { flat: null, min, minAt };
    },

    // ---------------------------------------------------------------- items and actions
    canUse(id) {
      const s = S.s;
      if (id === 'patch' && s.integrity > 97) return 'The suit is already sealed.';
      if (id === 'bottle' && s.o2 > 85) return 'The tank is nearly full. Save it.';
      if (id === 'ration' && s.energy > 85) return 'Not hungry yet.';
      if (id === 'heater' && s.warmth > 88) return 'Warm enough.';
      return null;
    },
    applyItem(id) {
      const s = S.s;
      if (id === 'patch') { s.integrity = Math.min(100, s.integrity + 60); G.audio?.play?.('patch'); }
      if (id === 'bottle') { s.o2 = Math.min(100, s.o2 + 45); G.audio?.play?.('valve'); }
      if (id === 'ration') { s.energy = Math.min(100, s.energy + 55); S.stats.meals++; G.audio?.play?.('eat'); }
      if (id === 'heater') { s.warmth = Math.min(100, s.warmth + 55); G.audio?.play?.('suit_creak'); }
    },
    hurt(amount, cause, { tear = 0 } = {}) {
      if (S.dead || S.god) return;
      S.s.condition -= amount * (S.difficulty === 'story' ? 0.5 : 1); S.s.integrity = Math.max(5, S.s.integrity - tear);
      emit('hurt', { amount, cause });
      if (tear > 8) S.warn('tear', 'Suit torn. You are losing air: use a patch kit.', 2, true);
      if (S.s.condition <= 0) S.die(cause);
    },
    die(cause) {
      if (S.dead || S.god) return;
      S.dead = cause; S.s.condition = 0;
      try { G.player && (G.player.enabled = false); G.player?.play?.('death'); } catch (e) { console.warn(e); }
      emit('death', { cause });
    },

    // ---------------------------------------------------------------- warnings
    warn(id, text, level = 1, force = false) { if (flags[id] && !force) return; flags[id] = 1; emit('warn', { id, text, level }); },
    warnings() {
      const s = S.s, st = S.st, out = !S.indoors && !S.seated;
      const w = (id, on, off, text, lvl) => { if (on) S.warn(id, text, lvl); else if (off) flags[id] = 0; };
      if (!S.tutorialFloor) {
        const min = Math.max(1, Math.round(S.returnMark / Math.max(1, S.o2Rate) * 50 / 60));
        w('turnback', out && S.homeDist > 60 && s.o2 < S.returnMark + 7, !out || s.o2 > S.returnMark + 16, `Turn back now. The nearest air is ${min} minute${min > 1 ? 's' : ''} away at a walk.`, 2);
        w('o2a', s.o2 < 25, s.o2 > 35, 'Suit air at a quarter.', 2);
        w('o2b', s.o2 < 10, s.o2 > 20, 'Suit air critical.', 3);
      }
      w('rair', S.seated && S.roverAir < 60, S.roverAir > 90, 'The Mule is down to a quarter of its air. It refills at the station.', 2);
      w('powa', s.power < 25, s.power > 40, 'Suit battery at a quarter. The heaters run on that.', 1);
      w('powb', s.power <= 0.5, s.power > 10, 'Suit battery empty. You are cooling down.', 3);
      w('warm', s.warmth < 40, s.warmth > 55, 'You are getting cold.', 2);
      w('warmb', s.warmth < 15, s.warmth > 30, 'Dangerously cold. Get inside.', 3);
      w('seal', s.integrity < 60 && !S.tutorialFloor, s.integrity > 75, 'Suit seal is leaking. A patch kit will hold it.', 2);
      w('hungry', s.energy < 25, s.energy > 40, S.food > 0 ? 'Hungry. There are meals inside.' : 'Hungry, and the shelf is bare.', 1);
      w('thirst', s.water < 25, s.water > 40, st.water > 0.5 ? 'Thirsty. The suit refills inside.' : 'Thirsty, and the tank is dry. Cook some clay.', 2);
      w('tired', s.rest < 18, s.rest > 40, 'You are worn out. Sleep will help more than swearing.', 1);
      if (G.missions?.state?.stationOnline) {
        w('stbat', st.battery < st.batteryCap * 0.18 && S.solarKW() < S.loadKW(), st.battery > st.batteryCap * 0.35, 'Station battery is low. Switch something off, or go and clean the panels.', 2);
        w('sto2', st.o2 < 0.7, st.o2 > 1.2, 'Station air reserve is under one sol.', 2);
        w('stwater', st.water < 4, st.water > 7, 'Water tank is nearly dry. The oven wants clay.', 1);
        w('stfood', S.food < 2, S.food > 2, 'Two meals left on the shelf.', 1);
      }
    },
    /** percent of the tank needed to reach the nearest air: the notch on the air gauge */
    computeReturn() {
      const p = G.player?.pos; if (!p) return;
      const home = Math.hypot(p.x, p.z - 8); let d = home;
      const r = G.rover?.pos; if (r && S.roverAir > 25 && (G.rover.battery ?? 100) > 3) d = Math.min(d, Math.hypot(p.x - r.x, p.z - r.z));
      S.homeDist = home; S.airDist = d;
      const cruise = RATE.o2.lope * S.diff.drain * (1 + (G.inventory ? G.inventory.mass() / 260 : 0)) + (100 - S.s.integrity) / 100 * RATE.leak * (S.s.integrity < 97 ? 1 : 0) * S.diff.drain;
      S.returnMark = clamp((d * 1.25 / 2.9) / 50 * cruise, 0, 100);
    },

    // ---------------------------------------------------------------- weather
    setStorm(target, hours = 2) { S.storm.target = target; S.storm.rate = Math.abs(target - (G.env?.dust ?? 0)) / Math.max(0.05, hours); },
    stormStep(h) {
      if (!G.env || G.shot || G.params?.has?.('dust')) return;
      const t = S.storm.target, d = G.env.dust; if (d === t) return;
      G.env.dust = d < t ? Math.min(t, d + S.storm.rate * h) : Math.max(t, d - S.storm.rate * h);
    },

    // ---------------------------------------------------------------- world sync
    applyWorld() {
      const W = G.world?.setState ? (a, b) => { try { G.world.setState(a, b); } catch (e) { console.warn('setState', a, e); } } : () => {};
      const st = S.st;
      st.panels.forEach((p, i) => W(`panel_${i}`, !p.up ? 'scattered' : p.dust > 0.35 ? 'dusty' : 'ok'));
      st.breaches.forEach((b, i) => W(`breach_${i}`, b ? 'open' : 'patched'));
      st.planters.forEach((p, i) => W(`planter_${i}`, p.g));
      W('lights', st.blackout ? 0 : st.on.heat ? 1 : 0.55);
      W('oven', st.oven.left > 0 && st.on.oven && !st.blackout ? 'on' : 'off');
      W('oxygenator', S.oxyRunning() ? 'on' : 'off');
    },

    // ---------------------------------------------------------------- saves
    snapshot() {
      const p = G.player?.pos, r = G.rover?.pos;
      return JSON.parse(JSON.stringify({
        v: VERSION, at: Date.now(), sol: G.time.sol, hour: G.time.hour, dust: G.env?.dust ?? 0, storm: S.storm, difficulty: S.difficulty,
        s: S.s, st: S.st, roverAir: S.roverAir, stats: S.stats, inv: G.inventory?.save?.(), mis: G.missions?.save?.(),
        player: p ? { x: p.x, y: p.y, z: p.z, yaw: G.player.yaw || 0 } : null,
        rover: r ? G.rover.serialize?.() ?? { x: r.x, z: r.z, yaw: G.rover.yaw ?? 0, battery: G.rover.battery } : null,
      }));
    },
    restore(d) {
      G.time.sol = d.sol; G.time.hour = d.hour; if (G.env && !G.params?.has?.('dust')) G.env.dust = d.dust; S.storm = { ...d.storm };
      S.s = { ...newSuit(), ...d.s }; S.st = { ...newStation(), ...d.st }; S.roverAir = d.roverAir; S.stats = { ...S.stats, ...d.stats }; S.difficulty = d.difficulty;
      S.dead = null; S.sleeping = false; S.seated = false; S.tutorialFloor = 0; wasIn = null; for (const k in flags) delete flags[k];
      G.inventory?.load?.(d.inv);
      try { G.player?.stop?.(); G.player?.seat?.(null); } catch (e) { console.warn(e); }
      if (d.rover && G.rover) { try { if (G.rover.driving) { G.rover.driving = false; G.audio?.loop?.('rover', false); } G.rover.restore?.(d.rover); } catch (e) { console.warn(e); } }
      if (d.player && G.player) { try { G.player.teleport(d.player.x, d.player.y, d.player.z, d.player.yaw); G.player.enabled = true; } catch (e) { console.warn(e); } }
      G.missions?.load?.(d.mis); S.applyWorld(); emit('restored', d);
    },
    reset(difficulty = S.difficulty) {
      S.s = newSuit(); S.st = newStation(); S.roverAir = 240; S.dead = null; S.difficulty = difficulty; S.storm = { target: 0, rate: 0.5 }; S.tutorialFloor = 0; wasIn = null;
      for (const k in S.stats) S.stats[k] = 0; S.stats.lowestO2 = 100; S.stats.started = Date.now(); for (const k in flags) delete flags[k];
      if (G.env && !G.shot && !G.params?.has?.('dust')) G.env.dust = 0;
      G.inventory?.reset?.(); S.applyWorld();
    },
    disk() { try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); return d && d.v === VERSION ? d : null; } catch { return S._mem ?? null; } },
    write(d) { S._mem = d; try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* private window: the copy in memory still works */ } },
    save() { if (S.dead || G.shot || !G.missions?.state?.running) return; const d = S.disk() ?? { v: VERSION, points: [] }; d.current = S.snapshot(); S.write(d); },
    /** full snapshots, newest last. Brutal keeps one, the rest keep every morning. */
    checkpoint(kind = 'sleep') {
      if (G.shot) return; const d = S.disk() ?? { v: VERSION, points: [] }; const snap = S.snapshot(); snap.kind = kind; snap.title = G.missions?.current?.()?.title ?? '';
      d.points = (d.points ?? []).filter(p => !(p.sol === snap.sol && Math.abs(p.hour - snap.hour) < 0.5)); d.points.push(snap);
      d.points = d.points.slice(S.difficulty === 'brutal' ? -1 : -16); d.current = snap; S.write(d);
    },
    points() { return S.disk()?.points ?? []; },
    rewind(i = -1) { const p = S.points(), d = p.at(i); if (!d) return false; const n = (S.stats.rewinds || 0) + 1; S.restore(d); S.stats.rewinds = n; const k = S.disk(); k.points = p.slice(0, p.indexOf(d) + 1); k.current = S.snapshot(); S.write(k); return true; },
    hasSave() { return !!S.disk()?.current; },
    continueGame() { const d = S.disk()?.current; if (!d) return false; S.restore(d); return true; },
    clearSave() { S._mem = null; try { localStorage.removeItem(KEY); } catch { /* nothing stored */ } },

    // ---------------------------------------------------------------- frame
    activity() {
      const P = G.player; if (!P) return 'rest';
      const v = P.speed ?? 0; return v > 4.4 || P.state === 'sprint' ? 'sprint' : v > 2.2 ? 'lope' : v > 0.3 ? 'walk' : 'rest';
    },
    update(dt) {
      if (!dt || !G.missions?.state?.running || S.dead || S.sleeping) return;
      const h = dt * G.time.hoursPerSecond * (G.time.scale ?? 1), p = G.player?.pos;
      S.seated = !!(G.rover && (G.rover.driving || G.rover.occupied || G.player?.seated));
      S.indoors = !!(p && !S.seated && (G.world?.roomAt ? G.world.roomAt(p) : indoorsAt(p.x, p.z)));
      if (S.indoors !== wasIn) { if (wasIn !== null || S.indoors) { emit('indoors', S.indoors); if (S.indoors) G.inventory?.stow?.(); } wasIn = S.indoors; }
      S.temp = temperature(G.time.hour, G.env?.dust ?? 0); S.stats.coldest = Math.min(S.stats.coldest, S.indoors ? 0 : S.temp);
      const v = S.seated ? 0 : G.player?.speed ?? 0; S.stats.walked += v * dt; if (S.seated) S.stats.driven += Math.abs(G.rover.speed ?? 0) * dt;
      const r = G.rover?.pos; if (r && Math.hypot(r.x, r.z) < 45) { S.roverAir = Math.min(240, S.roverAir + 240 * h); }
      S.stormStep(h); S.station(h); S.body(h * S.ease, S.activity()); S.computeReturn(); S.warnings();
      if ((autosave += dt) > 45) { autosave = 0; if (S.s.condition > 60 && S.s.o2 > Math.max(20, S.returnMark + 5)) S.save(); }
    },
  };
  // physical knocks reported by the controller
  G.events.on('land', d => { const v = d?.speed ?? 0; if (v > 7) S.hurt((v - 7) * 9, 'fall', { tear: (v - 6) * 7 }); });
  G.events.on('restored', () => S.computeReturn());
  // the artifact host can hand state across a republish
  try { const hot = globalThis.window?.claude?.hot; hot?.snapshot?.(() => (G.missions?.state?.running && !S.dead ? { solitary: S.snapshot() } : {})); S.hot = hot?.data?.solitary ?? null; hot?.ready?.(d => { S.hot = d?.solitary ?? null; }); } catch { /* optional host */ }
  return S;
}
