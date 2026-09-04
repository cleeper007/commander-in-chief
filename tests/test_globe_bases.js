// ============================================================
// tests/test_globe_bases.js — Unit and integration test for
// global military bases on the world chart globe.
// ============================================================
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

console.log('=== 1. Validating js/bases.js dataset ===');
const { US_BASES } = require('../js/bases.js');
assert.strictEqual(US_BASES.length, 343, 'Expected exactly 343 military installations');

const branchCounts = {};
const idSet = new Set();
const LON0 = 38.5, LAT0 = 39.5;
const DEG_X = 1000 / 30;
const DEG_Y = DEG_X / Math.cos(28 * Math.PI / 180);

for (const base of US_BASES) {
  assert(!idSet.has(base.id), `Duplicate ID found: ${base.id}`);
  idSet.add(base.id);

  assert(base.name, `Missing name for ${base.id}`);
  assert(base.short, `Missing short name for ${base.id}`);
  assert(base.branch, `Missing branch for ${base.id}`);
  assert(base.city, `Missing city for ${base.id}`);
  assert(base.state, `Missing state for ${base.id}`);

  // Numeric checks
  assert(typeof base.lat === 'number' && !isNaN(base.lat), `Invalid lat for ${base.id}`);
  assert(typeof base.lon === 'number' && !isNaN(base.lon), `Invalid lon for ${base.id}`);
  assert(base.lat >= -90 && base.lat <= 90, `Lat out of range for ${base.id}: ${base.lat}`);
  assert(base.lon >= -180 && base.lon <= 180, `Lon out of range for ${base.id}: ${base.lon}`);

  // Projection formula checks
  const expectedX = Math.round(((base.lon - LON0) * DEG_X) * 10) / 10;
  const expectedY = Math.round(((LAT0 - base.lat) * DEG_Y) * 10) / 10;
  assert.strictEqual(base.x, expectedX, `Mismatched x projection for ${base.id}: expected ${expectedX}, got ${base.x}`);
  assert.strictEqual(base.y, expectedY, `Mismatched y projection for ${base.id}: expected ${expectedY}, got ${base.y}`);

  branchCounts[base.branch] = (branchCounts[base.branch] || 0) + 1;
}

assert.strictEqual(branchCounts['Army'], 69, 'Army count mismatch');
assert.strictEqual(branchCounts['Air Force'], 78, 'Air Force count mismatch');
assert.strictEqual(branchCounts['Space Force'], 14, 'Space Force count mismatch');
assert.strictEqual(branchCounts['Navy'], 56, 'Navy count mismatch');
assert.strictEqual(branchCounts['Marine Corps'], 29, 'Marine Corps count mismatch');
assert.strictEqual(branchCounts['Coast Guard'], 15, 'Coast Guard count mismatch');
assert.strictEqual(branchCounts['ANG'], 56, 'ANG count mismatch');
assert.strictEqual(branchCounts['AF Reserve'], 26, 'AF Reserve count mismatch');
console.log('✓ All 343 installations verified with accurate projections and counts.');

console.log('=== 2. Validating world.html markup & css/world.css ===');
const worldHtml = fs.readFileSync(path.join(__dirname, '..', 'world.html'), 'utf8');
assert(worldHtml.includes('js/bases.js'), 'world.html must include js/bases.js');
assert(worldHtml.includes('id="bases"'), 'world.html must include #bases SVG group');
assert(worldHtml.includes('id="branch-filters"'), 'world.html must include #branch-filters');
assert(worldHtml.includes('id="base-tooltip"'), 'world.html must include #base-tooltip');
assert(worldHtml.includes('Globe.setBranchFilter'), 'world.html must hook up Globe.setBranchFilter');

const worldCss = fs.readFileSync(path.join(__dirname, '..', 'css', 'world.css'), 'utf8');
assert(worldCss.includes('.base-marker'), 'css/world.css must style .base-marker');
assert(worldCss.includes('.base-tooltip'), 'css/world.css must style .base-tooltip');
assert(worldCss.includes('#branch-filters'), 'css/world.css must style #branch-filters');
assert(worldCss.includes('.branch-army'), 'css/world.css must style .branch-army');
assert(worldCss.includes('.branch-space-force'), 'css/world.css must style .branch-space-force');

// The two stylesheets carry the same marker rules on purpose (see the note
// above the block in css/style.css): globe.js draws both surfaces, so a rule
// present in one and missing from the other means the renderer has grown a
// second appearance. These are the rules the tier switch and the glyph fill
// depend on, and every one of them has to be in both files.
const gameCss = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
for (const rule of ['.bases-layer.glyphs .base-dot', '.bases-layer.glyphs .base-glyph',
                    '.bases-layer.close .base-detail', '.base-glyph > path',
                    '.base-cut', '.branch-army { --bc:']) {
  assert(worldCss.includes(rule), 'css/world.css must carry ' + rule);
  assert(gameCss.includes(rule), 'css/style.css must carry ' + rule);
}
// `.base-glyph path` as a DESCENDANT selector is (0,1,1) and beats .base-cut's
// (0,1,0), so it paints every fitting in the branch colour and the recess
// disappears into the mark. It shipped that way once and nothing caught it
// because the shape still looked right at a glance.
for (const [name, css] of [['world.css', worldCss], ['style.css', gameCss]]) {
  assert(!/\.base-glyph\s+path\s*\{/.test(css),
    name + ': .base-glyph path must use the child combinator or it overrides .base-cut');
}
// A transition on `transform` fights drawBases, which rewrites it every frame.
const markerRule = /\.base-marker\s*\{[^}]*\}/.exec(worldCss)[0];
assert(!/transition[^;]*transform/.test(markerRule),
  '.base-marker must not transition transform — drawBases rewrites it per frame');
console.log('✓ world.html and both stylesheets include all required elements and styles.');

console.log('=== 3. Testing Globe rendering and interaction in headless DOM ===');
const elements = {};
function makeEl(tag, id) {
  const listeners = {};
  const children = [];
  const el = {
    tagName: tag.toUpperCase(),
    id: id || '',
    style: {},
    classList: {
      _classes: new Set(),
      add: function(c) { this._classes.add(c); },
      remove: function(c) { this._classes.delete(c); },
      contains: function(c) { return this._classes.has(c); },
      toggle: function(c, force) { if (force !== undefined ? force : !this._classes.has(c)) this._classes.add(c); else this._classes.delete(c); }
    },
    dataset: {},
    children,
    parentNode: null,
    appendChild: function(c) { children.push(c); c.parentNode = this; return c; },
    replaceChild: function(newC, oldC) {
      const idx = children.indexOf(oldC);
      if (idx !== -1) children[idx] = newC;
      newC.parentNode = this;
      return newC;
    },
    querySelector: function(sel) {
      if (sel.startsWith('#')) return elements[sel.slice(1)] || null;
      return null;
    },
    querySelectorAll: function() { return []; },
    setAttribute: function(k, v) { this[k] = v; },
    getAttribute: function(k) { return this[k] || null; },
    addEventListener: function(evt, fn) { listeners[evt] = listeners[evt] || []; listeners[evt].push(fn); },
    dispatchEvent: function(evt) { (listeners[evt.type] || []).forEach(fn => fn(evt)); },
    getBoundingClientRect: () => ({ width: 1000, height: 760, left: 0, top: 0, right: 1000, bottom: 760 })
  };
  if (id) elements[id] = el;
  return el;
}

const ctx = {
  document: {
    getElementById: (id) => elements[id] || null,
    createElement: (tag) => makeEl(tag),
    createElementNS: (ns, tag) => makeEl(tag),
    head: makeEl('head')
  },
  window: {
    innerWidth: 1000,
    innerHeight: 760,
    addEventListener: () => {}
  },
  requestAnimationFrame: (cb) => setTimeout(cb, 16),
  cancelAnimationFrame: (id) => clearTimeout(id),
  performance: { now: () => 100 },
  console: console,
  Math: Math,
  Float32Array: Float32Array,
  Set: Set,
  Map: Map,
  Array: Array,
  isNaN: isNaN,
  isFinite: isFinite,
  parseFloat: parseFloat
};
ctx.window.requestAnimationFrame = ctx.requestAnimationFrame;
ctx.window.cancelAnimationFrame = ctx.cancelAnimationFrame;

// Build DOM hierarchy
const world = makeEl('svg', 'world');
const cam = makeEl('g', 'cam');
const space = makeEl('rect', 'space');
const atmosphere = makeEl('circle', 'atmosphere');
const disc = makeEl('circle', 'disc');
const graticule = makeEl('path', 'graticule');
const countries = makeEl('g', 'countries');
const seaLabels = makeEl('g', 'sea-labels');
const labels = makeEl('g', 'labels');
const bases = makeEl('g', 'bases');
const tooltip = makeEl('div', 'base-tooltip');

world.appendChild(space);
world.appendChild(atmosphere);
world.appendChild(disc);
cam.appendChild(graticule);
cam.appendChild(countries);
world.appendChild(cam);
world.appendChild(seaLabels);
world.appendChild(labels);
world.appendChild(bases);

vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'worldgeo.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'bases.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'globe.js'), 'utf8') + '; globalThis.Globe = Globe;', ctx);

const Globe = vm.runInContext('Globe', ctx);
const initInfo = Globe.init();
assert.strictEqual(initInfo.bases, 343, 'Globe.init should report 343 bases loaded');
console.log('✓ Globe.init() initialized successfully with 343 bases');

// Initial view facing Middle East
Globe.render();
const initialBases = Globe.getBases();
const visibleFacingMiddleEast = initialBases.filter(b => b.on).length;
assert(visibleFacingMiddleEast > 0 && visibleFacingMiddleEast < 343,
  `Expected partial visibility on globe face, got ${visibleFacingMiddleEast}`);
console.log(`✓ Front-face culling works: ${visibleFacingMiddleEast} bases visible facing Middle East`);

// Rotate camera to USA
Globe.goto(-98, 38, 0.2);
Globe.render();
const visibleFacingUSA = initialBases.filter(b => b.on).length;
assert(visibleFacingUSA > visibleFacingMiddleEast,
  `Expected more bases visible facing USA, got ${visibleFacingUSA} vs ${visibleFacingMiddleEast}`);
console.log(`✓ Camera rotation works: ${visibleFacingUSA} bases visible facing North America`);

// Test branch filter
Globe.setBranchFilter('space-force');
Globe.render();
const spaceBasesVisible = initialBases.filter(b => b.on).length;
assert(spaceBasesVisible > 0 && spaceBasesVisible <= 14,
  `Space force filter failed: got ${spaceBasesVisible}`);
console.log(`✓ Branch filter works: ${spaceBasesVisible} Space Force bases visible`);

// Reset filter
Globe.setBranchFilter('all');
Globe.render();
assert.strictEqual(initialBases.filter(b => b.on).length, visibleFacingUSA);
console.log('✓ Branch filter reset works');

// How far a path actually reaches from the origin. It has to track the pen
// rather than take the largest number in the string: `h9.40` is a WIDTH and
// the naive read called the Marine mark 9.4 units across when it is 5. Arcs
// contribute their endpoints, which for the circle idiom every ring in this
// set is drawn with lands exactly on the radius.
function pathReach(d) {
  let max = 0, x = 0, y = 0;
  const hit = (px, py) => { max = Math.max(max, Math.abs(px), Math.abs(py)); };
  for (const [, cmd, argstr] of d.matchAll(/([MLCAhvZz])([^MLCAhvZz]*)/g)) {
    const n = (argstr.match(/-?\d*\.?\d+/g) || []).map(Number);
    if (cmd === 'M' || cmd === 'L') { for (let i = 0; i + 1 < n.length; i += 2) { x = n[i]; y = n[i + 1]; hit(x, y); } }
    else if (cmd === 'C') { for (let i = 0; i + 5 < n.length; i += 6) { hit(n[i], n[i+1]); hit(n[i+2], n[i+3]); x = n[i+4]; y = n[i+5]; hit(x, y); } }
    else if (cmd === 'A') { for (let i = 0; i + 6 < n.length; i += 7) { x = n[i+5]; y = n[i+6]; hit(x, y); } }
    else if (cmd === 'h') { for (const v of n) { x += v; hit(x, y); } }
    else if (cmd === 'v') { for (const v of n) { y += v; hit(x, y); } }
  }
  return max;
}

console.log('=== 4. The mark a base wears ===');

// GLYPH IS KIND. Every kind generate_bases.js can emit needs an entry in
// BASE_ART, or it draws as the fallback block and nothing on screen says so.
const genSrc = fs.readFileSync(path.join(__dirname, '..', 'tools', 'generate_bases.js'), 'utf8');
const emitted = new Set((genSrc.match(/return '([a-z]+)';/g) || [])
  .map(m => m.replace(/return '|';/g, '')));
assert(emitted.size >= 7, `Expected generate_bases.js to emit 7+ kinds, saw ${emitted.size}`);
for (const kind of emitted) {
  assert(Globe.ART[kind], `BASE_ART has no mark for kind '${kind}' — it would draw as the fallback`);
}
// and the other direction: every kind the DATA carries
const dataKinds = new Set(US_BASES.map(b => b.kind));
for (const kind of dataKinds) assert(Globe.ART[kind], `No mark for kind '${kind}' in js/bases.js`);
console.log(`✓ Every kind has a mark: ${[...dataKinds].sort().join(', ')}`);

// Each mark is one fill in roughly the same box. A glyph authored twice the
// size of its neighbours arrives twice the weight on a chart carrying 343 of
// them, and one scale sizes the whole set.
for (const [kind, art] of Object.entries(Globe.ART)) {
  assert(typeof art.d === 'string' && art.d.length > 10, `${kind}: no body path`);
  assert(!/fill=|stroke=/.test(art.d + (art.cut || '')),
    `${kind}: a mark carries no colour of its own — the branch selectors paint it`);
  const reach = pathReach(art.d) * (art.s || 1);
  assert(reach <= 7.6, `${kind}: authored to ${reach.toFixed(2)}, outside the +/-7 box`);
}
console.log('✓ All marks are one uncoloured fill inside the shared box');

// prepBases has to carry `kind` through or every marker draws the fallback.
assert(Globe.getBases().every(b => b.kind), 'prepBases must carry kind onto the marker');

// The two tiers, and the hysteresis. A tier that flipped on a single wheel
// notch would change the character of the whole layer mid-gesture.
const T = Globe.TIERS;
assert(T.glyph > 35, 'the glyph tier must open wider than the label tier — a name has to be read, a silhouette only recognised');
assert(T.hyst > 0, 'the tier switch needs hysteresis');
// A glyph is never smaller than the dot it replaced, at any arc either serves.
const dotBiggest  = T.scale(60, false), glyphSmallest = T.scale(T.glyph, true);
assert(glyphSmallest >= dotBiggest * 0.85,
  `glyph tier opens at ${glyphSmallest} against a dot at ${dotBiggest} — the mark would shrink on zooming IN`);
// and the dot is at its smallest on the fully-zoomed-out globe, which is the
// one view where every marker in CONUS is inside its neighbour.
assert(T.scale(271, false) < T.scale(74, false), 'the dot must taper as the frame opens');
console.log(`✓ Tiers: dot ${T.scale(271,false).toFixed(2)}-${T.scale(74,false).toFixed(2)}, ` +
            `glyph ${glyphSmallest.toFixed(2)}-${T.scale(5,true).toFixed(2)}, opens at ${T.glyph} deg (+${T.hyst} hyst)`);

// The limb closes over a few degrees rather than switching off on a threshold:
// 343 marks blinking out one at a time along the horizon is the flicker that
// reads as the layer being unsteady rather than as the earth turning.
Globe.goto(-98, 38, 0.2);
Globe.render();
const fades = initialBases.filter(b => b.on).map(b => +(b.el.style.opacity || 1));
assert(fades.some(o => o > 0 && o < 1), 'no marker is part-faded — the limb is still a hard cutoff');
console.log(`✓ Limb fade: ${fades.filter(o => o < 1).length} of ${fades.length} marks closing on the horizon`);

console.log('=== ALL TESTS PASSED! ===');
