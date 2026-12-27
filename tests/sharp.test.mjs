import test from 'node:test';
import assert from 'node:assert/strict';
import { Sharpness } from '../js/sharp.js';

// Runs it on a pretend phone, whose frames take as long as 'time' says for the
// sharpness it is drawing at. Returns every sharpness it used, in order.
const run = (time, frames = 1200) => {
  const sharp = new Sharpness();
  const used = [sharp.most];
  for (let i = 0; i < frames; i++) {
    sharp.watch(time(sharp.most, i));
    if (sharp.most !== used.at(-1)) used.push(sharp.most);
  }
  return used;
};

test('a phone that keeps up stays as sharp as it can', () => {
  assert.deepEqual(run(() => 1 / 60), [3]);
  assert.deepEqual(run(() => 1 / 120), [3]);
});

test('Low Power Mode does not blur the tea', () => {
  // It tries once, sees that nothing changes, and goes back for good.
  assert.deepEqual(run(() => 1 / 30, 20000), [3, 2, 3]);
});

test('a slow phone draws fewer dots, and only as few as it needs', () => {
  assert.deepEqual(run((most) => (most > 2 ? 1 / 30 : 1 / 60)), [3, 2]);
  assert.deepEqual(run((most) => (most > 2 ? 1 / 20 : most > 1.5 ? 1 / 30 : 1 / 60)), [3, 2, 1.5]);
});

test('one late frame, or a page that was put away, changes nothing', () => {
  assert.deepEqual(run((_, i) => (i % 100 === 50 ? 0.15 : 1 / 60)), [3]);
  assert.deepEqual(run((_, i) => (i % 40 === 20 ? 30 : 1 / 60)), [3]);
});

test('it tries again if Low Power Mode is not the only trouble', () => {
  const later = (most, i) => (i < 600 ? 1 / 30 : most > 2 ? 1 / 15 : 1 / 30);
  assert.deepEqual(run(later), [3, 2, 3, 2]);
});
