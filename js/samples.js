// Every sound in the game, worked out from scratch, so there is nothing to
// download and nothing to license. Water is mostly bubbles: each one rings for a
// moment at a pitch set by its size, and climbs a little as it reaches the top.
// Each function gives back a list of samples between -1 and 1.

import { dice } from './deal.js';

export const RATE = 44100;

const blank = (seconds) => new Float32Array(Math.round(seconds * RATE));

// Bring a sound up or down to a set peak, with its ends faded so it never clicks.
function finish(sound, peak, fade = 0.004) {
  let most = 0;
  for (const s of sound) most = Math.max(most, Math.abs(s));
  const n = Math.round(fade * RATE);
  for (let i = 0; i < sound.length; i++) {
    const ends = Math.min(1, i / 40, (sound.length - 1 - i) / n);
    sound[i] *= (peak / (most || 1)) * ends;
  }
  return sound;
}

// One bubble. The size is its radius in millimetres: 3 mm rings at 1,000 Hz.
function bubble(sound, at, size, loud, climb = 0.1, long = 1) {
  const start = Math.round(at * RATE);
  const fade = (130 / size + 7.2 * (size / 10) ** -1.5) / long;
  const n = Math.min(sound.length - start, Math.ceil((7 / fade) * RATE));
  let turn = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    turn += ((3000 / size) * (1 + climb * fade * t) * 2 * Math.PI) / RATE;
    sound[start + i] += loud * Math.sin(turn) * Math.exp(-fade * t) * (1 - Math.exp(-t * 2500));
  }
}

// Lets through sound near one pitch, which may change from sample to sample.
function ring(sound, pitch, narrow) {
  let low = 0;
  let band = 0;
  return sound.map((s, i) => {
    const f = 2 * Math.sin((Math.PI * Math.min(pitch(i / RATE), 9000)) / RATE);
    low += f * band;
    band += f * (s - low - narrow * band);
    return band * narrow;
  });
}

// Something hard that is struck: a set of pitches that die away. China cups ring
// at two close pitches at once, because of the handle.
function struck(sound, at, pitch, parts, loud) {
  const start = Math.round(at * RATE);
  for (const [times, size, lasts] of parts) {
    for (const split of [1, 1.011]) {
      const step = (2 * Math.PI * pitch * times * split) / RATE;
      const n = Math.min(sound.length - start, Math.ceil(lasts * 7 * RATE));
      for (let i = 0; i < n; i++) {
        sound[start + i] += loud * size * 0.5 * Math.sin(step * i) * Math.exp(-i / (lasts * RATE));
      }
    }
  }
}

const CHINA = [[1, 1, 0.075], [1.62, 0.55, 0.055], [2.71, 0.38, 0.034], [4.05, 0.2, 0.018]];

// Rushing water. The highest part is taken off, or it would sound like a radio.
function hiss(sound, chance, loud, dull = 0.35) {
  let soft = 0;
  let softer = 0;
  return sound.map((s, i) => {
    soft += dull * (chance() * 2 - 1 - soft);
    softer += dull * (soft - softer);
    return s + softer * 2.4 * loud(i / RATE);
  });
}

// Tea into a cup. The air left above it gets shorter, so the note climbs.
export function pour(seconds, seed = 1) {
  const chance = dice(seed);
  let sound = blank(seconds);
  const flow = (t) => {
    const done = t / seconds;
    return Math.min(1, Math.max(0, (done - 0.09) / 0.05)) * Math.min(1, Math.max(0, (0.93 - done) / 0.17));
  };
  for (let t = 0.09 * seconds; t < 0.93 * seconds; t += -Math.log(1 - chance()) / 620) {
    const size = 0.7 * 9 ** (chance() ** 1.5);
    bubble(sound, t, size, flow(t) * (0.12 + 0.13 * size) * (0.4 + chance()), 0.02 + 0.10 * chance());
  }
  sound = hiss(sound, chance, (t) => 0.10 * flow(t));
  const air = (t) => 343 / (4 * (0.021 + 0.085 * Math.max(0, 1 - t / (0.9 * seconds))));
  const note = ring(sound, air, 0.34);
  return finish(sound.map((s, i) => 0.34 * s + 1.5 * note[i]), 0.62, 0.03);
}

// Tea on the move, to be played round and round.
export function slosh(seconds = 4, seed = 2) {
  const chance = dice(seed);
  const over = 0.6;
  let sound = blank(seconds + over);
  sound = hiss(sound, chance, () => 0.36);
  sound = ring(sound, (t) => 620 + 180 * Math.sin(t * 5.1) + 120 * Math.sin(t * 8.3 + 1), 0.9);
  for (let t = 0; t < seconds + over - 0.1; t += -Math.log(1 - chance()) / 85) {
    const size = 1.6 * 5 ** chance();
    bubble(sound, t, size, 0.06 + 0.075 * size * chance(), 0.05 + 0.1 * chance(), 1.3);
  }
  // Fold the end over the start, so that nobody hears the join.
  const n = Math.round(seconds * RATE);
  const m = sound.length - n;
  const loop = sound.slice(0, n);
  for (let i = 0; i < m; i++) {
    const mix = (i / m) * (Math.PI / 2);
    loop[i] = sound[i] * Math.sin(mix) + sound[n + i] * Math.cos(mix);
  }
  let most = 0;
  for (const s of loop) most = Math.max(most, Math.abs(s));
  return loop.map((s) => (s * 0.7) / most);
}

// One drop on a saucer.
export function drip(seed) {
  const chance = dice(seed);
  const sound = blank(0.22);
  for (let i = 0; i < 90; i++) sound[i] += (chance() * 2 - 1) * 0.16 * (1 - i / 90);
  bubble(sound, 0.011 + 0.006 * chance(), 2.0 + 1.7 * chance(), 1, 0.10 + 0.06 * chance(), 2.2);
  if (chance() < 0.5) bubble(sound, 0.05 + 0.03 * chance(), 1.3 + chance(), 0.35, 0.12, 1.6);
  return finish(sound, 0.5);
}

// A wet slap, when a good glug of it goes.
export function slop(seed) {
  const chance = dice(seed);
  let sound = blank(0.75);
  sound = hiss(sound, chance, (t) => Math.min(1, t / 0.004) * Math.exp(-t / 0.055) + 0.10 * Math.exp(-t / 0.2), 0.6);
  sound = ring(sound, (t) => 480 + 1500 * Math.exp(-t / 0.05), 0.8);
  for (let i = 0; i < 46; i++) {
    const t = 0.012 + 0.42 * chance() ** 1.8;
    const size = 1.2 * 5.5 ** chance();
    bubble(sound, t, size, (0.10 + 0.06 * size) * Math.exp(-t / 0.22), 0.04 + 0.12 * chance(), 1.5);
  }
  for (let i = 0; i < 2; i++) bubble(sound, 0.34 + 0.2 * chance(), 1.8 + 1.4 * chance(), 0.18, 0.13, 2);
  return finish(sound, 0.8, 0.05);
}

// A teaspoon on the side of a cup, for 3, 2, 1.
export function spoon(pitch = 2150) {
  const sound = blank(0.55);
  struck(sound, 0, pitch, CHINA, 1);
  return finish(sound, 0.42, 0.05);
}

// Cup meets saucer, when somebody takes it.
export function clink() {
  const sound = blank(0.5);
  struck(sound, 0, 1720, CHINA, 0.8);
  struck(sound, 0.034, 2480, CHINA, 0.5);
  return finish(sound, 0.42, 0.05);
}

// A till printing one line: a row of pins that strike the paper, and a click as it
// moves up.
export function till() {
  const chance = dice(31);
  let sound = blank(0.11);
  for (let t = 0.002; t < 0.082; t += 0.0052) {
    const start = Math.round(t * RATE);
    const hard = 0.6 + 0.4 * chance();
    for (let i = 0; i < 44; i++) sound[start + i] += hard * (chance() * 2 - 1) * Math.exp(-i / 12);
  }
  sound = ring(sound, () => 2300, 0.5);
  struck(sound, 0.088, 1250, [[1, 0.5, 0.004], [2.3, 0.3, 0.002]], 0.6);
  return finish(sound, 0.3, 0.01);
}

// A rubber stamp coming down on a counter. A phone's speaker can hardly play anything
// below 200 Hz, so most of it is above that.
export function stamp() {
  const chance = dice(32);
  let sound = blank(0.3);
  sound = hiss(sound, chance, (t) => Math.min(1, t / 0.001) * Math.exp(-t / 0.012), 0.5);
  struck(sound, 0, 245, [[1, 1, 0.045], [1.9, 1, 0.03], [3.4, 0.6, 0.014]], 1.1);
  return finish(sound, 0.78, 0.05);
}

// A mug put down on a table.
export function setDown() {
  const sound = blank(0.35);
  const chance = dice(7);
  for (let i = 0; i < 260; i++) sound[i] += (chance() * 2 - 1) * 0.35 * Math.exp(-i / 70);
  const thud = [[1, 1, 0.022], [1.71, 0.7, 0.016], [2.6, 0.4, 0.010]];
  struck(sound, 0, 290, thud, 1.2);
  struck(sound, 0.002, 1720, CHINA, 0.16);
  return finish(sound, 0.7, 0.05);
}
