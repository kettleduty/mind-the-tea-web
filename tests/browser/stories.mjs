// Short stories that random games seldom tell: tapping the receipt while it prints,
// and somebody who keeps losing. Each says what went wrong, if anything did.
//
//   node tests/browser/stories.mjs            all of them
//   node tests/browser/stories.mjs FOLDER     with a picture of each new screen too
//   ENGINE=safari node tests/browser/stories.mjs

import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { phone, inGame, HANDS, stop } from './phone.mjs';

const folder = process.argv[2];
if (folder) mkdirSync(folder, { recursive: true });

const words = (selector) => (e => e && e.getClientRects().length ? e.innerText.replace(/\s+/g, ' ').trim() : null)(document.querySelector(selector));
const seat = (name) => `.seats li:nth-child(${name})`;

// One game of Quick Round, in which `loser` skips a dare and nobody loses a drop.
async function quickGame(p, players, loser) {
  await p.hand(HANDS.steady);
  for (const name of players) {
    await p.until('dare');
    if (name === loser) await p.touch(inGame('skip'), 700);
    if (name !== players.at(-1)) {
      await p.until('pass');
      await p.touch(inGame('pad'), 1100);
    }
  }
  await p.until('down');
  await p.hand(HANDS.table);
  await p.until('menu');
}

const STORIES = {
  'A tap while the receipt prints finishes it, and presses nothing': async (p, { check, look }) => {
    await p.touch('[data-mode="quick"]');
    await p.touch('[data-is="pour"]');
    await quickGame(p, ['Nan', 'Dad'], 'Nan');
    await p.run(900);
    const at = () => p.evaluate(() => document.getElementById('receipt').dataset.at);
    check(await at() === 'printing', `printing after 0.9 s, not ${await at()}`);
    // Where “Play again” is going to be.
    const spot = await p.evaluate(() => {
      const { left, top, width, height } = document.querySelector('[data-is="again"]').getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2 };
    });
    await p.finger(spot);
    await p.finger(null);
    check(await at() === 'stamped', 'the tap did not finish it');
    await p.run(150);
    await p.finger(spot);
    await p.finger(null);
    await p.run(400);
    check(await at() === 'done' && await p.step() === 'menu', 'a double tap started a game');
    check(await p.evaluate(words, '.stamp') === 'Kettle duty Nan', 'the wrong stamp');
    await look('receipt');
    await p.touch('[data-is="again"]');
    await p.run(100);
    check(await p.step() === 'pour', '“Play again” did nothing');
  },

  'Dad loses two games running, and is offered an easier cup once': async (p, { check, look }) => {
    const { evaluate, touch } = p;
    const offers = () => evaluate(() => [...document.querySelectorAll('.offer')].map((e) => (e.getClientRects().length ? e.innerText.trim() : '')).join('|'));
    const cup = () => evaluate(words, `${seat(2)} .which`);
    await touch('[data-mode="quick"]');
    check(await offers() === '|', 'an offer before any game');
    await touch('[data-is="pour"]');
    await quickGame(p, ['Nan', 'Dad'], 'Dad');
    await p.run(4000);
    await touch('#receipt [data-go="who"]');
    check(await offers() === '|', 'an offer after one game');
    await touch('[data-is="pour"]');
    await quickGame(p, ['Nan', 'Dad'], 'Dad');
    await p.run(4000);
    await touch('#receipt [data-go="who"]');
    check(await offers() === '|Different cup, Dad?', `after two games the offers are ${await offers()}`);
    check(await cup() === 'Mug, medium', `Dad has a ${await cup()}`);
    await look('offer');
    for (const fault of await p.faults()) check(false, fault);
    await touch(`${seat(2)} .offer`);
    check(await cup() === 'Sippy beaker, easy', `after the tap Dad has a ${await cup()}`);
    check(await offers() === '|', 'the offer stayed');
    await look('taken');
    const saved = await evaluate(() => JSON.parse(localStorage.getItem('mind-the-tea')).players.map(({ cup }) => cup).join());
    check(saved === 'mug,beaker', `it remembered ${saved}`);
    // A third loss, but there is no easier cup than a beaker.
    await touch('[data-is="pour"]');
    await quickGame(p, ['Nan', 'Dad'], 'Dad');
    await p.run(4000);
    await touch('#receipt [data-go="who"]');
    check(await offers() === '|', 'an offer of something easier than a beaker');
  },
};

let faulty = 0;
await Promise.all(Object.entries(STORIES).map(async ([name, tell], number) => {
  const faults = [];
  const players = [{ name: 'Nan', cup: 'mug' }, { name: 'Dad', cup: 'mug' }];
  const p = await phone({ scale: folder ? 2 : 1, store: { players, played: true } });
  const look = async (screen) => { if (folder) await p.shot(path.join(folder, `${number + 1}-${screen}.png`)); };
  try {
    await tell(p, { check: (fine, fault) => { if (!fine) faults.push(fault); }, look });
  } catch (error) {
    faults.push(`stopped: ${error.message.split('\n')[0]}`);
  }
  faults.push(...p.errors);
  await p.close();
  if (faults.length) faulty++;
  console.log(`${faults.length ? 'FAULT' : 'ok   '} ${name}${faults.map((fault) => `\n      ${fault}`).join('')}`);
}));
await stop();
process.exit(faulty ? 1 : 0);
