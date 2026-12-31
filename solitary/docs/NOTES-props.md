# Props, rover, lander (owner: PROPS)

Files: `js/rover.js` (G.rover), `js/propkit.js` (G.props, shared material), `assets/models/{rover,props_kit,wayfarer,oldrover}.glb`, `assets/tex/kit_{detail,decals}.webp`, `assets/tex/kit_palette.json`.
Sources: `tools/blender/{props_lib,props_tex,rover,props,props_wayfarer,props_oldrover}.py` (`--fast` skips the occlusion bake). Viewers: `dev/props_view.html?m=rover|wayfarer|oldrover|kit|kit:<name>`, `dev/props_drive.html?live=1`.

GLB parts carry plain named materials ("bone", "teal", "alu"). `loadKit(G, path)` merges them and applies the layered shader. **Never use `G.assets.gltf` on these files directly**, you would get flat colours: use `G.props`.

## G.props (ready after the `rover` module has loaded)
- `spawn(name)` -> new Object3D (shared geometry + materials) with `.nodes` = {nodeName: Object3D}; null if unknown. `names` lists all.
- `wayfarer` the lander Object3D (one instance, NOT added to the scene; add and move it yourself), `wayfarerNodes`.
- `placed` = {pod_0, pod_1, pod_2, oldrover} already in the scene at sites.json, colliders included. Pods: `placed.pod_0.nodes`-style lookups via `getObjectByName('pod_door')`.
- `uniforms.kDust.value` 0..1 global dust level on all of it (0.55 default), `kDustCol`.

| spawn name | origin | nodes |
|---|---|---|
| `drill` `hammer` `welder` `scoop` | grip; +Y handle toward thumb, +Z away from forearm (attach to handR as is) | |
| `patch_roll` `sample_bag` `clay_bag` `ration` `water_can` `oxygen_bottle` `battery_cell` `circuit` `cable_spool` `seed_tray` | on the ground, y=0 | |
| `relay_packed` | the wearer's backpack face, load extends to -Z (attach to `back` as is) | |
| `relay_deployed` | ground, dish faces +Z | `dish_az` (rotation.y), `dish_el` (rotation.x, negative = up), `leg_0..2` (rotation.x: rest = spread, add +0.47 rad to fold straight down) |
| `pad_beacon` | ground | emissive material `beacon_light` (own the intensity through `obj.traverse`, material is shared by every beacon) |
| `crate` | ground | `crate_lid` (rotation.x, about -1.9 = open) |
| `cargo_pod` | ground, door faces +Z | `pod_door` (rotation.y, about +2.0 = open), `parachute` |
| `debris_0..4` | resting on the ground, 0.5 to 1 m pieces | |

Wayfarer nodes: `engine_0..3` (exit plane centre, thrust along local -Y), material `engine_glow` (emissiveIntensity 0 off, ~12 full), `leg_0..3` (rotation.x), `foot_0..3` (child of the leg), `hatch` (rotation.y, about -1.8 = open), `lamp_all`, `led_all`. Origin on the ground between the feet, hatch faces +Z, 13.5 m tall, feet radius 4.7 m.

## G.rover
`enter()`, `exit()` (async), `driving`, `enabled`, `pos`, `yaw`, `speed` (signed m/s), `battery` 0..100, `charging`, `docked`, `limp` (battery flat, crawls at walking pace), `range` (m), `pitch`, `roll` (rad), `slip`, `airborne`, `odometer`, `headlights`, `toggleLights()`,
`place(x,z,yaw)`, `serialize()/restore()`, `addCargo(obj)` -> slot 0..3 or -1, `removeCargo(i)`, `cameraTarget`, `autopilot = {x,y,brake}|null` (scripted driving), `nodes` (all GLB nodes), `exitPoint()`.
Events: `roverEnterStart`, `roverEnter`, `roverExit`, `roverHit {speed}`, `roverLand {t,v}`, `roverBattery {level}` (at 30, 15, 5, 0.5).
Colliders with `ignoreRover:true` are ignored by the vehicle. URL: `?rover=x,z,yaw` places it, `&drive` starts seated.
