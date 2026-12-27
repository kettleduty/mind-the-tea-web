// How sharply to draw, in dots per point. If frames run late it tries fewer
// dots, and keeps them only if that helps. In Low Power Mode an iPhone shows 30
// frames a second however little there is to draw, so blurring the tea would
// gain nothing.

const STEPS = [3, 2, 1.5];
const LATE = 0.024;    // seconds a frame may take before it tries
const FRAMES = 45;     // how many to go by

export class Sharpness {
  constructor() {
    this.step = 0;
    this.limit = LATE;
    this.before = 0;   // how long frames took before the step now on trial
    this.start();
  }

  start() {
    this.sum = 0;
    this.count = -5;   // the first few after a change are always slow
  }

  get most() {
    return STEPS[this.step];
  }

  // Told how long each frame took, in seconds.
  watch(seconds) {
    if (!(seconds > 0 && seconds < 0.2)) return; // the page was put away
    this.count += 1;
    if (this.count > 0) this.sum += seconds;
    if (this.count < FRAMES) return;
    const each = this.sum / this.count;
    this.start();
    if (this.before) {
      if (each > this.before * 0.85) {
        this.step -= 1;
        this.limit = this.before * 1.3;
      }
      this.before = 0;
    } else if (each > this.limit && this.step < STEPS.length - 1) {
      this.before = each;
      this.step += 1;
    }
  }
}
