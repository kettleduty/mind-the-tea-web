// Takes a picture of every screen, and looks for anything overlapping or cut off.
//
//   node tests/browser/screens.mjs FOLDER 402x714 round tea
//   node tests/browser/screens.mjs FOLDER 402x874 quick coffee

import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { phone, stop } from './phone.mjs';
import { lineUp, tour } from './tour.mjs';

const [folder = path.join(tmpdir(), 'screens'), size = '402x714', mode = 'round', drink = 'tea', scale = 1] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
mkdirSync(folder, { recursive: true });
const p = await phone({ width, height, scale: Number(scale), safe: height === 874 ? [62, 34] : null, store: { drink, ...lineUp(mode) } });

let number = 0;
let faulty = 0;
await tour(p, mode, async (name) => {
  number += 1;
  await p.shot(path.join(folder, `${String(number).padStart(2, '0')}-${name}.png`));
  for (const fault of await p.faults()) { faulty++; console.log(`${name}: ${fault}`); }
});
p.errors.forEach((error) => console.log(error));
console.log(`${number} pictures in ${folder}, ${faulty} layout faults, ${p.errors.length} errors. Said: ${(await p.said()).join(' / ')}`);
await p.close();
await stop();
