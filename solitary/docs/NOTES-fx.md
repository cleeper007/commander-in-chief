# FX + AUDIO API (owner: FX). Everything is safe to call from the first frame.

## G.fx
- `burst(kind, pos, {dir, vel, scale=1, count, color, y})` one shot. pos/dir/vel are read immediately (reuse your vectors).
  kinds: `step` (footfall), `land`, `land_hard`, `drill`, `sparks`, `vent`, `dust` (generic puff), `impact` (micrometeorite/ejecta), `steam`, `sift` (dust shaken/brushed off, e.g. solar clean), `debris`.
- `const e = G.fx.emitter(kind, {pos, dir, rate=1, scale=1})` continuous. Set `e.pos`, `e.dir`, `e.vel` (Vector3), `e.rate` (0..1), `e.on` (bool), finish with `e.stop()`.
  kinds: `wheel` (vel = rover velocity, rate = slip/speed), `drill`, `vent` (crystalline pressure leak), `steam` (water oven), `sparks` (weld, with flicker light), `retro`, `dust`.
- `airburst(pos)` starts the intro sequence (streaks, flash, dust cloud, fragments) on its own clock. Emits event `fx:airburst` `{phase:'entry'|'flash'|'boom'|'impacts'}`.
- `landing(t, pos)` call every frame with t = seconds relative to touchdown (-14 .. +8). Returns a reused object `{y, throttle, shake, done}`: y = height of the ship's feet above pos, place your ship there. Call `landing(null)` to clear.
- `dustDevil(x, z, {scale=1, life=60, vx, vz})` spawn one; ambient ones wander on their own. `G.fx.devils` lists live ones `{pos,radius,height,strength}`.
- `meteor()` one night meteor now (ambient ones happen by themselves).
- `flicker(k=1)` triboelectric flicker inside a storm (automatic when G.env.dust > 0.6).
- `render(renderer, colorRT, depthTexture)` called by post.js only.

## G.audio
- `play(name, {pos, vol=1, rate=1, delay=0})` -> `{stop()}`. With `pos` the sound is spatial and muffled by thin air.
- `loop(name, on, {pos, vol=1})` start/stop a loop; calling again with on=true updates pos/vol.
- `music('title'|'calm'|'work'|'night'|'tension'|'storm'|'hope'|'finale'|null)` slow crossfade.
- `set(param, value)`: `signalStrength` 0..1 (radio_static/tone while aligning the dish), `exertion` 0..1, `o2` 0..1, `pressure` 0..1 (1 = pressurised air around the suit, 0 = outside; airlock drives this), `roverSpeed` m/s, `roverLoad` 0..1, `critical` bool, `indoors` bool, `throttle` 0..1 (retro).
- `volume('master'|'sfx'|'music'|'suit', 0..1)`, `unlock()` (called by itself on first gesture).

### play names
step (surface picked from G.terrain.surface unless `surface:'sand'|'gravel'|'bedrock'|'pad'|'metal'`), land, land_hard, jump, suit_creak, pickup, place, drop, hammer, clean (solar brush), door, airlock_clunk, airlock_hiss, valve, patch, power_up, power_down, breaker, water_pour, plant, zip, click, hover, back, open, close, notify, objective, log, error, alarm, alarm_low, radio_beep, radio_burst, radio_lock, transmission, sonic_boom, airburst, impact, rock, meteor_entry, thunder, rover_start, rover_stop, rover_bump, mast_clank, heartbeat, gasp, eat, wake
### loop names
drill, weld, steam, vent, pump, radio_static, radio_tone, rover, retro, alarm, greenhouse, oxygenator, dish_motor
### automatic (driven from G state, no calls needed)
wind + storm roar, helmet grain hits, breathing, suit fan, heartbeat when critical, station room tone.

## Update (round 2)
- Quality: fx follows the `quality` event at run time (particle counts, march steps, buffer size, sprite overdraw budget in screens: low 1.2, medium 2.2, high 3.5, ultra 6). `grains` count is fixed at boot.
- The full screen air pass is off in clear weather with ordinary wind. Force looks for tests with `G.fx.forceStreamers = 0..1`, `G.fx.forceIce = 0..1`.
- `airburst(pos)`: a low `pos` is the ground target, the burst itself is placed about 1500 m out along the camera heading, 400 m up.
- `tools/fx/bounce.mjs` renders the full mix offline, `tools/fx/listen.mjs` renders single sounds, `tools/fx/ingame.mjs` checks sound in the real game.
