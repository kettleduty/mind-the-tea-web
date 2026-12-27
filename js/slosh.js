// How the tea moves. Every number that shapes its feel is in NUMBERS, and
// the tuning panel changes nothing else.
//
// Tea stays level while the cup moves round it. When the low side of the rim
// drops below the tea, some goes over. A jolt does the same, because it pushes
// the tea up one side.

export const NUMBERS = Object.freeze({
  rocks: 1.6,      // how many times a second the tea rocks
  settle: 0.2,     // how quickly it settles (engineers call this zeta)
  beaker: 20,      // tea goes over past this many degrees, for each cup
  mug: 16,
  china: 12,
  perSlope: 200,   // ml that leave for each whole unit of slope past the brim
  delay: 0.15,     // seconds the tea takes to go over
  cupful: 300,     // ml in a full cup
  leastPull: 0.3,  // stops the sum running away when the phone is on its side
  steps: 240,      // sums a second, whatever the screen's frame rate
});

export const CUPS = Object.freeze(['beaker', 'mug', 'china']);

const RADIANS = Math.PI / 180;

// Whole millilitres, as people see them. Anything that visibly went over counts
// as at least one, because nobody should see tea go over and lose nothing.
export const whole = (ml) => (ml <= 0.05 ? 0 : Math.max(1, Math.round(ml)));

// The space between them does not break, so “ml” never starts a line.
export const amount = (ml) => `${ml}\u00a0ml`;

export class Slosh {
  constructor(numbers = NUMBERS) {
    this.numbers = { ...NUMBERS, ...numbers };
    this.cup = 'mug';
    this.topUp();
  }

  // A full cup, with the tea at rest.
  topUp() {
    this.sx = 0; // slope of the surface, left to right
    this.sy = 0; // slope of the surface, bottom to top
    this.vx = 0;
    this.vy = 0;
    this.lost = 0;
  }

  get brim() {
    return Math.tan(this.numbers[this.cup] * RADIANS);
  }

  get slope() {
    return Math.hypot(this.sx, this.sy);
  }

  // How close the tea is to going over. At 1 it crosses the rim. As the cup
  // empties, the tea has to lean further before more goes.
  get fullness() {
    return this.slope / (this.brim + this.lost / this.numbers.perSlope);
  }

  get empty() {
    return this.lost >= this.numbers.cupful;
  }

  // One small step. The pull (gx, gy, gz) is in g, and is (0, 0, -1) when the
  // phone lies flat. When the tea is not live it still moves, but none is lost.
  // Gives back the ml lost in this step.
  step(gx, gy, gz, live = true) {
    const n = this.numbers;
    const dt = 1 / n.steps;
    const w = 2 * Math.PI * n.rocks;
    const down = Math.max(Math.abs(gz), n.leastPull);
    this.vx += (w * w * (gx / down - this.sx) - 2 * n.settle * w * this.vx) * dt;
    this.vy += (w * w * (gy / down - this.sy) - 2 * n.settle * w * this.vy) * dt;
    this.sx += this.vx * dt;
    this.sy += this.vy * dt;
    if (!live) return 0;

    const before = this.lost;
    const over = Math.max(0, this.slope - this.brim);
    const want = n.perSlope * over;
    if (want > this.lost) this.lost += ((want - this.lost) * dt) / n.delay;
    this.lost = Math.min(this.lost, n.cupful);
    return this.lost - before;
  }
}

// Feeds sensor readings to the tea at a fixed rate, so that the answer is the
// same on a fast screen, a slow one, or one that stutters.
export class Pacer {
  constructor(slosh) {
    this.slosh = slosh;
    this.time = null;
    this.readings = [];
    this.pull = { x: 0, y: 0, z: -1 };
  }

  // Forget the past, so that a pause never arrives as one big lurch.
  restart() {
    this.time = null;
    this.readings.length = 0;
  }

  // A reading in g, at a time in seconds. Wild ones are held to what a hand
  // could do, and broken ones are ignored.
  read(time, x, y, z) {
    if (!Number.isFinite(x + y + z) || !Number.isFinite(time)) return;
    const size = Math.hypot(x, y, z);
    const hold = size > 8 ? 8 / size : 1;
    this.readings.push({ time, x: x * hold, y: y * hold, z: z * hold });
  }

  // Run the sum up to `now`. `onStep(ml)` hears what each step lost.
  advance(now, live, onStep) {
    if (this.time === null || now - this.time > 0.5 || now < this.time) {
      this.time = now;
      this.takeUpTo(now);
      return;
    }
    const dt = 1 / this.slosh.numbers.steps;
    while (this.time + dt <= now) {
      this.time += dt;
      this.takeUpTo(this.time);
      const ml = this.slosh.step(this.pull.x, this.pull.y, this.pull.z, live);
      if (onStep) onStep(ml);
    }
  }

  takeUpTo(time) {
    while (this.readings.length && this.readings[0].time <= time) {
      this.pull = this.readings.shift();
    }
  }
}
