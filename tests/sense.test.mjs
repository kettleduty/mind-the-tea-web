import test from 'node:test';
import assert from 'node:assert/strict';
import { Sense, Stillness, WhichWay, toPicture, SENSING } from '../js/sense.js';

// A phone that is either an iPhone (flat reads -9.81) or any other (+9.81).
const phone = (iPhone) => {
  const sense = new Sense();
  sense.way = new WhichWay(iPhone);
  const sign = iPhone ? 1 : -1;
  return {
    sense,
    // Pull in g as the tea feels it, the hand's own part of it, and turning.
    send(x, y, z, own = [0, 0, 0], spin = 0) {
      const g = 9.81 * sign;
      sense.hear({
        accelerationIncludingGravity: { x: x * g, y: y * g, z: z * g },
        acceleration: { x: own[0] * g, y: own[1] * g, z: own[2] * g },
        rotationRate: { alpha: spin, beta: 0, gamma: 0 },
      });
    },
  };
};

// Runs the clock by hand.
const clock = (t) => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  return (ms) => { now += ms; };
};

test('both kinds of phone give the same pull', () => {
  for (const kind of [true, false]) {
    const { sense, send } = phone(kind);
    send(0.2, -0.1, -0.97);
    assert.ok(Math.abs(sense.pull.x - 0.2) < 1e-9);
    assert.ok(Math.abs(sense.pull.y + 0.1) < 1e-9);
    assert.ok(Math.abs(sense.pull.z + 0.97) < 1e-9);
  }
});

test('a wrong guess about which way is down is put right at once', () => {
  const { sense, send } = phone(true);
  sense.way = new WhichWay(false); // guessed wrong
  send(0.2, 0, -0.98);
  assert.ok(sense.pull.x > 0 && sense.pull.z < 0);
});

test('turning the phone over later does not send the tea uphill', () => {
  const { sense, send } = phone(true);
  for (let i = 0; i < 30; i++) send(0, 0, -1);
  send(0.5, 0, 0.8); // poured right out
  assert.ok(sense.pull.x > 0 && sense.pull.z > 0);
});

test('level needs half a second within five degrees', (t) => {
  const tick = clock(t);
  const { sense, send } = phone(true);
  const lean = (degrees) => {
    const a = (degrees * Math.PI) / 180;
    send(Math.sin(a), 0, -Math.cos(a));
    tick(1000 / 60);
  };
  for (let i = 0; i < 60; i++) lean(8);
  assert.equal(sense.level, false);
  for (let i = 0; i < 25; i++) lean(4);
  assert.equal(sense.level, false);
  for (let i = 0; i < 10; i++) lean(4);
  assert.equal(sense.level, true);
});

test('a shove does not spoil the level check, because the hand is taken out', (t) => {
  const tick = clock(t);
  const { sense, send } = phone(true);
  for (let i = 0; i < 40; i++) {
    send(0.2, 0, -1, [0.2, 0, 0]);
    tick(1000 / 60);
  }
  assert.equal(sense.level, true);
});

// Small made-up shakes with a given size, always the same ones.
const shakes = (size, seed = 3) => {
  let s = seed;
  const one = () => ((s = (s * 48271) % 2147483647) / 2147483647 - 0.5) * 2 * size * Math.sqrt(3);
  return () => [one(), one(), one()];
};

test('a table is told from a hand', (t) => {
  const tick = clock(t);
  // Sensors lie a little: this one is out by 0.012 g and hisses slightly.
  const table = phone(true);
  const hiss = shakes(0.001);
  for (let i = 0; i < 120; i++) {
    const [x, y, z] = hiss();
    table.send(x, y, z - 1.012, [x, y, z - 0.012], 0.1);
    tick(1000 / 60);
  }
  assert.equal(table.sense.putDown(), true);

  // A steady hand still shakes about ten times as much.
  const hand = phone(true);
  const tremble = shakes(0.008);
  for (let i = 0; i < 120; i++) {
    const [x, y, z] = tremble();
    hand.send(x, y, z - 1, [x, y, z], 3);
    tick(1000 / 60);
  }
  assert.equal(hand.sense.putDown(), false);
});

test('put down needs the full time', () => {
  const s = new Stillness();
  for (let i = 0; i <= 60; i++) s.add(i / 60, 0, 0, -1, 0);
  assert.equal(s.over(SENSING.stillFor), null);
  assert.ok(s.over(1).pull < 1e-9);
});

test('a dropped phone is noticed in time, and a wobble is not a drop', (t) => {
  const tick = clock(t);
  const { sense, send } = phone(true);
  send(0, 0, -1);
  for (let i = 0; i < 5; i++) { tick(1000 / 60); send(0, 0, -0.05); }
  assert.equal(sense.dropped, false);
  for (let i = 0; i < 4; i++) { tick(1000 / 60); send(0, 0, -0.05); }
  assert.equal(sense.dropped, true);
  send(0, 0, -1);
  assert.equal(sense.dropped, false);
});

test('missing readings are ignored', () => {
  const { sense } = phone(true);
  sense.hear({ accelerationIncludingGravity: null });
  sense.hear({ accelerationIncludingGravity: { x: null, y: null, z: null } });
  assert.equal(sense.count, 0);
});

test('tea runs to the lowest edge however Safari has turned the picture', () => {
  // The phone's right edge is lowest. Held upright, that is the right of the picture.
  assert.deepEqual(toPicture(1, 0, 0), [1, 0]);
  // Turned a quarter to the left, the phone's right edge is the top of the picture.
  assert.deepEqual(toPicture(1, 0, 90).map((n) => n + 0), [0, 1]);
  // Turned a quarter to the right, it is the bottom.
  assert.deepEqual(toPicture(1, 0, -90).map((n) => n + 0), [0, -1]);
  // Upside down, it is the left.
  assert.deepEqual(toPicture(1, 0, 180).map((n) => n + 0), [-1, 0]);
});
