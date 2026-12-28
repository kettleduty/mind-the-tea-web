// Goes through every screen of an older version and of this one, side by side in the
// same browser, and lists whatever is not the same in both: where it is, how big it is
// and how it looks. Nothing should be on the list by accident.
//
//   node tests/browser/changed.mjs 402x714 round tea            since the last commit
//   node tests/browser/changed.mjs 402x714 round tea 001bb30    since another one

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { phone, stop } from './phone.mjs';
import { lineUp, tour } from './tour.mjs';

const [size = '402x714', mode = 'round', drink = 'tea', since = 'HEAD'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const here = fileURLToPath(new URL('../../', import.meta.url));

const measure = () => {
  const LOOKS = ['color', 'background', 'border', 'borderRadius', 'boxShadow', 'font', 'letterSpacing', 'textAlign',
    'textDecoration', 'webkitTextStroke', 'opacity', 'transform', 'fill', 'stroke', 'strokeWidth'];
  const found = [];
  const seen = new Map();
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('script, noscript, template') || !e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') continue;
    const own = [e.tagName.toLowerCase(), ...e.classList].join('.') + (e.dataset.is ? ` ${e.dataset.is}` : '');
    seen.set(own, (seen.get(own) ?? 0) + 1);
    const box = e.getBoundingClientRect();
    const words = [...e.childNodes].filter((one) => one.nodeType === Node.TEXT_NODE).map((one) => one.data.trim()).join(' ').trim();
    const is = { words, place: ['left', 'top', 'width', 'height'].map((side) => Math.round(box[side] * 10) / 10).join(' ') };
    for (const [part, name] of [[null, ''], ['::before', 'before '], ['::after', 'after ']]) {
      const style = getComputedStyle(e, part);
      if (part && ['none', 'normal'].includes(style.content)) continue;
      for (const look of LOOKS) is[name + look] = style[look];
    }
    found.push([`${own} ${seen.get(own)}`, is]);
  }
  return found;
};

const visit = async (folder) => {
  const p = await phone({ folder, width, height, safe: height === 874 ? [62, 34] : null, store: { drink, ...lineUp(mode) } });
  const seen = [];
  try {
    await tour(p, mode, async (name) => {
      await p.settled();
      seen.push([name, new Map(await p.evaluate(measure))]);
    });
  } catch (error) {
    console.log(`The tour stopped after ${seen.length} screens in ${folder === here ? 'this' : 'the older'} version: ${error.message.split('\n')[0]}`);
  }
  await p.close();
  return seen;
};

const old = mkdtempSync(path.join(tmpdir(), 'older-'));
execFileSync('tar', ['-x', '-C', old], { input: execFileSync('git', ['-C', here, 'archive', since], { maxBuffer: 1e9 }) });
const [before, after] = await Promise.all([old, here].map(visit));
await stop();
rmSync(old, { recursive: true });

// The same change on many screens is told once.
const told = new Map();
const tell = (screen, words) => told.set(words, [...(told.get(words) ?? []), screen]);
let next = 0;
after.forEach(([name, now]) => {
  const found = before.findIndex(([was], i) => i >= next && was === name);
  if (found < 0) { tell(name, 'a new screen'); return; }
  next = found + 1;
  const then = before[found][1];
  for (const what of then.keys()) if (!now.has(what)) tell(name, `${what} has gone`);
  for (const [what, is] of now) {
    const old = then.get(what);
    if (!old) { tell(name, `${what} is new: ${is.words.slice(0, 40)}`); continue; }
    for (const [key, value] of Object.entries(is)) if (old[key] !== value) tell(name, `${what}, ${key}: ${String(old[key]).slice(0, 90)} is now ${String(value).slice(0, 90)}`);
  }
});
for (const [words, screens] of told) console.log(`${words}   (${[...new Set(screens)].join(', ')})`);
console.log(`${size} ${mode} ${drink}: ${after.length} screens, ${told.size} things changed since ${since}.`);
