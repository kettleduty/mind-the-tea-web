// Goes through every screen in Chromium and in Safari's engine at the same time,
// and lists every word, picture and button that is not in the same place in both.
//
//   node tests/browser/compare.mjs 402x714 round tea

import { phone, stop } from './phone.mjs';
import { lineUp, tour } from './tour.mjs';

const [size = '402x714', mode = 'round', drink = 'tea'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const CLOSE = 2; // points

const measure = () => {
  const found = [];
  const add = (what, e, { left, top, width, height }, lines = 1) => {
    const own = e.closest('dialog, .scroll'); // these have a place of their own
    found.push({ what, own: own?.tagName ?? '', left, top: top + (own?.scrollTop ?? 0), width, height, lines });
  };
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('script, noscript, template') || !e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') continue;
    for (const words of e.childNodes) {
      if (words.nodeType !== Node.TEXT_NODE || !words.data.trim() || e.matches('option, textarea')) continue;
      const range = document.createRange();
      range.selectNodeContents(words);
      const lines = new Set([...range.getClientRects()].map(({ top }) => Math.round(top)));
      add(`“${words.data.trim().slice(0, 40)}”`, e, range.getBoundingClientRect(), lines.size);
    }
    if (e.matches('button, input, select, textarea, svg, i, li, dialog, .safety, .either, .sheet, .dare')) {
      const name = [e.tagName.toLowerCase(), ...e.classList].join('.');
      add(`${name} ${e.getAttribute('aria-label') ?? e.textContent.trim().replace(/\s+/g, ' ').slice(0, 24)}`, e, e.getBoundingClientRect());
    }
  }
  return found;
};

// Up and down, what counts is how far a thing is below the one before it. Safari
// drops the fraction from the height of every line, so what is tall may be shorter.
const moved = (n, chrome, safari) => {
  const [a, b] = [chrome[n], safari[n]];
  if (a.what !== b.what) return [`is ${b.what}`];
  const last = chrome[n - 1];
  const below = (list) => (last?.own === a.own ? list[n].top - list[n - 1].top : 0);
  const say = (words, by, tall = 0) => (Math.abs(by) > CLOSE + tall / 60 ? `${Math.round(by * 10) / 10} ${words}` : '');
  return [
    say('to the right', b.left - a.left),
    say('wider', b.width - a.width),
    say('lower', below(safari) - below(chrome), last?.height),
    say('taller', b.height - a.height, a.height),
    a.lines === b.lines ? '' : `${b.lines} lines, not ${a.lines}`,
  ].filter(Boolean);
};

const visit = async (engine) => {
  const p = await phone({ engine, width, height, safe: height === 874 ? [62, 34] : null, store: { drink, ...lineUp(mode) } });
  const seen = [];
  await tour(p, mode, async (name) => {
    await p.settled();
    seen.push([name, await p.evaluate(measure)]);
  });
  if (p.errors.length) console.log(engine, p.errors);
  await p.close();
  return seen;
};

const [chrome, safari] = await Promise.all(['chrome', 'safari'].map(visit));
await stop();
let different = 0;
chrome.forEach(([name, there], i) => {
  const here = safari[i][1];
  if (here.length !== there.length) { different++; console.log(`${name}: ${there.length} things in Chrome, ${here.length} in Safari`); return; }
  there.forEach(({ what }, n) => {
    const say = moved(n, there, here);
    if (say.length) { different++; console.log(`${name}: ${what}: ${say.join(', ')}`); }
  });
});
console.log(`${chrome.length} screens at ${size}, ${chrome.reduce((sum, [, there]) => sum + there.length, 0)} things measured, ${different} in a different place in Safari.`);
process.exit(different ? 1 : 0);
