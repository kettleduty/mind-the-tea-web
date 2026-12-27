// Acts out the tests that a person does by hand: still on a table, a shove, a
// tip, and changing hands. The sensor has a real one's noise. It says what each
// cup lost, and which way the tea went.
//
//   node tests/browser/phone-tests.mjs

import { phone, stop } from './phone.mjs';

const MOVES = {
  'Flat on a table for a minute': [60, () => [0, 0, -1]],
  'A minute on a table that slopes 3 degrees': [60, () => [0.052, 0.01, -0.9986]],
  'Changing hands slowly': [4, (t) => {
    const part = Math.min(t / 1.6, 1);
    return [0.07 * Math.sin(Math.PI * part) + 0.03 * Math.sin(2 * Math.PI * part), 0.05 * Math.sin(Math.PI * part), -1];
  }],
  'Changing hands quickly': [4, (t) => {
    const part = Math.min(t / 0.5, 1);
    return [0.16 * Math.sin(Math.PI * part) - 0.22 * Math.sin(2 * Math.PI * part), 0.12 * Math.sin(Math.PI * part), -1];
  }],
  // Pushed to the right, a phone feels itself pulled to the left.
  'A sharp shove to the right': [3, (t) => (t < 0.3 ? [-0.3, 0, -1] : [0, 0, -1])],
  'The right edge tipped down': [3, (t) => {
    const angle = (Math.min(t * 40, 22) * Math.PI) / 180;
    return [Math.sin(angle), 0, -Math.cos(angle)];
  }],
};

// Watches where the tea has run to, from inside the page.
const follow = async () => {
  const { Picture } = await import(new URL('js/picture.js', document.baseURI).href);
  const { update } = Picture.prototype;
  Picture.prototype.update = function (...args) {
    update.apply(this, args);
    window.side ??= Math.abs(this.slope.x) > 0.06 ? (this.slope.x < 0 ? 'left' : 'right') : null;
  };
};
const reading = (name) => document.querySelector(`#tune [data-is="${name}"]`).textContent;

const tryCup = async (cup) => {
  const p = await phone();
  await p.page.evaluate(follow);
  await p.touch('[data-go="tune"]');
  await p.run(100);
  await p.page.evaluate((cup) => document.querySelector(`#tune input[value="${cup}"]`).click(), cup);
  const results = [];
  for (const [seconds, move] of Object.values(MOVES)) {
    await p.hand(() => ({ pull: [0, 0, -1] }));
    await p.page.evaluate(() => document.querySelector('#tune [data-is="top-up"]').click());
    await p.run(3500);
    await p.page.evaluate(() => { window.side = null; });
    await p.hand((t, how) => {
      const noise = (n) => 0.0012 * Math.sin(t * 911 * n + n) + 0.0009 * Math.sin(t * 1733 * n);
      const [x, y, z] = new Function(`return ${how}`)()(t);
      return { pull: [x + noise(1), y + noise(2), z + noise(3)], own: [noise(1), noise(2), noise(3)], spin: 0.2 };
    }, move.toString());
    await p.run(seconds * 1000);
    results.push([await p.page.evaluate(reading, 'lost'), await p.page.evaluate(() => window.side ?? 'neither')]);
  }
  if (p.errors.length) console.log(cup, p.errors);
  await p.close();
  return results;
};

const cups = ['beaker', 'mug', 'china'];
const all = await Promise.all(cups.map(tryCup));
await stop();
Object.keys(MOVES).forEach((move, i) => {
  const lost = cups.map((cup, c) => `${cup} ${all[c][i][0]}`).join(', ');
  console.log(`${move}: ${lost}. Went first to: ${all[1][i][1]}.`);
});
