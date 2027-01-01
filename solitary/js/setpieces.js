// Story staging: title camera, opening, relay, beacons, landing, small finds. Uses G.props models when they exist,
// plain procedural stand-ins when they do not. Visual only: nothing here decides story progress.
import * as THREE from 'three';

export async function createSetpieces(G, U) {
  const P = { busy: false }, group = new THREE.Group(); group.name = 'setpieces'; G.scene.add(group);
  const gy = (x, z) => G.terrain?.height?.(x, z) ?? 0, v = (x, y, z) => new THREE.Vector3(x, y, z), M = () => G.missions, S = () => G.survival;
  const rnd = (i => () => (i = (i * 16807) % 2147483647) / 2147483647)(4242);
  const std = (c, r = .7, m = 0, e) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...(e ? { emissive: e, emissiveIntensity: 1 } : {}) });
  const mat = { bone: std(0xc9c0ae), dark: std(0x2b2d30, .6), teal: std(0x0f5e63, .6), alu: std(0x9a9890, .42, .85), ti: std(0xa9a39a, .3, .9), dust: std(0x8d6242, .95), lime: std(0xd7e04a, .5, 0, 0xd7e04a), paper: std(0xd9cfb6, .9) };
  const mesh = (g, m, x = 0, y = 0, z = 0, par) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; par?.add(o); return o; };
  const cyl = (r0, r1, l, n = 14) => new THREE.CylinderGeometry(r0, r1, l, n), box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
  const spawn = name => { try { return G.props?.spawn?.(name) ?? null; } catch { return null; } };
  const node = (o, n) => o?.nodes?.[n] ?? o?.getObjectByName?.(n) ?? null;
  const put = (o, x, z, { y = 0, yaw = 0, tilt = true } = {}) => { o.position.set(x, gy(x, z) + y, z); if (tilt && G.terrain?.normal) { const n = v(0, 1, 0); const r = G.terrain.normal(x, z, n) || n; o.quaternion.setFromUnitVectors(v(0, 1, 0), r); } o.rotateY(yaw); return o; };

  // ------------------------------------------------------------------ stand-in models
  const make = {
    relay_deployed() { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const a = i * 2.094, l = mesh(cyl(.018, .022, 1.35), mat.alu, Math.cos(a) * .32, .58, Math.sin(a) * .32, g); l.rotation.set(Math.sin(a) * .5, 0, -Math.cos(a) * -.5); mesh(cyl(.07, .08, .03), mat.dark, Math.cos(a) * .64, .02, Math.sin(a) * .64, g); }
      mesh(cyl(.028, .028, .5), mat.alu, 0, 1.28, 0, g); const az = new THREE.Group(); az.position.y = 1.52; g.add(az); mesh(box(.2, .16, .16), mat.bone, 0, 0, 0, az); const elv = new THREE.Group(); elv.position.y = .1; az.add(elv);
      const pts = Array.from({ length: 12 }, (_, i) => new THREE.Vector2(i / 11 * .3, (i / 11) ** 2 * .085)); const d = mesh(new THREE.LatheGeometry(pts, 40), new THREE.MeshStandardMaterial({ color: 0xcfc8ba, roughness: .5, metalness: .2, side: THREE.DoubleSide }), 0, 0, .08, elv); d.rotation.x = Math.PI / 2; const f = mesh(cyl(.02, .03, .08), mat.dark, 0, 0, .33, elv); f.rotation.x = Math.PI / 2; for (let i = 0; i < 3; i++) { const a = i * 2.094 + .5, r = mesh(cyl(.004, .004, .3, 6), mat.dark, Math.cos(a) * .14, Math.sin(a) * .14, .24, elv); r.lookAt(v(0, 0, 1)); r.rotation.x += Math.PI / 2; }
      const b = mesh(box(.34, .22, .24), mat.teal, .3, .13, .42, g); mesh(box(.06, .02, .02), mat.lime, 0, .06, .125, b); g.nodes = { dish_az: az, dish_el: elv }; return g; },
    relay_packed() { const g = new THREE.Group(); mesh(box(.36, .52, .2), mat.bone, 0, 0, 0, g); for (const x of [-.2, .2]) mesh(cyl(.03, .03, .95), mat.alu, x, .05, .02, g); const d = mesh(cyl(.26, .26, .05, 32), mat.teal, 0, .06, -.13, g); d.rotation.x = Math.PI / 2; return g; },
    pad_beacon() { const g = new THREE.Group(); mesh(cyl(.09, .12, .1), mat.dark, 0, .05, 0, g); mesh(cyl(.035, .035, .34), mat.alu, 0, .26, 0, g); const l = mesh(cyl(.055, .055, .1, 18), new THREE.MeshStandardMaterial({ color: 0xd7e04a, emissive: 0xd7e04a, emissiveIntensity: 0, roughness: .3 }), 0, .47, 0, g); g.nodes = { beacon_light: l }; return g; },
    clay_bag() { const g = new THREE.Group(), s = new THREE.SphereGeometry(.24, 18, 12); const p = s.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + .1 * Math.sin(p.getY(i) * 30)), Math.max(-.11, p.getY(i) * .62), p.getZ(i) * .8); s.computeVertexNormals(); mesh(s, mat.dust, 0, .12, 0, g); mesh(cyl(.05, .07, .08), mat.teal, .2, .16, 0, g).rotation.z = 1.2; return g; },
    debris(i) { const g = new THREE.Group(); const m = [mat.bone, mat.alu, mat.teal]; for (let k = 0; k < 4; k++) { const o = mesh(k ? box(.15 + rnd() * .5, .02 + rnd() * .1, .1 + rnd() * .4) : box(.9, .025, .6), m[(i + k) % 3], (rnd() - .5) * .8, .08 + rnd() * .16, (rnd() - .5) * .7, g); o.rotation.set((rnd() - .5) * 1.2, rnd() * 6, (rnd() - .5) * 1.1); } return g; },
    wayfarer() { const g = new THREE.Group(); mesh(cyl(1.7, 2.4, 2.6, 32), mat.bone, 0, 4.1, 0, g); mesh(new THREE.SphereGeometry(1.7, 32, 14, 0, 7, 0, 1.4), mat.bone, 0, 5.4, 0, g); mesh(cyl(2.45, 2.45, .3, 32), mat.teal, 0, 2.9, 0, g); for (let i = 0; i < 4; i++) { const a = i * 1.5708 + .785, l = mesh(cyl(.09, .11, 3.4), mat.alu, Math.cos(a) * 2.7, 1.6, Math.sin(a) * 2.7, g); l.rotation.set(-Math.sin(a) * .42, 0, Math.cos(a) * .42); mesh(cyl(.5, .55, .1, 20), mat.dark, Math.cos(a) * 3.4, .06, Math.sin(a) * 3.4, g); const e = mesh(cyl(.22, .42, .7, 20), mat.dark, Math.cos(a) * .95, 2.4, Math.sin(a) * .95, g); e.name = 'engine_' + i; } return g; },
    tube() { const g = new THREE.Group(); mesh(cyl(.012, .012, .15), mat.ti, 0, .02, 0, g).rotation.z = Math.PI / 2; mesh(cyl(.016, .016, .02), mat.dark, .076, .02, 0, g).rotation.z = Math.PI / 2; g.scale.setScalar(1.6); return g; },
    note() { const g = new THREE.Group(); mesh(box(.16, .004, .11), mat.paper, 0, .035, 0, g).rotation.set(.12, .4, .05); const s = new THREE.DodecahedronGeometry(.07, 1); s.scale(1.3, .7, 1); mesh(s, std(0x4a4540, .95), .04, .06, .01, g); return g; },
    cairn() { const g = new THREE.Group(); let y = 0; for (const [r, hgt] of [[.42, .26], [.33, .2], [.27, .19], [.2, .15], [.12, .1]]) { const s = new THREE.IcosahedronGeometry(r, 3), p = s.attributes.position, k = rnd() * 9; for (let i = 0; i < p.count; i++) { const x = p.getX(i), yy = p.getY(i), z = p.getZ(i), n = 1 + .09 * Math.sin(x * 9 + k) * Math.cos(z * 11 + k) + .05 * Math.sin(yy * 23 + k); p.setXYZ(i, x * n, yy / r * hgt * .62 * n, z * n * .86); } s.computeVertexNormals(); const o = mesh(s, std([0x5a4e45, 0x6d5644, 0x4b4642][Math.floor(rnd() * 3)], .96), (rnd() - .5) * .06, y + hgt * .5, (rnd() - .5) * .06, g); o.rotation.y = rnd() * 6; y += hgt * .96; } return g; },
    stake() { const g = new THREE.Group(); mesh(cyl(.012, .012, 1.1, 8), mat.alu, 0, .5, 0, g); const f = mesh(box(.2, .12, .004), mat.lime.clone(), .1, .98, 0, g); f.material.emissiveIntensity = .05; return g; },
  };
  const build = (name, ...a) => spawn(name) ?? standin(name, ...a); const standin = (name, ...a) => { const o = make[name](...a); o.userData.standin = true; return o; };

  // ------------------------------------------------------------------ things on the ground
  const items = {}; let built = false, relay = null, pack = null, packOff = null, cable = null, ship = null, bags = [], lights = [], cells = [];
  function buildAll() {
    if (built || !M()) return; built = true; const site = M().site;
    for (const f of M().FINDS) { const it = G.interactables.find(k => k.id === f.id); if (!it) continue; const o = f.kind === 'tube' ? make.tube() : make.note(); put(o, it.pos.x, it.pos.z, { y: .005, yaw: rnd() * 6 }); group.add(o); items[f.id] = o; }
    site.clay.forEach((c, i) => { const s = make.stake(); put(s, c.x + 1.6, c.z + .6, { tilt: false, yaw: rnd() * 6 }); group.add(s); });
    group.add(put(make.cairn(), -97, 85.2, { tilt: false }));
    for (let i = 0; i < 5; i++) { const it = G.interactables.find(k => k.id === 'debris_' + i); if (!it) continue; const o = spawn('debris_' + i) ?? make.debris(i); put(o, it.pos.x, it.pos.z, { yaw: rnd() * 6 }); group.add(o); items['debris_' + i] = o; }
    for (let i = 0; i < 6; i++) { const it = G.interactables.find(k => k.id === 'beacon_' + i); if (!it) continue; const o = build('pad_beacon'); o.traverse(m => { if (m.isMesh && m.material.emissive && /beacon|lamp/.test(m.material.name + m.name + (m.parent?.name ?? ''))) { m.material = m.material.clone(); (o.lit ??= []).push(m.material); } }); if (!o.lit && o.nodes?.beacon_light?.material) o.lit = [o.nodes.beacon_light.material]; put(o, it.pos.x, it.pos.z, { tilt: false }); group.add(o); items['beacon_' + i] = o; }
    if (M().PANTRY) { const o = spawn('crate'); if (o) { put(o, M().PANTRY.x, M().PANTRY.z, { y: -.22, yaw: .7 }); group.add(o); items.pantry = o; } }
    for (const c of M().CORES ?? []) { const p = M().posOf(c.id); if (!p) continue; const o = make.stake(); put(o, p.x + .5, p.z + .3, { tilt: false, yaw: rnd() * 6 }); group.add(o); items[c.id] = o; }
    if (M().SOUNDER) { // the first crew's ground sounder: transmitter on a tripod, hammer plate, battery box, reel, and a cable down into the bowl
      const s = M().SOUNDER, g = new THREE.Group(), dir = v(.958, 0, .285), at = (dx, dz) => v(s.x + dx, gy(s.x + dx, s.z + dz), s.z + dz), c = at(0, 0), hub = c.clone().add(v(0, .82, 0));
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + .4, f = at(Math.cos(a) * .52, Math.sin(a) * .52), m = mesh(cyl(.018, .024, hub.distanceTo(f)), mat.alu, 0, 0, 0, g); m.position.copy(hub).lerp(f, .5); m.quaternion.setFromUnitVectors(v(0, 1, 0), hub.clone().sub(f).normalize()); }
      const body = new THREE.Group(); body.position.copy(hub); body.rotation.y = .5; g.add(body); mesh(box(.46, .3, .34), mat.bone, 0, .16, 0, body); mesh(box(.48, .035, .36), mat.dust, 0, .325, 0, body); for (let i = 0; i < 5; i++) mesh(box(.03, .2, .05), mat.dark, -.16 + i * .08, .16, -.19, body); const amp = spawn('circuit'); if (amp) { amp.position.set(0, .06, .19); body.add(amp); } mesh(cyl(.02, .02, .1), mat.teal, .26, .1, 0, body).rotation.z = Math.PI / 2;
      const pl = at(.95, -.5); mesh(cyl(.24, .26, .05, 32), mat.ti, pl.x, pl.y + .03, pl.z, g); mesh(cyl(.07, .07, .42), mat.dark, pl.x, pl.y + .26, pl.z, g);
      const add = (n, dx, dz, y, yaw) => { const o = spawn(n); if (o) { put(o, s.x + dx, s.z + dz, { y, yaw }); g.add(o); } return o; }; const bx = add('crate', -1.5, .9, -.03, .8), lid = node(bx, 'crate_lid'); if (lid) lid.rotation.x = -1.9; cells = []; for (let i = 0; i < 3; i++) { const o = add('battery_cell', -.95 + i * .2, 1.25 + (i % 2) * .16, 0, i * 2); if (o) cells.push(o); } add('cable_spool', 1.1, .8, 0, .3);
      const run = [hub.clone().add(v(.12, .02, .05)), at(.35, .3).add(v(0, .03, 0))]; for (let k = 1; k < 13; k++) { const d = k * 3.4 + 1, w = Math.sin(k * 1.7) * .7; run.push(at(dir.x * d - dir.z * w, dir.z * d + dir.x * w).add(v(0, .025, 0))); } mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(run), 120, .013, 5), mat.dark, 0, 0, 0, g);
      group.add(g); G.colliders?.push({ type: 'cyl', x: s.x, z: s.z, r: .55, y0: c.y - 1, y1: c.y + 1.4 }); }
    relay = build('relay_deployed'); put(relay, site.relaySite.x, site.relaySite.z, { tilt: false, yaw: 0 }); group.add(relay);
  }
  let relayYaw = 0;
  P.sync = () => { // match visuals to story state
    if (!M()?.state) return; buildAll(); if (!built) return; const st = M().state, f = st.flags;
    for (const x of M().FINDS) if (items[x.id]) items[x.id].visible = !st.found.includes(x.id);
    for (let i = 0; i < 5; i++) if (items['debris_' + i]) items['debris_' + i].visible = !!st.debris[i] && (st.running || G.shot);
    for (let i = 0; i < 6; i++) if (items['beacon_' + i]) items['beacon_' + i].visible = !!st.beacons[i];
    if (items.pantry) items.pantry.visible = !!f.pantry; for (const c of M().CORES ?? []) if (items[c.id]) items[c.id].visible = !!f.pantry;
    for (const o of cells) o.visible = !f.cellsTaken;
    relay.visible = !!f.relayUp; const carry = !!G.inventory?.count?.('relay') && !S()?.seated;
    if (carry && !packOff) { pack ??= build('relay_packed'); try { packOff = G.player?.attach?.(pack, 'back', pack.userData.standin ? { pos: [0, 0, -.13] } : undefined) ?? null; } catch (e) { console.warn(e); } } else if (!carry && packOff) { try { packOff(); } catch { /* gone */ } pack?.removeFromParent(); packOff = null; }
    const n = Math.min(4, Math.ceil((G.inventory?.bed?.clay || 0) / 2)); while (bags.length < n) { const b = build('clay_bag'); if ((G.rover?.addCargo?.(b) ?? -1) < 0) break; bags.push(b); } while (bags.length > n) { const b = bags.pop(), i = G.rover?.cargo?.indexOf?.(b) ?? -1; if (i >= 0) G.rover.removeCargo(i); else b.removeFromParent(); }
    if (S()?.st.linked && !cable && G.rover?.pos) { const a = v(G.rover.pos.x, G.rover.pos.y + .75, G.rover.pos.z), b = v(-7.3, .8, 2.4), pts = [a]; for (let k = 1; k < 9; k++) { const q = a.clone().lerp(b, k / 9); q.x += Math.sin(k * 1.9) * .5; q.z += Math.cos(k * 1.4) * .5 + 5.5 * Math.sin(k / 9 * Math.PI); q.y = gy(q.x, q.z) + .03; pts.push(q); } pts.push(b); cable = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, .018, 6), mat.dark, 0, 0, 0, group); } else if (!S()?.st.linked && cable) { cable.removeFromParent(); cable.geometry.dispose(); cable = null; }
  };
  P.aimDish = (az, elv) => { if (!relay) return; const a = node(relay, 'dish_az'), e = node(relay, 'dish_el'); const yaw = Math.atan2(Math.sin(az * Math.PI / 180), -Math.cos(az * Math.PI / 180)); if (a) a.rotation.y = yaw; if (e) e.rotation.x = -elv * Math.PI / 180; };
  P.dishCam = on => { const C = G.controller; if (!C?.cine || !relay || G.shot && !on) return; if (!on) { if (dc) { dc = false; C.cine(null); } return; } if (dc) return; dc = true; const p = relay.position, d = v(Math.sin(312 * Math.PI / 180), 0, -Math.cos(312 * Math.PI / 180)), s = v(-d.z, 0, d.x), a = p.clone().addScaledVector(d, -2.5).addScaledVector(s, .95).add(v(0, 1.75, 0)), l = p.clone().addScaledVector(d, 30).add(v(0, 13, 0)); C.cine([{ t: 0, pos: a, look: l, fov: 50 }, { t: 40, pos: a.clone().addScaledVector(s, -.5), look: l, fov: 48 }], { loop: false, blendOut: 1.2 }); };
  let dc = false;

  // ------------------------------------------------------------------ title camera
  P.titleCam = on => {
    const C = G.controller; if (!on) { if (P.titleOn) { P.titleOn = false; C?.cine?.(null); if (G.time.scale === .12) G.time.scale = 1; } return; } P.titleOn = true; if (!C?.cine) return;
    if (!G.params.has('hour')) G.time.hour = 17.1; try { G.player?.teleport?.(-6.5, null, 21, .5); G.sky?.refresh?.(); } catch (e) { console.warn(e); } if (G.player) G.player.enabled = false;
    G.time.scale = .12; const g = (x, z, h2) => [x, gy(x, z) + h2, z];
    C.cine([{ t: 0, pos: g(-13, 33.5, 1.15), look: [1.5, 2.3, 2], fov: 42 }, { t: 45, pos: g(-7.5, 35, 1.5), look: [2.5, 2.2, 2], fov: 42 }, { t: 90, pos: g(-13, 33.5, 1.15), look: [1.5, 2.3, 2], fov: 42 }], { loop: true, hand: .5, blendOut: 0 }).catch?.(() => {});
  };

  // ------------------------------------------------------------------ the opening. About 20 s, any key skips.
  let clock = 0, waits = [], skipped = false; const wait = s => skipped ? Promise.resolve() : new Promise(r => waits.push({ t: clock + s, r }));
  P.skip = () => { skipped = true; for (const w of waits.splice(0)) w.r(); };
  const anyKey = e => { if (P.busy && ['Space', 'Enter', 'Escape', 'KeyE'].includes(e.code)) P.skip(); };
  addEventListener('keydown', anyKey); addEventListener('pointerdown', () => { if (P.busy && clock > 1.2) P.skip(); });
  const note = document.createElement('p'); note.style.cssText = 'position:absolute;right:28px;bottom:22px;font-size:14px;color:rgba(241,234,220,.7);z-index:9;text-shadow:0 1px 4px rgba(19,12,8,.9)';
  P.intro = async diff => {
    const C = G.controller, pl = G.player, post = o => G.post?.set?.(o); P.busy = true; skipped = false; clock = 0; waits = []; U.sync();
    note.textContent = document.body.classList.contains('touch') ? 'Tap to skip' : 'Space to skip'; U.root.append(note);
    const sp = [-11, 34]; G.time.scale = 0; G.time.sol = 212; if (!G.params.has('hour')) G.time.hour = 13.4; if (G.env) G.env.dust = 0; G.sky?.refresh?.();
    // the station as it was a minute ago
    const W = (a, b) => { try { G.world?.setState?.(a, b); } catch { /* world not there */ } }; for (let i = 0; i < 8; i++) W('panel_' + i, 'ok'); for (let i = 0; i < 3; i++) W('breach_' + i, 'patched'); W('mast', 'up'); for (let i = 0; i < 6; i++) W('planter_' + i, .8);
    try {
      if (C?.cine && pl) {
        pl.enabled = false; pl.teleport(sp[0], null, sp[1], Math.PI * .93); const h0 = gy(sp[0], sp[1]);
        // calm for two seconds, then the streak (1.7 s), the flash, the boom 1.5 s behind it, and the pieces landing
        G.audio?.music?.('calm'); C.cine([{ t: 0, pos: [sp[0] + 4.4, h0 + 1.25, sp[1] + 5.2], look: [sp[0] - .2, h0 + 1.75, sp[1] - 2], fov: 40 }, { t: 2.4, pos: [sp[0] + 4.1, h0 + 1.2, sp[1] + 5.0], look: [sp[0] - .2, h0 + 1.95, sp[1] - 2], fov: 40 }, { t: 4.4, pos: [sp[0] + 3.7, h0 + 1.05, sp[1] + 4.7], look: [sp[0], h0 + 2.9, sp[1] - 4], fov: 46 }, { t: 9, pos: [sp[0] + 3.5, h0 + 1.0, sp[1] + 4.5], look: [sp[0] + .2, h0 + 2.3, sp[1] - 4], fov: 48 }], { blendOut: 0 }); G.post?.cut?.();
        pl.play?.('wrist_check'); await wait(2.2); pl.stop?.(); pl.play?.('look_up', { hold: true }); G.fx?.airburst?.(v(-60, 0, -40)); await wait(1.7); C.addTrauma?.(.25); await wait(1.5); C.addTrauma?.(1); pl.stop?.(); pl.play?.('stumble');
        await wait(1.0); C.addTrauma?.(1); W('mast', 'fallen'); for (const i of [1, 2, 4, 6, 7]) W('panel_' + i, 'scattered'); await wait(.55); post({ fade: 1, fadeColor: [.02, .013, .009] }); G.audio?.play?.('impact'); await wait(1.5);
      }
    } catch (e) { console.warn('[intro]', e); }
    M().newGame(diff); W('mast', 'fallen'); G.time.scale = 1; P.sync(); G.audio?.music?.(null); post({ fade: 1, damage: .8 }); G.audio?.play?.('alarm_low');
    try {
      if (C?.cine && pl) {
        pl.enabled = false; const p = pl.pos, yaw = pl.yaw, f = v(Math.sin(yaw), 0, Math.cos(yaw)), s = v(f.z, 0, -f.x), at = (a, b, c) => p.clone().addScaledVector(f, a).addScaledVector(s, b).add(v(0, c, 0));
        // wake_up is 11 s at normal speed: face down, hands under at 5.4, on her feet at 9.2
        const sp1 = 1.35, a = pl.play?.('wake_up', { hold: false, speed: sp1 }); C.cine([{ t: 0, pos: at(1.5, 1.35, .42), look: at(.35, 0, .28), fov: 38 }, { t: 3.4, pos: at(1.45, 1.6, .6), look: at(.25, 0, .5), fov: 40 }, { t: 5.6, pos: at(.6, 2.3, 1.15), look: at(.1, 0, 1.0), fov: 44 }, { t: 8.2, pos: at(-2.7, -.6, 1.72), look: at(6, -.1, 1.55), fov: 52 }], { blendOut: .9 }); G.post?.cut?.();
        for (let k = 0; k < 16 && !skipped; k++) { post({ fade: 1 - (k + 1) / 16 }); await wait(.11); } post({ fade: 0 }); M().debug.say('wake0'); await wait(2.6); G.audio?.play?.('alarm'); M().debug.say('wake1'); await wait(3.6); if (skipped) pl.stop?.(); else await Promise.race([a?.done ?? null, wait(1.2)]);
      }
    } catch (e) { console.warn('[intro]', e); }
    post({ fade: 0 }); C?.cine?.(null); if (pl) { pl.enabled = true; } if (C) { C.yaw = G.player.yaw; C.pitch = .12; } note.remove(); P.busy = false; if (skipped) { M().debug.say('wake1'); } U.sync();
  };

  // ------------------------------------------------------------------ wayfarer comes down
  G.events.on('cine', c => { if (c?.id !== 'landing') return; const C = G.controller, p = G.player?.pos; if (!C?.cine || !p || !c.pos) return; const pad = v(c.pos.x, gy(c.pos.x, c.pos.z), c.pos.z), d = v(p.x - pad.x, 0, p.z - pad.z).normalize(), eye = pad.clone().addScaledVector(d, 58); eye.y = gy(eye.x, eye.z) + 1.7; P.landCam = { obj: new THREE.Object3D(), eye }; P.landCam.obj.position.copy(pad).y += 120; group.add(P.landCam.obj); if (G.player) G.player.enabled = false; U.hideHud(true); G.player?.play?.('look_up', { hold: true }); C.cine([{ t: 0, pos: eye, look: P.landCam.obj, fov: 44 }, { t: 15, pos: eye.clone().add(v(0, .1, 0)), look: P.landCam.obj, fov: 36 }, { t: 21, pos: eye.clone().add(v(0, .2, 0)), look: P.landCam.obj, fov: 34 }], { blendOut: 1.5 }); });
  function landing(dt) {
    const st = M()?.state; const show = st && (st.landing != null || (st.flags.landed && st.flags.burn !== 'no')); if (!show) { if (ship) ship.visible = false; return; }
    if (!ship) { ship = G.props?.wayfarer ?? make.wayfarer(); group.add(ship); } const pad = v(-70, gy(-70, 60), 60); ship.visible = true; let y = 0, thr = 0;
    if (st.landing != null && st.landing <= 8) { const r = G.fx?.landing?.(st.landing, pad); const t = st.landing; y = r?.y ?? (t < 0 ? .5 * 1.9 * t * t * 1.6 : 0); thr = r?.throttle ?? (t < 0 ? 1 : 0); G.audio?.loop?.('retro', t < .4, { pos: pad }); G.audio?.set?.('throttle', thr); if (r?.shake) G.controller?.addTrauma?.(r.shake * dt * 2); }
    ship.position.set(pad.x, pad.y + y, pad.z); ship.traverse(o => { if (o.isMesh && /engine_glow/.test(o.material?.name ?? '')) o.material.emissiveIntensity = thr * 12; });
    if (P.landCam) P.landCam.obj.position.set(pad.x, pad.y + y + 3.4, pad.z);
  }
  G.events.on('touchdown', () => { G.fx?.landing?.(null); G.audio?.loop?.('retro', false); G.player?.stop?.(); if (G.player) G.player.enabled = true; setTimeout(() => { G.controller?.cine?.(null); U.hideHud(false); P.landCam?.obj.removeFromParent(); P.landCam = null; }, 600); });
  G.events.on('missionsReset', () => { if (G.fx?.landing && !M()?.state?.landing) try { G.fx.landing(null); } catch { /* fine */ } P.sync(); });
  G.events.on('use', () => setTimeout(P.sync, 30)); G.events.on('crafted', () => setTimeout(P.sync, 30)); G.events.on('restored', () => { if (G.player) { G.player.dead = false; G.player.stop?.(); } setTimeout(P.sync, 30); });
  G.events.on('ready', () => { G.missions && P.sync(); });

  let t = 0, jet = null; const gp = v(0, 0, 0), gd = v(0, 0, 0);
  // doors that swing, and the tool in her hand while she works
  const ease = (o, ax, to, dt, k = 1.6) => { if (o) o.rotation[ax] += clamp1(to - o.rotation[ax], k * dt); }, clamp1 = (d, m) => Math.max(-m, Math.min(m, d));
  const doors = dt => { const st = M().state, pl = G.props?.placed; if (pl) for (let i = 0; i < 3; i++) ease(node(pl['pod_' + i], 'pod_door'), 'y', st.pods[i] ? 2 : 0, dt); if (items.pantry) ease(node(items.pantry, 'crate_lid'), 'x', st.flags.pantry === 2 ? -1.9 : 0, dt); if (ship?.visible) ease(G.props?.wayfarerNodes?.hatch ?? node(ship, 'hatch'), 'y', st.flags.landed && st.landing == null | st.landing > 5 ? -1.8 : 0, dt, .5); };
  const TOOL = [[/^clay_/, () => G.inventory?.tools?.drill ? 'drill' : 'scoop'], [/^core_/, () => 'drill'], [/^beacon_/, () => 'hammer'], [/^mast$/, () => 'welder'], [/^sounder$/, () => M().state.flags.pinged ? 'welder' : null], [/^breach_/, () => 'patch_roll']], cache = {}; let held = null, heldOff = null, rest = 0;
  const hands = dt => { const p = G.controller?.prompt, want = p && p.progress > 0 && p.hold > .3 ? TOOL.find(k => k[0].test(p.id))?.[1]() ?? null : null; if (want) rest = .25; else if ((rest -= dt) > 0) return; if (want === held) return; if (heldOff) { try { heldOff(); } catch { /* gone */ } cache[held]?.removeFromParent(); heldOff = null; } held = want; if (want) { const o = cache[want] ??= spawn(want); if (o) heldOff = G.player?.attach?.(o, 'handR') ?? null; } };
  const gloveJet = () => { // the leak you can see: ice crystals spraying from the left glove until it is sealed
    const on = !G.shot && S()?.s.integrity < 60 && M()?.state?.running && M().state.idx === 0 && !S().dead; if (!on) { if (jet) { jet.stop?.(); jet = null; } return; }
    const b = G.player?.bone?.('hand.L'); if (!b) return; b.getWorldPosition(gp); const y = G.player.yaw; gd.set(Math.cos(y) * .9, .35, -Math.sin(y) * .9); jet ??= G.fx?.emitter?.('vent', { pos: gp, dir: gd, rate: .8, scale: .35 }) ?? null; if (jet) { jet.pos?.copy?.(gp); jet.dir?.copy?.(gd); } };
  P.update = dt => {
    for (let i = waits.length - 1; i >= 0; i--) if (waits[i].t <= clock) waits.splice(i, 1)[0].r(); clock += dt || G.time.dt;
    if (dt) gloveJet(); if (!built) return; if ((t += dt) > .5) { t = 0; P.sync(); if (!P.titleOn && !P.busy && G.time.scale === .12) G.time.scale = 1; }
    if (dt) { landing(dt); if (M().state) { doors(dt); hands(dt); } } const st = M().state; if (st.beacons.some(b => b)) { const ph = G.time.elapsed; for (let i = 0; i < 6; i++) for (const m of items['beacon_' + i]?.lit ?? []) m.emissiveIntensity = (Math.sin(ph * 3.1 - i * .5) > .2 ? 14 : 1.2); }
  };
  return P;
}
