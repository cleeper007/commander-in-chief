// "Mule": the station's six-wheel utility rover.
// Rigid body with six ray/arc-cast trailing-arm wheels, stepped at 120 Hz on G.terrain under 3.71 m/s2.
// Model conventions (rover.glb): metres, +Y up, +Z forward, origin on the ground under the middle axle. +X is the rover's LEFT.
import * as THREE from 'three';
import { loadKit, placeProps, kitUniforms } from './propkit.js';

const V = () => new THREE.Vector3();
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export const SPEC = {
  g: 3.71, mass: 680, com: [0, 0.74, 0.02], inertia: [640, 780, 320],
  r: 0.37, width: 0.27, axles: [1.17, 0, -1.17], hx: 0.865, armL: 0.44, armY: 0.52,
  bump: 0.15, droop: 0.13, k: 8600, cBump: 560, cReb: 900, kStop: 90000,
  vmax: 7.2, vrev: 2.6, force: 1750, steerMax: 0.56, steerRear: 0.62,
  wheelI: 1.6,
};
const NAMES = ['FL', 'FR', 'ML', 'MR', 'RL', 'RR'];
const SURF = { sand: { mu: 0.72, roll: 0.085, dust: 1 }, gravel: { mu: 0.84, roll: 0.045, dust: 0.6 }, bedrock: { mu: 0.98, roll: 0.02, dust: 0.18 }, pad: { mu: 0.95, roll: 0.018, dust: 0.15 } };

export async function createRover(G) {
  const S = SPEC, root = new THREE.Group(); root.name = 'rover';
  let model = null, nodes = {};
  try {
    model = await loadKit(G, 'models/rover.glb', { dynamic: true, rig: true, lodAt: [13, 60], minor: 45 });
    model.scene.traverse(o => { if (o.name) nodes[o.name] = o; });
    root.add(model.scene);
  } catch (e) { console.warn('[rover] model missing, using stand-in', e.message); nodes = standIn(root); }
  G.scene.add(root);

  const nUp = 1.0;
  // wheels feel stones up to axle-ish height as smooth domes; anything taller is a wall for obstacles()
  const stones = [], CLIMB = 0.42;
  const ground = (x, z) => {
    let h = G.terrain ? G.terrain.height(x, z) : 0;
    for (let i = 0; i < stones.length; i += 4) { const dx = x - stones[i], dz = z - stones[i + 1], k = 1 - (dx * dx + dz * dz) * stones[i + 2]; if (k > 0) { const t = stones[i + 3] - (1 - Math.sqrt(k)) * 0.35; if (t > h) h = t; } }
    return h;
  };
  function gatherStones(x, z) { // once per frame, from the scatter cells around the rover
    stones.length = 0; const CL = G.rocks?.classes; if (!CL || !G.terrain) return;
    for (const c of CL) { if (!c.cells || !c.cell) continue; const C = c.cell, m = 2.6; for (let j = Math.floor((z - m) / C); j <= Math.floor((z + m) / C); j++) for (let i = Math.floor((x - m) / C); i <= Math.floor((x + m) / C); i++) { const L = c.cells.get(i * 65536 + j); if (!L) continue; for (const s of L) {
      if (s.dr || s.size < 0.16 || s.size > 1.6 || Math.abs(s.x - x) > m || Math.abs(s.z - z) > m) continue; const up = s.top - G.terrain.height(s.x, s.z); if (!(up > 0.05 && up < CLIMB)) continue;
      const r = Math.max(0.12, s.size * 0.42); stones.push(s.x, s.z, 1 / (r * r), s.top - 0.02); if (stones.length > 96) return;
    } } }
  }
  const normalAt = (x, z, out) => G.terrain ? G.terrain.normal(x, z, out) || out : out.set(0, 1, 0);
  const surfaceAt = (x, z) => SURF[G.terrain?.surface?.(x, z)] ?? SURF.gravel;

  // ---------- body state
  const com = new THREE.Vector3(...S.com);
  const p = V(), q = new THREE.Quaternion(), v = V(), w = V();           // centre of mass, world
  const p0 = V(), q0 = new THREE.Quaternion(), acc = { t: 0 };           // previous step for interpolation
  const wheels = [];
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? -1 : 1, ax = i >> 1;
    wheels.push({ i, side, ax, name: NAMES[i], local: new THREE.Vector3(side * S.hx, S.r, S.axles[ax]).sub(com),
      s: S.droop, vis: 0, load: 0, contact: false, om: 0, spin: 0, slip: 0, steer: 0, hit: V(), n: new THREE.Vector3(0, 1, 0), surf: SURF.gravel, trackD: 0, dustT: 0, vf: 0, lastHit: V(), hasLast: false });
  }
  const up = V(), fw = V(), left = V(), t0 = V(), t1 = V(), t2 = V(), t3 = V(), t4 = V(), F = V(), T = V(), rel = V(), pv = V(), qi = new THREE.Quaternion();
  const HULL = [[0.42, 0.36, 1.55], [-0.42, 0.36, 1.55], [0, 0.40, 0.55], [0, 0.40, -0.55], [0.55, 0.46, -1.6], [-0.55, 0.46, -1.6], [0.72, 2.3, 0.5], [-0.72, 2.3, 0.5], [0.72, 2.3, -0.5], [-0.72, 2.3, -0.5], [0.95, 0.9, 0], [-0.95, 0.9, 0]].map(a => new THREE.Vector3(...a).sub(com));

  const api = {
    object: root, nodes, spec: S, pos: V(), vel: v, yaw: 0, speed: 0, battery: 82, enabled: true, driving: false, asleep: false,
    pitch: 0, roll: 0, slip: 0, headlights: false, lightLevel: 0, charging: false, airborne: false, odometer: 0, throttle: 0, steer: 0, brake: 0,
    surface: 'sand', limp: false, cargo: [null, null, null, null], wheels,
    cameraTarget: { active: false, pos: V(), look: V(), yaw: 0, pitch: 0, dist: 6.4, height: 2.0, speed01: 0, shake: 0, object: root },
  };

  // ---------- physics
  const angles = [-0.95, -0.55, -0.2, 0.2, 0.55, 0.95].map(a => [Math.sin(a) * S.r, Math.cos(a) * S.r]);
  function applyAt(f, r) { F.add(f); T.add(t4.crossVectors(r, f)); }
  function velAt(r, out) { return out.crossVectors(w, r).add(v); }

  function substep(h, inp) {
    up.set(0, 1, 0).applyQuaternion(q); fw.set(0, 0, 1).applyQuaternion(q); left.set(1, 0, 0).applyQuaternion(q);
    F.set(0, -S.g * S.mass, 0); T.set(0, 0, 0);
    const vF = v.dot(fw), sp = Math.abs(vF);
    // steering
    const lim = S.steerMax * (1 - 0.68 * clamp(sp / S.vmax, 0, 1));
    api.steer += clamp(inp.x * lim - api.steer, -1.6 * h, 1.6 * h);
    const tanS = Math.tan(api.steer), L = S.axles[0];
    let nc = 0, load = 0, slipMax = 0;
    for (const wh of wheels) {
      // wheel centre at full droop, then lift until the rim circle clears the ground
      rel.copy(wh.local).applyQuaternion(q);
      const cx = p.x + rel.x - up.x * S.droop, cy = p.y + rel.y - up.y * S.droop, cz = p.z + rel.z - up.z * S.droop;
      let lift = -1, hx = 0, hz = 0; const uy = Math.max(0.35, up.y);
      for (const [f, d] of angles) {
        let x = cx + fw.x * f - up.x * d, y = cy + fw.y * f - up.y * d, z = cz + fw.z * f - up.z * d;
        let l = (ground(x, z) - y) / uy;
        if (l > 0) { const x2 = x + up.x * l, z2 = z + up.z * l; l += (ground(x2, z2) - (y + up.y * l)) / uy; }
        if (l > lift) { lift = l; hx = x + up.x * l; hz = z + up.z * l; }
      }
      wh.contact = lift > 0; wh.load = 0;
      const max = S.droop + S.bump;
      wh.s = clamp(lift, 0, max) - S.droop;                                // + up, - down, 0 = static design height
      if (!wh.contact) { wh.om += clamp((inp.y * S.vmax / S.r - wh.om), -30 * h, 30 * h); wh.slip = 0; continue; }
      nc++;
      normalAt(hx, hz, wh.n); wh.hit.set(hx, ground(hx, hz), hz);
      rel.subVectors(wh.hit, p); velAt(rel, pv);
      const vn = pv.dot(wh.n);
      let N = S.k * Math.min(lift, max) - vn * (vn < 0 ? S.cBump : S.cReb);
      if (lift > max) N += S.kStop * (lift - max) - vn * 2600;
      N = clamp(N, 0, S.mass * S.g * 4); wh.load = N; load += N;
      applyAt(t0.copy(wh.n).multiplyScalar(N), rel);
      // steer angles (front, and rear counter-steer) with rough Ackermann
      const fac = wh.ax === 0 ? 1 : wh.ax === 2 ? -S.steerRear : 0;
      wh.steer = Math.abs(api.steer) < 1e-4 ? 0 : fac * Math.atan(tanS / (1 - wh.side * tanS * S.hx / L * 0.5));
      const cs = Math.cos(wh.steer), sn = Math.sin(wh.steer);
      t1.copy(fw).multiplyScalar(cs).addScaledVector(left, sn); t1.addScaledVector(wh.n, -t1.dot(wh.n)).normalize();
      t2.crossVectors(wh.n, t1).normalize();
      wh.surf = surfaceAt(hx, hz);
      const vf = pv.dot(t1), vs = pv.dot(t2); wh.vf = vf;
      // motor + brake torque on the wheel
      const top = (inp.y >= 0 ? S.vmax : S.vrev) * (api.limp ? 0.16 : 1), cur = wh.om * S.r;
      let drive = 0;
      if (inp.y) { const head = clamp(1 - (cur * Math.sign(inp.y)) / top, -1, 1); drive = inp.y * S.force / 6 * S.r * Math.min(1, head * 2.6) * (api.limp ? 0.7 : 1); }
      wh.om += drive / S.wheelI * h;
      const br = inp.brake * 230 + (inp.y ? 0 : 26) + wh.surf.roll * N * S.r;
      const dOm = br / S.wheelI * h; wh.om = Math.abs(wh.om) <= dOm ? 0 : wh.om - Math.sign(wh.om) * dOm;
      const meff = S.mass / 6, slipV = wh.om * S.r - vf;
      let fx = slipV / (h * (S.r * S.r / S.wheelI + 1 / meff)) * 0.8, fy = -vs * meff / h * 0.42;
      const cap = wh.surf.mu * N, mag = Math.hypot(fx, fy);
      if (mag > cap) { const kf = cap / mag; fx *= kf; fy *= kf; }
      wh.om -= fx * S.r / S.wheelI * h;
      wh.slip = Math.abs(wh.om * S.r - vf); slipMax = Math.max(slipMax, wh.slip);
      t0.copy(t1).multiplyScalar(fx).addScaledVector(t2, fy);
      // lift the application point a little: keeps body roll believable, avoids snap rollovers
      t3.copy(rel).addScaledVector(up, 0.16); applyAt(t0, t3);
    }
    // hull and roll cage against the ground
    for (const hp of HULL) {
      rel.copy(hp).applyQuaternion(q); const x = p.x + rel.x, z = p.z + rel.z, pen = ground(x, z) - (p.y + rel.y);
      if (pen <= 0) continue;
      normalAt(x, z, t1); velAt(rel, pv); const vn = pv.dot(t1);
      const N = clamp(42000 * pen - 3200 * vn, 0, 30000);
      t0.copy(t1).multiplyScalar(N); pv.addScaledVector(t1, -vn); const vt = pv.length();
      if (vt > 1e-3) t0.addScaledVector(pv, -Math.min(0.5 * N, vt * 900) / vt); applyAt(t0, rel);
      if (vn < -0.6) api._scrape = Math.max(api._scrape || 0, -vn);
    }
    // gyro self-righting: resists going past ~32 degrees relative to gravity, always wins past 60
    const tilt = Math.acos(clamp(up.y, -1, 1));
    if (tilt > 0.56) {
      t0.crossVectors(up, t1.set(0, 1, 0)); const l = t0.length() || 1; if (l < 1e-3) t0.copy(fw); else t0.divideScalar(l);
      T.addScaledVector(t0, S.mass * S.g * clamp((tilt - 0.56) * 1.9, 0, 1.7)); T.addScaledVector(w, -260);
    }
    if (!nc) { T.addScaledVector(w, -90); }
    // integrate
    v.addScaledVector(F, h / S.mass);
    qi.copy(q).invert(); t0.copy(T).applyQuaternion(qi); t1.copy(w).applyQuaternion(qi);
    const [Ix, Iy, Iz] = S.inertia;
    t1.x += h * (t0.x - (Iz - Iy) * t1.y * t1.z) / Ix; t1.y += h * (t0.y - (Ix - Iz) * t1.z * t1.x) / Iy; t1.z += h * (t0.z - (Iy - Ix) * t1.x * t1.y) / Iz;
    t1.multiplyScalar(1 - 0.25 * h); const wl = t1.length(); if (wl > 6) t1.multiplyScalar(6 / wl);
    w.copy(t1).applyQuaternion(q);
    const vl = v.length(); if (vl > 16) v.multiplyScalar(16 / vl);
    p.addScaledVector(v, h);
    const a = w.length() * h; if (a > 1e-9) { qi.setFromAxisAngle(t0.copy(w).normalize(), a); q.premultiply(qi).normalize(); }
    api.airborne = nc === 0; api.contacts = nc; api.slip = slipMax; api.load = load;
    api.throttle = inp.y; api.brake = inp.brake;
  }

  // ---------- obstacles: rocks and station colliders as horizontal pushes on three hull circles
  const cPos = V();
  const circles = [[1.05, 0.92], [0, 0.95], [-1.05, 0.92]];
  function pushOut(cp, rad) {
    let hit = false;
    for (const c of G.colliders) {
      if (c.ignoreRover) continue;
      let y0, y1; if (c.type === 'box') { y0 = c.min[1]; y1 = c.max[1]; } else { y0 = c.y0 ?? -1e9; y1 = c.y1 ?? 1e9; }
      if (cp.y + 1.2 < y0 || cp.y > y1) continue;
      if (c.type === 'cyl') {
        const dx = cp.x - c.x, dz = cp.z - c.z, d = Math.hypot(dx, dz), m = c.r + rad; if (d < m && d > 1e-5) { cp.x += dx / d * (m - d); cp.z += dz / d * (m - d); hit = true; }
      } else {
        let lx, lz, hx, hz, cy = 1, sy = 0, ox, oz;
        if (c.type === 'box') { ox = (c.min[0] + c.max[0]) / 2; oz = (c.min[2] + c.max[2]) / 2; hx = (c.max[0] - c.min[0]) / 2; hz = (c.max[2] - c.min[2]) / 2; }
        else { ox = c.x; oz = c.z; hx = c.hx; hz = c.hz; cy = Math.cos(c.yaw || 0); sy = Math.sin(c.yaw || 0); }
        const dx = cp.x - ox, dz = cp.z - oz; lx = dx * cy - dz * sy; lz = dx * sy + dz * cy;
        const qx = clamp(lx, -hx, hx), qz = clamp(lz, -hz, hz); let nx = lx - qx, nz = lz - qz, d = Math.hypot(nx, nz), m = 0;
        if (d > rad) continue;
        if (d > 1e-5) { nx /= d; nz /= d; m = rad - d; } else { const ex = hx - Math.abs(lx), ez = hz - Math.abs(lz); if (ex < ez) { nx = Math.sign(lx) || 1; nz = 0; m = ex + rad; } else { nx = 0; nz = Math.sign(lz) || 1; m = ez + rad; } }
        cp.x += (nx * cy + nz * sy) * m; cp.z += (-nx * sy + nz * cy) * m; hit = true;
      }
    }
    return hit;
  }
  function obstacles() {
    for (const [z, rad] of circles) {
      rel.set(0, 0.55, z).sub(com).applyQuaternion(q); cPos.copy(p).add(rel); t0.copy(cPos);
      let hit = pushOut(cPos, rad);
      if (G.rocks?.collide) { t2.copy(cPos); t2.y -= 0.45; if (G.rocks.collide(t2, rad * 0.86)) { cPos.x = t2.x; cPos.z = t2.z; hit = true; } }
      if (!hit) continue;
      t1.subVectors(cPos, t0); t1.y = 0; const d = t1.length(); if (d < 1e-5) continue; t1.divideScalar(d);
      p.addScaledVector(t1, Math.min(d, 0.25));
      velAt(rel, pv); const vn = pv.dot(t1);
      if (vn < 0) {
        const rxn = t2.crossVectors(rel, t1), invI = rxn.y * rxn.y / S.inertia[1], j = -(1 + 0.12) * vn / (1 / S.mass + invI);
        v.addScaledVector(t1, j / S.mass); w.y += rxn.y * j / S.inertia[1];
        if (vn < -0.9) { G.audio?.play?.('impact', { pos: cPos.clone(), vol: clamp(-vn / 5, 0.15, 1) }); G.events.emit('roverHit', { speed: -vn }); api.cameraTarget.shake = Math.max(api.cameraTarget.shake, -vn * 0.12); }
      }
    }
  }

  // ---------- placement
  function sync(alpha = 1) {
    t0.lerpVectors(p0, p, alpha); qi.slerpQuaternions(q0, q, alpha);
    root.quaternion.copy(qi); root.position.copy(com).applyQuaternion(qi).negate().add(t0);
    api.pos.copy(root.position);
    fw.set(0, 0, 1).applyQuaternion(qi); left.set(1, 0, 0).applyQuaternion(qi);
    api.yaw = Math.atan2(fw.x, fw.z); api.pitch = Math.asin(clamp(fw.y, -1, 1)); api.roll = Math.asin(clamp(left.y, -1, 1));
  }
  api.ground = ground; api.stoneCount = () => stones.length / 4;
  api.place = (x, z, yaw = 0, settle = true) => {
    p.set(x, ground(x, z) + S.com[1] + 0.12, z); q.setFromAxisAngle(t0.set(0, 1, 0), yaw);
    normalAt(x, z, t1); qi.setFromUnitVectors(t0.set(0, 1, 0), t1); q.premultiply(qi);
    v.set(0, 0, 0); w.set(0, 0, 0); for (const wh of wheels) { wh.om = 0; wh.hasLast = false; }
    if (settle) for (let i = 0; i < 300; i++) substep(1 / 120, { x: 0, y: 0, brake: 1 });
    p0.copy(p); q0.copy(q); api.asleep = settle; api.steer = 0; sync(1); visuals(0); root.updateMatrixWorld(true);
  };

  // ---------- visuals
  const eul = new THREE.Euler();
  const damperT = V(), damperB = V();
  function visuals(dt) {
    for (const wh of wheels) {
      const tgt = wh.s; // droop is not instant: the wheel falls at a finite rate
      wh.vis = tgt > wh.vis ? tgt : Math.max(tgt, wh.vis - 1.6 * dt - (dt ? 0 : 1));
      wh.spin = (wh.spin + wh.om * dt) % (Math.PI * 2);
      const arm = nodes['arm_' + wh.name], kn = nodes['knuckle_' + wh.name], wl = nodes['wheel_' + wh.name];
      if (!arm) continue;
      const a0 = arm.userData.a0 ??= 0, dirZ = arm.userData.dirZ ??= (kn.position.z >= 0 ? 1 : -1);
      const dy0 = kn.position.y, len = Math.hypot(kn.position.y, kn.position.z), th0 = Math.asin(clamp(dy0 / len, -1, 1));
      const th = Math.asin(clamp((dy0 + wh.vis) / len, -0.98, 0.98)), d = -(th - th0) * dirZ;
      arm.rotation.x = a0 + d; kn.rotation.set(-d, 0, 0); if (nodes['steer_' + wh.name]) nodes['steer_' + wh.name].rotation.y = wh.steer; else kn.rotation.y = wh.steer;
      wl.rotation.x = wh.spin;
      const du = nodes['damper_' + wh.name], dl = nodes['rod_' + wh.name], dt2 = nodes['damperend_' + wh.name];
      if (du && dl && dt2) { // telescoping coil-over: both halves aim at each other
        dt2.updateWorldMatrix(true, false); damperB.setFromMatrixPosition(dt2.matrixWorld); du.parent.worldToLocal(damperB);
        damperT.copy(du.position); t0.subVectors(damperB, damperT); const L0 = du.userData.L ??= t0.length(), L1 = t0.length(); t0.divideScalar(L1);
        du.quaternion.setFromUnitVectors(t1.set(0, -1, 0), t0); dl.position.copy(damperB); dl.quaternion.copy(du.quaternion);
        const sp = nodes['spring_' + wh.name]; if (sp) sp.scale.y = (L1 - 0.212) / (L0 - 0.212);
      }
    }
    if (nodes.yoke) nodes.yoke.rotation.z = damp(nodes.yoke.rotation.z, -api.steer / S.steerMax * 0.85, 14, dt || 1);
    if (nodes.mast_head) nodes.mast_head.rotation.y = damp(nodes.mast_head.rotation.y, api.driving ? api.steer * 0.9 : Math.sin(G.time.elapsed * 0.13) * 0.7, 2, dt);
    if (nodes.whip) { const s = clamp(-v.dot(fw) * 0.012, -0.14, 0.14); nodes.whip.rotation.x = damp(nodes.whip.rotation.x, s + Math.sin(G.time.elapsed * 9) * 0.012 * clamp(v.length(), 0.2, 3), 8, dt); nodes.whip.rotation.z = Math.sin(G.time.elapsed * 7.3) * 0.01 * clamp(v.length(), 0.2, 3); }
  }

  // headlights: one real spot, lamp faces glow
  const spot = new THREE.SpotLight(0xfff1dc, 0, 70, 0.62, 0.6, 1.25); spot.position.set(0, 1.0, 1.75); spot.target.position.set(0, -0.6, 14); spot.castShadow = false;
  root.add(spot, spot.target);
  const work = new THREE.PointLight(0xffd9a8, 0, 5, 1.8); work.position.set(0.36, 1.9, 0.75); root.add(work);

  // ---------- drive tick
  const input = { x: 0, y: 0, brake: 0 };
  let sleepT = 0, wasAir = 0, stormT = 0;
  function readInput() {
    input.x = input.y = 0; input.brake = 1;
    const o = api.autopilot; if (o) { input.x = o.x || 0; input.y = o.y || 0; input.brake = o.brake || 0; return; }
    if (!api.driving || !api.enabled) return;
    const c = G.controller?.input ?? {}; const m = c.move ?? { x: 0, y: 0 };
    input.x = clamp(-(m.x || 0), -1, 1); input.y = clamp(m.y || 0, -1, 1);       // move.x + is right; +steer is left
    input.brake = c.brake || c.jump ? 1 : 0;
    const vf = v.dot(fw); if (input.y * vf < -0.5) { input.brake = 0.7 * Math.abs(input.y); input.y = 0; }
  }
  api.update = dt => {
    if (dt > 0) {
      fw.set(0, 0, 1).applyQuaternion(q); readInput();
      const active = api.driving || api.autopilot;
      if (active && (input.x || input.y || !input.brake)) { api.asleep = false; sleepT = 0; }
      if (!api.asleep) {
        acc.t = Math.min(acc.t + dt, 0.1); const h = 1 / 120;
        const preV = v.y; gatherStones(p.x, p.z);
        while (acc.t >= h) { p0.copy(p); q0.copy(q); substep(h, input); acc.t -= h; if ((G.time.frame & 0) === 0) api._o = (api._o || 0) + 1; if (api._o % 4 === 0) obstacles(); }
        if (!isFinite(p.x + p.y + p.z + q.x + v.x + w.x)) { console.error('[rover] state lost, resetting'); api.place(api.pos.x || 14, api.pos.z || 16, api.yaw || 0); }
        sync(acc.t / h);
        const sp = v.length(); api.odometer += sp * dt;
        if (sp < 0.04 && w.length() < 0.04 && !input.y && !api.airborne) { sleepT += dt; if (sleepT > 0.6) { api.asleep = true; v.set(0, 0, 0); w.set(0, 0, 0); p0.copy(p); q0.copy(q); sync(1); } } else sleepT = 0;
        if (api.airborne) wasAir += dt; else { if (wasAir > 0.35) land(-Math.min(0, preV), wasAir); wasAir = 0; }
        contactFx(dt); visuals(dt);
      } else { visuals(dt); for (const e of plumes) if (e) { e.rate = 0; e.on = false; } }
      power(dt);
    }
    api.speed = v.dot(fw.set(0, 0, 1).applyQuaternion(root.quaternion));
    const night = G.sun ? clamp((0.06 - (G.sun.elevation ?? 0.5)) * 8, 0, 1) : 0, on = api.headlights ? 1 : 0;
    api.lightLevel = damp(api.lightLevel, on, 12, dt); 
    spot.intensity = 320 * api.lightLevel; work.intensity = 1.1 * api.lightLevel * night;
    glow('lamp', api.lightLevel * 14); glow('brakelamp', (api.driving && input.brake > 0.2 ? 6 : 0.4) * (api.driving || api.lightLevel > 0.1 ? 1 : 0));
    glow('screen', api.driving ? 0.5 : 0.05);
    if (api.driving) { G.audio?.set?.('roverSpeed', Math.abs(api.speed)); G.audio?.set?.('roverLoad', clamp(Math.abs(input.y) * 0.5 + api.slip * 0.3 + Math.max(0, api.pitch), 0, 1)); if (G.player?.drive) { G.player.drive.steer = api.steer / S.steerMax; G.player.drive.throttle = input.y; } }
    G.props?.tick?.(); camera(dt); hold.pos.copy(api.pos).addScaledVector(left.set(1, 0, 0).applyQuaternion(root.quaternion), G.player?.pos && left.x * (G.player.pos.x - api.pos.x) + left.z * (G.player.pos.z - api.pos.z) < 0 ? -0.8 : 0.8); hold.pos.y += 0.9;
  };
  function glow(name, k) { const m = model?.materials[name]; if (m) m.emissiveIntensity = k; }

  function land(vy, t) {
    const k = clamp(vy / 3, 0.2, 1.5); api.cameraTarget.shake = Math.max(api.cameraTarget.shake, 0.25 * k);
    G.audio?.play?.('land', { pos: api.pos, vol: 0.5 * k, rate: 0.6 }); G.events.emit('roverLand', { t, v: vy });
    for (const wh of wheels) if (wh.contact) G.fx?.burst?.('land', wh.hit.clone(), { scale: 0.8 * k });
  }
  let dustAcc = 0; const plumes = [];
  function contactFx(dt) {
    const sp = Math.abs(v.dot(fw.set(0, 0, 1).applyQuaternion(q)));
    for (const wh of wheels) {
      if (!wh.contact) { wh.hasLast = false; continue; }
      if (!wh.hasLast) { wh.lastHit.copy(wh.hit); wh.hasLast = true; continue; }
      const dx = wh.hit.x - wh.lastHit.x, dz = wh.hit.z - wh.lastHit.z, d = Math.hypot(dx, dz);
      if (d > 0.24) { const s = sp > 0.05 ? 1 / d : 0; if (d < 1.2 && s) G.terrain?.addTrack?.(wh.hit.x, wh.hit.z, dx * s, dz * s, 'wheel'); wh.lastHit.copy(wh.hit); }
      // puffs on hard slip and bumps; the steady plume comes from the emitters below
      wh.dustT += dt * wh.surf.dust * wh.slip * 1.6;
      if (wh.dustT > 1 && dustAcc < 10) { wh.dustT = 0; dustAcc++; t0.copy(fw).multiplyScalar(-Math.sign(wh.om || 1) * (0.4 + wh.slip * 0.5)); t0.y = 0.5 + 0.2 * wh.slip; G.fx?.burst?.('dust', wh.hit, { vel: t0, scale: clamp(0.3 + wh.slip * 0.15, 0.3, 0.9) }); }
    }
    dustAcc = Math.max(0, dustAcc - dt * 12);
    if (G.fx?.emitter) for (let k = 0; k < 4; k++) {   // front and rear corners
      const wh = wheels[k < 2 ? k : k + 2], e = plumes[k] ??= G.fx.emitter('wheel', { pos: wh.hit.clone(), rate: 0, scale: k < 2 ? 0.7 : 1 }); if (!e) continue;
      const rate = wh.contact ? clamp((sp * 0.11 + wh.slip * 0.35) * wh.surf.dust, 0, 1) : 0; e.pos?.copy(wh.hit); e.vel?.copy(v); e.rate = damp(e.rate ?? 0, rate, 10, dt); e.on = e.rate > 0.02;
    }
    if (api._scrape) { if (api._scrape > 0.8) G.audio?.play?.('impact', { pos: api.pos, vol: clamp(api._scrape / 6, 0.1, 0.8), rate: 0.8 }); api._scrape = 0; }
  }

  // ---------- power
  api.dock = new THREE.Vector3(14, 0, 16);
  function power(dt) {
    const sun = clamp(G.sun?.elevation ?? 0.5, 0, 1), clear = 1 - 0.85 * (G.env?.dust ?? 0), sp = Math.abs(api.speed);
    let use = api.driving ? 0.006 : 0.0004; if (api.headlights) use += 0.008;
    if (api.driving && Math.abs(input.y) > 0.05) use += 0.018 * Math.abs(input.y) + sp * 0.0105 * (1 + 2.2 * Math.max(0, api.pitch)) + api.slip * 0.006;
    const atDock = Math.hypot(api.pos.x - api.dock.x, api.pos.z - api.dock.z) < 9;
    let gain = 0; if (sp < 0.2) { gain = 0.11 * sun * clear; if (atDock && (G.survival?.stationPower ?? 1) > 0.02) gain += 0.9; }
    const old = api.battery; api.battery = clamp(api.battery + (gain - use) * dt, 0, 100); api.charging = gain > use + 1e-4 && api.battery < 99.9; api.docked = atDock;
    api.limp = api.battery <= 0.5; api.range = api.battery / 100 * 6200;
    for (const m of [30, 15, 5, 0.5]) if (old > m && api.battery <= m) G.events.emit('roverBattery', { level: api.battery });
  }

  // ---------- chase camera target (controller.js owns the camera, this only says where to look)
  const camYaw = { v: null }; let busy = false;
  function camera(dt) {
    const c = api.cameraTarget; c.active = api.driving || busy; c.speed01 = clamp(Math.abs(api.speed) / S.vmax, 0, 1);
    if (camYaw.v === null) camYaw.v = api.yaw;
    let d = api.yaw - camYaw.v; d = Math.atan2(Math.sin(d), Math.cos(d)); camYaw.v += d * (1 - Math.exp(-3.2 * dt));
    c.yaw = camYaw.v; c.pitch = damp(c.pitch, api.pitch * 0.55, 3, dt);
    c.look.copy(api.pos); c.look.y += 1.45; if (c.pos.distanceToSquared(c.look) > 100 || !dt) c.pos.copy(c.look);
    c.pos.x = damp(c.pos.x, c.look.x, 18, dt); c.pos.z = damp(c.pos.z, c.look.z, 18, dt); c.pos.y = damp(c.pos.y, c.look.y, 7, dt);
    c.dist = 6.2 + 1.5 * c.speed01; c.height = 1.9; c.shake = damp(c.shake, 0, 6, dt);
  }

  // ---------- getting in and out
  const seat = nodes.seat_driver, exits = [nodes.exit_left, nodes.exit_right].filter(Boolean);
  api.exitPoint = () => {
    const out = V(); let best = null;
    for (const e of exits) { e.getWorldPosition(out); out.y = ground(out.x, out.z); normalAt(out.x, out.z, t1); t2.copy(out); t2.y += 0.5; const blocked = pushOut(t2, 0.35) || G.rocks?.collide?.(t2, 0.35); const cost = (1 - t1.y) * 10 + (blocked ? 5 : 0) + (e === exits[0] ? 0 : 0.6); if (!best || cost < best.cost) best = { cost, pos: out.clone() }; }
    return best?.pos ?? api.pos.clone().add(new THREE.Vector3(1.6, 0, 0));
  };
  // the player object is a child of the seat anchor, so boarding is a little path in seat space: ground -> step -> sill -> seat
  const smooth = t => t * t * (3 - 2 * t), PATH = [[1.02, -0.6, 0.42], [0.66, -0.36, 0.40], [0.40, -0.20, 0.28], [0, 0, 0]].map(a => new THREE.Vector3(...a));
  const tween = (secs, fn) => new Promise(r => { let t = 0; fn(0); const off = G.events.on('roverTick', d => { t = Math.min(1, t + d / secs); fn(t); if (t >= 1) { off(); r(); } }); });
  const along = (pts, t, out) => { const n = pts.length - 1, f = Math.min(n - 1e-6, t * n), i = f | 0, k = smooth(f - i); out.lerpVectors(pts[i], pts[i + 1], k); out.y += Math.sin(k * Math.PI) * 0.09 * (i < 2 ? 1 : 0); return out; };
  const nearSide = pos => { root.updateMatrixWorld(true); return root.worldToLocal(t0.copy(pos)).x >= 0 ? 1 : -1; };
  const sidePath = side => side > 0 ? PATH : [new THREE.Vector3(-1.74, -0.6, 0.42), new THREE.Vector3(-1.38, -0.36, 0.40), new THREE.Vector3(-1.12, -0.20, 0.28), PATH[3]];
  api.enter = async () => {
    if (api.driving || busy || !api.enabled) return false; busy = true; hold.busy = true;
    try {
      const P = G.player; G.events.emit('roverEnterStart', api);
      if (P?.seat && seat) {
        const pts = sidePath(nearSide(P.pos)), yaw0 = Math.atan2(Math.sin((P.yaw || 0) - api.yaw), Math.cos((P.yaw || 0) - api.yaw)), first = seat.worldToLocal(P.pos.clone()); if (first.length() < 3) pts[0] = first; else pts[0] = pts[0].clone();
        P.seat(seat); api.cameraTarget.active = true; const o = P.object; let sat = false; P.play('mount', { speed: 1.1, fadeIn: 0.12, lock: true });
await tween(1.95, t => { // 'mount' is two high steps (1.1 s): ground -> step -> sill, then turn and sit
          const k = t < 0.56 ? t / 0.56 * 2 / 3 : 2 / 3 + (t - 0.56) / 0.44 / 3; if (t > 0.42 && !sat) { sat = true; P.play('sit_enter', { start: 0.42, speed: 1.3, fadeIn: 0.28, lock: true }); }
          along(pts, k, o.position); o.rotation.set(0, yaw0 * (1 - smooth(clamp((t - 0.3) / 0.45, 0, 1))), 0);
        });
        o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); P.play('drive', { loop: true, fadeIn: 0.35, lock: true });
      }
      api.driving = true; api.asleep = false; camYaw.v = api.yaw; if ((G.sun?.elevation ?? 1) < 0.05) api.headlights = true;
      G.audio?.play?.('rover_start', { pos: api.pos }); G.audio?.loop?.('rover', true); G.events.emit('roverEnter', api);
    } finally { busy = false; hold.busy = false; }
    return true;
  };
  api.exit = async () => {
    if (!api.driving || busy || Math.abs(api.speed) > 1.2) return false; busy = true; hold.busy = true;
    try {
      api.driving = false; G.audio?.loop?.('rover', false); G.audio?.play?.('rover_stop', { pos: api.pos });
      const P = G.player;
      if (P?.seat && P.seated) {
        const e = api.exitPoint(), end = seat.worldToLocal(e.clone()), pts = [...sidePath(end.x > -0.36 ? 1 : -1)].reverse(); pts[3] = end; const yaw1 = end.x > -0.36 ? Math.PI / 2 : -Math.PI / 2, o = P.object;
        P.play('sit_exit', { speed: 1.3, fadeIn: 0.2, lock: true });
        await tween(1.35, t => { along(pts, t, o.position); o.rotation.set(0, yaw1 * smooth(t), 0); });
        P.seat(null); P.teleport?.(e.x, null, e.z, api.yaw + yaw1); P.enabled = true;
      }
      api.cameraTarget.active = false; G.events.emit('roverExit', api);
    } finally { busy = false; hold.busy = false; }
    return true;
  };
  for (const k of ['key:rover', 'key:interact']) G.events.on(k, () => { if (api.driving) api.exit(); });
  G.events.on('key:lamps', () => { if (api.driving) api.toggleLights(); });
  api.toggleLights = on => { api.headlights = on ?? !api.headlights; G.audio?.play?.('click', { pos: api.pos }); };
  const hold = { id: 'rover', pos: V(), radius: 2.3, label: 'Drive the Mule', hold: 0, anim: null, busy: false, enabled: () => api.enabled && !api.driving && !hold.busy, onUse: () => api.enter() };
  G.interactables.push(hold); api.interactable = hold;
  const inner = api.update; api.update = dt => { if (dt > 0) G.events.emit('roverTick', dt); inner(dt); };

  // cargo: attach any prop to the bed
  api.addCargo = obj => { const i = api.cargo.findIndex(c => !c); if (i < 0) return -1; const a = nodes['cargo_' + i]; if (!a) return -1; a.add(obj); obj.position.set(0, 0, 0); obj.rotation.set(0, 0, 0); api.cargo[i] = obj; return i; };
  api.removeCargo = i => { const o = api.cargo[i]; if (o) { o.removeFromParent(); api.cargo[i] = null; } return o; };
  api.setDust = d => { if (model) model.setDust(d); };
  api.serialize = () => ({ x: p.x, z: p.z, yaw: api.yaw, battery: api.battery, lights: api.headlights });
  api.restore = s => { if (!s) return; api.battery = s.battery ?? api.battery; api.headlights = !!s.lights; api.place(s.x, s.z, s.yaw); };

  const park = G.params?.get('rover')?.split(',').map(Number);
  api.place(park?.[0] || 14, park?.[1] ?? 16, park?.[2] || 0);
  await placeProps(G).catch(e => console.warn('[props]', e));
  G.events.on('ready', () => { if (G.params?.has('drive')) { if (G.params.get('drive') !== 'walk' && G.player?.seat && seat) { G.player.seat(seat); api.driving = true; } else api.enter(); } });
  return api;
}

// grey stand-in so the vehicle can be driven without the model
function standIn(root) {
  const S = SPEC, n = {}, mat = new THREE.MeshStandardMaterial({ color: 0xb8b2a6, roughness: 0.7 }), dark = new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.6 });
  const node = (name, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Group(); o.name = name; o.position.set(x, y, z); parent.add(o); n[name] = o; return o; };
  const box = (par, sx, sy, sz, x, y, z, m = mat) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; par.add(b); return b; };
  const body = node('body', root); box(body, 1.1, 0.16, 3.2, 0, 0.6, 0); box(body, 1.3, 0.06, 1.2, 0, 0.85, -1.05); for (const s of [1, -1]) box(body, 0.5, 0.08, 0.5, s * 0.36, 1.02, 0); for (const s of [1, -1]) for (const z of [0.6, -0.45]) box(body, 0.05, 1.5, 0.05, s * 0.7, 1.45, z, dark); box(body, 1.45, 0.05, 1.1, 0, 2.2, 0.08);
  node('seat_driver', root, 0.36, 0.58, 0.32); node('exit_left', root, 1.5, 0, 0.2); node('exit_right', root, -1.5, 0, 0.2); for (let i = 0; i < 4; i++) node('cargo_' + i, root, i % 2 ? 0.3 : -0.3, 0.9, i < 2 ? -0.75 : -1.35);
  for (let i = 0; i < 6; i++) { const s = i % 2 ? -1 : 1, z = S.axles[i >> 1], dz = i < 4 ? S.armL : -S.armL; const a = node('arm_' + NAMES[i], root, s * 0.6, S.armY, z - dz * (i < 4 ? 1 : 1)); const k = node('knuckle_' + NAMES[i], a, s * (S.hx - 0.6), S.r - S.armY, dz); const w = node('wheel_' + NAMES[i], k); const m = new THREE.Mesh(new THREE.CylinderGeometry(S.r, S.r, S.width, 24).rotateZ(Math.PI / 2), dark); m.castShadow = true; w.add(m); box(w, S.width + 0.02, 0.05, 0.6, 0, 0, 0); }
  return n;
}
