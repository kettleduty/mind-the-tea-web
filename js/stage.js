// The live cup: joins the phone's sensors, the sum and the drawing, and runs
// them on every frame. The games and the tuning screen both play on it.

import { Slosh, Pacer, whole, amount } from './slosh.js';
import { Sense, toPicture } from './sense.js';
import { Picture, crossing } from './picture.js';
import { Tea } from './tea.js';

const EDGE = 16; // hands grip here, so touches do not count

export class Stage {
  constructor(element, { numbers, sensing, sound } = {}) {
    this.element = element;
    this.sound = sound;
    this.slosh = new Slosh(numbers);
    this.pacer = new Pacer(this.slosh);
    this.sense = new Sense(sensing);
    this.picture = new Picture({ calm: matchMedia('(prefers-reduced-motion: reduce)').matches });
    this.tea = new Tea(element.querySelector('canvas'));
    this.slops = element.querySelector('.slops');
    this.edges = element.querySelector('.edges');
    this.live = false;       // only live tea can be lost
    this.ring = -1;
    this.running = false;
    this.slop = null;
    this.onFrame = () => {};
    this.onSlop = () => {};
    this.onLayout = () => {};
    this.frame = this.frame.bind(this);

    this.sense.listeners.add((time, x, y, z) => this.pacer.read(time, x, y, z));
    for (const event of ['resize', 'orientationchange']) addEventListener(event, () => this.layout());
    globalThis.visualViewport?.addEventListener('resize', () => this.layout());

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.sound.hush();
      else if (this.running) this.stayAwake();
    });
    // After a phone call Safari may need another touch before it plays again.
    element.addEventListener('pointerup', () => this.sound.wake());

    // Stop Safari treating a grip as a zoom, a scroll, a text selection or a
    // swipe back to the last page.
    element.addEventListener('touchstart', (e) => {
      if (!e.target.closest('.panel, .tap')) e.preventDefault();
    }, { passive: false });
    element.addEventListener('contextmenu', (e) => e.preventDefault());
    element.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, .panel, .sheet')) return;
      const at = this.place(e.clientX, e.clientY);
      if (!this.nearEdge(at)) this.picture.ripple(at.x, at.y, 0.7);
    });
    this.layout();
  }

  get lost() {
    return this.slosh.lost;
  }

  // On a phone the picture stays put even if Safari turns the page, because the
  // phone is the cup. Anything bigger may turn, and the tea is told.
  layout() {
    const angle = globalThis.orientation ?? globalThis.screen?.orientation?.angle ?? 0;
    const phone = Math.min(screen.width, screen.height) < 600;
    const held = phone ? angle : 0;
    const sideways = Math.abs(held) === 90 || held === 270;
    // Opened from the Home Screen, an iPhone may leave its status bar out of
    // innerHeight, although the page runs behind it.
    const wide = innerWidth;
    const tall = navigator.standalone ? Math.max(innerHeight, this.edges.offsetHeight) : innerHeight;
    this.middle = { x: wide / 2, y: tall / 2 };
    const width = sideways ? tall : wide;
    const height = sideways ? wide : tall;
    this.held = held;
    this.turned = angle - held;
    const { style } = this.element;
    style.left = `${this.middle.x}px`;
    style.top = `${this.middle.y}px`;
    style.width = `${width}px`;
    style.height = `${height}px`;
    style.transform = held ? `translate(-50%, -50%) rotate(${-held}deg)` : 'translate(-50%, -50%)';
    style.setProperty('--w', `${width}px`);
    style.setProperty('--h', `${height}px`);
    // Where the camera and the home bar are, as the cup sees them.
    const edges = getComputedStyle(this.edges);
    const sides = ['Top', 'Right', 'Bottom', 'Left'].map((side) => parseFloat(edges[`padding${side}`]) || 0);
    const quarter = ((Math.round(held / 90) % 4) + 4) % 4;
    style.setProperty('--safe-top', `${sides[(4 - quarter) % 4]}px`);
    style.setProperty('--safe-bottom', `${sides[(6 - quarter) % 4]}px`);
    this.picture.resize(width, height);
    this.onLayout();
  }

  // A touch, as points from the middle of the cup, up being up.
  place(clientX, clientY) {
    const x = clientX - this.middle.x;
    const y = this.middle.y - clientY;
    const a = (-this.held * Math.PI) / 180;
    return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
  }

  nearEdge({ x, y }) {
    return this.picture.width / 2 - Math.abs(x) < EDGE || this.picture.height / 2 - Math.abs(y) < EDGE;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now() / 1000;
    this.pacer.restart();
    this.layout();
    this.stayAwake();
    requestAnimationFrame(this.frame);
  }

  stop() {
    this.running = false;
    this.live = false;
    this.lock?.release?.().catch(() => {});
    this.lock = null;
    this.sound.rest();
  }

  // Keep the screen from dimming in the middle of a dare.
  async stayAwake() {
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if (this.running) this.lock = lock;
      else lock?.release();
    } catch {
      // Safari says no in Low Power Mode. The game still works.
    }
  }

  topUp(cup, seconds) {
    this.slosh.cup = cup;
    this.picture.settled();
    this.slosh.topUp();
    this.picture.pour(seconds);
    this.sound.pour(seconds);
    this.endSlop();
  }

  // A cup that some has gone from already.
  fill(cup, lost) {
    this.slosh.cup = cup;
    this.slosh.topUp();
    this.slosh.lost = lost;
  }

  // Put the tea to rest where the phone is now, without filling the cup. Then
  // nothing left over from before the tea went live can spill any.
  settle() {
    this.picture.settled();
    const { x, y, z } = this.sense.lean;
    const down = Math.max(Math.abs(z), this.slosh.numbers.leastPull);
    Object.assign(this.slosh, { sx: x / down, sy: y / down, vx: 0, vy: 0 });
    this.pacer.restart();
  }

  frame() {
    if (!this.running) return;
    requestAnimationFrame(this.frame);
    const now = performance.now() / 1000;
    const dt = Math.min(now - this.last, 0.1);
    this.tea.sharp?.watch(now - this.last);
    this.last = now;

    const before = this.slosh.lost;
    let ml = 0;
    this.pacer.advance(now, this.live, (lost) => { ml += lost; });
    const { sx, sy } = this.slosh;
    const { pull } = this.pacer;
    const [x, y] = toPicture(sx, sy, this.turned);
    const [px, py] = toPicture(pull.x, pull.y, this.turned);
    this.picture.update(dt, this.slosh, { x, y }, { x: px, y: py, z: pull.z }, this.live, ml);
    this.showSlop(now, before, ml);
    this.sound.tea(dt, {
      fullness: this.picture.fullness,
      swing: Math.hypot(this.slosh.vx, this.slosh.vy) / (this.picture.hold * 2 * Math.PI * this.slosh.numbers.rocks),
      ml,
    });
    this.onFrame(dt, now);
    this.tea.draw(this.picture, this.ring);
  }

  // The amount appears where it went over, counts up, and stays for a second.
  showSlop(now, before, ml) {
    if (ml > 0) {
      if (!this.slop) {
        const at = crossing(this.picture.slope.x, this.picture.slope.y, this.picture.width, this.picture.height);
        const label = document.createElement('div');
        label.className = 'slop';
        this.slop = { from: whole(before), shown: 0, ml: 0, at, label };
      }
      const { slop } = this;
      slop.last = now;
      slop.ml += ml;
      const count = whole(this.slosh.lost) - slop.from;
      if (count > slop.shown) {
        if (!slop.shown) {
          this.slops.replaceChildren(slop.label);
          this.putSlop(slop);
        }
        slop.shown = count;
        slop.label.textContent = amount(count);
      }
    } else if (this.slop && now - this.slop.last > 0.4) {
      this.endSlop();
    }
  }

  // Beside the spot, but on the screen and clear of the words at top and bottom.
  putSlop({ at, label }) {
    const { width, height } = this.picture;
    const roomX = width / 2 - 84;
    const x = Math.max(-roomX, Math.min(roomX, at.x - at.nx * 78));
    const top = height / 2 - (this.clearTop ?? 60);
    const bottom = -height / 2 + (this.clearBottom ?? 60);
    const y = Math.max(bottom, Math.min(top, at.y - at.ny * 62));
    label.style.left = `${width / 2 + x}px`;
    label.style.top = `${height / 2 - y}px`;
  }

  endSlop() {
    const { slop } = this;
    this.slop = null;
    if (!slop) return;
    this.onSlop(slop.ml);
    slop.label.classList.add('going');
    setTimeout(() => slop.label.remove(), 850);
  }
}
