# Lighting, sky and post: what other modules need to know

**Samplers.** Every lit material spends **2** fragment samplers on my side: `uSunShadow` (one hardware-compare depth atlas holding all cascades) and
`envMap` (PMREM ambient). Materials that have 14 or fewer of their own are safe. Each additional shadow-casting SpotLight costs one more in *every* lit material
(three.js behaviour), so keep at most one or two and never toggle `castShadow`/`visible` on lights in play (it recompiles every program); set `intensity = 0` instead.

**No setup needed.** `js/sky.js` patches `THREE.ShaderChunk` / `ShaderLib` at import. Any Standard/Physical/Lambert/Phong material, instanced or skinned, with or without
`onBeforeCompile`, gets sun shadows and dust haze if it keeps the stock includes (`fog_*`, `shadowmap_*`, `lights_fragment_*`, `opaque_fragment`). Just set `castShadow` / `receiveShadow`.
Do not add another shadow-casting DirectionalLight, HemisphereLight or AmbientLight for daylight; the environment map does it.

**Casters.** `shadowSide` null becomes DoubleSide. Tiny things are dropped from coarse cascades automatically. Optional hints: `object.userData.shadowCascades` (bitmask, 1 = nearest ... 8 = far),
`userData.shadowFar = true` (keep an InstancedMesh of small geometry in the far cascades), `userData.maxInstanceScale` (default 2). GPU-displaced geometry needs its own `customDepthMaterial`.

**Units.** Linear HDR, noon sun irradiance about 4.2, sunlit ground radiance about 0.3, horizon sky about 0.5. Emissive that should glow at night but not by day: 0.05 to 0.5. A lamp lens that should bloom: 5 to 30.
Exposure is automatic (GPU metered).

**G.env** (all linear radiance unless noted, updated every frame)
- `dust` 0..1 is the input (set it, sky eases towards it over ~2.5 s); `visibility` metres (30 km to 35 m); `wind` Vector3 m/s with gusts; `gust` -1..1; `night` 0..1
- `skyColor` average sky radiance, `horizonColor`, `groundColor` average sunlit ground radiance, `sunColor` sun irradiance (colour x intensity, 0 at night)
- `indoor` bool (camera inside the station), `indoorAmbient` 0.16 / `greenhouseAmbient` 0.5 share of sky ambient that reaches inside the hull volumes of the contract's station plan
- `fogUniforms` spread into your ShaderMaterial uniforms; `fogGLSL` defines `vec4 fogTerm(vec3 worldPos)` (rgb inscatter, a transmittance): `col = col * f.a + f.rgb * alpha`. Also `vec3 atmSky(vec3 dir, float near)`.
  For a ShaderMaterial with `fog:true`, UniformsLib.fog already carries the uniforms. `import { ATM_GLSL, FOG_GLSL } from './sky.js'` works too.

**G.sky**: `flash({dir,color,intensity,duration})` storm glow, `radiance(dir,out)` CPU sky colour, `refresh()` after jumping time or dust.

**G.post.set({...})**: exposure (multiplier), saturation, contrast, temperature, vignette, grain, sharpen, bloom, ca, shafts, motionBlur 0..1, visorFrost 0..1, damage 0..1, heatHaze 0..1, fade 0..1, fadeColor [r,g,b],
dof {on, focus metres, aperture 0..1}. `G.post.cut()` after teleporting the camera. `G.post.stats` {ms, scale, calls, tris}.

**Pipeline.** scene (jittered, half float, 24 bit standard perspective depth; no log, no reversed) -> GTAO -> TAA -> sharpen -> `G.fx.render(renderer, colorRT, depthTexture)` -> motion blur -> DoF -> bloom -> exposure -> composite.
`colorRT` is single-sample RGBA16F, linear HDR, no depth attachment, full internal resolution. `depthTexture` is the scene depth of the same size (low quality: resolved from MSAA). `G.camera.projectionMatrix` is unjittered when the hook runs;
the depth carries a sub-pixel jitter you can ignore.
Scene alpha of opaque pixels is reserved: it stores a moving/static flag and the ambient share of the lighting (AO only darkens ambient light). Opaque ShaderMaterials should write alpha 1.
Skinned meshes are treated as moving with the player for TAA. Rigid meshes that move with the player (props in hand, rover body): add `defines: { TAA_DYNAMIC: 1 }` to their materials to avoid smearing.
