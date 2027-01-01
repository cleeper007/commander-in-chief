// Input, movement physics, camera rig and interaction prompts. API documented in docs/NOTES-player.md
import * as THREE from 'three';
import { wrapPi } from './astronaut.js';

const V3 = THREE.Vector3, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const GRAVITY = 3.71;
const RADIUS = 0.36, HEIGHT = 1.95, STEP = 0.42;

export async function createController(G) {
  const P = G.player, cam = G.camera, dom = G.renderer.domElement;
  const load = (k, d) => { try { const v = localStorage.getItem('solitary.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const input = { move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, run: false, walk: false, jump: false, jumpHeld: false, crouch: false, interact: false, brake: 0, aim: false, source: 'kbm' };
  const C = { input, invertY: load('invertY', false), sensitivity: load('sensitivity', 1), shake: load('shake', 1), enabled: true, locked: false, mode: 'follow', yaw: 0, pitch: 0.12, shoulder: 1, zoom: 1, focus: null, prompt: null, speedScale: 1 };

  // ================================================================ input
  const keys = new Set(), pressed = new Set();
  const uiOpen = () => G.paused || G.ui?.isOpen?.() || C.uiOpen;
  const EMIT = { KeyF: 'wrist', KeyL: 'lamps', Tab: 'inventory', KeyI: 'inventory', KeyM: 'map', KeyR: 'rover', KeyP: 'photo', Escape: 'pause', KeyH: 'help', KeyJ: 'log', KeyV: 'shoulder', KeyE: 'interact' };
  const isTyping = e => /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '');
  addEventListener('keydown', e => {
    if (isTyping(e)) return; if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code) && !uiOpen()) e.preventDefault(); if (e.code === 'Tab') e.preventDefault();
    if (e.repeat) return; keys.add(e.code); pressed.add(e.code); input.source = 'kbm';
    const n = EMIT[e.code]; if (n) act(n);
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); drag = null; stick.id = null; stick.x = stick.y = 0; });
  function act(name) {
    G.events.emit('key:' + name);
    if (name === 'lamps') { if (!P.seated && P.enabled) P.setLamps(!P.lamps); }
    else if (name === 'shoulder') C.shoulder *= -1;
    else if (name === 'photo') photo(!C.photoOn);
    else if (name === 'wrist' && !P.busy && !P.seated && P.enabled && !uiOpen()) { if (P.action === 'wrist_check') P.stop(); else P.play('wrist_check'); }
  }
  C.act = act;

  let drag = null, asking = false;
  // Mouse look has two modes. Captured: a click hides the pointer and movement turns the camera without limit.
  // Free (before the first click, or wherever the browser refuses capture): moving the pointer turns the camera, and resting it near an edge keeps turning.
  const ptr = { x: 0, y: 0, in: false, armed: false }; C.pointer = ptr;
  const wantLock = () => { if (C.photoOn || C.locked || asking || !dom.requestPointerLock) return; asking = true; const done = () => { asking = false; }; try { const p = dom.requestPointerLock(); p?.then ? p.then(done, done) : setTimeout(done, 300); } catch { done(); } };
  document.addEventListener('pointerlockchange', () => { asking = false; C.locked = document.pointerLockElement === dom; ptr.in = ptr.armed = false; if (!C.locked) { drag = null; input.aim = false; G.events.emit('pointerunlock'); } });
  document.addEventListener('pointerlockerror', () => { asking = false; });
  dom.addEventListener('contextmenu', e => e.preventDefault());
  dom.addEventListener('mousedown', e => { if (e.button === 2) input.aim = true; if (uiOpen()) return; dom.focus?.(); drag = { x: e.clientX, y: e.clientY, b: e.button }; if (e.button === 0) wantLock(); });
  addEventListener('click', e => { if (e.detail && e.target !== dom) setTimeout(() => { if (G.started && !uiOpen()) wantLock(); }, 0); }); // Resume, New game: straight back to mouse look
  addEventListener('mouseup', e => { if (e.button === 2) input.aim = false; drag = null; });
  document.documentElement.addEventListener('mouseleave', () => { ptr.in = false; });
  addEventListener('mousemove', e => {
    if (C.locked) { if (!uiOpen()) addLook(e.movementX, e.movementY); return; }
    const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y, had = ptr.in; ptr.x = e.clientX; ptr.y = e.clientY; ptr.in = true;
    if (uiOpen() && !C.photoOn) { ptr.armed = false; return; }
    if (Math.abs(ptr.x / innerWidth - .5) < .3 && Math.abs(ptr.y / innerHeight - .5) < .3) ptr.armed = true; // edges only count once the pointer has been in the middle, so a click on a menu button never spins the view
    if (had && (drag || !C.photoOn) && !document.body.classList.contains('touch')) addLook(dx, dy, 1.6);
  });
  function edgeLook(dt) {
    if (C.locked || !ptr.in || !ptr.armed || drag || C.photoOn || uiOpen() || !document.hasFocus()) return;
    const e = (v, w) => { const a = (Math.abs(v - .5) - (.5 - w)) / w; return a > 0 ? Math.sign(v - .5) * Math.min(1, a) ** 1.5 : 0; }, x = e(ptr.x / innerWidth, .16), y = e(ptr.y / innerHeight, .1);
    if (x || y) addLook(x * 650 * dt, y * 320 * dt);
  }
  dom.addEventListener('wheel', e => { e.preventDefault(); if (C.photoOn) C.ph.dist = clamp(C.ph.dist * Math.exp(e.deltaY * .001), .7, 30); else C.zoom = clamp(C.zoom * Math.exp(e.deltaY * .0008), .55, 1.9); }, { passive: false });
  function addLook(dx, dy, k = 1) { if (Math.abs(dx) > 400 || Math.abs(dy) > 400) return; input.look.x += dx * .0023 * C.sensitivity * k; input.look.y += dy * .0021 * C.sensitivity * k * (C.invertY ? -1 : 1); idleLook = 0; }
  C.addLook = addLook;
  // touch: left half = floating stick, right half = look. UI may also call C.press('jump') / C.hold('interact', bool) from drawn buttons.
  const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0, r: 56 }, look = { id: null, x: 0, y: 0 }, held = new Set(); C.stick = stick;
  dom.addEventListener('touchstart', e => { input.source = 'touch'; e.preventDefault(); for (const t of e.changedTouches) { if (t.clientX < innerWidth * .45 && stick.id === null) Object.assign(stick, { id: t.identifier, x0: t.clientX, y0: t.clientY, x: 0, y: 0 }); else if (look.id === null) Object.assign(look, { id: t.identifier, x: t.clientX, y: t.clientY }); } }, { passive: false });
  dom.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) { if (t.identifier === stick.id) { let x = (t.clientX - stick.x0) / stick.r, y = (t.clientY - stick.y0) / stick.r; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = y; } else if (t.identifier === look.id) { addLook(t.clientX - look.x, t.clientY - look.y, 2.2); look.x = t.clientX; look.y = t.clientY; } } }, { passive: false });
  const tEnd = e => { for (const t of e.changedTouches) { if (t.identifier === stick.id) { stick.id = null; stick.x = stick.y = 0; } if (t.identifier === look.id) look.id = null; } };
  dom.addEventListener('touchend', tEnd); dom.addEventListener('touchcancel', tEnd);
  C.press = n => { if (n === 'jump') jumpBuf = .18; else act(n); };
  C.hold = (n, v) => { v ? held.add(n) : held.delete(n); };
  let padPrev = [];
  function gamepad(dt) {
    const gp = navigator.getGamepads?.().find?.(g => g && g.connected && g.mapping === 'standard'); if (!gp) return null;
    const dz = (x, y) => { const l = Math.hypot(x, y); if (l < .16) return [0, 0]; const k = (l - .16) / .84 / l; return [x * k, y * k]; };
    const [lx, ly] = dz(gp.axes[0], gp.axes[1]), [rx, ry] = dz(gp.axes[2], gp.axes[3]), b = i => gp.buttons[i]?.pressed, hit = i => b(i) && !padPrev[i];
    if (lx || ly || rx || ry || gp.buttons.some(x => x.pressed)) input.source = 'pad';
    if (rx || ry) { input.look.x += rx * Math.abs(rx) * 3.1 * dt * C.sensitivity; input.look.y += ry * Math.abs(ry) * 2.1 * dt * C.sensitivity * (C.invertY ? -1 : 1); idleLook = 0; }
    const r = { x: lx, y: -ly, run: b(10) || b(5) || gp.buttons[7]?.value > .3, jump: b(0), jumpHit: hit(0), interact: b(2), crouch: hit(1), aim: gp.buttons[6]?.value > .3 };
    const M = { 2: 'interact', 3: 'wrist', 12: 'lamps', 8: 'map', 9: 'pause', 4: 'inventory', 13: 'photo', 14: 'shoulder', 15: 'rover' }; for (const i in M) if (hit(+i)) act(M[i]);
    padPrev = gp.buttons.map(x => x.pressed); return r;
  }

  let jumpBuf = 0, coyote = 0, drive = null, runLatch = false;
  /** scripted input for tests: {forward,right,run,walk,jump,interact,yaw} or null to release */
  C.debugDrive = d => { drive = d; if (d?.yaw != null) C.yaw = d.yaw; };
  function readInput(dt) {
    const m = input.move, k = c => keys.has(c) ? 1 : 0; let x = k('KeyD') - k('KeyA') + k('ArrowRight') - k('ArrowLeft'), y = k('KeyW') - k('KeyS') + k('ArrowUp') - k('ArrowDown');
    const l0 = Math.hypot(x, y); if (l0 > 1) { x /= l0; y /= l0; }
    if (stick.id !== null) { x = stick.x; y = -stick.y; }
    edgeLook(dt);
    const gp = gamepad(dt); if (gp && (gp.x || gp.y)) { x = gp.x; y = gp.y; }
    input.run = !!(k('ShiftLeft') || k('ShiftRight') || gp?.run || held.has('run') || (stick.id !== null && Math.hypot(stick.x, stick.y) > .97)); input.walk = !!(k('AltLeft') || k('CapsLock') || held.has('walk'));
    if (pressed.has('Space') || gp?.jumpHit) jumpBuf = .18; input.jumpHeld = !!(k('Space') || gp?.jump || held.has('jump')); input.jump = input.jumpHeld;
    if (pressed.has('KeyC') || gp?.crouch) input.crouch = !input.crouch; input.interact = !!(k('KeyE') || gp?.interact || held.has('interact')); if (gp) input.aim = gp.aim || (drag?.b === 2);
    if (drive) { x = drive.right || 0; y = drive.forward || 0; input.run = !!drive.run; input.walk = !!drive.walk; if (drive.jump) { jumpBuf = .18; drive.jump = false; } input.interact = !!drive.interact; input.aim = !!drive.aim; input.crouch = !!drive.crouch; }
    m.x = x; m.y = y; input.brake = input.jumpHeld ? 1 : 0; pressed.clear();
  }

  // ================================================================ movement
  const wish = new V3(), n = new V3(0, 1, 0), g = { y: 0, n: new V3(0, 1, 0), floor: null }, tmp = new V3(), tmp2 = new V3(); let jumpWind = -1, fallFrom = 0, slideT = 0, idleLook = 9, stuckT = 0;
  C.jumpSpeed = 2.55; // ~0.88 m apex, 1.4 s hang at 3.71 m/s^2
  function move(dt) {
    const free = P.enabled && C.enabled && !uiOpen() && (!P.busy || (P.softAct && P.softAct === P.action)) && !(P.busyUntil > 0) && !P.dead && !C.cineOn && !C.photoOn, G3 = P.gaits; let mx = free ? input.move.x : 0, my = free ? input.move.y : 0; const mag = Math.min(1, Math.hypot(mx, my));
    if (mag > .1 && P.softAct && P.softAct === P.action) { P.stop(); P.softAct = null; } if (!P.action) P.softAct = null;
    const sy = Math.sin(C.yaw), cy = Math.cos(C.yaw); wish.set(sy * my - cy * mx, 0, cy * my + sy * mx); if (wish.lengthSq() > 1e-6) wish.normalize();
    P.groundAt(P.pos.x, P.pos.z, P.pos.y, STEP, g); n.copy(g.n);
    // target speed by gait
    const storm = P.indoors ? 0 : clamp(((G.env?.dust ?? 0) - .45) / .35, 0, 1) * clamp((G.env?.wind?.length?.() ?? 4) / 5, 0, 1); P.storm = storm; const tired = P.exertion > .92 ? 1 : 0;
    let v; if (P.crouch) v = .7; else if (P.carrying) v = G3.carry; else if (input.aim) v = G3.walk; else if (P.indoors) v = input.run ? lerp(G3.walk, G3.lope, .45) : G3.walk; else if (input.walk) v = G3.walk; else v = input.run ? G3.sprint : G3.lope;
    if (input.source !== 'kbm' && !input.run && mag < .55) v = Math.min(v, G3.walk); v *= mag > .02 ? lerp(.45, 1, mag) : 0; if (P.load) v = Math.min(v, lerp(G3.walk, G3.lope, .75)); v = lerp(v, Math.min(v, G3.storm), storm) * C.speedScale * (P.speedScale ?? 1);
    const along = g.floor ? 0 : -(n.x * wish.x + n.z * wish.z) / Math.max(.3, n.y); P.slopeDir = damp(P.slopeDir, P.grounded ? clamp(along * mag, -.6, .7) : 0, 6, dt); if (P.grounded) v *= along > 0 ? 1 - .62 * sstep(.12, .75, along) : 1 + .08 * clamp(-along * 2, 0, 1);
    const vel = P.vel, tx = wish.x * v, tz = wish.z * v, slopeDeg = Math.acos(clamp(n.y, -1, 1)) * 57.2958;
    P.sliding = false;
    if (P.grounded) {
      // traction-limited: low gravity means starts and stops take a couple of strides, but turning stays honest
      const sp = Math.hypot(vel.x, vel.z), dxv = tx - vel.x, dzv = tz - vel.z, dl = Math.hypot(dxv, dzv), braking = v < .05, ice = P.indoors ? 1.6 : 1;
      const a = (braking ? lerp(5.5, 4.2, sstep(1.5, 4.5, sp)) : lerp(6.5, 5.2, sstep(1, 4, sp))) * ice * (vel.x * wish.x + vel.z * wish.z < 0 && !braking ? 1.35 : 1), st = Math.min(dl, a * dt); if (dl > 1e-5) { vel.x += dxv / dl * st; vel.z += dzv / dl * st; }
      if (!g.floor && slopeDeg > 36) { const k = sstep(36, 47, slopeDeg), f = GRAVITY * 1.7 * k; vel.x += n.x * n.y * f * dt * 2; vel.z += n.z * n.y * f * dt * 2; const up = -(vel.x * n.x + vel.z * n.z); if (up > 0) { const h = Math.hypot(n.x, n.z) || 1; vel.x += n.x / h * up * k / h * .9; vel.z += n.z / h * up * k / h * .9; } P.sliding = k > .4; if (P.sliding && (slideT += dt) > .12) { slideT = 0; G.fx?.burst?.('dust', P.pos.clone(), { strength: k, scale: .5 }); } }
      coyote = .14; vel.y = 0;
      if (jumpBuf > 0 && free && !P.crouch && jumpWind < 0) { jumpWind = .1; jumpBuf = 0; P.onJump(sp > 1.2); G.events.emit('jump', {}); }
    } else {
      vel.y -= GRAVITY * dt * (input.jumpHeld || vel.y < 0 || drive ? 1 : 1.55); // hold for the full float
      const dxv = tx - vel.x, dzv = tz - vel.z, dl = Math.hypot(dxv, dzv), st = Math.min(dl, 1.3 * mag * dt); if (dl > 1e-5) { vel.x += dxv / dl * st; vel.z += dzv / dl * st; }
      coyote -= dt;
    }
    jumpBuf -= dt;
    if (jumpWind >= 0) { jumpWind -= dt; if (jumpWind < 0) { vel.y = C.jumpSpeed * (P.load || P.carrying ? .78 : 1); P.grounded = false; fallFrom = P.pos.y; P.pos.y += .02; G.fx?.burst?.('step', P.pos.clone(), { strength: 1 }); G.audio?.play?.('jump', { pos: P.pos, vol: .5 }); } }
    // integrate with small substeps so fast frames cannot tunnel
    const dist = Math.hypot(vel.x, vel.z) * dt, steps = Math.max(1, Math.ceil(dist / .15)), h = dt / steps, ox = P.pos.x, oz = P.pos.z;
    for (let i = 0; i < steps; i++) {
      const px = P.pos.x, pz = P.pos.z; P.pos.x += vel.x * h; P.pos.z += vel.z * h; P.pos.y += vel.y * h;
      collide(P.pos);
      const gy = P.groundAt(P.pos.x, P.pos.z, P.pos.y, P.grounded ? STEP : .25, g);
      if (P.grounded) {
        const dy = gy - P.pos.y, run = Math.hypot(P.pos.x - px, P.pos.z - pz) + 1e-5;
        if (dy > .05 && dy / run > 2.2 && !g.floor) { P.pos.x = px; P.pos.z = pz; vel.x *= .3; vel.z *= .3; } // terrain wall
        else if (dy < -.45) { P.grounded = false; fallFrom = P.pos.y; P.onFall(); }
        else { C.stepOff = (C.stepOff || 0) - (g.floor && Math.abs(dy) > .06 ? dy : 0); P.pos.y = gy; }
      } else if (P.pos.y <= gy && vel.y <= 0) {
        const impact = -vel.y; P.pos.y = gy; P.grounded = true; vel.y = 0; const hard = P.onLand(impact); C.kick(clamp(impact * .16, .1, 1.2)); if (hard) { vel.x *= .35; vel.z *= .35; } else if (mag < .1) { vel.x *= .72; vel.z *= .72; }
        G.audio?.play?.('land', { pos: P.pos, vol: clamp(impact / 4, .2, 1) });
      }
    }
    // displacement actually achieved drives the animation (no moonwalking against a wall)
    if (dt > 0 && P.grounded) { const ax = (P.pos.x - ox) / dt, az = (P.pos.z - oz) / dt, a = Math.hypot(ax, az), w = Math.hypot(vel.x, vel.z); if (a < w * .8) { vel.x = lerp(vel.x, ax, .5); vel.z = lerp(vel.z, az, .5); } }
    const R = G.playRadius ?? 1950, r = Math.hypot(P.pos.x, P.pos.z); if (r > R) { P.pos.x *= R / r; P.pos.z *= R / r; if (!C._edge) { C._edge = 1; G.events.emit('edge', {}); } } else if (r < R - 20) C._edge = 0;
    // heading
    const sp = Math.hypot(vel.x, vel.z); let want = null, rate = 0; const strafe = input.aim || C.faceCam;
    if (P.faceYaw != null) { want = P.faceYaw; rate = 4.5; } else if (strafe && free) { want = C.yaw; rate = 7; } else if (mag > .1 && P.grounded) { want = Math.atan2(wish.x, wish.z); rate = lerp(10, 5.5, sstep(1, 4.6, sp)); } else if (mag > .1) { want = Math.atan2(wish.x, wish.z); rate = 1.6; }
    if (want != null) { const d = wrapPi(want - P.yaw), maxR = lerp(7.5, 3.8, sstep(1, 4.6, sp)); P.yaw = wrapPi(P.yaw + clamp(d * rate, -maxR, maxR) * dt * (Math.abs(d) < .001 ? 0 : 1)); }
    if (P.crouch !== (input.crouch && free)) { P.crouch = input.crouch && !P.carrying; if (!free) input.crouch = false; } if (sp > 1.4) input.crouch = false;
    P.move.speed = sp;
  }

  function collide(p) {
    const y0 = p.y + STEP, y1 = p.y + HEIGHT; let hit = false;
    for (const c of G.colliders) {
      if (c.off) continue; if (c.type === 'cyl') { if ((c.y1 ?? 1e9) < y0 || (c.y0 ?? -1e9) > y1) continue; const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), r = c.r + RADIUS; if (d < r) { const k = d > 1e-4 ? (r - d) / d : 0; p.x += dx * k; p.z += dz * k; hit = true; } continue; }
      let cx, cz, hx, hz, cs = 1, sn = 0; if (c.type === 'obb') { if ((c.y1 ?? 1e9) < y0 || (c.y0 ?? -1e9) > y1) continue; cx = c.x; cz = c.z; hx = c.hx; hz = c.hz; cs = Math.cos(c.yaw || 0); sn = Math.sin(c.yaw || 0); } else { if (c.max[1] < y0 || c.min[1] > y1) continue; cx = (c.min[0] + c.max[0]) / 2; cz = (c.min[2] + c.max[2]) / 2; hx = (c.max[0] - c.min[0]) / 2; hz = (c.max[2] - c.min[2]) / 2; }
      const dx = p.x - cx, dz = p.z - cz; if (Math.abs(dx) > hx + hz + 1 || Math.abs(dz) > hx + hz + 1) continue; let lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; const qx = clamp(lx, -hx, hx), qz = clamp(lz, -hz, hz), ex = lx - qx, ez = lz - qz, d2 = ex * ex + ez * ez;
      if (d2 >= RADIUS * RADIUS) continue; hit = true;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (RADIUS - d) / d; lx += ex * k; lz += ez * k; } else { const px = hx - Math.abs(lx), pz = hz - Math.abs(lz); if (px < pz) lx = Math.sign(lx || 1) * (hx + RADIUS); else lz = Math.sign(lz || 1) * (hz + RADIUS); }
      p.x = cx + lx * cs + lz * sn; p.z = cz - lx * sn + lz * cs;
    }
    if (G.rocks?.collide) { if (G.rocks.collide(p, RADIUS)) hit = true; }
    return hit;
  }

  // ================================================================ interaction
  let cur = null, prog = 0, animOn = null, need = false, lastSent = null;
  const itemPos = it => it.pos?.isVector3 ? it.pos : it.pos?.getWorldPosition ? it.pos.getWorldPosition(tmp2) : tmp2.set(...(Array.isArray(it.pos) ? it.pos : [it.pos.x, it.pos.y, it.pos.z]));
  const enabled = it => { const e = it.enabled; try { return typeof e === 'function' ? !!e() : e !== false; } catch { return false; } };
  const live = (it, k, d) => { const v = it[k]; try { return typeof v === 'function' ? v() : v ?? d; } catch { return d; } };
  function cancelHold(done) { if (animOn) { const a = animOn; animOn = null; P.reach(null); if (a.stop && (!done || a.loop)) a.stop(); else if (done) P.softAct = P.action; /* a one-shot may finish after the hold; moving interrupts it */  } P.faceYaw = null; prog = 0; }
  function interact(dt) {
    const able = P.enabled && C.enabled && !P.seated && !P.dead && P.grounded && !uiOpen() && !C.photoOn && !C.cineOn && (!P.busy || animOn || P.softAct); let best = null, bs = 1e9;
    if (able) {
      const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), cx = Math.sin(C.yaw), cz = Math.cos(C.yaw);
      for (const it of G.interactables) { if (!it || !it.pos) continue; const p = itemPos(it), dx = p.x - P.pos.x, dz = p.z - P.pos.z, d = Math.hypot(dx, dz), r = (it.radius ?? 1.6); if (d > r || Math.abs(p.y - P.pos.y) > 3.2 || !enabled(it)) continue; const k = d > .01 ? 1 / d : 0, face = (dx * fx + dz * fz) * k, look_ = (dx * cx + dz * cz) * k; if (d > .7 && face < -.25 && look_ < .3) continue; const s = d * (1.6 - .5 * face - .5 * look_) - (it === cur ? .35 : 0) - (it.priority || 0); if (s < bs) { bs = s; best = it; } }
    }
    if (animOn && cur && (best !== cur)) { if (!G.interactables.includes(cur) || !enabled(cur) || !able) { cancelHold(); } else best = cur; }
    if (best !== cur) { if (animOn) cancelHold(); cur = best; prog = 0; }
    if (!input.interact) need = false;
    if (cur && input.interact && !need) {
      const hold = +live(cur, 'hold', 0) || 0, p = itemPos(cur); P.faceYaw = Math.atan2(p.x - P.pos.x, p.z - P.pos.z);
      if (Math.hypot(input.move.x, input.move.y) > .35 && prog > 0) { cancelHold(); need = true; } // moving cancels
      else {
        if (!animOn && hold > .15) { const a = live(cur, 'anim', null) || 'interact'; if (P.clips[a]) { const c = P.clips[a]; const lp = hold > c.dur * 1.25; const o = { full: true, lock: true, loop: c.loop || lp || undefined, onEvent: (nm) => G.events.emit('interactEvent', { id: cur?.id, event: nm, action: a }) }; if (!c.loop && !lp) o.speed = clamp(c.dur / hold, .8, 1.5); const h_ = P.play(a, o); animOn = { ...h_, loop: o.loop }; if (c.x.reach || /interact|wrench/.test(a)) P.reach(p.clone()); } else animOn = { stop() {}, loop: false }; }
        prog += hold > 0 ? dt / hold : 1;
        if (prog >= 1) { const it = cur; const inst = hold <= .15 ? live(it, 'anim', null) : null; cancelHold(true); need = true; if (inst && P.clips[inst] && !it.noAutoAnim && !P.busy) P.play(inst); try { it.onUse?.(it); } catch (e) { console.error('[use]', it.id, e); } G.events.emit('use', { id: it.id, item: it }); lastSent = null; }
      }
    } else if (prog > 0 || animOn) cancelHold();
    // prompt: emitted whenever something the UI shows has changed
    const lab = cur ? live(cur, 'label', '') : null, sig = cur ? `${cur.id}|${lab}|${prog.toFixed(2)}` : null;
    if (sig !== lastSent) { lastSent = sig; C.prompt = cur ? { item: cur, id: cur.id, label: lab, hold: +live(cur, 'hold', 0) || 0, progress: prog, pos: itemPos(cur).clone() } : null; G.events.emit('prompt', C.prompt); }
  }

  // ================================================================ camera
  const piv = new V3(), pivS = new V3(), want = new V3(), dirv = new V3(), right = new V3(), look3 = new V3(), prevPiv = new V3(); let dist = 3.4, fov = 55, tr = 0, kickV = 0, kickX = 0, nT = 0, sx = .42, tight = 0, first = true, runK = 0, carK = 0;
  C.kick = k => { kickV -= 1.1 * k * C.shake; tr = Math.min(1, tr + .16 * k * C.shake); }; C.addTrauma = k => { tr = Math.min(1, tr + k * C.shake); };
  const nz = (t, k) => Math.sin(t * 1.07 + k * 1.7) * .5 + Math.sin(t * 1.93 + k * 3.1) * .3 + Math.sin(t * 3.37 + k * 5.3) * .2;
  /** how far along dir (unit) from p the camera can go. Terrain, floors' ceilings and colliders; ray vs inflated primitives */
  function castCam(p, d, max) {
    let t = max; const pad = .2;
    for (const c of G.colliders) {
      if (c.off || c.seeThrough) continue; if (c.type === 'cyl') { const ox = p.x - c.x, oz = p.z - c.z, a = d.x * d.x + d.z * d.z, r = c.r + pad, b = ox * d.x + oz * d.z, cc = ox * ox + oz * oz - r * r; if (cc < 0 || a < 1e-6) continue; const D = b * b - a * cc; if (D < 0) continue; const h = (-b - Math.sqrt(D)) / a; if (h > 0 && h < t) { const y = p.y + d.y * h; if (y > (c.y0 ?? -1e9) - pad && y < (c.y1 ?? 1e9) + pad) t = h; } continue; }
      let lo, hi, o = [p.x, p.y, p.z], v = [d.x, d.y, d.z]; if (c.type === 'obb') { const cs = Math.cos(c.yaw || 0), sn = Math.sin(c.yaw || 0), dx = p.x - c.x, dz = p.z - c.z; o = [dx * cs - dz * sn, p.y, dx * sn + dz * cs]; v = [d.x * cs - d.z * sn, d.y, d.x * sn + d.z * cs]; lo = [-c.hx - pad, (c.y0 ?? -1e9) - pad, -c.hz - pad]; hi = [c.hx + pad, (c.y1 ?? 1e9) + pad, c.hz + pad]; } else { lo = [c.min[0] - pad, c.min[1] - pad, c.min[2] - pad]; hi = [c.max[0] + pad, c.max[1] + pad, c.max[2] + pad]; }
      let t0 = 0, t1 = t, ok = true; for (let i = 0; i < 3 && ok; i++) { if (Math.abs(v[i]) < 1e-7) { if (o[i] < lo[i] || o[i] > hi[i]) ok = false; } else { let a = (lo[i] - o[i]) / v[i], b = (hi[i] - o[i]) / v[i]; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) ok = false; } } if (ok && t0 > 0 && t0 < t) t = t0;
    }
    const S = 9; for (let i = 1; i <= S; i++) { const h = max * i / S; if (h > t + .3) break; const x = p.x + d.x * h, y = p.y + d.y * h, z = p.z + d.z * h, gy = P.groundAt(x, z, P.pos.y, 1.2) + .22; if (y < gy) { const h0 = max * (i - 1) / S, y0 = p.y + d.y * h0 - (P.groundAt(p.x + d.x * h0, p.z + d.z * h0, P.pos.y, 1.2) + .22), y1 = y - gy; t = Math.min(t, h0 + (h - h0) * clamp(y0 / Math.max(1e-4, y0 - y1), 0, 1)); break; } }
    // greenhouse: the membrane is a barrel vault, its box colliders only cover the side walls
    if (P.indoors && p.x > 6.5 && p.x < 18.4 && Math.abs(p.z) < 2.3) { const R = 2.35, oy = p.y - .7, A = d.y * d.y + d.z * d.z, B = oy * d.y + p.z * d.z, K = oy * oy + p.z * p.z - R * R; if (K < 0 && A > 1e-5) t = Math.min(t, (-B + Math.sqrt(B * B - A * K)) / A); }
    return Math.max(P.indoors ? .1 : .35, t);
  }
  C.castCam = castCam;

  function follow(dt) {
    const seat = P.seated && G.rover?.cameraTarget?.active !== false && G.rover ? 1 : 0, ct = G.rover?.cameraTarget;
    idleLook += dt; const lx = input.look.x, ly = input.look.y; input.look.x = input.look.y = 0; if (!C.cineOn) { C.yaw = wrapPi(C.yaw - lx); C.pitch = clamp(C.pitch + ly, -.75, 1.25); }
    const sp = P.speed;
    if (seat && ct) { if (idleLook > 1.4) { C.yaw = wrapPi(C.yaw + wrapPi(ct.yaw - C.yaw) * (1 - Math.exp(-1.9 * dt))); C.pitch = damp(C.pitch, .16 + (ct.pitch || 0) * .4, 1.2, dt); } }
    else if (sp > .8 && idleLook > 1.6 && P.enabled && !input.aim) { // drift back behind the player, stronger when steering sideways
      const d = wrapPi(P.yaw - C.yaw), k = Math.abs(d) > 2.4 ? 0 : .55 * sstep(.8, 3, sp); C.yaw = wrapPi(C.yaw + d * (1 - Math.exp(-k * dt))); const sl = P.slopeDir * .28; C.pitch = damp(C.pitch, .13 - sl, .5 * sstep(.8, 3, sp), dt); }
    P.look.yaw = C.yaw; P.look.pitch = clamp(C.pitch - .1, -.5, .6); P.look.w = P.dead ? 0 : 1;
    tight = damp(tight, P.indoors ? 1 : 0, 3.5, dt); runK = damp(runK, sstep(3, 4.8, sp) * (P.grounded ? 1 : .8), 2.6, dt); carK = damp(carK, seat, 2.5, dt); const aim = C._aim = damp(C._aim ?? 0, input.aim ? 1 : 0, 8, dt), cr = C._cr = damp(C._cr ?? 0, P.crouch || /kneel|plant|ground|water/.test(P.action || '') ? 1 : 0, 3, dt);
    // pivot: above the shoulder, vertically soft so the lope reads against the frame
    C.stepOff = damp(C.stepOff || 0, 0, 9, dt);
    piv.copy(P.pos); piv.y += lerp(1.46, 1.5, tight) - cr * .38 + (C.stepOff || 0); const h = P.rig.P[P.rig.hips * 3 + 1] - .9; piv.y += clamp(h, -.6, .2) * .22;
    if (seat && ct) piv.copy(ct.pos);
    if (first || prevPiv.distanceTo(piv) > 6) { pivS.copy(piv); first = false; C._snap = 1; } else { const kx = lerp(22, 17, runK); pivS.x = damp(pivS.x, piv.x, kx, dt); pivS.z = damp(pivS.z, piv.z, kx, dt); pivS.y = damp(pivS.y, piv.y, P.grounded ? 12 : 7, dt); pivS.x += (piv.x - prevPiv.x) * .55 * Math.exp(-kx * dt); pivS.z += (piv.z - prevPiv.z) * .55 * Math.exp(-kx * dt); }
    prevPiv.copy(piv);
    const cp = Math.cos(C.pitch), sy = Math.sin(C.yaw), cy = Math.cos(C.yaw); dirv.set(-sy * cp, Math.sin(C.pitch), -cy * cp); right.set(-cy, 0, sy);
    const dWant = (lerp(lerp(3.3, 2.0, tight), 2.45, aim) + runK * .15) * C.zoom, dF = lerp(dWant, (ct?.dist ?? 6.2) * .84 * C.zoom, carK);
    sx = damp(sx, C.shoulder * lerp(lerp(.46, .36, tight), .5, aim) * (1 - carK) * (1 - .35 * runK), 6, dt);
    // shoulder offset itself must not poke through a wall
    const side = Math.sign(sx) || 1; tmp.copy(right).multiplyScalar(side); const sMax = castCam(pivS, tmp, Math.abs(sx) + .15) - .12; const off = side * Math.min(Math.abs(sx), Math.max(0, sMax));
    want.copy(pivS).addScaledVector(right, off); const dMax = castCam(want, dirv, dF); if (dMax < dist) dist = damp(dist, dMax, 26, dt); else dist = damp(dist, dMax, 3.2, dt); if (C._snap) { dist = dMax; C._snap = 0; } dist = Math.min(dist, dMax + .25);
    cam.position.copy(want).addScaledVector(dirv, dist);
    // hand-held feel + landing kick
    nT += dt; tr = Math.max(0, tr - 1.5 * dt); kickX += (-kickX * 160 - kickV * 15) * 0; { const w = 11, z = .5; kickV += (-w * w * kickX - 2 * z * w * kickV) * dt; kickX += kickV * dt; } const shake = tr * tr + (seat ? (ct?.shake || 0) * .5 : 0), storm = P.storm * .35, hh = (.0016 + .0016 * runK + storm * .006) * C.shake;
    cam.position.y += kickX * .22; const gy = P.groundAt(cam.position.x, cam.position.z, P.pos.y, 1.2) + .16; if (cam.position.y < gy) cam.position.y = gy;
    look3.copy(want).addScaledVector(dirv, -6); cam.up.set(0, 1, 0); cam.lookAt(look3);
    cam.rotateX(nz(nT * .9, 1) * hh * 1.2 + nz(nT * 17, 4) * shake * .028 + kickX * .02); cam.rotateY(nz(nT * .8, 2) * hh * 1.4 + nz(nT * 15, 5) * shake * .028); cam.rotateZ(nz(nT * .7, 3) * hh + nz(nT * 13, 6) * shake * .02 + clamp(-P.turnRate * .006, -.016, .016) * runK);
    fov = damp(fov, lerp(lerp(51, 58, tight), 45, aim) + runK * 6 + carK * (2 + 8 * (ct?.speed01 || 0)), 4, dt); setFov(fov + C.fovAdd);
    // fade out the suit when the camera is squeezed against it
    const near = cam.position.distanceTo(tmp.copy(pivS)) ; P.object.visible = !(near < .55 && !P.seated);
  }
  C.fovAdd = 0; C.setFov = f => { fov = f; };
  function setFov(f) { const a = cam.aspect < 1 ? lerp(1, 1.35, clamp((1 - cam.aspect) / .5, 0, 1)) : 1; f = Math.min(95, f * a); if (Math.abs(cam.fov - f) > .01) { cam.fov = f; cam.updateProjectionMatrix(); } }

  // ---------- cinematic camera: keys [{t,pos:[x,y,z],look:[x,y,z],fov,rel:'player'|Object3D|undefined,cut}] ; null returns to gameplay with a blend
  let cine = null, back = null;
  const toW = (a, rel, o) => { const v = a?.isVector3 ? o.copy(a) : a?.isObject3D ? a.getWorldPosition(o) : o.set(...a); if (rel === 'player') { const s = Math.sin(P.yaw), c = Math.cos(P.yaw), x = v.x, z = v.z; v.set(P.pos.x + x * c + z * s, P.pos.y + v.y, P.pos.z - x * s + z * c); } else if (rel?.isObject3D) rel.localToWorld(v); else if (rel === 'ground') v.y += P.groundAt(v.x, v.z, 1e4); return v; };
  C.cine = (ks, { loop = false, onDone = null, blendOut = 1.4, hand = 1, ease = true } = {}) => {
    if (!ks) { if (cine) { const d = cine.onDone; back = { t: 0, T: cine.blendOut, p: cam.position.clone(), q: cam.quaternion.clone(), f: cam.fov }; cine = null; C.cineOn = false; first = back.T <= 0; d?.(false); G.events.emit('cine', false); } return Promise.resolve(); }
    back = null; C.cineOn = true; G.events.emit('cine', true); return new Promise(r => { cine = { ks, t: 0, loop, blendOut, hand, ease, onDone: v => { onDone?.(v); r(v); } }; });
  };
  const cr1 = (a, b, c, d, u) => .5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u), kp = [0, 0, 0, 0].map(() => new V3()), kl = [0, 0, 0, 0].map(() => new V3());
  function cineUpdate(dt) {
    const c = cine, K = c.ks; c.t += dt; const T = K.at(-1).t; if (c.t >= T && T > 0) { if (c.loop) c.t %= T; else if (!c.fin) { c.fin = true; const d = c.onDone; c.onDone = null; if (!c.hold) { c.onDone = d; C.cine(null); return follow(dt); } } }
    let i = 0; while (i < K.length - 2 && c.t >= K[i + 1].t) i++; const a = K[i], b = K[Math.min(i + 1, K.length - 1)]; let u = b.t > a.t ? clamp((c.t - a.t) / (b.t - a.t), 0, 1) : 0; const A = i > 0 && !a.cut ? K[i - 1] : a, B = i + 2 < K.length && !K[i + 2].cut ? K[i + 2] : b; if (b.cut) u = 0; if (c.ease && K.length === 2) u = u * u * (3 - 2 * u);
    [A, a, b, B].forEach((k, j) => { toW(k.pos, k.rel, kp[j]); toW(k.look, k.lookRel ?? k.rel, kl[j]); });
    for (const e of ['x', 'y', 'z']) { cam.position[e] = cr1(kp[0][e], kp[1][e], kp[2][e], kp[3][e], u); look3[e] = cr1(kl[0][e], kl[1][e], kl[2][e], kl[3][e], u); }
    cam.up.set(0, 1, 0); cam.lookAt(look3); nT += dt; tr = Math.max(0, tr - 1.5 * dt); const hh = .0032 * c.hand * C.shake, s = tr * tr; cam.rotateX(nz(nT * .8, 1) * hh + nz(nT * 17, 4) * s * .03); cam.rotateY(nz(nT * .7, 2) * hh + nz(nT * 15, 5) * s * .03); cam.rotateZ((a.roll ?? 0) * (1 - u) + (b.roll ?? 0) * u + nz(nT * .6, 3) * hh * .6);
    const f = lerp(a.fov ?? 45, b.fov ?? a.fov ?? 45, u); setFov(f); P.object.visible = cam.position.distanceToSquared(P.pos) < 62500; if (a.dof || b.dof) G.post?.set?.({ dof: { on: true, focus: cam.position.distanceTo(look3), aperture: a.dof ?? b.dof } });
  }

  // ---------- photo mode
  C.ph = { yaw: 0, pitch: .1, dist: 3.2, fov: 40, roll: 0, off: new V3(), focus: 0, aperture: 0, hour: null };
  function photo(on) {
    on = !!on; if (on === !!C.photoOn || (on && (C.cineOn || P.dead))) return; C.photoOn = on; const ph = C.ph;
    if (on) { Object.assign(ph, { yaw: C.yaw, pitch: C.pitch, dist: Math.max(1.6, dist), fov: cam.fov, roll: 0, hour0: G.time.hour, scale0: G.time.scale, aperture: .35 }); ph.off.set(0, 0, 0); G.time.scale = 0; if (C.locked) document.exitPointerLock?.(); }
    else { G.time.scale = ph.scale0 ?? 1; G.time.hour = ph.hour0 ?? G.time.hour; G.post?.set?.({ dof: { on: false, focus: 10, aperture: 0 } }); first = true; }
    document.body.classList.toggle('photo', on); G.events.emit('photo', on);
  }
  C.photo = photo;
  function photoUpdate(dt) { // drag orbits, WASD/QE slide, wheel dollies, [ ] time of day, - = fov, , . focus, Z X roll
    const ph = C.ph, k = c => keys.has(c) ? 1 : 0; ph.yaw -= input.look.x; ph.pitch = clamp(ph.pitch + input.look.y, -1.2, 1.4); input.look.x = input.look.y = 0;
    ph.fov = clamp(ph.fov + (k('Equal') - k('Minus')) * -24 * dt, 12, 90); ph.roll += (k('KeyX') - k('KeyZ')) * .5 * dt; G.time.hour = ((G.time.hour + (k('BracketRight') - k('BracketLeft')) * 2.4 * dt) % 24 + 24) % 24; if (ph.hour != null) { G.time.hour = ph.hour; ph.hour = null; }
    const sy = Math.sin(ph.yaw), cy = Math.cos(ph.yaw), cp = Math.cos(ph.pitch), v = 1.6 * dt * Math.max(1, ph.dist * .4), f = input.move.y * v, s = input.move.x * v; ph.off.x += sy * f - cy * s; ph.off.z += cy * f + sy * s; ph.off.y += (k('KeyE') - k('KeyQ')) * v; if (ph.off.length() > 14) ph.off.setLength(14);
    piv.copy(P.pos).add(ph.off); piv.y += 1.25; dirv.set(-sy * cp, Math.sin(ph.pitch), -cy * cp); const d = castCam(piv, dirv, ph.dist); cam.position.copy(piv).addScaledVector(dirv, d); const gy = P.groundAt(cam.position.x, cam.position.z, P.pos.y, 2) + .12; if (cam.position.y < gy) cam.position.y = gy; cam.up.set(0, 1, 0); cam.lookAt(piv); cam.rotateZ(ph.roll); setFov(ph.fov); ph.focus = clamp(ph.focus + (k('Period') - k('Comma')) * 3 * dt, -.9 * d, 60); G.post?.set?.({ dof: { on: ph.aperture > .01, focus: Math.max(.3, d + ph.focus), aperture: ph.aperture } }); P.object.visible = true;
  }

  // ================================================================ frame
  const bp = new V3(), bq = new THREE.Quaternion();
  C.update = dt => {
    readInput(Math.max(dt, G.time.dt));
    if (dt > 0 && !C.photoOn) { if (!P.seated) move(dt); else { P.vel.set(0, 0, 0); P.speed = 0; } interact(dt); P.animate(dt); }
    else if (C.photoOn) { interact(0); P.animate(0); }
    const cd = C.photoOn ? G.time.dt : dt; if (G.fixedCam) { input.look.x = input.look.y = 0; return; }
    if (C.photoOn) photoUpdate(cd); else if (cine) cineUpdate(dt); else {
      if (dt <= 0 && !first) { input.look.x = input.look.y = 0; return; } follow(dt);
      if (back) { back.t += dt; const u = sstep(0, back.T, back.t); if (u >= 1) back = null; else { bp.copy(cam.position); bq.copy(cam.quaternion); cam.position.lerpVectors(back.p, bp, u); cam.quaternion.slerpQuaternions(back.q, bq, u); setFov(lerp(back.f, fov, u)); } }
    }
    cam.updateMatrixWorld();
  };
  C.keys = keys; C.reset = () => { first = true; };
  C.yaw = P.yaw; if (G.params.has('camyaw')) C.yaw = +G.params.get('camyaw') * Math.PI / 180; if (G.params.has('campitch')) C.pitch = +G.params.get('campitch') * Math.PI / 180;
  G.events.on('teleport', () => { first = true; C.yaw = P.yaw; });
  if (G.params.has('fwd')) C.debugDrive({ forward: +G.params.get('fwd'), run: G.params.has('run'), walk: G.params.has('walk') });
  return C;
}
