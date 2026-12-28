// Short stories that random games seldom tell: tapping the receipt while it prints,
// somebody who keeps losing, somebody who goes home, and a page that closes. Each says
// what went wrong, if anything did.
//
//   node tests/browser/stories.mjs            all of them
//   node tests/browser/stories.mjs FOLDER     with a picture of each new screen too
//   ENGINE=safari node tests/browser/stories.mjs

import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { phone, inGame, HANDS, stop } from './phone.mjs';

const folder = process.argv[2];
if (folder) mkdirSync(folder, { recursive: true });

const TWO = ['Nan', 'Dad'];
const FOUR = ['Nan', 'Dan', 'Ellie', 'Mo'];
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
  'A tap while the receipt prints finishes it, and presses nothing': [TWO, async (p, { check, look }) => {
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
  }],

  'Dad loses two games running, and is offered an easier cup once': [TWO, async (p, { check, look }) => {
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
  }],

  'Dan goes home with the cup in his hand, and Ellie takes it': [FOUR, async (p, { check, look }) => {
    const { evaluate, touch, run, until } = p;
    const says = (name) => evaluate(words, inGame(name));
    const turn = async () => { await until('read'); await touch(inGame('ready'), 700); await until('pass'); };
    await touch('[data-mode="round"]');
    await p.hand(HANDS.steady);
    await touch('[data-is="pour"]');
    await turn();
    await touch(inGame('pad'), 1100);
    await until('read');
    check(/^Dan, your dare/.test(await says('whose')), 'it should be Dan’s turn');
    await touch(inGame('pause'));
    check(await says('staying') === null, 'the list is open already');
    await touch(inGame('change'));
    check(await says('why') === 'Who’s still in?', `the card says ${await says('why')}`);
    const list = () => evaluate(() => [...document.querySelectorAll('#play [data-is="staying"] input')].map((e) => (e.checked ? 'in' : 'out') + (e.disabled ? ' for good' : '')).join());
    const tick = (n) => touch(`${inGame('staying')} li:nth-child(${n}) label`);
    await tick(4);
    await tick(2);
    check(await list() === 'in for good,out,in for good,out', `with two gone, the ticks are ${await list()}`);
    check(/^It takes two/.test(await says('joining')), 'it does not say why the last two are stuck');
    await tick(1);
    check(await list() === 'in for good,out,in for good,out', 'the last two could leave');
    await tick(4);
    check(await list() === 'in,out,in,in', `a tick put back leaves ${await list()}`);
    await touch(inGame('carryon'));
    await run(100);
    check(await p.step() === 'hand', `carrying on goes to ${await p.step()}`);
    check(await says('next') === 'Ellie' && await says('here') === 'Ellie, hold here', 'the cup should go to Ellie');
    for (const name of ['loss', 'still', 'dodge']) check(!await says(name), `it still says ${await says(name)}`);
    check((await p.said()).at(-1) === 'Pass to Ellie.', 'it did not call Ellie');
    await look('hand');
    for (const fault of await p.faults()) check(false, fault);
    await p.hand(HANDS.jolt, [1.2, 0.4, 0.6]);
    await run(1500);
    await p.hand(HANDS.steady);
    await touch(inGame('pad'), 1100);
    await until('read');
    check(/^Ellie, your dare/.test(await says('whose')), 'it should be Ellie’s turn');
    check(await says('note') === null, 'something was lost on the way to Ellie');
    // The game goes on without him, and so does the next one.
    for (const next of ['Mo', 'Nan', 'Ellie']) {
      await touch(inGame('ready'), 700);
      await until('pass');
      check(await says('next') === next, `after that comes ${await says('next')}, not ${next}`);
      await touch(inGame('pad'), 1100);
      if (next === 'Nan') await until('between');
      if (next === 'Nan') check(await evaluate(() => document.querySelectorAll('#play .bars li').length) === 3, 'Dan still has a bar');
      await until('read');
    }
    await touch(inGame('pause'));
    await touch(inGame('endgame'));
    const seats = await evaluate(() => [...document.querySelectorAll('.seats .name')].map((e) => e.value).join());
    check(seats === 'Nan,Ellie,Mo', `“Who’s in?” still has ${seats}`);
  }],

  'The phone rings while tea is going over, and not a drop more goes': [TWO, async (p, { check }) => {
    const { evaluate, touch, run, until } = p;
    const spilled = () => evaluate(words, inGame('spilled'));
    const away = (hidden) => evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    await touch('[data-mode="quick"]');
    await p.hand(HANDS.steady);
    await touch('[data-is="pour"]');
    await until('dare');
    // Tipped a long way for as long as it takes.
    await p.hand(() => ({ pull: [0.8, 0, -0.6], spin: 9 }));
    await run(200);
    const before = await spilled();
    check(/[1-9]/.test(before), `nothing has gone over yet: ${before}`);
    await away(true);
    await run(3000);
    await away(false);
    check(await evaluate(words, inGame('why')) === 'Tea’s on hold.', 'it did not stop');
    await p.hand(HANDS.steady);
    await run(500);
    await touch(inGame('carryon'));
    await until('dare');
    check(await spilled() === before, `it was “${before}” and is now “${await spilled()}”`);
  }],

  'The page closes in the middle of Dan’s dare, and the game carries on': [FOUR, async (p, { check, look }) => {
    const { evaluate, touch, run, until, reopen } = p;
    const says = (name) => evaluate(words, inGame(name));
    const offer = () => evaluate(words, '#home [data-is="unfinished"]');
    const kept = () => evaluate(() => JSON.parse(localStorage.getItem('mind-the-tea')).game);
    const change = (what) => evaluate((what) => {
      const all = JSON.parse(localStorage.getItem('mind-the-tea'));
      for (const [key, value] of Object.entries(what)) all.game[key] = value;
      localStorage.setItem('mind-the-tea', JSON.stringify(all));
    }, what);
    check(await offer() === null, 'an offer before any game');
    await touch('[data-mode="round"]');
    await p.hand(HANDS.steady);
    await touch('[data-is="pour"]');
    // Nan loses some in her dare, and some more in the pass.
    await until('read');
    await touch(inGame('ready'), 700);
    await until('dare');
    await p.hand(HANDS.jolt, [0.5, 0.2, 0.4]);
    await until('pass');
    await p.hand(HANDS.jolt, [0.7, 0.3, 0.4]);
    await run(900);
    await p.hand(HANDS.steady);
    await touch(inGame('pad'), 1100);
    await until('read');
    await touch(inGame('ready'), 700);
    await until('dare');
    await run(2000);
    await p.hand(HANDS.jolt, [0.45, -0.3, 0.4]);
    await run(1500);
    const before = [await says('dare'), await says('seconds'), await says('ml')];
    const { players } = await kept();
    await reopen();
    check(await offer() === 'Carry on Round 1 of 3. Dan has the cup.', `Home says ${await offer()}`);
    for (const fault of await p.faults()) check(false, fault);
    await look('offer');
    await p.hand(HANDS.steady);
    await touch('[data-is="unfinished"]');
    await run(100);
    check(await p.step() === 'level', `carrying on goes to ${await p.step()}`);
    await until('dare');
    await run(50);
    const after = [await says('dare'), await says('seconds'), await says('ml')];
    check(after.join() === before.join() && /^[1-9]/.test(before[2]), `it was at ${before} and is now at ${after}`);
    check(JSON.stringify((await kept()).players) === JSON.stringify(players), 'somebody’s total has changed');
    await look('back');
    await until('pass');
    check(await says('next') === 'Ellie', `the cup goes to ${await says('next')}`);

    // It waits for an hour and no longer. A game from another version is left alone.
    await reopen();
    check(await offer() === 'Carry on Round 1 of 3. Dan has the cup.', `after the second time Home says ${await offer()}`);
    const { at, format } = await kept();
    await change({ at: at - 59 * 60000 });
    await reopen();
    check(await offer() !== null, 'no offer after 59 minutes');
    await change({ at: at - 61 * 60000 });
    await reopen();
    check(await offer() === null, 'an offer after 61 minutes');
    await change({ at, format: format + 1 });
    await reopen();
    check(await offer() === null, 'an offer of a game from another version');
    await change({ format });
    await reopen();
    check(await offer() !== null, 'the offer did not come back');

    // Ending it ends the offer.
    await touch('[data-is="unfinished"]');
    await until('pass');
    await reopen();
    await touch('[data-is="unfinished"]');
    await p.hand(HANDS.falling);
    await run(300);
    await touch(inGame('endgame'));
    await touch('#who [data-go="home"]');
    check(await offer() === null && await kept() === null, 'the offer is still there after “End game”');
  }],
};

let faulty = 0;
await Promise.all(Object.entries(STORIES).map(async ([name, [names, tell]], number) => {
  const faults = [];
  const players = names.map((name) => ({ name, cup: 'mug' }));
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
