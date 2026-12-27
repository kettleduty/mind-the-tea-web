// The tea against the results it must match, and against bad readings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Slosh, Pacer, NUMBERS, CUPS } from '../js/slosh.js';

const rad = (degrees) => (degrees * Math.PI) / 180;
const tilt = (degrees) => [Math.sin(rad(degrees)), 0, -Math.cos(rad(degrees))];
const flat = [0, 0, -1];
const turn = (seconds) => (t) =>
  t < seconds ? [(0.4 * ((2 * Math.PI) / seconds) ** 2) / 9.81, 0, -1] : flat;
const shove = (pull) => (t) => (t < 0.3 ? [-pull, 0, -1] : flat);

// Movement, seconds, then ml for the sippy beaker, the mug and the china cup.
const table = [
  ['Flat and still', () => flat, 5, [0, 0, 0]],
  ['Sudden 12 degree tilt', () => tilt(12), 5, [0, 3.5, 14.2]],
  ['The same tilt eased in over 2 s', (t) => tilt(Math.min(12, 6 * t)), 5, [0, 0, 0.9]],
  ['Sudden 25 degree tilt', () => tilt(25), 5, [47.9, 61.1, 74.2]],
  ['Shove of 0.15 g', shove(0.15), 3, [0, 0, 0.9]],
  ['Shove of 0.30 g', shove(0.3), 3, [8.4, 18.9, 30.2]],
  ['Full turn in 6 s', turn(6), 6, [0, 0, 0]],
  ['Full turn in 2.5 s', turn(2.5), 2.5, [2.3, 12.7, 24.5]],
  ['Phone on its side', () => [1, 0, 0], 5, [300, 300, 300]],
];

const run = (cup, pullAt, seconds) => {
  const tea = new Slosh();
  tea.cup = cup;
  for (let i = 0; i < seconds * NUMBERS.steps; i++) tea.step(...pullAt(i / NUMBERS.steps));
  return tea.lost;
};

for (const [name, pullAt, seconds, wanted] of table) {
  test(`results table: ${name}`, (t) => {
    const got = CUPS.map((cup) => run(cup, pullAt, seconds));
    t.diagnostic(`got ${got.map((ml) => ml.toFixed(1)).join(', ')}; wanted ${wanted.join(', ')}`);
    got.forEach((ml, i) => {
      const slack = Math.max(0.3, 0.03 * wanted[i]);
      assert.ok(Math.abs(ml - wanted[i]) <= slack, `${CUPS[i]}: ${ml} against ${wanted[i]}`);
    });
  });
}

// Plays a movement as a phone would: readings at one rate, frames at another.
const play = (pullAt, seconds, readingsASecond, framesASecond, cup = 'mug') => {
  const tea = new Slosh();
  tea.cup = cup;
  const pacer = new Pacer(tea);
  let sent = 0;
  pacer.advance(0, true);
  for (let frame = 1; frame <= seconds * framesASecond; frame++) {
    const now = frame / framesASecond;
    for (; sent / readingsASecond <= now; sent++) {
      pacer.read(sent / readingsASecond, ...pullAt(sent / readingsASecond));
    }
    pacer.advance(now, true);
  }
  return tea.lost;
};

test('the same answer at 60, 100 and 120 readings a second, on slow and fast screens', () => {
  for (const [name, pullAt, seconds] of table) {
    const best = run('mug', pullAt, seconds);
    for (const readings of [60, 100, 120]) {
      for (const frames of [30, 60, 120]) {
        const ml = play(pullAt, seconds, readings, frames);
        // One reading late at 60 a second can shift a shove by a hair.
        assert.ok(Math.abs(ml - best) <= Math.max(0.6, 0.04 * best),
          `${name} at ${readings} readings, ${frames} frames: ${ml} against ${best}`);
      }
    }
  }
});

test('broken or wild readings never break the tea', () => {
  const tea = new Slosh();
  const pacer = new Pacer(tea);
  const wild = [NaN, Infinity, -Infinity, 1e9, -1e9, 0, undefined, null];
  let now = 0;
  pacer.advance(0, true);
  for (let i = 0; i < 4000; i++) {
    now += 1 / 60;
    pacer.read(now, wild[i % 8], wild[(i * 3) % 8], wild[(i * 5) % 8]);
    pacer.advance(now, true);
    assert.ok(Number.isFinite(tea.sx + tea.sy + tea.vx + tea.vy + tea.fullness));
    assert.ok(tea.lost >= 0 && tea.lost <= 300);
  }
});

test('no readings at all leaves a level cup', () => {
  const tea = new Slosh();
  const pacer = new Pacer(tea);
  for (let i = 0; i < 600; i++) pacer.advance(i / 60, true);
  assert.equal(tea.lost, 0);
  assert.equal(tea.fullness, 0);
});

test('a long gap is not played back as a lurch', () => {
  const tea = new Slosh();
  const pacer = new Pacer(tea);
  pacer.advance(0, true);
  pacer.read(0.1, 1, 0, 0);
  pacer.advance(30, true);
  assert.equal(tea.lost, 0);
});

test('tea is over the rim exactly when some is being lost', () => {
  let seed = 7;
  const chance = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
  for (const cup of CUPS) {
    const tea = new Slosh();
    tea.cup = cup;
    let x = 0;
    let y = 0;
    let crossings = 0;
    for (let i = 0; i < 240 * 120; i++) {
      if (i % 40 === 0) [x, y] = [chance() * 0.45, chance() * 0.45];
      if (i % (240 * 10) === 0) tea.topUp();
      const wasEmpty = tea.empty;
      const lostBefore = tea.lost;
      const ml = tea.step(x, y, -1);
      // What the picture will show is worked out from the state before the loss.
      const crossed = tea.slope / (tea.brim + lostBefore / tea.numbers.perSlope) > 1 && !wasEmpty;
      assert.equal(ml > 0, crossed);
      crossings += crossed ? 1 : 0;
    }
    assert.ok(crossings > 100, 'the test should make some tea go over');
  }
});

test('nothing is lost while the tea is frozen, though it still moves', () => {
  const tea = new Slosh();
  for (let i = 0; i < 480; i++) tea.step(1, 0, -0.2, false);
  assert.equal(tea.lost, 0);
  assert.ok(tea.sx > 1);
});

test('the tea leans the right way: tip right, it runs right; shove right, it climbs left', () => {
  const tipped = new Slosh();
  for (let i = 0; i < 60; i++) tipped.step(...tilt(10));
  assert.ok(tipped.sx > 0);
  const shoved = new Slosh();
  for (let i = 0; i < 24; i++) shoved.step(-0.3, 0, -1);
  assert.ok(shoved.sx < 0);
});
