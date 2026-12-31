# REVIEW: performance

Measured by counting (`node tools/perf.mjs --q high,low`), at the normal shadow refresh cadence. This box has no GPU, so **no frame rate has been measured**: the 60 fps goal on an M1 / GTX 1650 is likely from these counts but still has to be confirmed on real hardware (open the game with `?fps=1`).
"Before" is commit ba9c65e. "After" is the shared working copy on 31 Dec, 15:43, including every owner's fixes up to then.

| quality | view | calls before | after | k triangles before | after | worst frame k tris before | after | full-screen passes, M texture reads at 1080p before | after |
|---|---|---|---|---|---|---|---|---|---|
| high | station | 301 | 133 | 2,051 | 547 | 2,738 | 571 | 86 | 91 |
| high | interior | 277 | 136 | 2,358 | 744 | 3,018 | 773 | 86 | 91 |
| high | cliff top | 135 | 97 | 2,439 | 669 | 3,337 | 788 | 148 | 91 |
| high | storm | 308 | 141 | 2,066 | 563 | 2,754 | 586 | 148 | 121 |
| low | station | 266 | 119 | 1,641 | 295 | 1,941 | 325 | 35 | 24 |
| low | interior | 181 | 121 | 1,513 | 492 | 1,807 | 529 | 35 | 24 |
| low | cliff top | 120 | 81 | 1,470 | 182 | 1,775 | 201 | 53 | 24 |
| low | storm | 270 | 125 | 1,632 | 295 | 1,931 | 331 | 53 | 28 |

Budgets: high < 1,500 k and < 350 calls, low < 500 k and < 200 calls. All views meet them on average; the one miss is the low interior worst frame (529 k).
Texture memory at a 480x270 window (render targets grow with resolution): high 699 -> 649 MB, low 617 -> 334 MB.

## Findings, ranked by expected gain on a real GPU
Order is a judgement from the counts and shader weights, not from timings.

1. [TERRAIN] DONE. Rock shadow twins drew one list into three cascades (up to 2.0 M triangles at the cliff top) with no far LOD. Now per cascade, four LODs.
2. [LIGHT] DONE. Five dynamic lights were evaluated for every lit pixel at zero intensity; lamp shadow and far relief lookups were too wide. Guarded and reduced.
3. [STATION] DONE. Interior, crops and sandbags were drawn and cast from everywhere; the ceiling lamp shadow redrew the exterior every frame (434 k).
4. [FX] DONE for clear weather. `fxAir` (119 reads, 3,100 operations per half-res pixel) ran at the cliff top on a clear day. In storms it is still the heaviest extra pass on high.
5. [LIGHT] DONE. Low used MSAA 4x on half-float targets; now 2x, with bloom from quarter resolution.
6. [PROPS] DONE. Rover was 47 calls and 109 k triangles in each of three passes.
7. [main] DONE. 13 bone texture uploads per frame: cloned suit meshes now share one skeleton (assets.js).
8. [main] DONE. A pixel budget per tier caps 4K and high-DPI windows (high 2.5 Mpx, medium 1.7, low 1.05).
9. [SUIT] OPEN. Six 2048 suit maps take 128 MB on the GPU; the two ORM maps at 1024 would save 32 MB.
10. [TERRAIN] OPEN. `uNrm` is RGBA with two channels used (32 MB, 16 as RG).
11. [SUIT] OPEN. `assets/models/_suit_test.glb` (4.3 MB) is not used by the game but the packer ships it. Delete it before publishing.
12. [FX, LIGHT] OPEN. Effects drawn only in storms, and the depth of field and motion blur programs, still compile on first use. Return `warm({ compile, upload })` from the module and main.js will run it behind the loading screen.

## main.js, assets.js, quality.js
- Downloads and module code load in parallel; creation order is unchanged. The bar is weighted by file size, then module creation, then GPU work.
- Textures are uploaded and scene shaders compiled (`compileAsync`) before the loading screen lifts, then up to four frames are drawn. Not done with `?shot=1` (add `&warmup=1`). Without KHR_parallel_shader_compile only what is in view is compiled.
- Tested here: no WebGL2 (message), context lost (message), one module blocked (boots, listed in `G.failed`), sandboxed cross-origin frame with script-src lacking wasm-unsafe-eval (falls back to a JS mesh decoder, no storage needed).
- First-run quality comes from the GPU name, capped by a short benchmark, kept in `solitary.autoq`; `?q=` and the player's choice (`solitary.quality`) win. `G.autoQuality()` re-detects. The benchmark thresholds are estimates and have only run against a software renderer.
- If resolution scaling is exhausted and frames stay slow, an automatic tier drops one step (at most twice) with a `notice` event. This path has not been exercised.
- Events: `suspend` / `resume` with tab visibility, `notice {text}`. `G.perf` holds median and p95 frame time.
- Low and medium shrink station and model textures to 1024.
