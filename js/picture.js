// Turns the sum in slosh.js into what is drawn: where the tea has run to, and
// all the small things that follow it about. Nothing here can lose any tea.

export const RIPPLES = 12;
export const BUBBLES = 9;
export const DROPS = 10;
export const RIM = 14;     // the band of china, in points
export const CORNER = 48;  // how round the corners of the cup are

export const DRINKS = Object.freeze({
  tea: { middle: '#9A5226', edge: '#D0904F', shadow: '#6A3412' },
  coffee: { middle: '#3B2015', edge: '#8A5230', shadow: '#1F0F08' },
});

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const smooth = (from, to, n) => {
  const x = clamp((n - from) / (to - from), 0, 1);
  return x * x * (3 - 2 * x);
};

// While the tea is frozen it may lean but never cross, or somebody would see it
// go over and lose nothing.
export const heldBack = (fullness) =>
  fullness < 0.6 ? fullness : 0.6 + 0.32 * (1 - Math.exp(-(fullness - 0.6) / 0.32));

// Where a line from the middle of the cup, in the direction (x, y), meets the
// rim: the spot where the tea crosses. (nx, ny) is the way out from there.
// `inset` moves the line in from the edge of the screen.
export function crossing(x, y, width, height, inset = RIM) {
  const size = Math.hypot(x, y) || 1;
  const ux = x / size;
  const uy = y / size;
  const halfX = width / 2 - inset;
  const halfY = height / 2 - inset;
  const round = Math.min(CORNER + RIM - Math.min(inset, RIM), halfX, halfY);
  const outside = (d) => {
    const qx = Math.abs(ux * d) - halfX + round;
    const qy = Math.abs(uy * d) - halfY + round;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - round;
  };
  let near = 0;
  let far = Math.hypot(halfX, halfY);
  for (let i = 0; i < 24; i++) {
    const middle = (near + far) / 2;
    if (outside(middle) > 0) far = middle;
    else near = middle;
  }
  const qx = Math.max(Math.abs(ux * near) - halfX + round, 0);
  const qy = Math.max(Math.abs(uy * near) - halfY + round, 0);
  const way = Math.hypot(qx, qy) || 1;
  return {
    x: ux * near,
    y: uy * near,
    nx: (Math.sign(ux) * qx) / way,
    ny: (Math.sign(uy) * qy) / way,
  };
}

export class Picture {
  constructor({ chance = Math.random, calm = false } = {}) {
    this.chance = chance;
    this.calm = calm; // Apple's Reduce Motion setting: no flying drops
    this.width = 390;
    this.height = 700;
    this.time = 0;
    this.slope = { x: 0, y: 0 };
    this.jump = { x: 0, y: 0 };
    this.level = 0;
    this.hold = 0.29;
    this.chop = 0;
    this.flow = 0;
    this.wet = { x: 1, y: 0, size: 0 };
    this.lastPull = { x: 0, y: 0 };
    this.ripples = [];
    this.bubbles = [];
    this.drops = [];
    this.stream = null;
    this.owed = 0;
    this.drink = 'tea';
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
  }

  get fullness() {
    return Math.hypot(this.slope.x, this.slope.y) / this.hold;
  }

  // The lip where tea runs over: where it is, which way it faces, and how far
  // it reaches along the rim and back into the cup. Nothing below the brim.
  get lip() {
    const full = this.fullness;
    const at = crossing(this.slope.x, this.slope.y, this.width, this.height);
    if (full <= 1) return { ...at, along: 0, back: 0 };
    const wall = Math.abs(at.x * at.nx + at.y * at.ny);
    const angle = Math.acos(0.985 / full);
    return {
      ...at,
      along: Math.min(wall * Math.tan(angle), 190),
      back: Math.min(180 * Math.sqrt(full - 0.985), 105),
    };
  }

  ripple(x, y, size = 1) {
    if (this.ripples.length >= RIPPLES) this.ripples.shift();
    this.ripples.push({ x, y, age: 0, size });
  }

  // The one signature move: tea comes in from the top edge.
  pour(seconds) {
    this.stream = {
      age: 0,
      seconds,
      from: this.level,
      x: this.width * (0.06 + 0.1 * this.chance()),
      y: this.height * 0.2,
      next: 0,
      wasEmpty: this.level < 0.05,
    };
  }

  get pouring() {
    return this.stream !== null;
  }

  // Empty the cup, for the very start of a game.
  drain() {
    this.level = 0;
    this.stream = null;
    this.bubbles.length = 0;
    this.drops.length = 0;
    this.ripples.length = 0;
    this.wet.size = 0;
  }

  // The tea was put back to rest. Ease the picture over rather than snapping.
  settled() {
    this.jump = { x: this.slope.x, y: this.slope.y };
  }

  // `tea` is the Slosh, `lean` its slope turned to match the picture, `pull`
  // the newest reading turned the same way, `ml` what went over since last time.
  update(dt, tea, lean, pull, live, ml) {
    this.time += dt;
    const { numbers } = tea;

    // How much tea is in the cup.
    let level = 1 - tea.lost / numbers.cupful;
    if (this.stream) level = Math.min(level, this.pourOn(dt));
    this.level = level;
    this.hold = tea.brim + (numbers.cupful * (1 - level)) / numbers.perSlope;

    // Which way it leans.
    const fade = Math.exp(-dt / 0.12);
    this.jump.x *= fade;
    this.jump.y *= fade;
    let x = lean.x + this.jump.x;
    let y = lean.y + this.jump.y;
    if (!live) {
      const full = Math.hypot(x, y) / this.hold;
      const back = full > 0 ? heldBack(full) / full : 1;
      x *= back;
      y *= back;
    }
    this.slope = { x, y };

    // Sudden changes of pull make it choppy, and send a wave off the wall.
    const px = pull.x / Math.max(Math.abs(pull.z), numbers.leastPull);
    const py = pull.y / Math.max(Math.abs(pull.z), numbers.leastPull);
    const jerk = Math.hypot(px - this.lastPull.x, py - this.lastPull.y);
    if (jerk > 0.09 && this.level > 0.1) {
      const at = crossing(this.lastPull.x - px, this.lastPull.y - py, this.width, this.height, 30);
      this.ripple(at.x, at.y, clamp(jerk * 3.2, 0.3, 1.1));
    }
    this.lastPull = { x: px, y: py };
    this.chop = clamp(this.chop * Math.exp(-dt / 0.75) + jerk * 0.55, 0, 1);

    // What is going over just now.
    const rate = dt > 0 ? ml / dt : 0;
    this.flow += (rate - this.flow) * (1 - Math.exp(-dt / 0.05));
    if (ml > 0) {
      const size = Math.hypot(x, y) || 1;
      this.wet.x = x / size;
      this.wet.y = y / size;
      this.wet.size = Math.min(1, this.wet.size + ml * 0.35);
      if (!this.calm) this.fling(ml, x / size, y / size);
    } else {
      this.wet.size *= Math.exp(-dt / 0.9);
    }

    for (const r of this.ripples) r.age += dt;
    this.ripples = this.ripples.filter((r) => r.age < 3);
    this.moveDrops(dt);
    this.moveBubbles(dt);
  }

  // Gives back how full the cup has got.
  pourOn(dt) {
    const s = this.stream;
    s.age += dt;
    const done = s.age / s.seconds;
    const falling = 0.1;                      // the stream has to arrive first
    if (done > falling && done < 0.8 && s.age > s.next) {
      s.next = s.age + 0.085;
      const spread = () => (this.chance() - 0.5) * 14;
      this.ripple(s.x + spread(), s.y + spread(), 0.5 + 0.3 * this.chance());
      this.chop = Math.min(1, this.chop + 0.05);
      if (this.chance() < 0.75) this.bubble(s.x + spread() * 2, s.y + spread() * 2);
    }
    if (done >= 1) {
      this.stream = null;
      return 1;
    }
    return s.from + (1 - s.from) * smooth(falling, 0.92, done);
  }

  // A few drops jump clear where the tea goes over.
  fling(ml, ux, uy) {
    this.owed += ml * 0.3;
    while (this.owed > 1) {
      this.owed -= 1;
      if (this.drops.length >= DROPS) continue;
      const at = crossing(ux, uy, this.width, this.height, 4 + 20 * this.chance());
      const along = (this.chance() - 0.5) * 2;
      const out = 0.35 - 0.9 * this.chance();
      const speed = 50 + 110 * this.chance();
      this.drops.push({
        x: at.x - uy * along * 45,
        y: at.y + ux * along * 45,
        vx: (ux * out - uy * along) * speed,
        vy: (uy * out + ux * along) * speed,
        up: 3,
        climb: 110 + 90 * this.chance(),
        size: 1.8 + 2.6 * this.chance() ** 2,
      });
    }
  }

  moveDrops(dt) {
    for (const d of this.drops) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.up += d.climb * dt;
      d.climb -= 620 * dt;
      if (d.up <= 0) {
        d.landed = true;
        const inside = Math.abs(d.x) < this.width / 2 - RIM && Math.abs(d.y) < this.height / 2 - RIM;
        if (inside && this.level > 0.1) this.ripple(d.x, d.y, 0.12 + d.size * 0.06);
      }
    }
    this.drops = this.drops.filter((d) => !d.landed);
  }

  bubble(x, y) {
    if (this.bubbles.length >= BUBBLES) this.bubbles.shift();
    this.bubbles.push({
      x, y, vx: 0, vy: 0, age: 0,
      size: 1.7 + 3.4 * this.chance() ** 2,
      life: 9 + 16 * this.chance(),
      swirl: this.chance() * 6.28,
    });
  }

  // Bubbles drift to the low side and huddle there.
  moveBubbles(dt) {
    if (this.level < 0.08) this.bubbles.length = 0;
    else if (this.bubbles.length < 6 && this.chance() < dt * 0.8 && !this.stream) {
      this.bubble((this.chance() - 0.5) * this.width * 0.7, (this.chance() - 0.5) * this.height * 0.7);
    }
    const halfX = this.width / 2 - RIM - 9 - 30 * (1 - this.level);
    const halfY = this.height / 2 - RIM - 9 - 30 * (1 - this.level);
    const drag = Math.exp(-dt / 0.35);
    for (const b of this.bubbles) {
      b.age += dt;
      b.swirl += dt * 0.7;
      b.vx = b.vx * drag + (this.slope.x * 1500 + Math.cos(b.swirl) * 7) * dt;
      b.vy = b.vy * drag + (this.slope.y * 1500 + Math.sin(b.swirl * 1.3) * 7) * dt;
      for (const o of this.bubbles) {
        if (o === b) continue;
        const dx = b.x - o.x;
        const dy = b.y - o.y;
        const gap = Math.hypot(dx, dy) || 1;
        const room = (b.size + o.size) * 1.05;
        if (gap < room) {
          b.x += (dx / gap) * (room - gap) * 0.5;
          b.y += (dy / gap) * (room - gap) * 0.5;
        }
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      // Slide round the inside of the cup, corners and all.
      const cx = Math.max(0, Math.abs(b.x) - (halfX - CORNER));
      const cy = Math.max(0, Math.abs(b.y) - (halfY - CORNER));
      const far = Math.hypot(cx, cy);
      if (far > CORNER) {
        b.x -= Math.sign(b.x) * cx * (1 - CORNER / far);
        b.y -= Math.sign(b.y) * cy * (1 - CORNER / far);
        b.vx *= 0.6;
        b.vy *= 0.6;
      }
    }
    this.bubbles = this.bubbles.filter((b) => b.age < b.life);
  }
}
