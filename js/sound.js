// Plays the sounds in samples.js, and keeps the slosh in step with the tea. The
// fuller the cup leans, the louder and lower it gets, so that a player can hear
// trouble coming.

import * as make from './samples.js';

const RECIPES = {
  pour: [() => make.pour(1.5)],
  quickPour: [() => make.pour(1)],
  slosh: [() => make.slosh()],
  drip: [11, 12, 13, 14, 15].map((seed) => () => make.drip(seed)),
  slop: [21, 22, 23].map((seed) => () => make.slop(seed)),
  spoon: [() => make.spoon()],
  go: [() => make.spoon(2870)],
  clink: [() => make.clink()],
  setDown: [() => make.setDown()],
  till: [() => make.till()],
  stamp: [() => make.stamp()],
};

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const FIRST = 0.7; // so that the first drip comes at about a third of a millilitre

export class Sound {
  constructor(open = () => new AudioContext({ latencyHint: 'interactive' })) {
    this.open = open;
    this.on = true;
    this.talking = false;   // the voice comes first
    this.quiet = false;     // the game is on hold
    this.samples = Object.fromEntries(Object.keys(RECIPES).map((name) => [name, []]));
    this.waiting = Object.entries(RECIPES).flatMap(([name, list]) => list.map((recipe) => [name, recipe]));
    this.playing = new Set();
    this.still();
  }

  still() {
    this.recent = 0;        // millilitres gone over in the last moment
    this.owed = FIRST;
    this.sinceDrip = 1;
    this.sinceSlop = 1;
    this.tick = 0;
  }

  // Work out the sounds one at a time while the menus are up, so that the first
  // pour does not stutter.
  prepare() {
    if (!this.waiting.length) return;
    this.next();
    setTimeout(() => this.prepare(), 30);
  }

  next() {
    const [name, recipe] = this.waiting.shift();
    this.samples[name].push(recipe());
  }

  // Safari lets a page make sounds only after a tap. Call this straight from one.
  wake() {
    clearTimeout(this.resting);
    if (!this.on) return;
    try {
      while (this.waiting.length) this.next();
      if (!this.context) this.build();
      if (this.context.state !== 'running') this.context.resume()?.catch?.(() => {});
    } catch {
      this.context = null; // No sound here. The game does not need it.
    }
  }

  build() {
    // Mix with the party's own music, and obey the silent switch.
    if (globalThis.navigator?.audioSession) navigator.audioSession.type = 'ambient';
    const context = this.open();
    this.buffers = Object.fromEntries(Object.entries(this.samples).map(([name, list]) => [name, list.map((samples) => {
      const buffer = context.createBuffer(1, samples.length, make.RATE);
      buffer.copyToChannel(samples, 0);
      return buffer;
    })]));
    // Everything goes through a limiter, so that a big slop is never harsh.
    const limit = context.createDynamicsCompressor();
    limit.threshold.value = -10;
    limit.knee.value = 6;
    limit.ratio.value = 8;
    limit.attack.value = 0.002;
    limit.release.value = 0.12;
    limit.connect(context.destination);
    this.out = context.createGain();
    this.out.connect(limit);

    this.water = context.createBufferSource();
    this.water.buffer = this.buffers.slosh[0];
    this.water.loop = true;
    this.muffle = context.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.Q.value = 1.4;
    this.slosh = context.createGain();
    this.slosh.gain.value = 0;
    this.water.connect(this.muffle).connect(this.slosh).connect(this.out);
    this.water.start();
    this.context = context;
  }

  get ready() {
    return this.on && this.context?.state === 'running';
  }

  play(name, loud = 1, speed = 1) {
    if (!this.ready) return;
    const { context } = this;
    const list = this.buffers[name];
    const source = context.createBufferSource();
    source.buffer = list[Math.floor(Math.random() * list.length)];
    source.playbackRate.value = speed;
    const gain = context.createGain();
    gain.gain.value = loud;
    source.connect(gain).connect(this.out);
    source.onended = () => this.playing.delete(source);
    this.playing.add(source);
    source.start();
  }

  pour(seconds) {
    this.still();
    this.play(seconds > 1.2 ? 'pour' : 'quickPour', 0.75, 0.97 + 0.06 * Math.random());
  }

  // Told on every frame how the tea is. 'fullness' is 1 at the brim, 'swing' how
  // hard it is rocking on the same scale, 'ml' what went over since last time.
  tea(dt, { fullness, swing, ml }) {
    this.recent = this.recent * Math.exp(-dt / 0.15) + ml;
    this.sinceDrip += dt;
    this.sinceSlop += dt;
    if (ml > 0) this.owed += ml;
    else if (this.sinceDrip > 0.5) this.owed = FIRST;
    if (this.recent > 3) {
      this.owed = Math.min(this.owed, 1.5);  // a drip or two once it slows down
      if (this.sinceSlop > 0.45) {
        this.play('slop', clamp(0.45 + this.recent / 18, 0, 1), 0.9 + 0.2 * Math.random());
        this.sinceSlop = 0;
      }
    } else if (this.owed >= 1 && this.sinceDrip > 0.09) {
      this.play('drip', 0.55 + 0.35 * Math.random(), 0.85 + 0.35 * Math.random());
      this.sinceDrip = 0;
      this.owed = Math.max(0, this.owed - 1);
    }

    this.tick += dt;
    if (this.tick < 0.045 || !this.ready) return;
    this.tick = 0;
    const full = clamp(fullness, 0, 1.15);
    const trouble = clamp((full - 0.62) / 0.38, 0, 1);
    const loud = this.quiet ? 0 : 1.1 * Math.min(1, swing * 1.3) * (0.18 + 0.82 * full) + 0.22 * trouble;
    const now = this.context.currentTime;
    this.slosh.gain.setTargetAtTime(loud, now, 0.05);
    this.muffle.frequency.setTargetAtTime(2600 * (520 / 2600) ** clamp((full - 0.15) / 0.85, 0, 1), now, 0.05);
    this.water.playbackRate.setTargetAtTime(1.3 - 0.55 * Math.min(1, full), now, 0.08);
    this.out.gain.setTargetAtTime(this.talking ? 0.4 : 1, now, 0.08);
  }

  // Stop at once: a pause, a call, or the end of the game.
  hush() {
    this.still();
    if (!this.context) return;
    for (const source of this.playing) source.stop();
    this.playing.clear();
    const now = this.context.currentTime;
    this.slosh.gain.cancelScheduledValues(now);
    this.slosh.gain.setTargetAtTime(0, now, 0.02);
    this.out.gain.setTargetAtTime(1, now, 0.02);
  }

  // The cup has gone.
  rest() {
    this.hush();
    this.sleep();
  }

  // Let the phone rest once the last sound has died away. The next tap wakes it.
  sleep() {
    clearTimeout(this.resting);
    if (this.context) this.resting = setTimeout(() => this.context.suspend().catch(() => {}), 1500);
  }
}
