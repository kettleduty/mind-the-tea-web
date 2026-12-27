// The tuning panel: a slider for every number behind the tea, live readings, and
// a button that copies the numbers so that they can be sent on.

import { NUMBERS, CUPS } from './slosh.js';
import { SENSING } from './sense.js';
import { whole } from './stage.js';

// Name, what it does, least, most, step, unit.
const TEA = [
  ['mug', 'Mug: goes over past', 8, 26, 0.5, '°'],
  ['beaker', 'Sippy beaker: goes over past', 10, 32, 0.5, '°'],
  ['china', 'China cup: goes over past', 6, 22, 0.5, '°'],
  ['rocks', 'Rocks this many times a second', 0.6, 3, 0.05, ''],
  ['settle', 'How quickly it settles', 0.05, 0.8, 0.01, ''],
  ['perSlope', 'How much goes over', 50, 500, 10, ' ml'],
  ['delay', 'How long it takes to go', 0.05, 0.6, 0.01, ' s'],
  ['cupful', 'A full cup', 100, 500, 10, ' ml'],
  ['leastPull', 'Limit when on its side', 0.1, 0.8, 0.05, ' g'],
  ['steps', 'Sums a second', 60, 480, 60, ''],
];

const FEEL = [
  ['levelWithin', 'Counts as flat within', 2, 15, 0.5, '°'],
  ['levelFor', 'And stays flat for', 0.1, 1.5, 0.1, ' s'],
  ['stillPull', 'On a table: moves less than', 0.001, 0.02, 0.0005, ' g'],
  ['stillTurn', 'On a table: turns less than', 0.002, 0.05, 0.001, ''],
  ['stillFor', 'On a table: for this long', 0.5, 3, 0.1, ' s'],
  ['dropPull', 'Dropped: pull under', 0.1, 0.6, 0.05, ' g'],
  ['dropFor', 'Dropped: for this long', 0.05, 0.4, 0.01, ' s'],
];

const tidy = (n) => String(Number(n.toFixed(4)));

export class Tuner {
  constructor(root, stage, store) {
    this.root = root;
    this.stage = stage;
    this.store = store;
    this.find = (name) => root.querySelector(`[data-is="${name}"]`);
    this.sliders = [
      ...this.build(this.find('tea'), TEA, stage.slosh.numbers, NUMBERS),
      ...this.build(this.find('feel'), FEEL, stage.sense.numbers, SENSING),
    ];
    this.find('top-up').addEventListener('click', () => this.topUp());
    this.find('copy').addEventListener('click', () => this.copy());
    this.find('reset').addEventListener('click', () => this.reset());
    this.find('hide').addEventListener('click', () => this.hide(true));
    root.querySelectorAll('input[name="cup"]').forEach((dot) => {
      dot.addEventListener('change', () => { this.cup = dot.value; this.topUp(); });
    });
    stage.element.addEventListener('pointerup', (e) => {
      if (this.open && this.hidden && !e.target.closest('.panel')) this.hide(false);
    });
    this.cup = 'mug';
  }

  build(box, rows, values, normal) {
    return rows.map(([key, words, least, most, step, unit]) => {
      const row = document.createElement('label');
      row.className = 'slider';
      const name = document.createElement('span');
      name.textContent = words;
      const value = document.createElement('output');
      const input = document.createElement('input');
      Object.assign(input, { type: 'range', min: least, max: most, step, value: values[key] });
      const show = () => {
        value.textContent = `${tidy(values[key])}${unit}`;
        row.classList.toggle('changed', values[key] !== normal[key]);
      };
      input.addEventListener('input', () => {
        values[key] = Number(input.value);
        show();
        this.save();
      });
      row.append(name, value, input);
      box.append(row);
      show();
      return { set: (n) => { values[key] = n; input.value = n; show(); }, key, normal };
    });
  }

  save() {
    this.store.numbers = { ...this.stage.slosh.numbers };
    this.store.sensing = { ...this.stage.sense.numbers };
    this.store.save();
  }

  begin() {
    this.open = true;
    this.hide(false);
    const { stage } = this;
    stage.picture.drain();
    stage.ring = -1;
    stage.clearTop = 60;
    stage.onFrame = () => this.show();
    stage.onSlop = () => {};
    stage.start();
    this.topUp(1.5);
  }

  end() {
    this.open = false;
    this.stage.stop();
  }

  topUp(seconds = 1) {
    const { stage } = this;
    stage.live = false;
    stage.topUp(this.cup, seconds);
  }

  hide(yes) {
    this.hidden = yes;
    this.root.classList.toggle('away', yes);
    this.stage.clearBottom = yes ? 60 : this.root.offsetHeight + 60;
  }

  show() {
    const { stage } = this;
    if (!stage.live && !stage.picture.pouring) stage.live = true;
    if (this.hidden) return;
    this.find('fullness').textContent = stage.slosh.fullness.toFixed(2);
    this.find('lost').textContent = `${stage.lost.toFixed(1)} ml`;
    this.find('angle').textContent = `${stage.sense.tilt.toFixed(1)}°`;
    const moved = stage.sense.stillness.over(stage.sense.numbers.stillFor);
    this.find('still').textContent = moved
      ? `Moving ${moved.pull.toFixed(4)} g, turning ${moved.turn.toFixed(4)}. ${stage.sense.putDown() ? 'On a table.' : 'In a hand.'}`
      : 'Moving: wait a moment.';
  }

  words() {
    const { stage } = this;
    const list = (rows, values, normal) => rows.map(([key]) => {
      const was = values[key] === normal[key] ? '' : ` (was ${tidy(normal[key])})`;
      return `${key}: ${tidy(values[key])}${was}`;
    });
    return [
      'Mind the Tea, my numbers',
      ...list(TEA, stage.slosh.numbers, NUMBERS),
      ...list(FEEL, stage.sense.numbers, SENSING),
      `Now: ${CUPS.includes(this.cup) ? this.cup : 'mug'}, fullness ${stage.slosh.fullness.toFixed(2)}, lost ${whole(stage.lost)} ml. ${this.find('still').textContent}`,
      document.querySelector('[data-is="version"]').textContent,
    ].join('\n');
  }

  async copy() {
    const button = this.find('copy');
    const text = this.words();
    let done = false;
    try {
      await navigator.clipboard.writeText(text);
      done = true;
    } catch {
      // Older or stricter browsers: put it in a box that can be copied by hand.
      const box = this.find('by-hand');
      box.value = text;
      box.hidden = false;
      box.focus();
      box.select();
    }
    const was = button.textContent;
    button.textContent = done ? 'Copied' : 'Copy the box below';
    setTimeout(() => { button.textContent = was; }, 1600);
  }

  reset() {
    for (const s of this.sliders) s.set(s.normal[s.key]);
    this.save();
  }
}
