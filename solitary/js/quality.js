// First-run picture quality: what the GPU calls itself, capped by a short measured benchmark. Never throws, never blocks for long.
export const TIERS = ['low', 'medium', 'high', 'ultra'];
export const store = { // storage is blocked in sandboxed frames and private windows
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* memory only */ } },
};

export function gpuName(gl) {
  try {
    const plain = String(gl.getParameter(gl.RENDERER) ?? ''); // Firefox already answers here; others say "WebKit WebGL"
    if (plain && !/^webkit webgl$/i.test(plain)) return plain;
    const x = gl.getExtension('WEBGL_debug_renderer_info'); return String((x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) || plain);
  } catch { return ''; }
}

// null = no idea, let the benchmark decide
export function tierFromName(n) {
  const has = r => r.test(n);
  if (has(/swiftshader|llvmpipe|softpipe|basic render|software/i)) return 'low';
  if (has(/apple m\d/i)) return has(/apple m\d+ (max|ultra)/i) ? 'ultra' : 'high';
  if (has(/apple gpu/i)) return null; // Safari hides the model
  if (has(/apple a\d/i)) return 'medium';
  if (has(/rtx (pro|a\d)?\s*(3080|3090|407|408|409|507|508|509)/i)) return has(/laptop|mobile/i) ? 'high' : 'ultra';
  if (has(/rtx|gtx (10[678]0|16\d\d)|titan/i)) return 'high';
  if (has(/gtx (9[678]0|10[345]0)|quadro|nvidia t\d/i)) return 'medium';
  if (has(/geforce (mx|gt )|geforce \d{3}m?\b/i)) return 'low';
  if (has(/radeon.*rx (6[7-9]|7[7-9]|9)\d\d/i)) return has(/\dm|\ds\b/i) ? 'high' : 'ultra';
  if (has(/radeon.*(rx (5[6-9]00|6[4-6]\d\d|7[4-6]\d\d|vega)|pro (5[5-9]|w))/i)) return 'high';
  if (has(/radeon.*(rx \d|pro|[6-9][68]0m)/i)) return 'medium';
  if (has(/radeon/i)) return 'low';
  if (has(/intel.*arc/i)) return has(/arc.*(a[57]\d\d|b\d\d\d)/i) ? 'high' : 'medium';
  if (has(/intel.*iris.*xe|intel.*iris.*plus/i)) return 'medium';
  if (has(/intel/i)) return 'low';
  if (has(/adreno|mali|powervr|xclipse|videocore/i)) return 'low';
  return null;
}

// Shader arithmetic rate in rough GFLOPS. About 40 ms on a real GPU, bails out early on slow ones.
export function benchmark(gl) {
  const N = 640, IT = 96, FLOPS = N * N * IT * 32; const kill = [];
  try {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); kill.push(() => gl.deleteShader(o)); return o; };
    const p = gl.createProgram(); kill.push(() => gl.deleteProgram(p));
    gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 q = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0); }'));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float; uniform vec4 k; out vec4 o; void main(){ vec4 a = gl_FragCoord.xyxy * k, b = a.wzyx + k; for (int i = 0; i < ${IT}; i++) { a = a * b + k; b = b * a.yzwx + k.wzyx; a = fract(a); b = b * a.zwxy + a; b = b * 0.37 + k; } o = fract(a + b); }`));
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    const t = gl.createTexture(), f = gl.createFramebuffer(), va = gl.createVertexArray(); kill.push(() => { gl.deleteTexture(t); gl.deleteFramebuffer(f); gl.deleteVertexArray(va); });
    gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.bindVertexArray(va); gl.useProgram(p); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.viewport(0, 0, N, N); const u = gl.getUniformLocation(p, 'k'), px = new Uint8Array(4);
    const run = n => { const t0 = performance.now(); for (let i = 0; i < n; i++) { gl.uniform4f(u, .0013 + i * 1e-4, .0021, .0007, .31); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t0; };
    gl.viewport(0, 0, 32, 32); const probe = run(1); if (probe > 60) return 1; gl.viewport(0, 0, N, N); // the first call also pays for compiling
    let ms = run(1); if (ms > 40) return FLOPS / ms / 1e6; run(4); // lets the clocks ramp up
    let best = 1e9; const base = Math.min(run(0), run(0)); for (let i = 0; i < 4; i++) { ms = run(6); best = Math.min(best, ms); if (ms > 30) break; }
    return 6 * FLOPS / Math.max(best - base, .1) / 1e6;
  } catch { return null; } finally { for (const f of kill) try { f(); } catch { /* context gone */ } }
}

export function detect() {
  const c = document.createElement('canvas'); c.width = c.height = 4; let gl = null; try { gl = c.getContext('webgl2', { powerPreference: 'high-performance', antialias: false, depth: false }); } catch { /* handled below */ }
  if (!gl) return { gl: false, tier: 'low', name: '', gflops: null };
  const name = gpuName(gl); let tier = tierFromName(name), gflops = null; const touch = globalThis.matchMedia?.('(pointer:coarse)').matches && !globalThis.matchMedia?.('(any-pointer:fine)').matches;
  if (!/swiftshader|llvmpipe|software/i.test(name)) gflops = benchmark(gl);
  if (gflops) { // measured speed is a fraction of the marketing figure; the name may only be pulled down by it
    const cap = gflops < 250 ? 'low' : gflops < 700 ? 'medium' : gflops < 3500 ? 'high' : 'ultra'; if (tier === null) tier = cap === 'ultra' ? 'high' : cap; else if (TIERS.indexOf(cap) < TIERS.indexOf(tier)) tier = cap;
  }
  tier ??= 'medium'; if (touch && tier !== 'low') tier = 'medium' === tier ? 'low' : 'medium';
  gl.getExtension('WEBGL_lose_context')?.loseContext(); return { gl: true, tier, name, gflops: gflops && Math.round(gflops) };
}
