// A button that has to be held while a ring fills, so that a stray finger does
// nothing while hands are busy with the cup.

const SLACK = 24; // points a thumb may roll outside the button

export class Hold {
  constructor(button, seconds, act, stage) {
    this.button = button;
    this.words = button.querySelector('[data-is="label"]');
    this.seconds = seconds;
    this.act = act;
    this.finger = null;
    this.held = 0;

    button.addEventListener('pointerdown', (e) => {
      if (this.finger !== null) return;
      if (stage.live && stage.nearEdge(stage.place(e.clientX, e.clientY))) return;
      this.finger = e.pointerId;
      this.held = 0;
    });
    button.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.finger) return;
      const box = button.getBoundingClientRect();
      const inside = e.clientX > box.left - SLACK && e.clientX < box.right + SLACK
        && e.clientY > box.top - SLACK && e.clientY < box.bottom + SLACK;
      if (!inside) this.letGo();
    });
    for (const end of ['pointerup', 'pointercancel']) {
      addEventListener(end, (e) => { if (e.pointerId === this.finger) this.letGo(); });
    }
    // Keyboards and screen readers cannot hold, so for them one press is enough.
    button.addEventListener('click', (e) => { if (e.detail === 0) this.act(); });
  }

  letGo() {
    this.finger = null;
    if (this.held > 0 && this.words && !this.hint) {
      const was = this.words.textContent;
      this.words.textContent = 'Keep holding';
      this.hint = setTimeout(() => {
        this.hint = null;
        if (this.words.textContent === 'Keep holding') this.words.textContent = was;
      }, 1100);
    }
  }

  // The button has gone, or now does something else.
  reset() {
    this.finger = null;
    this.held = 0;
    this.draw();
  }

  tick(dt) {
    if (this.finger !== null) {
      this.held += dt;
      if (this.held >= this.seconds) {
        this.reset();
        this.act();
        return;
      }
    } else if (this.held > 0) {
      this.held = Math.max(0, this.held - dt * 4);
    }
    this.draw();
  }

  draw() {
    const part = Math.min(1, this.held / this.seconds).toFixed(3);
    if (part === this.drawn) return;
    this.drawn = part;
    this.button.style.setProperty('--held', part);
  }
}
