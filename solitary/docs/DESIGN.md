# SOLITARY: game design

An original survival story. Tess is alone at a small science station in Jezero after a meteor airburst knocks it flat. A ship, Wayfarer, will pass close enough to land, but only if she can reach it by radio and give it somewhere to put down. Setting facts are real; people, ship, station, events and every line of text are our own.

**Originality rule.** "Stranded on Mars" is a genre, not a script. Do not add names, lines, plot beats, props or set pieces from any existing book, film or game, and no agency logos. If a new idea feels familiar, change the idea, not the wording.

## The promise
- In 30 seconds the player knows: I am hurt, air is leaking, seal the glove, get to the light.
- In 5 minutes: I fixed a wall and I can breathe. What else is broken?
- After that every sol asks one question: what is worth the air today?

## Time and difficulty
1 sol = 24 game hours = 20 minutes of play. 1 game hour = 50 s. Sleep skips.

| | Drain | Solar | Intent |
|---|---|---|---|
| Story | 0.60 | 1.20 | Slower gauges |
| Survivor | 1.00 | 1.00 | Plan each trip |
| Brutal | 1.35 | 0.86 | Thin margins, only the last sleep is kept |

## Two layers of need
**Suit, minutes.** Air, power, heat. The notch on the air arc is the air needed to walk to the nearest supply: turn round before the arc reaches it. Seal, thirst, hunger and tiredness appear only when they matter.

**Station, sols.** Battery, oxygen, water, meals, pressure. Solar follows sun angle x dust in the air x dust on each panel. Heat, oxygenator, greenhouse and oven compete for the same battery.

They meet at the airlock: a refill of the suit comes out of the station tank.

Rules for fairness: warnings come in two or three steps, death always offers a rewind to an earlier morning, and no recipe or errand can strand the story (patch polymer runs out, so the mast becomes a second source).

## Story, 16 missions
| Sol | Missions | Teaches or asks |
|---|---|---|
| 212 | Airburst, Holding pressure, Dust and sunlight, Making air | Move, hold, craft, read the console |
| 213 | Ten percent water, Mustard | Digging sites, oven, growth over sols |
| 214 | Airmail | The Mule, load, range |
| 215, 216 | Echo sounder, A crab that went to university | Long drive to the first crew's ground sounder, fire it once, take its amplifier, build the relay |
| 217 | Weather | Storm: get home, shed load, live on the battery |
| 219 | Line of sight, One small ship | Climb on foot, dish alignment, first contact |
| 221 | The list, Room for six | Clear the pad, stock the station |
| 224 | Go or no go | The decision. "No" is a real ending |
| 226 | Somewhere flat | Beacons in a rising wind, landing |

## Choices after contact (sols 218 to 223)
- **Room for six** has five targets (air, water, meals, panels, bunks) and too few sols to coast through them. It is never a gate: the crew's last call and the ending reflect how many were met.
- **Four calls** each offer a choice with a cost: more oxygen or more sun; brighter grow lamps that eat the battery; small personal ones.
- **The board** lists optional work: the buried pantry, three rock cores, the sounder's spare cells, overlooks, and an old rover to look at. Nothing is ever taken from the rover and it plays no part in making contact.
- **Incidents** (dust devils, a leak, a tripped oxygenator) break up long sols, never while she is asleep.

## Interface
Instrument graphics on the inside of a visor. No boxes. Legibility comes from tight text shadows and dark arc tracks; soft vignettes stay very light so the picture is not dirtied.
- B612 for instruments (drawn for cockpits), a warmer face for Tess's log.
- Bone for normal, lime for "do this", heat orange for warmth, red only for danger.
- Objective text fades when it is understood. Body text 13 px or more, full keyboard use, visible focus, reduced motion, colour-blind set, subtitles, text size.
- The map plate is drawn once from the real terrain heights in idle slices of 3 ms or less.

## Files
| File | Role |
|---|---|
| js/survival.js | Gauges, station model, sleep, save, rewind |
| js/missions.js | State machine, incidents, board, `M.debug.goto/complete` |
| js/story.js | All text, radio scripts, places |
| js/inventory.js | Items, pack, bench recipes |
| js/setpieces.js | Intro, title camera, landing, props placed by story state |
| js/ui.js, ui_screens.js, ui_map.js, ui_radio.js | Visor, screens, map, dish and calls |

## Testing
- `node tools/test_game.mjs [--diff brutal] [--end no] [--fuzz 40] [--trace]` plays the story with no browser. The bot plays well and never hesitates, so real play is longer.
- `tools/heavy.sh node tools/walk_test.mjs [--from id --to id --snap dir]` walks it in the real page against real terrain, colliders, doors and rover.
- `?ui=hud|title|wrist|map|bench|sleep|dish|death|ending` forces a screen.
