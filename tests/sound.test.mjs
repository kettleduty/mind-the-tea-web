import test from 'node:test';
import assert from 'node:assert/strict';
import * as make from '../js/samples.js';
import { Sound } from '../js/sound.js';

const loudest = (list) => list.reduce((most, s) => Math.max(most, Math.abs(s)), 0);

// How many times a second the sound crosses the middle: a rough pitch.
const pitch = (list) => {
  let times = 0;
  for (let i = 1; i < list.length; i++) if (list[i] * list[i - 1] < 0) times++;
  return (times / 2) * (make.RATE / list.length);
};

// Enough of a phone's sound to play into, and a note of what was asked of it.
const speaker = () => {
  const dial = (value) => ({ value, setTargetAtTime(n) { this.value = n; }, cancelScheduledValues() {} });
  const part = (more = {}) => ({ connect: (to) => to, ...more });
  const started = [];
  return {
    started,
    state: 'suspended',
    currentTime: 0,
    resume() { this.state = 'running'; return Promise.resolve(); },
    suspend() { this.state = 'suspended'; return Promise.resolve(); },
    createBuffer: (_, length) => ({ length, copyToChannel() {} }),
    createDynamicsCompressor: () => part({ threshold: dial(0), knee: dial(0), ratio: dial(0), attack: dial(0), release: dial(0) }),
    createGain: () => part({ gain: dial(1) }),
    createBiquadFilter: () => part({ frequency: dial(0), Q: dial(0) }),
    createBufferSource() {
      const source = part({ playbackRate: dial(1), start: () => started.push(source), stop() { source.stopped = true; } });
      return source;
    },
  };
};

// A phone that is switched on, and a list of the sounds it plays from then on.
const listening = () => {
  const phone = speaker();
  const sound = new Sound(() => phone);
  sound.wake();
  const heard = [];
  const play = sound.play.bind(sound);
  sound.play = (name, ...rest) => { heard.push(name); play(name, ...rest); };
  const run = (seconds, how) => {
    for (let i = 0; i < seconds * 60; i++) sound.tea(1 / 60, { fullness: 0, swing: 0, ml: 0, ...how });
  };
  return { phone, sound, heard, run };
};

test('every sound is whole, never too loud, and begins and ends in silence', () => {
  const all = [make.pour(1.5), make.pour(1), make.drip(1), make.drip(2), make.slop(1), make.slop(2), make.spoon(), make.clink(), make.setDown(), make.till(), make.stamp()];
  for (const sound of all) {
    assert.ok(sound.every(Number.isFinite));
    assert.ok(loudest(sound) > 0.2 && loudest(sound) <= 0.81);
    assert.ok(Math.abs(sound[0]) < 0.01 && Math.abs(sound.at(-1)) < 0.01);
  }
});

test('the slosh joins up with itself', () => {
  const loop = make.slosh();
  assert.ok(loop.every(Number.isFinite));
  let step = 0;
  for (let i = 1; i < loop.length; i++) step = Math.max(step, Math.abs(loop[i] - loop[i - 1]));
  assert.ok(Math.abs(loop[0] - loop.at(-1)) <= step);
});

test('the pour climbs in pitch as the cup fills', () => {
  const sound = make.pour(1.5);
  const part = (from, to) => pitch(sound.slice(from * make.RATE, to * make.RATE));
  assert.ok(part(0.9, 1.2) > 1.25 * part(0.2, 0.5));
});

test('a cup that is close to spilling sounds louder and lower', () => {
  const { sound, run } = listening();
  let before = null;
  for (const fullness of [0.2, 0.5, 0.8, 1]) {
    run(0.2, { fullness, swing: 0.4 });
    const now = { loud: sound.slosh.gain.value, high: sound.muffle.frequency.value };
    if (before) assert.ok(now.loud > before.loud && now.high < before.high);
    before = now;
  }
  run(0.2, {});
  assert.equal(sound.slosh.gain.value, 0);
});

test('a little over drips, and a lot slops', () => {
  const { heard, run } = listening();
  run(0.5, { ml: 0.4 / 30 });
  assert.deepEqual(heard, ['drip']);
  run(1, {});
  heard.length = 0;
  // The first drop lands just ahead of the rest.
  run(0.3, { ml: 1 });
  assert.deepEqual(heard, ['drip', 'slop']);
});

test('on hold means silent', () => {
  const { sound, run, phone } = listening();
  run(0.2, { fullness: 0.9, swing: 0.5 });
  sound.play('slop');
  sound.hush();
  assert.equal(sound.slosh.gain.value, 0);
  assert.ok(phone.started.at(-1).stopped);
  sound.quiet = true;
  run(0.2, { fullness: 0.9, swing: 0.5 });
  assert.equal(sound.slosh.gain.value, 0);
});

test('switched off, it never starts', () => {
  let opened = 0;
  const sound = new Sound(() => { opened += 1; return speaker(); });
  sound.on = false;
  sound.wake();
  sound.pour(1);
  sound.tea(1, { fullness: 1, swing: 1, ml: 5 });
  sound.hush();
  sound.rest();
  assert.equal(opened, 0);
});

test('the receipt can still be heard once the cup has gone', async () => {
  const { sound, phone, heard } = listening();
  sound.talking = true;
  sound.tea(1, { fullness: 0.5, swing: 0.5, ml: 0 });
  assert.equal(sound.out.gain.value, 0.4);
  sound.rest();
  assert.equal(sound.out.gain.value, 1, 'no longer turned down for the voice');
  sound.wake();
  sound.play('till');
  sound.play('stamp');
  sound.sleep();
  assert.deepEqual(heard, ['till', 'stamp']);
  assert.ok(phone.started.slice(-2).every((source) => !source.stopped), 'the stamp rings on');
  // And the next game starts with the sound awake, even if it comes at once.
  sound.wake();
  await new Promise((ready) => { setTimeout(ready, 1600); });
  assert.equal(phone.state, 'running');
});

test('a phone with no sound at all does not mind', () => {
  const sound = new Sound(() => { throw new Error('none'); });
  sound.wake();
  sound.pour(1);
  sound.tea(1, { fullness: 1, swing: 1, ml: 5 });
  sound.hush();
});
