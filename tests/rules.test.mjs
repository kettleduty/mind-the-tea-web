// The rule numbers are in one file, and nowhere else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AWARDS, GROUP, LEVELS, PENALTY, ROUNDS, TIMES } from '../js/rules.js';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

test('the rules are the ones in the plan', () => {
  assert.deepEqual(PENALTY, { skip: 10, table: 10, dodge: 20 });
  assert.deepEqual(GROUP, { fewest: 2, most: 10, usual: 4 });
  assert.deepEqual(ROUNDS, { choices: [1, 3, 5], usual: 3 });
  assert.deepEqual(LEVELS, {
    only: ['easy', 'medium', 'hard'],
    first: ['easy', 'medium'],
    middle: ['easy', 'medium', 'hard'],
    last: ['medium', 'hard'],
    brewOff: ['hard'],
  });
  assert.equal(AWARDS.most, 3);
  const { pour, quickPour, quickDare, hold, take, down, after, between, receipt } = TIMES;
  assert.deepEqual({ pour, quickPour, quickDare, hold, take, down, after, between, receipt },
    { pour: 1.5, quickPour: 1, quickDare: 5, hold: 0.6, take: 1, down: 1, after: 3, between: 4, receipt: 3 });
});

test('the turns and the dealing have no number of their own', () => {
  for (const name of ['js/turns.js', 'js/deal.js', 'js/awards.js']) {
    const code = read(name)
      .replace(/\/\/.*$/gm, '')
      .replace(/export function dice[^]*?\n}\n/, '')  // chance has its own sums
      .replace(/'[^']*'/g, '');
    const numbers = [...code.matchAll(/(?<![\w.])\d[\d.e-]*/g)].map(([number]) => number);
    // Nothing, one, a half (of a shared spill), and a hair's breadth for rounding.
    assert.deepEqual(numbers.filter((n) => !['0', '1', '2', '1e-9'].includes(n)), [], name);
  }
});

test('no penalty is written into the page, where it could be left behind', () => {
  assert.doesNotMatch(read('index.html'), /\+\d|[1-9]\d*(&nbsp;|\s)ml/);
});
