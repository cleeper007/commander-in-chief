// The astronaut: model, animation state machine, procedural layers, suit effects. API documented in docs/NOTES-player.md
import * as THREE from 'three';
import { Rig, Clip, Inertializer, mixPose, copyPose, qmulTo, qrotTo, san } from './animator.js';
import { upgradeSuit } from './suit.js';

const V3 = THREE.Vector3, TAU = Math.PI * 2, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const wrapPi = a => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };

// how each action behaves by default. layer: full = whole body & movement locked, upper = can be layered over locomotion
const ACTIONS = {
  idle_look: { layer: 'full', soft: 1 }, wave: { layer: 'upper' }, look_up: { layer: 'upper' }, wrist_check: { layer: 'upper', hold: 1 }, interact: { layer: 'upper' },
  pickup: { layer: 'full' }, pickup_ground: { layer: 'full' }, kneel_work: { layer: 'full' }, plant: { layer: 'full' }, water: { layer: 'full' },
  drill: { layer: 'full' }, hammer: { layer: 'full' }, weld: { layer: 'full' }, push: { layer: 'full' }, stumble: { layer: 'full' }, climb_ledge: { layer: 'full' },
  wake_up: { layer: 'full', fadeIn: 0.001 }, death: { layer: 'full', hold: 1 }, sit_enter: { layer: 'full', hold: 1 }, sit_exit: { layer: 'full' }, sit_idle: { layer: 'full' }, drive: { layer: 'full' },
  land_hard: { layer: 'full' },
};

export async function createPlayer(G) {
  const anims = await G.assets.gltf('models/anims.glb');
  let model = null, isFallback = false;
  try { model = (await G.assets.gltf('models/astronaut.glb')).scene; if (!findRoot(model)) throw new Error('no DEF rig in astronaut.glb'); } catch (e) { console.warn('[player] using stand-in suit:', e.message); }
  if (!model) { model = fallbackSuit(anims.scene); isFallback = true; }

  const object = new THREE.Group(); object.name = 'player'; object.add(model); G.scene.add(object);
  const rig = new Rig(findRoot(model)), clips = {};
  for (const a of anims.animations) clips[a.name] = new Clip(rig, a);
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  let suit = null; if (!isFallback) try { suit = upgradeSuit(model, { quality: G.quality, aniso: G.quality === 'low' ? 2 : 8 }); } catch (e) { console.warn('[player] suit materials:', e.message); }
  // suit.js makes LOD1 the only shadow caster; here we just swap the visible level with distance (hysteresis so it never flickers)
  let farLod = false; const setLod = far => { if (suit && far !== farLod) { farLod = far; suit.lod(far); } };

  // ---------- masks
  const isUnder = (k, r) => { for (; k >= 0; k = rig.parent[k]) if (k === r) return true; return false; };
  const B = {}; for (const n of ['hips', 'spine.001', 'spine.002', 'spine.003', 'neck', 'head', 'shoulder.L', 'shoulder.R', 'upper_arm.L', 'upper_arm.R', 'forearm.L', 'forearm.R', 'hand.L', 'hand.R', 'thigh.L', 'thigh.R', 'shin.L', 'shin.R', 'foot.L', 'foot.R', 'toe.L', 'toe.R']) B[n] = rig.i(n);
  const mk = fn => { const m = new Float32Array(rig.n); for (let k = 0; k < rig.n; k++) m[k] = fn(k); return m; };
  const maskUpper = mk(k => k === B['spine.001'] ? .35 : k === B['spine.002'] ? .7 : isUnder(k, B['spine.003']) ? 1 : 0); maskUpper.hips = 0;
  const maskArms = mk(k => isUnder(k, B['shoulder.L']) || isUnder(k, B['shoulder.R']) ? 1 : k === B['spine.003'] ? .5 : 0); maskArms.hips = 0;

  // ---------- pose buffers
  const pose = rig.pose(), tmp = rig.pose(), loco = rig.pose(), act = rig.pose();
  const inertBase = new Inertializer(rig.n), inertAct = new Inertializer(rig.n);

  const P = {
    object, model, rig, clips, isFallback,
    pos: new V3(), vel: new V3(), yaw: 0, speed: 0, state: 'idle', grounded: true, enabled: true, indoors: false, crouch: false,
    accel: new V3(), turnRate: 0, exertion: 0, move: { fwd: 0, side: 0, speed: 0 }, look: { yaw: 0, pitch: 0, w: 0 }, storm: 0, carrying: false,
    phase: 0, lamps: false, seated: null, dead: false, action: null, busy: false, slopeDir: 0, vertical: 0,
  };

  // ---------- ground query shared with controller: terrain + station floors/ramps
  const _n = new V3();
  P.groundAt = (x, z, yRef = P.pos.y, stepUp = 0.45, out = null) => {
    let y = G.terrain?.height ? G.terrain.height(x, z) : 0, floor = null;
    for (const f of G.floors) {
      const r = f.ramp; let fy;
      if (r) { if (x < Math.min(r.x0, r.x1) || x > Math.max(r.x0, r.x1) || z < Math.min(r.z0, r.z1) || z > Math.max(r.z0, r.z1)) continue; fy = r.axis === 'x' ? lerp(r.y0, r.y1, (x - r.x0) / (r.x1 - r.x0)) : lerp(r.y0, r.y1, (z - r.z0) / (r.z1 - r.z0)); }
      else { if (x < f.min[0] || x > f.max[0] || z < f.min[1] || z > f.max[1]) continue; fy = f.y; }
      if (fy <= yRef + stepUp && fy > y - 0.02) { y = fy; floor = f; }
    }
    if (out) { out.floor = floor; out.y = y; if (floor) { const r = floor.ramp; if (r) { const s = r.axis === 'x' ? (r.y1 - r.y0) / (r.x1 - r.x0) : (r.y1 - r.y0) / (r.z1 - r.z0); out.n.set(r.axis === 'x' ? -s : 0, 1, r.axis === 'x' ? 0 : -s).normalize(); } else out.n.set(0, 1, 0); } else if (G.terrain?.normal) out.n.copy(G.terrain.normal(x, z, _n) || _n); else out.n.set(0, 1, 0); }
    return y;
  };
  P.surfaceAt = (x, z) => { const o = _gs; P.groundAt(x, z, P.pos.y, .45, o); return o.floor ? 'metal' : (G.terrain?.surface?.(x, z) ?? 'sand'); };
  const _gs = { y: 0, n: new V3(), floor: null };

  // ---------- sockets
  const sockets = {}; const findNode = re => { let r = null; model.traverse(o => { if (!r && re.test(o.name) && !o.isMesh) r = o; }); return r; };
  function socket(name, boneName, pos, basis) { // pos in rest model space, basis = [x,y,z] axes in rest model space
    const k = B[boneName], s = new THREE.Group(); s.name = 'socket_' + name;
    const qw = new THREE.Quaternion().fromArray(rig.W0, k * 4), qi = qw.clone().invert(), bp = new V3().fromArray(rig.P0, k * 3);
    s.position.copy(pos).sub(bp).applyQuaternion(qi);
    s.quaternion.copy(qi); if (basis) s.quaternion.multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(...basis)));
    rig.bones[k].add(s); sockets[name] = s; return s;
  }
  const handP = s => new V3().fromArray(rig.P0, B['hand.' + s] * 3);
  // hand sockets: +Y = along a gripped handle toward the thumb, +Z = away from the forearm, X = Y x Z
  { const y = new V3(0, 0, 1), z = new V3(-1, 0, 0); socket('handR', 'hand.R', handP('R').add(new V3(-0.085, -0.035, 0.0)), [new V3().crossVectors(y, z), y, z]); }
  { const y = new V3(0, 0, 1), z = new V3(1, 0, 0); socket('handL', 'hand.L', handP('L').add(new V3(0.085, -0.035, 0.0)), [new V3().crossVectors(y, z), y, z]); }
  const packZ = measureBack(model, rig, isFallback);
  socket('back', 'spine.003', new V3(0, 1.32, packZ - 0.02)); // upright: +Y up, +Z forward; object origin touches the rear of the backpack
  socket('chest', 'spine.003', new V3(0, 1.12, 0.42));        // two-handed carry
  socket('head', 'head', new V3(0, 1.68, 0.02));
  P.sockets = sockets;
  const attached = new Map();
  P.attach = (o, slot = 'handR', { pos, rot, scale, quat } = {}) => {
    P.detach(o); const s = sockets[slot]; if (!s) { console.warn('[player] unknown slot', slot); return () => {}; }
    attached.set(o, { parent: o.parent, slot }); s.add(o);
    o.position.set(...(pos ? (pos.toArray?.() ?? pos) : [0, 0, 0])); if (quat) o.quaternion.copy(quat); else o.rotation.set(...(rot ? (rot.toArray?.().slice(0, 3) ?? rot) : [0, 0, 0])); if (scale) o.scale.setScalar(scale);
    if (slot === 'chest') P.setCarry(true); if (slot === 'back') P.load = 1;
    return () => P.detach(o);
  };
  /** detach keeps the world transform; pass a parent to re-home it (default: the scene) */
  P.detach = (o, parent = G.scene) => { const a = attached.get(o); if (!a) return; attached.delete(o); (parent || G.scene).attach(o); if (a.slot === 'chest') P.setCarry(false); if (a.slot === 'back') P.load = 0; };
  P.setCarry = v => { P.carrying = !!v; };
  P.load = 0;
  P.bone = name => { const k = rig.i(name); return k >= 0 ? rig.bones[k] : (sockets[name] ?? null); };
  P.teleport = (x, y, z, yaw = P.yaw) => {
    P.pos.set(x, y ?? P.groundAt(x, z, 1e4), z); P.vel.set(0, 0, 0); P.yaw = yaw; P.grounded = true; for (const f of feet) { f.locked = false; f.ox = f.oz = f.step = 0; f.d = null; } pelvis = 0;
    object.position.copy(P.pos); object.rotation.y = yaw; object.updateMatrixWorld(true); G.events.emit('teleport', P.pos);
  };
  P.setIndoors = v => { v = !!v; if (v === P.indoors) return; P.indoors = v; G.events.emit('indoors', v); };

  // ---------- actions
  let actClip = null, actT = 0, actW = 0, actOpt = null, actEv = 0, actEnding = false, reach = null, reachW = 0;
  P.play = (name, o = {}) => {
    const c = clips[name]; if (!c) { console.warn('[player] no clip', name); queueMicrotask(() => o.onDone?.(false)); return { stop() {} }; }
    const def = ACTIONS[name] || { layer: 'full' };
    if (actOpt) finish(false);
    if (actW > 0.02) inertAct.start(o.fadeIn ?? 0.3); else { copyPose(inertAct.last ?? (inertAct.last = rig.pose()), pose); }
    actClip = c; actT = o.start ?? 0; actEv = 0; actEnding = false;
    actOpt = { name, layer: o.layer ?? (def.layer === 'upper' && !o.full ? 'upper' : def.layer), loop: o.loop ?? c.loop, rate: o.speed ?? 1, hold: o.hold ?? !!def.hold, fadeIn: o.fadeIn ?? def.fadeIn ?? 0.22, fadeOut: o.fadeOut ?? 0.32, soft: def.soft, until: o.duration ?? Infinity, age: 0, onEvent: o.onEvent, onDone: o.onDone, lock: o.lock ?? (def.layer === 'full' && !def.soft) };
    if (o.duration && !actOpt.loop && o.fit) actOpt.rate = c.dur / o.duration;
    if (o.target) P.reach(o.target, o.hand); P.action = name; P.busy = actOpt.lock;
    const token = actOpt; return { name, stop: () => { if (actOpt === token) P.stop(); }, get done() { return actOpt !== token; } };
  };
  function finish(ok) { const o = actOpt; actOpt = null; P.action = null; P.busy = false; P.reach(null); o?.onDone?.(ok); }
  P.stop = (fade) => { if (actOpt) { if (fade) lastFade = fade; else lastFade = actOpt.fadeOut; finish(false); } };
  P.reach = (target, hand = 'R') => { reach = target ? { p: target.isVector3 ? target : new V3(...target), hand } : reach && { ...reach, off: true }; };
  let lastFade = 0.3;

  // ---------- seat
  P.seat = (anchor, { enter = false, clip = 'drive' } = {}) => {
    if (anchor) {
      P.seated = anchor; P.vel.set(0, 0, 0); P.state = 'seated'; anchor.add(object); findYoke(anchor); object.position.set(0, 0, 0); object.rotation.set(0, 0, 0); P.play(clip, { loop: true, fadeIn: 0.001, lock: true });
    } else if (P.seated) {
      G.scene.attach(object); const e = new THREE.Euler().setFromQuaternion(object.quaternion, 'YXZ'); P.seated = null; object.quaternion.identity(); P.stop(0.4);
      const w = object.position; P.teleport(w.x, null, w.z, e.y);
    }
  };
  P.drive = { steer: 0, throttle: 0 }; // rover.js may feed these for hands/lean

  // ---------- locomotion
  const gait = (n, v) => ({ c: clips[n], v });
  const FWD = [gait('walk', 0), gait('lope', 0), gait('sprint', 0)]; for (const g of FWD) g.v = Math.abs(g.c?.speed) || 1;
  P.gaits = { walk: clips.walk?.speed, lope: clips.lope?.speed, sprint: clips.sprint?.speed, back: Math.abs(clips.walk_back?.speed || 1), strafe: Math.abs(clips.strafe_l?.speed || 1), storm: clips.walk_storm?.speed || 1, carry: clips.carry_walk?.speed || 1 };
  const W = new Map(); // clip -> weight
  let idleT = 0, idleName = 'idle', idleClock = 0, dominant = null, lastPhase = 0, airT = 0, air = null, landT = 9, landClip = null, landK = 0, turnW = 0, turnDir = 1, crouchW = 0, loadW = 0;
  const moveW = { f: 0, b: 0, l: 0, r: 0, sp: 0, carry: 0, storm: 0 };

  function gaitWeights(dt) {
    W.clear(); const sp = Math.hypot(P.vel.x, P.vel.z), s = Math.sin(P.yaw), c = Math.cos(P.yaw), vf = P.vel.x * s + P.vel.z * c, vs = P.vel.x * c - P.vel.z * s; // +vs = character's left
    P.speed = sp; moveW.sp = damp(moveW.sp, sp, 14, dt); const k = Math.max(sp, 1e-3);
    const tf = sp > .05 ? Math.max(0, vf / k) : 0, tb = sp > .05 ? Math.max(0, -vf / k) : 0, tl = sp > .05 ? Math.max(0, vs / k) : 0, tr = sp > .05 ? Math.max(0, -vs / k) : 0, q = 9;
    // when quick, the body turns to face travel so strafing only matters near walking pace
    const slow = 1 - sstep(1.6, 2.6, sp); moveW.f = damp(moveW.f, Math.max(tf, (1 - slow)), q, dt); moveW.b = damp(moveW.b, tb * slow, q, dt); moveW.l = damp(moveW.l, tl * slow, q, dt); moveW.r = damp(moveW.r, tr * slow, q, dt);
    moveW.carry = damp(moveW.carry, P.carrying ? 1 : 0, 6, dt); moveW.storm = damp(moveW.storm, P.indoors ? 0 : P.storm, 3, dt);
    const sum = moveW.f + moveW.b + moveW.l + moveW.r || 1, S = moveW.sp; let L = 0, tot = 0; // L = blended stride length per cycle
    const add = (clip, w, v) => { if (!clip || w < .002) return; W.set(clip, (W.get(clip) || 0) + w); L += w * v * clip.dur; tot += w; };
    const f = moveW.f / sum;
    if (f > 0) { // idle -> walk -> lope -> sprint
      const [a, b, d] = FWD; let wi = 0, wa = 0, wb = 0, wd = 0;
      if (S <= a.v) { wa = S / a.v; wi = 1 - wa; } else if (S <= b.v) { wb = sstep(a.v, b.v, S) * .5 + .5 * (S - a.v) / (b.v - a.v); wa = 1 - wb; } else { wd = clamp((S - b.v) / (d.v - b.v), 0, 1); wb = 1 - wd; }
      const alt = Math.min(1, moveW.carry + moveW.storm); const keep = 1 - alt;
      add(a.c, f * wa * keep, a.v); add(b.c, f * wb * keep, b.v); add(d.c, f * wd * keep, d.v);
      if (alt > .002) { const m = (wa + wb + wd) * f; add(clips.carry_walk, m * moveW.carry / Math.max(1, moveW.carry + moveW.storm), P.gaits.carry); add(clips.walk_storm, m * moveW.storm * (1 - moveW.carry) / Math.max(1, moveW.carry + moveW.storm), P.gaits.storm); }
    }
    for (const [w, n, v] of [[moveW.b, 'walk_back', P.gaits.back], [moveW.l, 'strafe_l', P.gaits.strafe], [moveW.r, 'strafe_r', P.gaits.strafe]]) { const m = w / sum * Math.min(1, S / v); if (m > .002) add(clips[n], m, v); }
    return { L, idle: Math.max(0, 1 - tot), sp: S };
  }

  function sampleGround(dt) {
    const g = gaitWeights(dt); const f = g.L > .02 ? clamp(g.sp / g.L, 0.3, 1.7) : 0;
    lastPhase = P.phase; if (g.sp > .06) P.phase = (P.phase + f * dt) % 1; else if (g.idle > .97) { P.phase = 0; }
    // idles
    idleClock += dt; const calm = g.idle > .98 && !P.busy; idleT = calm ? idleT + dt : 0; let want = P.crouch ? 'crouch_idle' : P.carrying ? 'carry_idle' : P.exertion > .62 ? 'idle_tired' : idleName === 'idle_tired' && P.exertion > .35 ? 'idle_tired' : 'idle';
    if (want === 'idle' && idleT > 11 && clips.idle_look) { want = 'idle_look'; if (idleName !== 'idle_look') idleClock = 0; if (idleT > 11 + clips.idle_look.dur) { idleT = -6 - Math.random() * 10; want = 'idle'; } }
    if (want !== idleName && clips[want]) { idleName = want; if (g.idle > .05) inertBase.start(0.55); }
    clips[idleName].sample(idleClock, loco);
    // turn in place while standing
    const tr = P.turnRate; turnW = damp(turnW, g.idle > .9 && Math.abs(tr) > .5 && !P.crouch ? 1 : 0, 8, dt);
    if (turnW > .01) { if (Math.abs(tr) > .3) turnDir = Math.sign(tr); const tc = clips[turnDir > 0 ? 'turn_l' : 'turn_r']; if (tc) { const dps = tc.speed ? Math.abs(tc.speed) : 1.5; turnPh = (turnPh + dt / tc.dur * clamp(Math.abs(tr) / dps, .4, 2)) % 1; tc.sample(turnPh * tc.dur, tmp); mixPose(loco, tmp, turnW); } } else turnPh = 0;
    // moving clips, all phase locked: left heel strike at phase 0, right at 0.5
    let acc = g.idle, best = 0; dominant = null;
    for (const [c, w] of W) { acc += w; c.sample(P.phase * c.dur, tmp); mixPose(loco, tmp, w / acc); if (w > best) { best = w; dominant = c; } }
    P.gaitWeight = 1 - g.idle;
    if (dominant && g.sp > .25 && P.grounded) for (const e of dominant.events) { const p = e.p ?? e.t / dominant.dur, crossed = lastPhase <= P.phase ? (p > lastPhase && p <= P.phase) : (p > lastPhase || p <= P.phase); if (crossed && /^step/.test(e.name)) footstep(e.name.endsWith('L') ? 'L' : 'R', clamp(g.sp / 4.5, .15, 1.2)); }
  }
  let turnPh = 0;

  function footstep(foot, k) {
    const f = feet[foot === 'L' ? 0 : 1], x = f.wx, z = f.wz, s = P.surfaceAt(x, z), dx = Math.sin(P.yaw), dz = Math.cos(P.yaw), pos = new V3(x, P.groundAt(x, z), z);
    if (s !== 'metal') { G.terrain?.addTrack?.(x, z, dx, dz, foot === 'L' ? 'bootL' : 'bootR'); G.fx?.burst?.('step', pos, { strength: k, dir: new V3(dx, 0, dz), surface: s }); }
    G.events.emit('footstep', { foot, surface: s, strength: k, speed: P.speed, pos });
  }

  // ---------- jumping (physics lives in controller.js; it calls these)
  P.onJump = (running) => { air = clips[running ? 'jump_loop' : 'jump_loop']; airStart = clips.jump_start; airT = 0; inertBase.start(0.16); };
  P.onFall = () => { airStart = null; airT = 0; air = clips.jump_loop; inertBase.start(0.45); };
  P.onLand = (v) => { // v = impact speed m/s
    const hard = v > 5.2; landClip = hard ? clips.land_hard : clips.land; landT = 0; landK = hard ? 1 : clamp(.35 + v * .16, .35, 1); airT = 0; air = null; inertBase.start(0.14);
    const p = P.pos.clone(); if (P.surfaceAt(p.x, p.z) !== 'metal') { G.fx?.burst?.('land', p, { strength: clamp(v / 4, .3, 2) }); for (const f of feet) G.terrain?.addTrack?.(f.wx, f.wz, Math.sin(P.yaw), Math.cos(P.yaw), f.s === 'L' ? 'bootL' : 'bootR'); }
    G.events.emit('land', { speed: v, hard, pos: p }); if (hard && P.speed < 2.5) P.busyUntil = landClip.dur * .7; return hard;
  };
  let airStart = null; P.busyUntil = 0;

  // ---------- feet
  const mkFoot = s => ({ s, thigh: B['thigh.' + s], shin: B['shin.' + s], foot: B['foot.' + s], toe: B['toe.' + s], locked: false, lx: 0, lz: 0, ox: 0, oz: 0, wx: 0, wz: 0, step: 0, lift: 0, sx: 0, sz: 0, d: null, n: new V3(0, 1, 0), c: 0 });
  const feet = [mkFoot('L'), mkFoot('R')]; let pelvis = 0, ikW = 1, tilt = 0;
  const ankleH = rig.P0[B['foot.L'] * 3 + 1];
  const qa = new Float32Array(4), qb = new Float32Array(4), va = new Float32Array(3);
  const qT = new THREE.Quaternion(), qT2 = new THREE.Quaternion(), v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), v5 = new V3(), UP = new V3(0, 1, 0);

  // per-frame scratch pools: the IK code asks for temporaries freely without feeding the garbage collector
  const vPool = [], qPool = [], qc = new Float32Array(4); let vi = 0, qi_ = 0;
  const V = (x = 0, y = 0, z = 0) => (vPool[vi] ??= new V3(), vPool[vi++].set(x, y, z)), Q = () => (qPool[qi_] ??= new THREE.Quaternion(), qPool[qi_++].identity());

  /** two-bone IK in model space. a,b,c bone indices, target (V3), pole hint (V3), keeps c's model rotation unless given */
  function ik2(a, b, c, target, hint, hintK) {
    const H = v1.fromArray(rig.P, a * 3), K = v2.fromArray(rig.P, b * 3), A = v3.fromArray(rig.P, c * 3); const la = H.distanceTo(K), lb = K.distanceTo(A);
    const dir = v4.copy(target).sub(H); let d = dir.length(); const dm = clamp(d, Math.abs(la - lb) + .02, (la + lb) * .9985); dir.divideScalar(d || 1); d = dm;
    const pole = v5.copy(K).sub(H).addScaledVector(hint, hintK); pole.addScaledVector(dir, -pole.dot(dir)); if (pole.lengthSq() < 1e-8) pole.copy(hint); pole.normalize();
    const x = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, la * la - x * x));
    const nk = V().copy(H).addScaledVector(dir, x).addScaledVector(pole, h), na = V().copy(H).addScaledVector(dir, d);
    for (let e = 0; e < 4; e++) qc[e] = rig.W[c * 4 + e];
    qT.setFromUnitVectors(V().copy(K).sub(H).normalize(), V().copy(nk).sub(H).normalize()).toArray(qa); rig.rotModel(pose, a, qa);
    // shin: its model rotation becomes q2 * q1 * W
    const kA = V().copy(A).sub(K).applyQuaternion(qT).normalize(); qT2.setFromUnitVectors(kA, V().copy(na).sub(nk).normalize());
    const wb = Q().copy(qT2).multiply(qT).multiply(Q().fromArray(rig.W, b * 4));
    rig.fkOne(pose, a); wb.toArray(qb); rig.setModel(pose, b, qb); rig.fkOne(pose, b); rig.setModel(pose, c, qc); rig.fkOne(pose, c);
    return na;
  }
  rig.fkOne = (p, k) => { const a = rig.parent[k]; qmulTo(rig.W, k * 4, rig.W, a * 4, p.q, k * 4); const t = rig.t0, i = k * 3; if (k === rig.hips) qrotTo(rig.P, i, rig.W, a * 4, p.h[0], p.h[1], p.h[2]); else qrotTo(rig.P, i, rig.W, a * 4, t[i], t[i + 1], t[i + 2]); for (let e = 0; e < 3; e++) rig.P[i + e] += rig.P[a * 3 + e]; };

  function footIK(dt) {
    const s = Math.sin(P.yaw), c = Math.cos(P.yaw), on = P.grounded && !P.seated && !P.noIK ? 1 - tilt : 0; ikW = damp(ikW, on, on > ikW ? 16 : 9, dt); if (ikW < .02) { for (const f of feet) { f.locked = false; f.ox = f.oz = f.step = f.lift = 0; f.d = null; world(f); } pelvis = damp(pelvis, 0, 10, dt); return; }
    function world(f) { const i = f.toe * 3; f.wx = P.pos.x + rig.P[i] * c + rig.P[i + 2] * s; f.wz = P.pos.z - rig.P[i] * s + rig.P[i + 2] * c; }
    let low = 9;
    for (const f of feet) {
      world(f); const isAct = actOpt && actOpt.layer === 'full' && actW > .5; let ct;
      if (isAct) ct = actClip.contacts.length ? actClip.contact(f.s, actT / actClip.dur % 1.00001) : (rig.P[f.toe * 3 + 1] < .06 ? 1 : 0);
      else if (landClip) ct = 1; else { ct = 0; let tw = 0; for (const [cl, w] of W) { ct += w * cl.contact(f.s, P.phase); tw += w; } const still = Math.max(0, 1 - tw); ct += still * (turnW > .3 ? (clips[turnDir > 0 ? 'turn_l' : 'turn_r']?.contact(f.s, turnPh) ?? 1) : 1); }
      f.c = damp(f.c, ct, 30, dt);
      const hard = ct > .5; // the ball of a planted foot is locked to the ground
      const other = feet[f.s === 'L' ? 1 : 0]; f.lift = 0;
      if (f.step > 0) { // corrective step: the foot is picked up and put back under the body instead of being dragged
        f.step = Math.min(1, f.step + dt / f.stepT); const u = f.step, k = 1 - u * u * (3 - 2 * u); f.ox = f.sx * k; f.oz = f.sz * k; f.lift = Math.sin(Math.PI * u) * f.stepH; if (u >= 1) { f.step = 0; f.locked = false; }
      } else if (hard) {
        if (!f.locked) { f.locked = true; f.lx = f.wx + f.ox; f.lz = f.wz + f.oz; }
        f.ox = f.lx - f.wx; f.oz = f.lz - f.wz; const e = Math.hypot(f.ox, f.oz), max = P.speed < .2 ? .045 : .15 + .05 * P.speed;
        if (e > max && !(other.step > 0)) { f.step = 1e-4; f.sx = f.ox; f.sz = f.oz; f.stepT = lerp(.34, .2, clamp(P.speed / 2, 0, 1)); f.stepH = clamp(e * .32, .02, .075); }
        else if (e > .5) { f.lx = f.wx + f.ox * .5 / e; f.lz = f.wz + f.oz * .5 / e; f.ox *= .5 / e; f.oz *= .5 / e; }
      } else { f.locked = false; const k = Math.exp(-11 * dt); f.ox *= k; f.oz *= k; }
      f.wx += f.ox; f.wz += f.oz;
      P.groundAt(f.wx, f.wz, P.pos.y, .45, _gs); let d = clamp(_gs.y - P.pos.y, -.55, .55); f.d = f.d == null ? d : damp(f.d, d, 20, dt); f.n.lerp(_gs.n, 1 - Math.exp(-14 * dt)).normalize();
      low = Math.min(low, f.d * lerp(.45, 1, f.c));
    }
    crouchW = damp(crouchW, P.crouch ? P.gaitWeight : 0, 7, dt); loadW = damp(loadW, P.load && !P.seated ? 1 : 0, 4, dt);
    pelvis = damp(pelvis, clamp(low, -.42, .12) - .24 * crouchW - .022 * loadW, 11, dt);
    const h = pose.h, dy = pelvis * ikW; // hips translation lives in root space (z up)
    h[2] += dy; rig.fk(pose, rig.hips);
    for (const f of feet) {
      const i = f.foot * 3, lx = f.ox * c - f.oz * s, lz = f.ox * s + f.oz * c; const tgt = V(rig.P[i] + lx * ikW, rig.P[i + 1] - dy + (f.d + f.lift) * ikW, rig.P[i + 2] + lz * ikW);
      // align sole to the ground under it
      const nl = V(f.n.x * c - f.n.z * s, f.n.y, f.n.x * s + f.n.z * c), al = ikW * lerp(.35, 1, f.c), qAl = Q().slerp(Q().setFromUnitVectors(UP, nl), al);
      const up = V(0, clamp(rig.P[i + 1] - dy, 0, .3), 0); tgt.add(V().copy(up).applyQuaternion(qAl)).sub(up);
      const fw = Q().copy(qAl).multiply(Q().fromArray(rig.W, f.foot * 4));
      ik2(f.thigh, f.shin, f.foot, tgt, FWDV, .05); fw.toArray(qa); rig.setModel(pose, f.foot, qa); rig.fkOne(pose, f.foot); rig.fkOne(pose, f.toe);
    }
  }
  const FWDV = new V3(0, 0, 1);

  // gloves stay on the steering yoke: grip points are captured in the yoke's neutral frame, then follow it
  let yoke = null; const mI = new THREE.Matrix4(), mY = new THREE.Matrix4();
  function findYoke(anchor) { yoke = null; let r = anchor; while (r.parent && r.parent !== G.scene) r = r.parent; r.traverse(o => { if (!yoke && o.name === 'yoke') yoke = { o, grips: null }; }); }
  function yokeIK() {
    if (!yoke || !P.seated || P.action !== 'drive' || actW < .98) return; const o = yoke.o; o.updateWorldMatrix(true, false); object.updateWorldMatrix(true, false);
    if (!yoke.grips) { if (actT < .8) return; const q = o.quaternion.clone(); o.quaternion.identity(); o.updateMatrixWorld(true); mI.copy(o.matrixWorld).invert().multiply(object.matrixWorld); yoke.grips = ['L', 'R'].map(S => { const h = B['hand.' + S]; return { S, p: new V3().fromArray(rig.P, h * 3).applyMatrix4(mI) }; }); yoke.base = object.matrixWorld.clone().invert().multiply(o.matrixWorld); o.quaternion.copy(q); o.updateMatrixWorld(true); }
    mY.copy(object.matrixWorld).invert().multiply(o.matrixWorld); const qd = Q().setFromRotationMatrix(mY).multiply(Q().setFromRotationMatrix(yoke.base).invert());
    for (const g of yoke.grips) { const S = g.S, h = B['hand.' + S], qh = Q().copy(qd).multiply(Q().fromArray(rig.W, h * 4)); ik2(B['upper_arm.' + S], B['forearm.' + S], h, V().copy(g.p).applyMatrix4(mY), V(S === 'R' ? -.6 : .6, -.8, -.2), .1); qh.toArray(qa); rig.setModel(pose, h, qa); }
    rig.fk(pose, 1);
  }
  function handIK(dt) {
    yokeIK();
    const o = actOpt, want = reach && !reach.off ? (actClip?.x.reach ? curve(actClip.x.reach, actT) : 1) : 0; reachW = damp(reachW, want, 10, dt); if (reachW < .01 || !reach) { if (reach?.off) reach = null; return; }
    const S = reach.hand, a = B['upper_arm.' + S], b = B['forearm.' + S], h = B['hand.' + S]; const t = object.worldToLocal(V().copy(reach.p)); if (t.z < .1) return;
    const sh = V().fromArray(rig.P, a * 3), cur = V().fromArray(rig.P, h * 3), dir = V().copy(t).sub(sh), L = dir.length(), palm = .12; t.copy(sh).addScaledVector(dir, Math.min(L - palm, .53) / L);
    ik2(a, b, h, cur.lerp(t, reachW), V(S === 'R' ? -.6 : .6, -.8, -.2), .15); rig.fk(pose, b);
  }
  const curve = (k, t) => { if (t <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (t < k[i][0]) return lerp(k[i - 1][1], k[i][1], sstep(k[i - 1][0], k[i][0], t)); return k.at(-1)[1]; };

  // ---------- procedural body: lean, look, breath, noise, springs
  const spr = () => ({ x: 0, v: 0 }), S = { leanP: spr(), leanR: spr(), headP: spr(), headY: spr(), headR: spr(), bob: spr() };
  const spring = (s, target, f, z, dt) => { const w = TAU * f, n = Math.max(1, Math.ceil(dt / .012)), h = dt / n; for (let i = 0; i < n; i++) { s.v += (w * w * (target - s.x) - 2 * z * w * s.v) * h; s.x += s.v * h; } return s.x; };
  let breath = 0, lookY = 0, lookP = 0, noiseT = Math.random() * 100, prevChestY = 0; const E = new THREE.Euler();
  const nz = (t, k) => Math.sin(t * .73 + k * 2.1) * .5 + Math.sin(t * 1.31 + k * 4.7) * .3 + Math.sin(t * 2.17 + k * 1.3) * .2;
  const eq = (p, y, r) => { E.set(p, y, r, 'YXZ'); return qT.setFromEuler(E).toArray(qa); };
  function body(dt) {
    const full = actOpt && actOpt.layer === 'full' ? actW : 0, free = 1 - full, s = Math.sin(P.yaw), c = Math.cos(P.yaw);
    const af = P.accel.x * s + P.accel.z * c, as = P.accel.x * c - P.accel.z * s, air_ = P.grounded ? 1 : .35;
    const lp = spring(S.leanP, clamp(af * 1.5, -9, 11) * free * air_ + (P.slopeDir * 9 + crouchW * 26 + loadW * 9) * free, 1.6, .75, dt), lr = spring(S.leanR, clamp(-as * 1.15, -11, 11) * free * air_, 1.5, .72, dt), R = Math.PI / 180;
    breath += dt * lerp(.24, .62, P.exertion); const br = Math.sin(breath * TAU), ba = lerp(.55, 2.1, P.exertion) * (P.dead ? 0 : 1); noiseT += dt;
    // aim the visor toward where the player looks (limited: a pressure suit does not twist much)
    const ly = P.look.w * free * clamp(wrapPi(P.look.yaw - P.yaw), -1.35, 1.35), lyF = Math.abs(wrapPi(P.look.yaw - P.yaw)) > 2.3 ? 0 : ly;
    lookY = damp(lookY, lyF, 5, dt); lookP = damp(lookP, P.look.w * free * clamp(P.look.pitch, -.5, .5), 5, dt);
    // vertical acceleration of the chest makes the helmet nod a beat late
    const cy = pose.h[2], vy = dt > 0 ? (cy - prevChestY) / dt : 0; prevChestY = cy;
    const nod = spring(S.headP, clamp(vy * 3.2 - P.vertical * .8, -5, 5) + af * -.35, 2.3, .32, dt), hr = spring(S.headR, as * .5, 2, .35, dt), hy = spring(S.headY, -P.turnRate * 3.2 * free, 1.7, .55, dt);
    const wn = free * (1 - .6 * P.gaitWeight);
    rig.fk(pose);
    rig.rotModel(pose, B.hips, eq(lp * .45 * R, 0, lr * .55 * R));
    rig.rotModel(pose, B['spine.001'], eq((lp * .2 + nz(noiseT * .5, 1) * .5 * wn) * R, lookY * .10, (lr * .15 + nz(noiseT * .43, 2) * .6 * wn) * R));
    rig.rotModel(pose, B['spine.002'], eq((lp * .2 + br * ba * .25) * R, lookY * .12, lr * .1 * R));
    rig.rotModel(pose, B['spine.003'], eq((lp * .15 - br * ba * .75) * R + lookP * .12, lookY * .12, lr * .1 * R));
    rig.rotModel(pose, B.neck, eq(lookP * .3 + (br * ba * .35 - lp * .35 + nod * .4) * R, lookY * .2 + hy * .5 * R, (-lr * .3 + hr * .5) * R));
    rig.rotModel(pose, B.head, eq(lookP * .35 + (nod * .6 - lp * .25) * R, lookY * .22 + hy * .5 * R, (-lr * .35 + hr * .5) * R));
    for (const [n, sg] of [['shoulder.L', 1], ['shoulder.R', -1]]) rig.rotModel(pose, B[n], eq(0, 0, sg * br * ba * .5 * R));
    for (const [n, k] of [['upper_arm.L', 5], ['upper_arm.R', 6]]) rig.rotModel(pose, B[n], eq(nz(noiseT * .6, k) * 1.4 * wn * R, 0, (nz(noiseT * .5, k + 3) * .9 * wn) * R));
    rig.fk(pose);
  }

  // ---------- dynamic extras on the suit model (hoses, antenna, pack), if present
  const dyn = []; model.traverse(o => { if (!o.isMesh && /hose|antenna|dyn_|whip|strap|tether/i.test(o.name) && !/^DEF/.test(o.name)) dyn.push({ o, q0: o.quaternion.clone(), x: spr(), z: spr(), k: /antenna|whip/i.test(o.name) ? 1.6 : 1 }); });
  function dynamics(dt) { if (!dyn.length) return; const ay = S.headP.v * .02; for (const d of dyn) { const a = spring(d.x, clamp(-S.leanP.v * .15 + ay * 10 - S.headP.v * .06, -14, 14) * d.k, 2.6, .22, dt), b = spring(d.z, clamp(-S.leanR.v * .15, -12, 12) * d.k, 2.4, .22, dt); d.o.quaternion.copy(d.q0).multiply(qT.setFromEuler(E.set(a * .0174, 0, b * .0174, 'XYZ'))); } }

  // ---------- suit electronics
  const mats = {}; model.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) mats[m.name] = m; });
  P.materials = mats; const lime = new THREE.Color(0xd7e04a), amber = new THREE.Color(0xff8a2a), red = new THREE.Color(0xff2f1c); let o2 = 1;
  const bars = [0, 1, 2, 3, 4].map(i => mats['status_' + i]).filter(Boolean); for (const m of bars) { m.emissive ??= new THREE.Color(); m.toneMapped = true; }
  P.suit = suit;
  P.setStatus = f => { o2 = clamp(f, 0, 1); };
  function statusLights() { const col = o2 > .5 ? lime : o2 > .22 ? amber : red, blink = o2 < .15 ? .5 + .5 * Math.sin(G.time.elapsed * 9) : 1; bars.forEach((m, i) => { const on = clamp(o2 * bars.length - i, 0, 1); m.emissive.copy(col); m.emissiveIntensity = (on > .02 ? .4 + 2.2 * on : .02) * blink; }); }
  // helmet lamps
  const lampRig = new THREE.Group(); { const n = findNode(/lamp/i); const k = B.head, qi = new THREE.Quaternion().fromArray(rig.W0, k * 4).invert(); lampRig.quaternion.copy(qi); lampRig.position.copy(new V3(0, 1.80, 0.17).sub(new V3().fromArray(rig.P0, k * 3)).applyQuaternion(qi)); rig.bones[k].add(lampRig); P.lampNode = n; }
  const spot = new THREE.SpotLight(0xfff1dc, 0, 46, .52, .75, 1.6); spot.position.set(0, .02, .12); spot.target.position.set(0, -.42, 3); lampRig.add(spot, spot.target); spot.castShadow = false; P.lampLight = spot;
  const lampMats = Object.values(mats).filter(m => /lamp/i.test(m.name)); let lampI = 0;
  P.setLamps = v => { v = !!v; if (v === P.lamps) return; P.lamps = v; G.events.emit('lamps', v); G.audio?.play?.('click', { pos: P.pos, vol: .4 }); };
  P.lampPower = 90;
  // dust build-up on the suit: shared uniform injected into every opaque suit material
  const dirt = { value: .25 }, dirtCol = { value: suit ? new THREE.Color(.36, .15, .07) : new THREE.Color(0x9a5f3c) }, footY = { value: 0 }; P.dirtUniform = dirt; P.setDirt = v => { dirt.value = clamp(v, 0, 1); suit?.setDust(dirt.value * .35); };
  // quantised skinned meshes keep their scale in the inverse bind matrices; recover it so the dust noise has metric size
  const dirtScale = new Map(); model.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (!dirtScale.has(m)) dirtScale.set(m, (o.isSkinnedMesh ? new THREE.Matrix4().multiplyMatrices(o.skeleton.boneInverses[0], o.bindMatrix).getMaxScaleOnAxis() : o.getWorldScale(new V3()).x) || 1); });
  for (const m of new Set(Object.values(mats))) {
    if (/visor|glass|status|lamp|screen/i.test(m.name) || m.transparent || !m.isMeshStandardMaterial) continue;
    const prev = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => {
      prev?.call(m, sh, r); sh.uniforms.uDirt = dirt; sh.uniforms.uDirtCol = dirtCol; sh.uniforms.uFootY = footY;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDirtW; varying vec3 vDirtN; varying vec3 vDirtP; uniform float uDirtS;').replace('#include <project_vertex>', '#include <project_vertex>\nvDirtW=(modelMatrix*vec4(transformed,1.)).xyz;\nvDirtP=position*uDirtS;\nvDirtN=inverseTransformDirection(transformedNormal,viewMatrix);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uDirt,uFootY; uniform vec3 uDirtCol; varying vec3 vDirtW; varying vec3 vDirtN; varying vec3 vDirtP;
float dh(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float dn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(dh(i),dh(i+vec3(1,0,0)),f.x),mix(dh(i+vec3(0,1,0)),dh(i+vec3(1,1,0)),f.x),f.y),mix(mix(dh(i+vec3(0,0,1)),dh(i+vec3(1,0,1)),f.x),mix(dh(i+vec3(0,1,1)),dh(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
vec3 dq=vDirtP; float hgt=vDirtW.y-uFootY; float dm=.55*dn(dq*7.)+.3*dn(dq*23.)+.15*dn(dq*61.);
float dA=smoothstep(.95-uDirt*.9,1.25-uDirt*.5,dm+.75*exp(-hgt*2.6)+.22*max(vDirtN.y,0.))*min(1.,.25+uDirt);
diffuseColor.rgb=mix(diffuseColor.rgb,uDirtCol*(.75+.5*dm),dA*.82); roughnessFactor=mix(roughnessFactor,.96,dA);`);
      sh.uniforms.uDirtS = { value: dirtScale.get(m) ?? 1 };
    }; m.customProgramCacheKey = () => 'suit-dirt:' + m.name; m.needsUpdate = true;
  }
  // wrist screen
  const wristMat = Object.values(mats).find(m => /wrist|screen/i.test(m.name)); let wctx = null, wrT = 0; if (wristMat) { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 160; wctx = cv.getContext('2d'); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; wristMat.emissiveMap = t; wristMat.emissive = new THREE.Color(1, 1, 1); wristMat.emissiveIntensity = 1.4; wristMat.needsUpdate = true; P.wristTex = t; }
  P.wristData = { o2: 1, power: 1, heading: 0, text: 'CAIRN' };
  function drawWrist(dt) { if (!wctx || (wrT -= dt) > 0) return; wrT = .5; const c = wctx, d = P.wristData; c.fillStyle = '#06100f'; c.fillRect(0, 0, 256, 160); c.fillStyle = '#d7e04a'; c.font = '600 26px system-ui'; c.fillText(d.text, 14, 34); c.font = '500 20px system-ui'; [['O2', o2], ['PWR', d.power]].forEach(([l, v], i) => { c.fillStyle = '#9fc7c4'; c.fillText(l, 14, 74 + i * 36); c.fillStyle = '#17302f'; c.fillRect(74, 58 + i * 36, 166, 18); c.fillStyle = v > .25 ? '#38b6ab' : '#ff6a3a'; c.fillRect(74, 58 + i * 36, 166 * clamp(v, 0, 1), 18); }); const h = ((180 - P.yaw * 57.2958) % 360 + 360) % 360; c.fillStyle = '#d9d2c4'; c.fillText(`HDG ${String(Math.round(h)).padStart(3, '0')}`, 14, 148); P.wristTex.needsUpdate = true; }

  // ---------- main update
  const dbg = { clip: G.params.get('anim'), t: G.params.has('t') ? +G.params.get('t') : null, clock: 0 };
  P.debug = dbg; P.useProcedural = true; let prevVel = new V3(), prevYaw = 0;
  P.animate = dt => {
    vi = qi_ = 0;
    if (dt <= 0) { object.position.copy(P.seated ? _zero : P.pos); return; }
    if (dbg.clip && clips[dbg.clip]) { // frozen inspection mode
      dbg.clock += dt; clips[dbg.clip].sample(dbg.t ?? dbg.clock, pose); rig.write(pose); object.position.copy(P.pos); object.rotation.y = P.yaw; rig.fk(pose); object.updateMatrixWorld(true); fxUpdate(dt); return;
    }
    v1.copy(P.vel).sub(prevVel).divideScalar(dt); v1.y = 0; if (v1.length() > 30) v1.set(0, 0, 0); P.accel.lerp(v1, 1 - Math.exp(-9 * dt)); prevVel.copy(P.vel);
    const tr = wrapPi(P.yaw - prevYaw) / dt; prevYaw = P.yaw; P.turnRate = damp(P.turnRate, Math.abs(tr) > 20 ? 0 : tr, 12, dt); P.vertical = damp(P.vertical, P.grounded ? 0 : P.vel.y, 8, dt);
    const work = clamp((P.speed / 4.8) ** 2 * .8 + Math.max(0, P.slopeDir) * P.speed * .35 + (P.busy && /drill|hammer|push|climb/.test(P.action || '') ? .55 : 0) + (P.load ? .15 : 0), 0, 1); P.exertion = damp(P.exertion, work, work > P.exertion ? .09 : .045, dt);
    if (P.busyUntil > 0) P.busyUntil -= dt;
    // base layer
    sampleGround(dt); copyPose(pose, loco);
    if (air) { airT += dt; const as = airStart; if (as && airT < as.dur) { as.sample(airT, pose); const u = sstep(as.dur - .28, as.dur, airT); if (u > 0) { air.sample(airT, tmp); mixPose(pose, tmp, u); } } else air.sample(airT, pose);
      if (P.vel.y < 0) { const hgt = P.pos.y - P.groundAt(P.pos.x + P.vel.x * .2, P.pos.z + P.vel.z * .2, P.pos.y), ttg = (P.vel.y + Math.sqrt(P.vel.y * P.vel.y + 2 * 3.71 * Math.max(0, hgt))) / 3.71, w = .85 * (1 - sstep(.08, .42, ttg)); if (w > .01) { clips.land.sample(0, tmp); mixPose(pose, tmp, w); } } } // legs reach for the ground
    else if (landClip) { landT += dt; const run = sstep(1.2, 2.6, P.speed), D = landClip.dur * lerp(1, .55, run); landClip.sample(landT * lerp(1, 1.5, run), tmp); const w = landK * (1 - sstep(D * .45, D, landT)) * lerp(1, .55, run); mixPose(pose, tmp, w); if (landT > D) landClip = null; }
    // action layer
    if (actOpt) {
      const o = actOpt, c = actClip, prev = actT; actT += dt * o.rate; o.age += dt; actW = o.fadeIn < .01 ? 1 : Math.min(1, actW + dt / o.fadeIn);
      for (const e of c.events) { const lo = o.loop ? prev % c.dur : prev, hi = o.loop ? actT % c.dur : actT; if (lo <= hi ? (e.t > lo && e.t <= hi) || (prev === 0 && e.t === 0) : e.t > lo || e.t <= hi) { o.onEvent?.(e.name, e); G.events.emit('anim', { action: o.name, event: e.name }); if (/^step/.test(e.name)) footstep(e.name.endsWith('L') ? 'L' : 'R', .4); } if (actOpt !== o) break; }
      if (actOpt === o) { c.sample(o.loop && !c.loop ? actT % c.dur : actT, act); if (!o.loop && actT >= c.dur - (o.hold ? 0 : o.fadeOut * .8) && !o.done) { o.done = true; if (!o.hold) { lastFade = o.fadeOut; finish(true); } else o.onDone?.(true), o.onDone = null; } else if (o.age >= o.until && !o.done) { lastFade = o.fadeOut; finish(true); } }
      actMask = o.layer === 'full' ? null : o.layer === 'arms' ? maskArms : maskUpper;
    } else if (actW > 0) { actW = Math.max(0, actW - dt / lastFade); actT += dt; if (actClip) actClip.sample(actClip.loop ? actT : Math.min(actT, actClip.dur), act); if (actW === 0) actClip = null; }
    if (actW > 0 && actClip) { inertAct.apply(act, dt); mixPose(pose, act, sstep(0, 1, actW), actMask); } else inertAct.last = null;
    inertBase.apply(pose, dt);
    tilt = actW > 0 && actClip?.x.tilt ? curve(actClip.x.tilt, actT) * actW : 0; // lying poses follow the slope of the ground
    if (P.useProcedural) body(dt); else rig.fk(pose);
    footIK(dt); handIK(dt); rig.write(pose); dynamics(dt);
    if (!P.seated) { object.position.copy(P.pos); object.rotation.set(0, P.yaw, 0); if (tilt > .001) { P.groundAt(P.pos.x, P.pos.z, P.pos.y, .45, _gs); object.quaternion.premultiply(qT2.identity().slerp(qT.setFromUnitVectors(UP, _gs.n), tilt)); } } else { object.getWorldPosition(P.pos); const e = object.matrixWorld.elements; P.yaw = prevYaw = Math.atan2(e[8], e[10]); }
    object.updateMatrixWorld(true); fxUpdate(dt);
    P.state = P.dead ? 'dead' : P.seated ? 'seated' : !P.grounded ? (P.vel.y > 0 ? 'jump' : 'fall') : P.busy ? 'action' : landClip && landT < .25 ? 'land' : P.speed < .12 ? (P.crouch ? 'crouch' : 'idle') : P.speed < (FWD[0].v + FWD[1].v) / 2 ? 'walk' : P.speed < (FWD[1].v + FWD[2].v) / 2 ? 'lope' : 'sprint';
  };
  let actMask = null; const _zero = new V3();
  function fxUpdate(dt) { const cd2 = G.camera.position.distanceToSquared(P.pos); setLod(G.quality === 'low' || cd2 > (farLod ? 121 : 156)); lampI = damp(lampI, P.lamps ? 1 : 0, 14, dt); spot.intensity = lampI * P.lampPower; for (const m of lampMats) if (m.emissive) { m.emissive.setHex(0xfff1dc); m.emissiveIntensity = lampI * 6; } footY.value = P.pos.y; statusLights(); drawWrist(dt); }
  P.update = dt => { if (!G.controller) P.animate(dt); };
  P.pose = pose; P.feet = feet;

  G.colliders ??= []; G.floors ??= [];
  const x = +(G.params.get('x') ?? 3), z = +(G.params.get('z') ?? 14), yaw = +(G.params.get('yaw') ?? 0) * (Math.abs(+(G.params.get('yaw') ?? 0)) > 6.3 ? Math.PI / 180 : 1);
  P.teleport(x, null, z, yaw); prevYaw = yaw;
  return P;
}

function findRoot(m) { let r = null, h = null; m.traverse(o => { if (o.name === 'root' && !o.isMesh) r ??= o; if (san(o.name) === 'DEF-hips') h ??= o; }); return r ?? h?.parent ?? null; }

function measureBack(model, rig, fb) { // rearmost suit surface between waist and shoulders, in rest model space
  if (fb) return -0.44; let zmin = -0.2; const v = new V3(); model.updateMatrixWorld(true); const inv = model.matrixWorld.clone().invert();
  model.traverse(o => { if (!o.isMesh) return; const a = o.geometry.attributes.position; const m = inv.clone().multiply(o.matrixWorld); for (let i = 0; i < a.count; i += 7) { v.fromBufferAttribute(a, i).applyMatrix4(m); if (v.y > 1.05 && v.y < 1.6 && Math.abs(v.x) < .16) zmin = Math.min(zmin, v.z); } });
  return clamp(zmin, -0.75, -0.2);
}

// Stand-in suit: rigid capsules on the rig, bulky enough to judge the animation before the real suit exists
function fallbackSuit(scene) {
  const g = scene; g.updateMatrixWorld(true); const W = new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: .8, name: 'suit_white' }), D = new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: .6, name: 'suit_dark' }), T = new THREE.MeshStandardMaterial({ color: 0x0f5e63, roughness: .7, name: 'suit_teal' }), V = new THREE.MeshPhysicalMaterial({ color: 0x3a2410, metalness: .9, roughness: .08, name: 'visor' });
  const bone = n => { let r = null; g.traverse(o => { if (san(o.name) === san(n)) r ??= o; }); return r; };
  const cap = (n, r, len, m, y = 0, off = [0, 0]) => { const b = bone(n); if (!b) return; const k = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(.01, len), 6, 16), m); k.position.set(off[0], y + len / 2, off[1]); b.add(k); return k; };
  const world = (n, geo, m, p, s) => { const b = bone(n), k = new THREE.Mesh(geo, m); k.position.set(...p); if (s) k.scale.set(...s); g.add(k); g.updateMatrixWorld(true); b.attach(k); };
  for (const s of ['L', 'R']) {
    const q = s === 'L' ? 1 : -1;
    cap('DEF-upper_arm.' + s, .085, .2, W, .03); cap('DEF-forearm.' + s, .078, .17, W, .05); cap('DEF-hand.' + s, .052, .06, D, .03);
    cap('DEF-forearm.' + s, .088, .02, T, .2); cap('DEF-thigh.' + s, .115, .27, W, .06); cap('DEF-shin.' + s, .1, .26, W, .05); cap('DEF-shin.' + s, .112, .03, T, .02);
    world('DEF-foot.' + s, new THREE.BoxGeometry(.14, .13, .2), D, [.089 * q, .067, -.03]); world('DEF-toe.' + s, new THREE.BoxGeometry(.145, .09, .1), D, [.089 * q, .046, .15]);
    world('DEF-shoulder.' + s, new THREE.SphereGeometry(.12, 20, 14), T, [.2 * q, 1.44, -.05]);
  }
  world('DEF-hips', new THREE.SphereGeometry(.2, 24, 16), W, [0, .95, -.01], [1, .75, .85]); world('DEF-spine.001', new THREE.SphereGeometry(.2, 24, 16), W, [0, 1.12, -.01], [1, .7, .85]);
  world('DEF-spine.003', new THREE.CapsuleGeometry(.2, .16, 8, 24), W, [0, 1.32, 0], [1, 1, .85]); world('DEF-spine.003', new THREE.BoxGeometry(.4, .62, .2), D, [0, 1.3, -.28]); world('DEF-spine.003', new THREE.TorusGeometry(.14, .03, 10, 28), T, [0, 1.53, 0]);
  world('DEF-spine.003', new THREE.BoxGeometry(.2, .12, .08), D, [0, 1.3, .18]);
  world('DEF-head', new THREE.SphereGeometry(.185, 32, 24), W, [0, 1.71, 0]); world('DEF-head', new THREE.SphereGeometry(.165, 32, 24), V, [0, 1.71, .04]);
  return g;
}
