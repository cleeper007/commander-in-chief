'use strict';

const assert = require('assert');
const { createRandom } = require('../js/random.js');

function sequence(values) {
  let i = 0;
  return () => values[i++ % values.length];
}

const rng = createRandom(sequence([0, 0.49, 0.999]));
assert.strictEqual(rng.random(), 0);
assert.strictEqual(rng.int(10, 12), 11);
assert.strictEqual(rng.pick(['a', 'b', 'c']), 'c');

const chanceRng = createRandom(sequence([0.24, 0.25]));
assert.strictEqual(chanceRng.chance(0.25), true, 'chance uses a strict upper bound');
assert.strictEqual(chanceRng.chance(0.25), false, 'draw equal to probability must miss');

const shuffleRng = createRandom(() => 0);
assert.deepStrictEqual(shuffleRng.shuffle([1, 2, 3, 4]), [2, 3, 4, 1]);
assert.deepStrictEqual(shuffleRng.shuffle([]), []);

assert.throws(() => rng.use(null), /random source must be a function/);

console.log('random domain: all tests passed');
