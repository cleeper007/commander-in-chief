# Solitary

An original third-person Mars survival game that runs in the browser with three.js.
You are Tess Arroyo, the lone caretaker of Cairn Station in Jezero Crater, with twelve sols to bring the station back and be heard.

The ground is real: heights come from the USGS / HiRISE 1 metre elevation model of Jezero Crater.

## Run it
```
node tools/serve.mjs
```
Then open http://127.0.0.1:8123/. It needs a small server because the game loads its files with fetch.

## Where things are
- `js/` game code, one module per system (`main.js` starts everything)
- `assets/` models (.glb), textures, terrain data
- `tools/blender/` Python scripts that build the suit, animations, station, rover and props in Blender 5.1 (`python3 script.py` with the `bpy` package)
- `tools/terrain/` turns the elevation data into the game terrain
- `tools/test_game.mjs` plays the whole story without graphics, on all difficulties
- `tools/shoot.mjs` takes screenshots, `tools/play.mjs` boots the real menu flow
- `tools/build/pack.mjs <folder>` makes the version that goes on the artifact page
- `docs/` design contract, module notes, reviews and `CREDITS-*.md` for every source and licence
