// Takes a picture of every screen in a game.
//
//   node tests/browser/screens.mjs FOLDER 402x714 round tea

import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { phone, inGame, HANDS, stop } from './phone.mjs';

const [folder = path.join(tmpdir(), 'screens'), size = '402x714', mode = 'round', drink = 'tea'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
mkdirSync(folder, { recursive: true });
const players = [{ name: 'Two Sugars', cup: 'china' }, { name: 'Dad', cup: 'mug' }, { name: 'Bartholomew', cup: 'beaker' }];
const p = await phone({ width, height, safe: height > 840 ? [62, 34] : null, store: { drink, rounds: 1, players } });
const { run, hand, touch, until } = p;

let number = 0;
let faulty = 0;
const shot = async (name) => {
  number += 1;
  await p.shot(path.join(folder, `${String(number).padStart(2, '0')}-${name}.png`));
  for (const fault of await p.faults()) { faulty++; console.log(`${name}: ${fault}`); }
};
const jolt = async (x, y, ms) => { await hand(HANDS.jolt, [x, y, ms / 1000]); await run(ms + 60); };

await shot('home');
await touch(`[data-mode="${mode}"]`);
await run(50);
await shot('who');
await hand(HANDS.steady);
await touch('[data-is="pour"]');
await run(700);
await shot('pour');
for (let turn = 0; turn < 3; turn++) {
  if (mode === 'round') {
    await until('read');
    await run(150);
    await shot('read');
    if (turn === 1) {
      await touch(inGame('pause'));
      await run(100);
      await shot('paused');
      await touch(inGame('carryon'));
      await run(100);
    }
    await hand(() => ({ pull: [0.16, -0.1, -1] }));
    await touch(inGame('ready'), 700);
    await run(400);
    if (turn === 0) await shot('level');
    await hand(HANDS.steady);
    await until('count');
    await run(200);
    if (turn === 0) await shot('count');
  }
  await until('dare');
  await run(1000);
  if (turn === 0) { await jolt(0.4, 0.24, 300); await shot('dare'); }
  if (turn === 1) {
    await jolt(0.4, -0.2, 260);
    await hand(HANDS.table);
    await run(2000);
    await shot('no-tables');
  }
  if (turn === 2) { await jolt(-0.3, 0.44, 300); await shot('dare-again'); }
  await hand(HANDS.steady);
  if (turn < 2) {
    await until('pass');
    await run(700);
    await shot('pass');
    await touch(inGame('pad'), 1100);
  }
}
await until('down');
await run(500);
await shot('down');
await run(9000);
await shot('still-not-down');
await hand(HANDS.table);
await until('after');
await run(200);
await shot('after');
await until('menu');
await run(100);
await shot('totals');
p.errors.forEach((error) => console.log(error));
console.log(`${number} pictures in ${folder}, ${faulty} layout faults, ${p.errors.length} errors. Said: ${(await p.said()).join(' / ')}`);
await p.close();
await stop();
