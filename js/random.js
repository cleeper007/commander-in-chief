// ============================================================
// random.js — the two random entry points used by the application
// ============================================================
//
// Campaign outcomes must use Random. Presentation-only variation (animation
// jitter, cosmetic aircraft selection, soundtrack shuffling) uses
// CosmeticRandom. The two names create an enforceable boundary while both keep
// the legacy Math.random source during this behavior-neutral extraction; tests
// can inject either source independently.
//
// This remains a classic script rather than an ES module. The game has no
// build step and index.html's script order is intentionally load-bearing.

function createRandom(source) {
  let next = source || (() => Math.random());

  function random() {
    return next();
  }

  function int(a, b) {
    return a + Math.floor(random() * (b - a + 1));
  }

  function pick(items) {
    return items[Math.floor(random() * items.length)];
  }

  function chance(probability) {
    return random() < probability;
  }

  function shuffle(items) {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // Test seam. Production never swaps a source; the headless campaign harness
  // replaces the sandbox's Math object, which the default closure reads live.
  function use(nextSource) {
    if (typeof nextSource !== 'function') throw new TypeError('random source must be a function');
    next = nextSource;
  }

  return { random, int, pick, chance, shuffle, use };
}

const Random = createRandom();
const CosmeticRandom = createRandom();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createRandom, Random, CosmeticRandom };
}
