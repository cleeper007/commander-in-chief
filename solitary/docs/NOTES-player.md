# Player + controller API (owner: ANIM)

Files: `js/astronaut.js` (G.player), `js/controller.js` (G.controller, G.camera rig), `js/animator.js` (clip runtime), `assets/models/anims.glb`.
Forward of a character/yaw: `yaw=0` faces +Z (south); `forward = (sin yaw, 0, cos yaw)`; character's left = +X at yaw 0.

## G.player
- `pos` (feet), `vel`, `yaw`, `speed`, `state` ('idle' 'walk' 'lope' 'sprint' 'crouch' 'jump' 'fall' 'land' 'action' 'seated' 'dead'), `grounded`, `busy` (a full-body action holds the player), `action` (name|null), `exertion` 0..1, `storm` 0..1, `sliding`, `lamps`, `indoors`, `seated`.
- `enabled` (bool): movement + interaction input. The camera still works. `speedScale`: multiply all speeds (wounds, low O2).
- `play(action, opts)` -> `{name, stop(), done}`. opts: `loop, speed, duration` (seconds; loops end after it. With `fit:true` a one-shot is retimed to it), `onEvent(name,{t})`, `onDone(finished:boolean)`, `target:Vector3` (hand IK reaches for it), `hand:'R'|'L'`, `layer:'full'|'upper'|'arms'`, `full:true`, `hold:true` (freeze on last frame until stop), `fadeIn, fadeOut`.
  `wrist_check, wave, look_up, interact` play on the upper body and may be used while walking; the rest lock movement.
- `stop()` ends the action (onDone(false)). `reach(vec3|null, hand)` hand IK without an action.
- `attach(object3D, slot, {pos,rot,quat,scale})` -> detach fn. Slots: `handR`, `handL`, `back`, `chest`, `head`. `detach(obj, parent?)` keeps the world transform.
  - `handR/handL`: +Y runs along the gripped handle toward the thumb, +Z points away from the forearm (where a drill bit points).
  - `back`: upright (+Y up, +Z = player's forward), origin ON the rear face of the backpack at shoulder-blade height. Model your load so it extends toward -Z, or pass `pos:[0,0,-halfDepth]`. Loading the back caps speed below a sprint, softens jumps and raises exertion (`G.player.load`).
  - `chest`: two-handed carry, switches to carry_idle/carry_walk (`setCarry(bool)` does the same without an object).
- `teleport(x, y|null, z, yaw)` (null y = ground), `setIndoors(bool)`, `bone(name)` ("DEF-hand.R", "hand.R" and "DEF-handR" all work), `groundAt(x,z,yRef,stepUp,out?)` = terrain + G.floors, `surfaceAt(x,z)` ('metal' on floors).
- `seat(anchor|null,{clip})`: parents the player to the anchor with an identity transform and plays `drive`. Anchor = the floor point under the seat, +Z = forward. In sit clips the hips are 0.50 m above and 0.0 m behind the anchor, the feet about 0.42 m ahead.
- Suit: `setStatus(0..1)` oxygen bars, `setLamps(bool)`, `setDirt(0..1)`, `wristData {power, text}`, `dead=true` stops breathing/look.
- Events emitted on G.events: `footstep {foot,surface,strength,speed,pos}`, `land {speed,hard,pos}`, `jump`, `anim {action,event}`, `indoors`, `lamps`, `teleport`.
  astronaut.js itself calls `G.terrain.addTrack`, `G.fx.burst('step'|'land')`; it does NOT play footstep audio: audio should listen to `footstep`.

## Interaction
Items in `G.interactables` are read live every frame (add, remove or mutate at any time): `{id, pos:Vector3|Object3D, radius, label, hold, enabled, anim, onUse, priority}`; `label/hold/anim/enabled` may be values or functions.
- `prompt` event: `{item,id,label,hold,progress 0..1,pos}` or null; also `G.controller.prompt`.
- Holding E faces the item, plays `anim` (default `interact`) for the hold, cancels cleanly on release, on movement input, or when the item turns disabled. On completion: `it.onUse?.(it)` then `use {id,item}`. `hold<=0.15` = instant. Clip events during the hold arrive as `interactEvent {id,event,action}` (drill `contact`, hammer `hit`, weld `spark`, plant `place`...).

## G.controller
- `input` (`move {x:+right,y:+forward}`, `run`, `jump`, `brake`, `aim`, `interact`, `crouch`, `source` 'kbm'|'pad'|'touch'), `invertY`, `sensitivity`, `shake` (0..1, reduce motion), `enabled`, `uiOpen` (set true while a menu wants the mouse; `G.ui.isOpen()` and `G.paused` are also honoured), `locked`.
- Touch: `press('jump'|'wrist'|'lamps'|...)`, `hold('interact'|'run'|'jump'|'walk', bool)`, `stick` {x0,y0,x,y,id} for drawing. Left 45% of the canvas is a floating stick, the rest looks.
- `key:<name>` events: wrist, lamps, inventory, map, rover, photo, pause, help, log, shoulder. Lamps, wrist check, shoulder swap and photo mode are already handled; rover/inventory/map/pause are for UI/GAME.
- `cine(keys|null,{loop,onDone,blendOut,hand})` -> Promise. key: `{t,pos,look,fov,roll,cut,dof,rel}`; pos/look = [x,y,z], Vector3 or Object3D; `rel:'player'` = player space (+Z forward), `'ground'` = y above ground, or an Object3D.
- `photo(bool)`: drag orbit, WASD/QE slide, wheel dolly, `[ ]` time of day, `- =` lens, `, .` focus, `Z X` roll. `C.ph {fov,aperture,roll,hour,...}` for sliders. Emits `photo` and toggles body.photo.
- `kick(k)`, `addTrauma(k)` camera shake. `yaw`, `pitch` settable. `debugDrive({forward,right,run,walk,jump,interact,aim,yaw}|null)` scripted input. URL: `fwd=1&run`, `camyaw=deg&campitch=deg`, `anim=clip&t=sec`.

## Round 2 additions
- Seats: the anchor is the seat cushion point (`seat_driver` in rover.glb). While `drive` plays, the gloves follow the node named `yoke`; keep that name.
- `mount` is an in-place boarding clip (no net root motion). `climb_ledge` moves the hips by extras.ledge, so do not tween the player at the same time.
- `P.suit` is the object from suit.js `upgradeSuit`. LOD1 casts all shadows; the visible level swaps at about 12 m, and always on q=low.
- Clip extras.tilt lets lying poses (death, wake_up) follow the slope of the ground.
- E also emits `key:interact`.
- Rebuild clips: `tools/heavy.sh python3 tools/blender/anims.py`.
