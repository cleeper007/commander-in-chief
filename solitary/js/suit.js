// Heron suit materials. upgradeSuit(root,{quality,aniso}) swaps the plain glTF materials for the in-game ones and
// returns { setOxygen(0..1), setLamps(0..1), setScreen(texture|null), setDust(0..1), lod(bool) , mats }.
// Needs no assets beyond astronaut.glb: the weave detail map is generated here.
import * as THREE from 'three';

function weaveTexture(n = 128, threads = 16) { // tangent-space normal (rg) + shade (b) of a plain weave with slub noise
  const h = new Float32Array(n * n), p = n / threads; let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const wa = Array.from({ length: threads }, () => .82 + .36 * rnd()), we = Array.from({ length: threads }, () => .82 + .36 * rnd());
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = Math.floor(x / p), j = Math.floor(y / p), u = x / p - i - .5, v = y / p - j - .5, over = (i + j) & 1;
    const warp = Math.sqrt(Math.max(0, 1 - 3.6 * u * u)) * (over ? 1 - 1.1 * v * v : .45 + 1.1 * v * v) * wa[i];
    const weft = Math.sqrt(Math.max(0, 1 - 3.6 * v * v)) * (over ? .45 + 1.1 * u * u : 1 - 1.1 * u * u) * we[j];
    h[y * n + x] = Math.max(warp, weft);
  }
  const d = new Uint8Array(n * n * 4), at = (x, y) => h[((y + n) % n) * n + (x + n) % n];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * 1.1, dy = (at(x, y + 1) - at(x, y - 1)) * 1.1, l = Math.hypot(dx, dy, 1), k = (y * n + x) * 4;
    d[k] = 128 - 127 * dx / l; d[k + 1] = 128 - 127 * dy / l; d[k + 2] = 255 * Math.min(1, at(x, y)); d[k + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

export function upgradeSuit(root, { quality = 'high', aniso = 8 } = {}) {
  const mats = {}, meshes = {}, weave = weaveTexture(), uDust = { value: 0 }; weave.anisotropy = aniso;
  root.traverse(o => {
    if (!o.isMesh) return; const m = o.material, n = m.name; meshes[o.name] = o; o.frustumCulled = false;
    const small = /^(status_|lamp|wrist_screen|visor|head_inner)/.test(n); o.castShadow = !small || n === 'head_inner'; o.receiveShadow = !/^(status_|lamp|wrist_screen|visor)/.test(n);
    if (/_lod1$/.test(o.name)) o.visible = false;
    if (mats[n]) { o.material = mats[n]; return; }
    for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) if (m[k]) m[k].anisotropy = aniso;
    mats[n] = m;
  });
  const dustChunk = `
    // extra dust picked up in play: settles on whatever faces up and on the legs' texture-space grime
    { float up = smoothstep(-.1, .9, (vec4(normal,0.)*viewMatrix).y); float k = uDust*(.35+.65*up); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.375,.133,.055), k*.75); roughnessFactor = mix(roughnessFactor,.96,k); metalnessFactor *= 1.-k; }`;
  const body = mats.body, hard = mats.hard;
  body.onBeforeCompile = s => {
    s.uniforms.tWeave = { value: weave }; s.uniforms.uDust = uDust;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tWeave; uniform float uDust; float cloth_=0.;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n cloth_ = smoothstep(.74,.84,roughnessFactor);')
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2. - 1.;
        vec3 wv = texture2D( tWeave, vNormalMapUv * WEAVE ).xyz; float fine = cloth_;
        mapN.xy *= normalScale; mapN.xy += (wv.xy*2.-1.) * .55 * fine; diffuseColor.rgb *= mix(1., .80+.30*wv.z, fine);
        normal = normalize( tbn * mapN );${dustChunk}`)
      // cheap cloth fuzz: grazing light catches loose fibres
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { float f = pow(1.-saturate(dot(normal, normalize(vViewPosition))), 3.5); reflectedLight.indirectDiffuse += f*.35*cloth_*irradiance*BRDF_Lambert(diffuseColor.rgb+.12); }`);
    s.fragmentShader = s.fragmentShader.replace(/WEAVE/g, (+(body.userData.weave ?? 100)).toFixed(1));
  };
  hard.onBeforeCompile = s => { s.uniforms.uDust = uDust; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDust;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + dustChunk); };
  hard.envMapIntensity = 1.0; body.envMapIntensity = 1.0;

  // bubble: neutral polycarbonate with a vapour-gold band that thickens towards the brow
  const old = mats.visor, v = new THREE.MeshStandardMaterial({ name: 'visor', color: 0x0d0a07, roughness: .045, metalness: 0, transparent: true, opacity: 1, premultipliedAlpha: true, depthWrite: false, envMapIntensity: 1.6 });
  v.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        float gold = smoothstep(1.66, 1.84, vRest.y); material.specularColor = mix(vec3(.10,.085,.065), vec3(.62,.40,.15), gold); material.specularF90 = 1.;`)
      .replace('#include <opaque_fragment>', `
        float fr = pow(1.-saturate(dot(normal, normalize(vViewPosition))), 2.2); float a = mix(mix(.50,.80,gold), .95, fr);
        gl_FragColor = vec4(totalSpecular + totalDiffuse*a, a);`)
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
  if (old) root.traverse(o => { if (o.isMesh && o.material === old) { o.material = v; o.renderOrder = 5; } }); mats.visor = v;

  const LIME = new THREE.Color(0xd7e04a), AMBER = new THREE.Color(0xff9a2e), RED = new THREE.Color(0xff3a22);
  for (let i = 0; i < 5; i++) if (mats['status_' + i]) mats['status_' + i].emissive.copy(LIME);
  const api = {
    mats, meshes,
    setOxygen(f, t = 0) { // five segments drain from the top; last one blinks
      const c = f > .4 ? LIME : f > .2 ? AMBER : RED, n = f * 5;
      for (let i = 0; i < 5; i++) { const m = mats['status_' + i]; if (!m) continue; const k = THREE.MathUtils.clamp(n - i, 0, 1), blink = i === 0 && f < .2 ? (Math.sin(t * 9) > 0 ? 1 : .15) : 1; m.emissive.copy(c); m.emissiveIntensity = (.04 + 2.6 * k) * blink; }
    },
    setLamps(k) { if (mats.lamp) mats.lamp.emissiveIntensity = .15 + 14 * k; },
    setScreen(tex, k = 1.2) { const m = mats.wrist_screen; if (!m) return; if (tex) { m.emissiveMap = tex; m.needsUpdate = true; } m.emissiveIntensity = k; },
    setDust(k) { uDust.value = k; },
    lod(on) { for (const n of ['body', 'hard']) { if (meshes[n + '_lod1']) { meshes[n + '_lod1'].visible = on; meshes[n].visible = !on; } } },
  };
  api.setOxygen(1); api.setLamps(0); api.setScreen(null); return api;
}
