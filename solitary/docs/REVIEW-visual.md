# Visual review, round 2

## What this is based on (read first)
Cut short on request. **Only 5 game views were shot by the critic**: 07:00, 09:00, 16:00, 17:48, 19:00, all behind the player, dust 0 (marked [C]).
The rest was judged from renders the owners made for themselves the same day, mostly 15:24 to 15:35 (marked [O], file named; paths are under
`/tmp/claude-0/s/263135059510/scratchpad/`). Files were being edited during the review, so some [O] items may already be fixed.

**NOT reviewed, so silence here is not approval:** 12:00 and 22:00 play views of my own, any dust storm (0.4 / 0.9), the delta cliff from its foot, route and top,
airlock interior, the old rover in the world, lander on its pad, the mast and solar field near, headlamps, and nearly all animation in motion (lope, sprint, idle, jump,
interact, wrist_check, plant, wake_up, walk_storm, mount). Animation notes below come from single stills only; foot sliding and timing could not be judged.
The unshot views are listed at the bottom, ready to run.

Severity: 1 breaks the illusion, 2 clearly game-like, 3 polish.

## Top 10, in order
1. **[STATION] S1. Lit greenhouse at night is a flat white light box.** DONE (dimmed, violet, planter silhouettes; checked 20:30). [C] `?shot=1&hour=19&x=6&z=26&yaw=195&camyaw=195`; [O] station/shots/n1, n2.
   The whole membrane clips to white: no lamps, no plants, no falloff, and it is the brightest thing in the scene, so it pulls the eye and the exposure.
   Fix: `membFrag` in js/world.js: `lamp` is nearly uniform (`0.05 + 0.24*bars + 0.05*low`). Cut the lit total about 4x, widen the contrast between lamp bars and the rest, tint it pink-violet
   to match the ground spill, and multiply by a soft blotchy planter silhouette in the lower third so it reads as a crop behind film. Nothing except the bars should exceed display white.
2. **[FX] S1. Dawn ice fog is a grey-white sheet with a hard edge.** [C] `?shot=1&hour=7&x=-8&z=24&yaw=150&camyaw=150`.
   A straight white bar sits on the horizon behind the rover and ends abruptly in the sky; a second milky streak cuts across the hill above the workshop. It reads as a render error.
   Likely cause (from reading the code, not tested): the ice block in js/fx.js uses 3 noise samples placed at fractions of ray length, so density jumps wherever `tS` jumps (silhouettes, horizon), and opacity can reach 0.7.
   Fix: sample noise at fixed world distances (for example 15, 50, 140 m), fade the sky-ray branch smoothly with elevation, cap opacity near 0.3, and pull the colour toward `horizonColor`.
3. **[SUIT] S1. Shoulder joint is a black hole with white "teeth".** [O] anim/w-1.png, w-3.png (08:00, sun side in shade).
   Jagged white triangles inside a black ring at the arm opening, right in the over-shoulder camera's view. Looks like torn mesh or the convolute texture poking through a liner.
   Fix: give the shoulder bellows real closed geometry (4 to 5 folds) or push the liner 8 mm inside the shell; lift the liner albedo to about 0.08 so it is dark cloth, not a hole. Check arm down, forward and overhead.
4. **[LIGHT] S2. Daylight has no light-to-dark range.** [C] 09:00 `?shot=1&hour=9` and 07:00 above; [O] light/o/m.png.
   Sky, haze, ground and suit all sit in one beige band, with a sepia cast. refs/pano.jpg has dark umber ground, near-black pebble shadows and a brighter, greener-khaki sky. Ours is a pale ground and a pinkish-grey sky.
   Fix: drop sunlit ground about 0.5 stop relative to sky, deepen contact and shadow tones (less ambient fill at noon), move the horizon from pink-grey toward khaki (#a99f82 in the reference), and take warmth out of the grade so whites on the suit are allowed to be neutral.
5. **[TERRAIN] S2. Flat, uniform mid-ground around the station.** [C] 09:00; compare refs/pano.jpg.
   From 5 to 60 m the ground is one smooth brown sheet with a pasted-looking patch of pale flakes. The real surface is crowded with 1 to 10 cm stones, with dark blue-grey ones scattered everywhere, and each has a shadow. r3.png and r2.png [O] are already far closer.
   Fix: bring the r3 stone mix to the station plain: more 2 to 10 cm instances out to about 40 m, one in four dark basalt, then a baked "pebbles plus shadow" albedo and normal beyond that; break the pale patch edges with stones; add 0.2 to 0.5 m undulation outside the pad.
6. **[SUIT] S2. The head inside the visor is a faceless brown mannequin.** [O] anim/w-1.png.
   With the clear amber visor a smooth silhouette with a nose is plainly visible, and it is the hero prop. suit/hd.png shows a new head with a cap in progress.
   Fix: finish that head with cap, skin tone and simple dark eyes, and also make the gold coating much more reflective (sky and ground reflection over 70% of the visor) so the interior only shows at grazing light.
7. **[TERRAIN] S2. Sand close to the camera looks like woven cloth.** [C] `?shot=1&hour=16&x=-60&z=-40&yaw=270&camyaw=270&fwd=1&run`, bottom of frame.
   A regular basket pattern at 5 to 10 cm, sharp in front and blurred behind. Fix: reduce that detail normal by about 60%, blend a second copy at a different scale and rotation, add grain-size noise and a few real pebbles in the ripples.
8. **[ANIM] S2. Kneeling pose does not touch the ground.** [O] suit/m-4.png (single still, clip name not confirmed; probably kneel_work).
   The rear knee hovers over its own shadow and the weight is on a toe. This pose is used for most repair work. Fix: lower the hips until the knee pad meets y=0 with the foot laid back, and settle 2 to 3 cm of compression; check on slopes with IK.
9. **[SUIT] S2. Dust on the lower suit reads as orange paint.** [C] 17:48 `?shot=1&hour=17.8&x=20&z=30&yaw=250&camyaw=250`.
   From the knees down the suit and boots are one saturated salmon colour with a smooth gradient, so boot, sole and gaiter merge. Fix: use the ground's own duller colour, gather dust in folds, seams and treads, leave raised edges and straps cleaner, keep the sole dark, and break the gradient with splatter.
10. **[STATION]/[LIGHT] S2. Work-lamp pools are clean cut-out ellipses.** [C] 19:00 above; [O] station/shots/n1, n2.
    Hard-rimmed pools with an even fill, a scalloped pink spill made of overlapping blobs, and unlit hull panels standing next to a blazing floor. Fix: inverse-square falloff with a wide soft penumbra, lower peak, faint bounce on the nearby hull, and one long soft strip for the pink spill instead of separate blobs.

## Other findings
- **[LIGHT] S2.** Late in the day, open ground drops to dark brown under a still bright sky, with a knife-edge horizon. [O] light/o/m.png, 17:54 panel. Add distance haze over the plain and more twilight sky fill.
- **[LIGHT] S2.** At 17:48 the blue sunset glow is barely there: a pale patch behind the ridge. [C] It is the one signature Mars colour. Strengthen it within 10 to 15 degrees of the sun and test on an open west horizon.
- **[LIGHT] S3.** At 19:00 the sky is plain grey with no stars and no gradient. [C] Keep a dim warm-to-blue band in the west and let the first stars show.
- **[LIGHT] S3.** Chromatic fringes and softness are visible on high-contrast edges at 960x540 (red and blue on the greenhouse ribs and workshop corner). [C] Halve `ca`; keep it to the extreme corners.
- **[STATION] S2.** By day the greenhouse skin is an opaque lilac shell. [C] 07:00, [O] e3.png shows faint interior shapes. Make it whiter and dustier at the base, add sag wrinkles between ribs, and let plant shapes show.
- **[STATION] S2.** "CAIRN" appears three or four times in a single view, and service panels and vents are stamped across the letters. [O] e1, e5. Keep one large name per side and clear decals out of it.
- **[STATION] S3.** Sandbags are all the same clean pillow. [O] e3, e5. Vary 3 shapes, scale and rotation, sink the bottom row, and pile drift against them.
- **[STATION] S3.** Hab interior at night: wall and floor lit evenly by one ring light. [O] n3. Good room, but add a warm desk or bunk lamp and let the far wall fall off.
- **[STATION] S3.** Greenhouse walls inside are blank white, and crops are repeated copies in neat rows. [O] gh1, gh2. Add film wrinkles, condensation and dust shadow outside; vary plant height and lean; put a few dead leaves on the soil (it was breached).
- **[STATION] S3.** Workshop ceiling is a coarse orange weave that looks like a tiled texture. [O] ws1, ws2. Quarter the scale and halve the saturation.
- **[PROPS] S2.** Parachute is a stiff solid lump with sharp radial colour wedges. [O] props/c1.png. Thin it, add fine creases, lay it over the ground and half bury it.
- **[PROPS] S3.** Pad beacon lens is flat yellow plastic. [O] k_pad_beacon.png. Dark lens with an inner bulb when off. Edge wear on the crate is an even white dotted line; break it up.
- **[PROPS] S3.** Lander is good in form but its hull is clean and flat for something that has flown through entry. [O] props/wwayfarer.png. Add panel tone shifts, soot at the base and foil creases.
- **[ANIM] S3.** Standing still, both arms hang in the same half-curled pose and the feet are parallel. [C] all standing shots. Put more weight on one leg, turn a foot out about 15 degrees and offset the hands.
- **[SUIT] S3.** Seat of the suit is over-wrinkled compared with the smooth torso shell. [O] suit/m-1, m-11. Fewer, larger folds.
- **[GAME] S3.** Large gauge arcs cover the lower left quarter at 960x540 and "Suit seal 42%" floats on its own by the player's boots. [C] Shrink by about 25%, dim the healthy ones, and group the seal line with the others.

## Likeness check (known films, games, agencies)
- No agency, film or game logos were seen in the frames reviewed, and a text search of js, css and index.html found no such names. The stacked-stone emblem is original.
- **DONE (GAME): the amplifier now comes from the first crew's own ground sounder at Little Bowl; the old rover is look-only and gives nothing.** **[GAME] / lead: S2 story risk.** The mission "Take the amplifier from the old rover" (js/missions.js) salvages a long-dead real-style rover's radio to restore contact. That is close to the best-known beat of the famous stranded-on-Mars novel and film, and the contract rules it out ("no Pathfinder retrieval").
  The "eleven years on a warranty of two" line in js/story.js also echoes a real rover. Fix: take the amplifier from a cargo pod, the fallen mast or a weather station, and keep the old rover as an optional memorial stop.
- **[PROPS]** Confirm that agency marks were removed from oldrover.glb textures. Not viewed here.
- The suit (bone white, teal, bubble helmet with side lamps) does not match a specific film suit in the frames seen.

## Already works, do not lose
- Backpack: panel layout, wear, "04", lit status bars. The best asset, and it is on screen all the time.
- Bone, teal and graphite palette against rust ground; the suit reads instantly at every distance.
- Real terrain outline: layered hills and wind ripples at 16:00 are the most convincing frame reviewed.
- Terrain renders r2 and r3: stone mix, colour and tracks are close to real surface photographs.
- Station exterior in daylight (e1, e2, e5): rivets, stains, long shadows, ramp, cairn. Workshop interior and hab layout with chess set and bunk.
- Airlock doorway lighting at night and the cairn's shadow in n1. Rover silhouette. Compass and type style of the HUD.

## Still to shoot
`?shot=1&hour=12&x=6&z=26&yaw=195&camyaw=195` | same with `hour=22` | same with `hour=14&dust=0.4` and `dust=0.9`
Cliff foot `?shot=1&hour=10&camrel=1&cam=-116,1.7,-90,-260,40,-140` | route `cam=-146,2,-200,-165,8,-265` | top `cam=-159,2.6,-367,-60,-66,-150`
Airlock `cam=0.7,2.3,7.2,-0.2,1.5,4,75` | old rover `?shot=1&hour=15&camrel=1&cam=571,1.7,318,576,0.8,314` | pod `cam=333,1.8,-253,328,1.0,-260`
Animation: `dev/anim_view.html?sheet=walk,lope,sprint,walk_storm&n=8&views=side,q`, then `kneel_work,plant,interact,wrist_check`, then `jump_start,land,wake_up,idle`.
`/tmp/claude-0/s/263135059510/scratchpad/critic_v/multi.mjs a.json` takes many views from one page load (never completed a run; the lists are a.json and b.json).
