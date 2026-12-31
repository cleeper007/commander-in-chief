# SOLITARY: build contract (read fully before writing anything)

An ORIGINAL third-person Mars survival game for the browser (three.js r180, WebGL2). In the spirit of hard-SF
"stranded on Mars" stories, but original in name, character, suit, station, story and wording.
DO NOT use: names/plot beats from any book/film (no Watney, Ares, Hab-explosion-potatoes, Pathfinder retrieval, MAV trip),
no film suit look (no orange+white-panel suit), no NASA/JPL/agency logos (strip them from source models). No em dashes in player-facing text.

Goal: **beautiful, as close to photoreal as WebGL2 allows**, fun, readable, with superb animation. User is a business student who
uses Blender + three.js and wants to be proud of this. Quality bar: "is this really in a browser?"

## Fiction
- Player: **Tess Arroyo**, lone caretaker of **Cairn Station**, Jezero Crater, Mars, between crews. Dry, practical, wry voice in log entries.
- Sol 212: a meteoroid airburst peppers the station. Comms mast down, solar field scattered, greenhouse breached, relay orbiter silent.
- The next crew ship, **Wayfarer**, is already coasting to Mars. Without a "station alive" signal by the decision burn on **Sol 224**
  it will abort and swing home. So: 12 sols. Patch, power, water, food, then carry a relay up the delta cliff to get line of sight,
  raise Wayfarer, then light the landing pad and survive until they land.
- Suit always on (the station's cabin leaks; only ~40% pressure). So helmet stays on indoors: no human face needed, just visor + faint interior.

## Look
Reference photos in /tmp/claude-0/s/263135059510/scratchpad/refs (PIA16051 pano.jpg is real Gale surface). Ground: butterscotch / rust-brown (#8a5a3c..#b98055 sunlit), dark basalt grey-blue
pebbles, pale layered delta rock. Sky: dusty tan-butterscotch by day (never blue), darker overhead, **blue glow round the sun at sunrise/sunset**. Sun is
smaller (0.35 deg) and ~43% as bright as Earth's, shadows crisp but filled by dusty sky light. Aerial haze is tan. Gravity 3.71.
Suit/brand palette: bone white #d9d2c4, graphite #2b2d30, **deep teal #0f5e63** accent (pops against rust), signal lime-yellow #d7e04a tiny emissive/safety marks.
Station: weathered white composite + graphite + teal; dust-stained bottoms.

## Coordinates (world)
Metres, Y up, **+X east, +Z south**. World origin (0,0) = Cairn Station hab centre = pixel (12220,12020) of the real HiRISE 1 m DTM
(/tmp/claude-0/s/263135059510/scratchpad/assets/jez_dtm_1m.tif, 1 px = 1 m, col=east, row=south). World y = (elevation_m - elevation at origin); pad top at y=0.
Station pad flattened: y=0 for r<34 m, blended out to 55 m.
### Station plan (local=world)
- HAB drum: inner radius 4.5 at (0,0), wall 2.6 high then shallow dome. **Interior floor y=0.70** everywhere inside the station.
- AIRLOCK: 2.6 wide (x -1.3..1.3), z 4.4..7.6, outer door z=7.6 facing +Z (south), ramp from z=7.6 down to y=0 at z=10.6.
- corridor east x 4.4..6.4 (2.0 wide) -> GREENHOUSE half-cylinder tunnel, axis +X, x 6.4..18.4, radius 2.8, centre z=0.
- corridor west x -4.4..-6.0 -> WORKSHOP rigid box x -12..-6, z -2.2..2.2, ceiling y=3.2.
- Solar field north: x -16..16, z -42..-22. Fallen comms mast around (-16,-8). Water oven at (24,20). Rover park at (14,16), rover nose toward +Z.
- Landing pad (-70,60) radius 12 (flattened as well).
### Landmarks (world x,z; y from terrain)
Delta cliff base (-430,0) to west; plateau top relay site near (-420,-420) (terrain agent picks an exact walkable spot + route < 32 deg);
crater "Little Bowl" (730,480) r~170; butte "The Anvil" (-1170,1550); long spur scarp tip (700,-950). Playable radius ~1900 m.
terrain agent writes `assets/data/sites.json` {name:{x,y,z,...}} with exact spots: relaySite, routeUp[], hydratedClay[], boulderField, cave/overhang, oldRover (retired rover), dropship cargo pod sites[3], ripples.

## Code layout: ONE OWNER PER FILE. Do not edit files you do not own; ask via your final report or SendMessage to "main".
ES modules, no build step in dev. importmap: "three" -> ./vendor/three.module.js, "three/addons/" -> ./vendor/addons/.
Every module exports `async function createX(G)` returning an object with `update(dt)` (may be a no-op). `G` is the shared context (js/main.js):
```
G.renderer, G.scene, G.camera, G.quality ('low'|'medium'|'high'|'ultra'), G.params (URLSearchParams), G.dev (bool)
G.time   = { elapsed, dt, sol, hour(0..24 local), scale }          // main advances; 1 sol = 24 game hours
G.sun    = { dir:Vector3 (toward sun, normalized), light:DirectionalLight, color, elevation }   // sky.js
G.env    = { dust:0..1 (storm), wind:Vector3, fogUniforms }                                       // sky.js
G.events = tiny emitter: on(name,fn), emit(name,data)
G.assets.load(path)  -> ArrayBuffer ; G.assets.gltf(path) -> cloned-safe {scene,animations} ; G.assets.tex(path,{srgb,repeat,aniso}) -> Texture ; G.assets.json(path)
G.terrain, G.sky, G.post, G.rocks, G.player, G.world, G.fx, G.audio, G.survival, G.ui, G.missions
```
**Assets MUST be loaded through G.assets** with paths relative to `assets/` (the publish step repacks .glb/.bin as JS modules because raw binaries
are not served to public viewers). Allowed files: .glb .bin(.bin may be deflate-raw compressed; use DecompressionStream) .json .webp .jpg .png .mp3. No external requests at runtime. No eval.
GLB: geometry compressed with EXT_meshopt_compression + KHR_mesh_quantization, WebP textures (`/tmp/claude-0/s/263135059510/scratchpad/web/node_modules/.bin/gltf-transform`). Draco/KTX2 not allowed.
**Asset budgets (final compressed)**: terrain data 9 MB, terrain/rock textures+models 12 MB, astronaut 6 MB, anims 2.5 MB, station ext+int 9 MB, rover+props 7 MB, total < 48 MB.

| file(s) | owner |
|---|---|
| index.html, js/main.js, js/assets.js, tools/shoot.mjs, tools/build/* | lead (main) |
| js/terrain.js, js/rocks.js, tools/terrain/*, assets/data/*, assets/tex/ground_*, assets/models/rocks*.glb | TERRAIN |
| js/sky.js, js/post.js | LIGHT |
| tools/blender/astronaut*.py, assets/models/astronaut.glb | SUIT |
| tools/blender/anims*.py, assets/models/anims.glb, js/astronaut.js, js/controller.js | ANIM |
| tools/blender/station*.py, assets/models/station*.glb, js/world.js | STATION |
| tools/blender/rover*.py, props*.py, assets/models/{rover,props_*,oldrover}.glb, js/rover.js | PROPS |
| js/survival.js, js/missions.js, js/inventory.js, js/ui.js, css/* | GAME |
| js/fx.js, js/audio.js | FX |

### Key interfaces
- terrain: `height(x,z)`, `normal(x,z,out)`, `slope(x,z)`, `surface(x,z)` -> 'sand'|'gravel'|'bedrock'|'pad', `receive(mat)` not needed, `addTrack(x,z,dirX,dirZ,kind)` kind 'bootL','bootR','wheel' (persistent footprints near player), `rocks` colliders via G.rocks.collide(pos,r)->pushes pos out, returns bool.
- player (astronaut.js + controller.js): `G.player.pos` (feet, Vector3), `.vel`, `.yaw`, `.speed`, `.state`, `.grounded`, `.object`(Object3D), `.bone(name)`,
  `.enabled` (input), `.play(action,{onEvent,onDone})` one-shot/looping actions, `.stop()`, `.attach(object3D,'handR'|'handL'|'back')`, `.teleport(x,y,z,yaw)`, `.setIndoors(bool)`,
  `.seat(anchorObject3D|null)` driving. `G.camera` rig owned by controller.js (orbit over-shoulder, collision, aim zoom, indoor tight mode, photo mode).
  Colliders: `G.colliders` = array of {type:'box',min:[x,y,z],max:[x,y,z]} | {type:'cyl',x,z,r,y0,y1} | {type:'obb',x,z,hx,hz,yaw,y0,y1} ; floors: `G.floors` = array of {min:[x,z],max:[x,z],y} or {ramp:{x0,x1,z0,z1,y0,y1}} (y0 at z0, y1 at z1).
- Skeleton: use the **Universal Animation Library rig** (CC0) at /home/user/src/ual/glTF/AnimationLibrary_Godot_Standard.gltf, bones `DEF-*` + `root`, rest pose exactly as in that file. SUIT skins the suit to that armature unchanged (same names, same rest, same scale), so ANIM's clips drop straight on. Mannequin height ~1.8 m; suited figure ~1.95 m to helmet top.
- Animation clip names (anims.glb): idle, idle_look, idle_tired, walk, lope (Mars skipping jog), sprint, walk_back, strafe_l, strafe_r, turn_l, turn_r, jump_start, jump_loop, land, land_hard, crouch_idle, walk_storm (leaning into wind, arm up), stumble, interact, pickup, pickup_ground, kneel_work, plant, water, drill, hammer, weld, push, carry_idle, carry_walk, wrist_check, sit_enter, sit_idle, sit_exit, drive, death, wake_up, climb_ledge, wave, look_up. Clips are in place (no root motion).
- station glb: named empties are anchors: `anchor_door_outer`, `anchor_door_inner`, `anchor_bed`, `anchor_console`, `anchor_planter_0..5`, `anchor_oxygenator`, `anchor_battery`, `anchor_workbench`, `anchor_panel_0..7`, `anchor_mast`, `anchor_oven`, `anchor_breach_0..2`... world.js registers interactables:
  `G.interactables.push({id, pos:Vector3, radius, label, hold(seconds), enabled():bool, onUse(), anim})`; GAME supplies behaviour by `G.events.on('use', ({id})=>...)` and may set `it.label/enabled` by id via `G.world.get(id)`.
  world.js: `G.world.setState(id, stateName)` e.g. ('panel_3','scattered'|'dusty'|'ok'), ('mast','fallen'|'up'), ('breach_1','open'|'patched'), ('planter_2', growth 0..1), ('doorOuter', open 0..1), ('lights', 0..1).
- rover.js: `G.rover` drivable: `.enter()`, `.exit()`, `.pos`, `.battery`, `.enabled`; four/six wheel suspension on terrain.
- fx: `G.fx.burst(kind,pos,opts)` kinds: 'step','land','drill','sparks','vent','dust','impact'; ambient dust motes, storm sheets, dust devils, breath fog hooks.
- audio: `G.audio.play(name,{pos,vol,rate})`, `G.audio.loop(name,on)`, `G.audio.music(mood)`; everything procedural WebAudio unless CC0 files found.
- post: `G.post.render(dt)` replaces renderer.render; `G.post.set({exposure, saturation, vignette, visorFrost, damage, heatHaze, dof:{focus,aperture,on}, fade:0..1})`.
- quality: every module reads G.quality at create and reacts to `G.events.on('quality',q)` if cheap. Target 60 fps at 1080p 'high' on a mid laptop GPU (M1 / GTX 1650) ⇒ < 1500 draw calls... aim < 400 calls, < 2.5 M tris, ≤ 2k shadow cascades×3.

## Dev / test
- Server: already running: http://127.0.0.1:8123/ (root = solitary/). Standalone test pages go in `dev/<owner>_*.html` (use same importmap).
- Game accepts URL params: `?shot=1` (no menu, deterministic, sets window.__ready=true after N warm frames), `x,z,yaw` spawn, `cam=px,py,pz,tx,ty,tz` fixed camera, `hour=0..24`, `dust=0..1`, `q=low|..`, `anim=<clip>&t=<sec>`, `only=terrain,sky` (skip other modules).
- Screenshots: `node tools/shoot.mjs "<url-or-query>" out.png [--w 1280 --h 720] [--frames 3] [--eval "js"]`. Software GL (SwiftShader): slow, so keep to 960x540 for checks. **It is a CPU renderer: judge fps by draw calls/tris/shader cost, not by its speed.**
- The box has 4 cores/15 GB shared by ~8 agents. Wrap Blender renders, bakes and long jobs in `tools/heavy.sh <cmd...>` (shared slots). bpy 5.1.2 is a python module: `python3 script.py` with `import bpy`. No GUI. EEVEE unavailable headless; use Cycles CPU ≤ 64 samples ≤ 960px + denoise.
- LOOK at your renders with the Read tool, compare with reference photos, and iterate. Do not report something as good that you have not looked at.
- Scratch dir: /tmp/claude-0/s/263135059510/scratchpad (put temp files in /tmp/claude-0/s/263135059510/scratchpad/<owner>/). CC0 sources: `/home/user/src/ph-nature` (Poly Haven models: git checkout paths as needed: `git -C <repo> show HEAD:path > file` or sparse checkout), `/home/user/src/ph-ground2` textures, `/home/user/src/ual`. NASA (public domain) models `/home/user/nasa/nasa-3d-resources/3D Models/`. More CC0 mirrors on GitHub user zuujis-cc0 (polyhaven-textures-*, ambientcg-materials-*, polyhaven-hdris-*), clone with `GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 --filter=blob:none --no-checkout` into /home/user/src/. Record every source used + licence in docs/CREDITS-<owner>.md.
- Network: only GitHub git, PyPI, npm, archive.org (main host only), AWS S3. Don't probe other hosts.
- Do NOT git commit/push; the lead does that. Do not spawn sub-agents.
- Final report: ≤ 25 lines: what exists, interface deviations, known weaknesses, what you'd do next.

## Addendum: direct messaging
Agent ids for SendMessage: TERRAIN a0f376af5f2dde07f, LIGHT a87c8c9114a302beb, SUIT a846dd0b870ea7a68, ANIM a3c1eb4a62ba2b721, STATION aa7da9af8305ae24b, PROPS aa2033b68296b3cdb, GAME a9fe351c19c6dbba6, FX a2e98ad3384ea1b99.
Interface notes live in docs/NOTES-<owner>.md (light, fx, ...). Read those first; message only when essential.
FX in brief: G.fx.burst(kind,pos,{dir,vel,scale,count}); G.fx.emitter(kind,{pos,dir,rate}) for wheel/drill/vent/steam/sparks/retro; G.audio.play(name,{pos,vol,rate}), G.audio.loop(name,on,{pos,vol}), G.audio.music(mood).

## Addendum: the CPU is crowded
Full-game software-GL shots now take 100 s+. Unless you need detail, use `--w 640 --h 360`, `q=low`, `warm=3` and `only=` with the modules you need; run at most ONE browser at a time per agent; put browser runs through tools/heavy.sh as well when load average > 8. Final beauty checks can stay large.

## Addendum: ROUND 2 (rough draft 1 is live)
- tools/shoot.mjs now starts the dev server itself when needed (it stops after 15 idle minutes). Never kill it, others share it. tools/play.mjs boots the real menu flow.
- Critics are reviewing: they write docs/REVIEW-visual.md, REVIEW-play.md, REVIEW-perf.md with items tagged by owner. Check them when you finish your current item; fix yours in priority order; mark each DONE with a one-line note. Performance items come first.
- Whole-game budget at 'high': under 1.5 M triangles and 350 draw calls INCLUDING shadow passes (currently about 3.6 M / 470), 'low' under 500 k / 200.
- Usage can run out at any time: keep the game bootable after every edit, and work in small finished steps.

## Addendum: MEMORY (15 GB shared, the kernel has been killing browsers)
"Target crashed" or "page crashed" means the box ran out of memory, not a game bug.
- tools/shoot.mjs and tools/play.mjs now take one of 3 browser slots by themselves and wait for free memory. Do not wrap them.
- Any other script that opens a browser must do `import { browserSlot } from './slots.mjs'; await browserSlot();` before launch (or run through tools/heavy.sh), and must close the browser when done.
- EVERY Blender, bake, simulation or numpy job goes through `tools/heavy.sh` (2 slots, waits for 4 GB free; set NEED=6000 for bigger ones). Bake at 2k in tiles or one map at a time, and stay under 3 GB.
- Waiting is normal. Give Bash a 600000 ms timeout or run in the background, and do useful code work meanwhile. Do not start a second copy because the first is waiting.
