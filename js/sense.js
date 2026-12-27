// What the phone feels. Readings come out in g, and lying flat with the screen
// up is always (0, 0, -1), whichever kind of phone it is.

export const SENSING = Object.freeze({
  levelWithin: 5,    // degrees from flat that count as level
  levelFor: 0.5,     // seconds it has to stay there
  stillPull: 0.004,  // g. Less movement than this, and it is on a table
  stillTurn: 0.01,   // radians a second. The same, for turning
  stillFor: 1.5,     // seconds
  dropPull: 0.25,    // g. A falling phone feels almost no pull
  dropFor: 0.12,     // seconds
});

const GRAVITY = 9.81;
const DEGREES = 180 / Math.PI;

// iPhones and other phones disagree about which way is down. Lying flat, an
// iPhone says -9.81 and the web standard says +9.81. Getting it wrong would send
// the tea uphill, so it is checked against the phone itself whenever the screen
// must be facing up.
export class WhichWay {
  constructor(likeAnIPhone) {
    this.sign = likeAnIPhone ? 1 : -1;
  }

  // `z` is a raw reading in g, taken while the screen faces up.
  screenIsUp(z) {
    if (Math.abs(z) > 0.35) this.sign = z < 0 ? 1 : -1;
  }
}

// The last couple of seconds of readings, to tell a hand from a table.
// A phone's sensors are never exactly right, so movement is measured against
// the phone's own average rather than against perfect stillness.
export class Stillness {
  constructor() {
    this.readings = [];
  }

  clear() {
    this.readings.length = 0;
  }

  add(time, x, y, z, turn) {
    this.readings.push({ time, x, y, z, turn });
    while (this.readings[0].time < time - 3) this.readings.shift();
  }

  // How much it moved and turned over the last few seconds, or null if there
  // are not enough readings yet.
  over(seconds) {
    const all = this.readings;
    if (!all.length) return null;
    const end = all[all.length - 1].time;
    const last = all.filter((r) => r.time > end - seconds);
    if (last.length < 5 || end - all[0].time < seconds * 0.95) return null;
    const mean = { x: 0, y: 0, z: 0 };
    for (const r of last) for (const k of ['x', 'y', 'z']) mean[k] += r[k] / last.length;
    let pull = 0;
    let turn = 0;
    for (const r of last) {
      pull += (r.x - mean.x) ** 2 + (r.y - mean.y) ** 2 + (r.z - mean.z) ** 2;
      turn += r.turn ** 2;
    }
    return { pull: Math.sqrt(pull / last.length), turn: Math.sqrt(turn / last.length) };
  }
}

export class Sense {
  constructor(numbers = SENSING) {
    this.numbers = { ...SENSING, ...numbers };
    const event = globalThis.DeviceMotionEvent;
    this.way = new WhichWay(typeof event?.requestPermission === 'function');
    this.stillness = new Stillness();
    this.listeners = new Set();
    this.pull = { x: 0, y: 0, z: -1 };  // the newest reading
    this.lean = { x: 0, y: 0, z: -1 };  // the same without the hand's own shoves
    this.count = 0;
    this.lightSince = null;
    this.levelSince = null;
    this.hear = this.hear.bind(this);
    this.listening = false;
  }

  // Has to be called straight from a tap, or Safari refuses.
  // Answers 'yes', 'refused' or 'none' (no tilt sensor).
  async ask() {
    const event = globalThis.DeviceMotionEvent;
    if (!event) return 'none';
    if (typeof event.requestPermission === 'function') {
      try {
        if ((await event.requestPermission()) !== 'granted') return 'refused';
      } catch {
        return 'refused';
      }
    }
    if (!this.listening) {
      this.listening = true;
      globalThis.addEventListener('devicemotion', this.hear);
    }
    if (this.count > 0) return 'yes';
    // A laptop has the event but never sends a reading.
    for (let i = 0; i < 20 && this.count === 0; i++) await new Promise((go) => setTimeout(go, 75));
    return this.count > 0 ? 'yes' : 'none';
  }

  hear(event) {
    const raw = event.accelerationIncludingGravity;
    if (!raw || raw.x === null || raw.y === null || raw.z === null) return;
    const time = performance.now() / 1000;
    // The first readings arrive just after a tap, so the screen is facing up.
    if (this.count < 20) this.way.screenIsUp(raw.z / GRAVITY);
    this.count++;

    const scale = this.way.sign / GRAVITY;
    const x = raw.x * scale;
    const y = raw.y * scale;
    const z = raw.z * scale;
    if (!Number.isFinite(x + y + z)) return;
    this.rawZ = raw.z / GRAVITY;
    this.pull = { x, y, z };

    const own = event.acceleration;
    this.lean = own && own.x !== null
      ? { x: x - own.x * scale, y: y - own.y * scale, z: z - own.z * scale }
      : this.pull;

    const spin = event.rotationRate;
    const turn = spin && spin.alpha !== null
      ? Math.hypot(spin.alpha, spin.beta, spin.gamma) / DEGREES
      : 0;
    this.stillness.add(time, x, y, z, turn);

    const light = Math.hypot(x, y, z) < this.numbers.dropPull;
    this.lightSince = light ? this.lightSince ?? time : null;
    const level = this.tilt <= this.numbers.levelWithin;
    this.levelSince = level ? this.levelSince ?? time : null;
    this.newest = time;
    for (const tell of this.listeners) tell(time, x, y, z);
  }

  // Degrees from flat, not caring which way up the phone thinks it is.
  get tilt() {
    const { x, y, z } = this.lean;
    return Math.atan2(Math.hypot(x, y), Math.abs(z)) * DEGREES;
  }

  // Level for long enough. The screen must be facing up by now, so this is also
  // the moment to be sure which way is down.
  get level() {
    if (this.levelSince === null || this.newest - this.levelSince < this.numbers.levelFor) return false;
    const before = this.way.sign;
    this.way.screenIsUp(this.rawZ);
    return before === this.way.sign;
  }

  get dropped() {
    return this.lightSince !== null && this.newest - this.lightSince >= this.numbers.dropFor;
  }

  // Lying on a table: no hand is ever this still.
  putDown(seconds = this.numbers.stillFor) {
    const moved = this.stillness.over(seconds);
    return !!moved && moved.pull < this.numbers.stillPull && moved.turn < this.numbers.stillTurn;
  }

  // Start every wait afresh, after a pause or at the start of a dare.
  forget() {
    this.stillness.clear();
    this.lightSince = null;
    this.levelSince = null;
  }
}

// The sensor belongs to the phone, but Safari may have turned the picture.
// `angle` is how far, in degrees: 0, 90, 180 or -90.
export function toPicture(x, y, angle) {
  switch (((angle % 360) + 360) % 360) {
    case 90: return [-y, x];
    case 180: return [-x, -y];
    case 270: return [y, -x];
    default: return [x, y];
  }
}
