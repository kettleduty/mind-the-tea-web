// Plays whole games with random players, hands and presses. It adds up the
// scores itself from what is on the screen, and compares them with the receipt at
// the end, awards and all. It also looks for anything overlapping, on six sizes of
// screen.
//
//   node tests/browser/games.mjs 1 12      12 games, from number 1
//
// The same number always plays the same game, so a fault can be played again.

import { phone, inGame, HANDS, stop } from './phone.mjs';
import { dice } from '../../js/deal.js';

const [first = 1, many = 12] = process.argv.slice(2).map(Number);
const SCREENS = [[375, 553], [402, 714], [402, 874], [320, 568], [440, 780], [820, 1100]];
const NAMES = ['Dad', 'Priya', 'Two Sugars', 'Bartholomew', 'Auntie Sharon', 'Jo', 'Dad', 'WWWWWWWWWWWWWW', 'Mo', 'dad', 'Zoë', 'Christopher', 'Mary Jane Ann'];
const CUPS = ['beaker', 'mug', 'china'];
const PLANS = ['steady', 'steady', 'tip', 'tip', 'shove', 'table', 'away', 'drop', 'press'];
const LOST = /^(.*), (\d+)\sml\.$/;

// What somebody watching the screen would see.
const watch = () => {
  const find = (name) => document.querySelector(`#play [data-is="${name}"]`);
  const seen = (name) => find(name).getClientRects().length > 0 && getComputedStyle(find(name)).visibility !== 'hidden';
  const words = (name) => find(name).textContent;
  return {
    step: document.getElementById('stage').hidden ? 'menu' : document.getElementById('play').dataset.step,
    paused: seen('carryon'),
    canSwap: seen('swap'), canSkip: seen('skip'), canDodge: seen('dodge'),
    whose: words('whose'),
    lost: words('lost'),
    next: seen('next') ? words('next') : null,
    shared: seen('note') ? words('note') : '',
    remark: seen('remark') ? words('remark') : '',
    coming: seen('coming') ? words('coming') : '',
    canChange: seen('change'),
    atStake: ['loss', 'still', 'dodge', 'isdown'].filter(seen),
    bars: [...find('bars').children].map((row) => [
      row.children[0].textContent, parseInt(row.children[1].textContent, 10),
      parseFloat(getComputedStyle(row.children[2], '::before').width) / row.children[2].clientWidth,
    ]),
    all: document.getElementById('play').innerText,
  };
};

// Keeps a list of every number that popped up beside the rim in a dare, or while the
// last cup was being put down.
const noteSlops = async () => {
  const { Stage } = await import(new URL('js/stage.js', document.baseURI).href);
  const { showSlop } = Stage.prototype;
  const play = document.getElementById('play');
  window.slops = [];
  let last = null;
  Stage.prototype.showSlop = function (...args) {
    showSlop.apply(this, args);
    if (!this.slop?.shown || !['dare', 'down'].includes(play.dataset.step)) return;
    if (this.slop !== last) window.slops.push([play.querySelector('[data-is="whose"]').textContent.split(', your')[0], 0]);
    last = this.slop;
    window.slops.at(-1)[1] = this.slop.shown;
  };
};

// The receipt, as somebody would read it.
const readReceipt = () => {
  const page = document.getElementById('receipt');
  const words = (name) => page.querySelector(`[data-is="${name}"]`).innerText.replace(/\s+/g, ' ').trim();
  return {
    at: page.dataset.at,
    list: [...page.querySelectorAll('.totals li')].map((row) => [row.children[0].textContent, parseInt(row.children[1].textContent, 10)]),
    bold: [...page.querySelectorAll('.totals .loser')].map((row) => row.children[0].textContent),
    awards: [...page.querySelectorAll('.awards .line')].map((row) => [
      row.dataset.award,
      [...row.querySelectorAll('dd span')].map((name) => name.textContent.replace(/,$/, '')),
      parseInt(row.querySelector('dd b:not([hidden])')?.textContent, 10) || null,
    ]),
    result: words('result'), who: words('who'), game: `${words('shop')}. ${words('played')}. ${words('duty')}. ${words('young')}`, nan: words('nan'),
  };
};

async function playOne(number, count) {
  const chance = dice(number * 7919);
  const pick = (list) => list[Math.floor(chance() * list.length)];
  const quick = number % 2 === 1;
  const size = 2 + (number % 9);
  const rounds = quick || size > 6 ? 1 : pick([1, 3, 3]);
  // Now and then nobody loses a drop, so that everybody ties.
  let careful = chance() < 0.25;
  const [width, height] = SCREENS[number % SCREENS.length];
  const drink = pick(['tea', 'coffee']);
  const browser = pick([{}, {}, {}, { iPhone: false }, { iPhone: false, asks: true }]);
  const reduce = chance() < 0.3;
  const p = await phone({
    width, height, ...browser, reduce,
    luck: number,
    safe: height === 874 ? [62, 34] : null,
    store: {
      drink, rounds, played: chance() < 0.5, seated: chance() < 0.3,
      players: Array.from({ length: size }, () => ({ name: pick(NAMES), cup: pick(CUPS) })),
    },
  });
  const { evaluate, run, hand, touch } = p;
  const faults = new Set();
  const check = (fine, fault) => { if (!fine) faults.add(fault); };
  const press = async (button, ms = 700) => { count.presses++; await touch(inGame(button), ms); };
  const jolt = (size, seconds) => hand(HANDS.jolt, [(chance() - 0.5) * size, (chance() - 0.5) * size, seconds]);
  const goAway = (away) => evaluate((away) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => away });
    document.dispatchEvent(new Event('visibilitychange'));
  }, away);

  // One of the things that can happen in the middle of a dare.
  const misbehave = async (plan, now) => {
    if (plan === 'tip') await jolt(1, 0.4);
    if (plan === 'shove') await jolt(3, 0.15);
    if (plan === 'tip' || plan === 'shove') { await run(500); await hand(HANDS.steady); }
    if (plan === 'table') {
      await hand(HANDS.table);
      await run(1800);
      const { step, remark } = await evaluate(watch);
      check(step !== 'dare' || /Oi, no tables/.test(remark), 'did not notice the table');
      count.tables++;
      await hand(HANDS.steady);
    }
    if (plan === 'away') {
      await goAway(true);
      await hand(() => ({ pull: [0.9, 0.2, -0.3] }));
      await run(1500);
      await goAway(false);
      const { step, paused } = await evaluate(watch);
      check(step !== 'dare' || paused, 'did not stop when the page was put away');
    }
    if (plan === 'drop') {
      await hand(HANDS.falling);
      await run(300);
      const { step, all } = await evaluate(watch);
      check(step !== 'dare' || /pick that up/.test(all), 'did not notice being dropped');
      count.drops++;
    }
    if (plan === 'press' && quick && now.canSwap) await press('swap');
    else if (plan === 'press' && quick && now.canSkip) await press('skip');
  };

  try {
    await touch(`[data-mode="${quick ? 'quick' : 'round'}"]`);
    await run(50);
    (await p.faults()).forEach((fault) => faults.add(fault));
    const names = await evaluate(() => [...document.querySelectorAll('.seats .name')].map((e) => e.value));
    check(new Set(names.map((name) => name.toLowerCase())).size === size, `players share a name: ${names}`);
    const score = Object.fromEntries(names.map((name) => [name, 0]));
    await hand(HANDS.steady);
    await evaluate(noteSlops);
    await touch('[data-is="pour"]');

    // For the awards. Nobody can see what was lost in a pass in Quick Round.
    const dropsBefore = count.drops;
    const dry = new Set();
    let cost = 0;     // of this turn so far
    let brewing = false;

    let before = '';
    let planned = false;
    let ended = false;
    let handover = null; // who gave the cup to whom, until the share of it is known
    let bars = null;     // the totals between rounds, until that share is known too
    let round = 1;
    const passes = [];   // every one that lost some
    // Whoever goes home takes everything with them.
    const goHome = async (now) => {
      await touch(inGame('change'));
      await run(50);
      (await p.faults()).forEach((fault) => faults.add(fault));
      const list = await evaluate(() => [...document.querySelectorAll('#play [data-is="staying"] li')].map((e) => [...e.querySelectorAll('span, b')].map((one) => one.textContent)));
      check(list.map(([name]) => name).join() === names.join(), `the list has ${list}, not ${names}`);
      const holder = now.whose.split(', your')[0].trim();
      const going = names.filter(() => chance() < 0.35).slice(0, names.length - 2);
      if (chance() < 0.4 && !going.includes(holder)) going.splice(0, 1, holder);
      for (const name of going) {
        const at = names.indexOf(name) + 1;
        await evaluate((at) => document.querySelector(`#play [data-is="staying"] li:nth-child(${at})`).scrollIntoView({ block: 'nearest' }), at);
        await touch(`${inGame('staying')} li:nth-child(${at}) label`);
      }
      await touch(inGame('carryon'));
      for (const name of going) {
        names.splice(names.indexOf(name), 1);
        delete score[name];
        dry.delete(name);
        count.gone++;
      }
      await run(50);
      const { step, next } = await evaluate(watch);
      if (going.includes(holder)) {
        cost = 0;
        check(['hand', 'tie', 'menu'].includes(step), `${holder} has gone, and the step is ${step}`);
        check(step !== 'hand' || names.some((name) => name.replace(/\s/g, '') === next.replace(/\s/g, '')), `the cup goes to ${next}`);
      } else if (going.length) check(step !== 'hand', 'the cup was taken off somebody who stayed');
    };
    for (let clock = 0; clock < 1500; clock += 0.2) {
      await run(200);
      const now = await evaluate(watch);
      if (now.step === 'menu') break;
      // The page closes, whatever is going on, and somebody opens it again.
      if (chance() < 0.004) {
        count.closed++;
        const slops = await evaluate(() => window.slops);
        await p.reopen();
        (await p.faults()).forEach((fault) => faults.add(fault));
        const [, , name] = /^Carry on (Quick Round|Brew-off|Round \d of \d)\. (.+) has the cup\.$/
          .exec(await evaluate(() => document.querySelector('[data-is="unfinished"]').innerText.replace(/\s+/g, ' ').trim())) ?? [];
        check(names.includes(name), `Home says that ${name} has the cup`);
        await evaluate(noteSlops);
        await evaluate((slops) => { window.slops = slops; }, slops);
        await hand(HANDS.steady);
        await touch('[data-is="unfinished"]');
        await run(100);
        const { step } = await evaluate(watch);
        check(({ count: 'level', dare: 'level', pass: 'level', down: 'level' }[now.step] ?? now.step) === step, `it closed at ${now.step} and carried on at ${step}`);
        before = '';
        continue;
      }
      const where = now.step + now.paused + now.whose;
      if (where !== before) {
        before = where;
        planned = false;
        (await p.faults()).forEach((fault) => faults.add(fault));
        check(!/undefined|NaN|null/.test(now.all), `odd words: ${now.all}`);
        check(!(drink === 'coffee' ? /\btea\b/i : /coffee/i).test(now.all), 'the wrong drink');
      }

      if (now.paused) {
        count.pauses++;
        await run(600);
        await hand(HANDS.steady);
        check(now.canChange === names.length > 2, `${names.length} players, and “Change players” is ${now.canChange ? 'there' : 'not there'}`);
        if (now.canChange && chance() < 0.5) await goHome(now);
        else await touch(inGame('carryon'));
      } else if (now.step === 'hand') {
        // Nothing is at stake until the next player has it.
        if (chance() < 0.5) { await jolt(2, 0.4); await run(600); await hand(HANDS.steady); }
        check(!now.atStake.length, `nobody has it, and it shows ${now.atStake}`);
        await touch(inGame('pad'), 1100);
        check((await p.step()) !== 'hand', 'taking the cup did nothing');
      } else if (now.step === 'between') {
        count.bars++;
        round += 1;
        bars = now.bars;
        check(now.coming === `Round ${round} of ${rounds}`, `the bars say ${now.coming}, not round ${round} of ${rounds}`);
        check(bars.length === names.length, `${bars.length} bars for ${names.length} players`);
        check(bars.every(([, ml], i) => !i || ml >= bars[i - 1][1]), 'the bars are out of order');
        const most = bars.at(-1)[1] || 1;
        check(bars.every(([, ml, long]) => Math.abs(long - ml / most) < 0.02), 'a bar is the wrong length');
        if (chance() < 0.5) await touch(inGame('moveon'));
        else {
          await run(3400);
          check((await p.step()) === 'between', 'the bars went too soon');
          await run(700);
        }
        check((await p.step()) === 'pour', 'the bars did not go');
      } else if (now.step === 'tie') {
        count.brewOffs++;
        brewing = true;
        cost = 0;
        careful = false;
        ended = false;
        await touch(inGame('brew'));
      } else if (now.step === 'read') {
        const [, ml, each] = (/pass: (\d+)\sml, (\d+)\sml each/.exec(now.shared) ?? [0, 0, 0]).map(Number);
        if (handover) {
          for (const name of handover) score[name] += each;
          if (ml) passes.push({ names: handover, ml });
          if (!cost && !each && !brewing) dry.add(handover[0]);
          cost = each;
        }
        handover = null;
        for (const [name, ml] of bars ?? []) check(score[name] === ml, `${name}: the bar says ${ml}, the turns add up to ${score[name]}`);
        bars = null;
        const luck = careful ? 1 : chance();
        if (luck < 0.15 && now.canSwap) await press('swap');
        else if (luck < 0.22 && now.canSkip) await press('skip');
        else if (luck < 0.3) await touch(inGame('pause'));
        else if (luck < 0.42) {
          await touch(inGame('ready'), 250);
          check((await p.step()) === 'read', 'a short press counted');
        } else await touch(inGame('ready'), 700);
      } else if (now.step === 'dare' && !planned) {
        planned = true;
        await misbehave(careful ? 'steady' : pick(PLANS), now);
      } else if (now.step === 'pass') {
        if (chance() < 0.1 && now.canDodge && !careful) await press('dodge');
        if (chance() < 0.25 && !careful) {
          await jolt(1, 0.3);
          await run(500);
          await hand(HANDS.steady);
        }
        const then = await evaluate(watch);
        if (then.step !== 'pass' || then.paused) continue;
        const [, name, ml] = LOST.exec(then.lost);
        const plain = (words) => words.replace(/\s/g, '');
        handover = [name, names.find((other) => plain(other) === plain(then.next))];
        score[name] += Number(ml);
        cost += Number(ml);
        count.turns++;
        await touch(inGame('pad'), 1100);
        check((await p.step()) !== 'pass', 'holding the pad for 1.1 s did nothing');
      } else if (now.step === 'down') {
        await run(700);
        if (chance() < 0.2 && now.canDodge && !careful) await press('dodge');
        await hand(HANDS.table);
        await run(1300);
      } else if (now.step === 'after' && !ended) {
        ended = true;
        const [, name, ml] = LOST.exec(now.lost);
        score[name] += Number(ml);
        if (!cost && !Number(ml) && !brewing) dry.add(name);
        count.turns++;
        await hand(HANDS.steady);
      }
    }

    if ((await p.step()) !== 'menu') throw new Error(`stuck at ${await p.step()}`);
    // It prints by itself, or at once if somebody taps it.
    await run(chance() * 2000);
    if (chance() < 0.4) { await touch('.paper'); await run(500); } else await run(3200);
    (await p.faults()).forEach((fault) => faults.add(fault));
    const { at, list, bold, awards, result, who, game, nan } = await evaluate(readReceipt);
    check(at === 'done', `the receipt is still at ${at}`);
    check(list.length === names.length, `${list.length} rows for ${names.length} players`);
    check(list.every(([, ml], i) => !i || ml >= list[i - 1][1]), 'the list is out of order');
    check(list.at(-1)[1] > list.at(-2)[1], 'a tie got through');
    // Quick Round never shows what was lost in a pass, so only The Round adds up.
    if (!quick) for (const [name, ml] of list) check(score[name] === ml, `${name}: the list says ${ml}, the turns add up to ${score[name]}`);
    const loser = list.at(-1)[0];
    check(result === `${loser} makes the ${drink}.` && who === loser && bold.join() === loser, `the wrong ending: ${result} ${who}, ${bold}`);
    const wanted = drink === 'tea' ? ['Tea', 'Kettle duty', 'kettle'] : ['Coffee', 'Coffee duty', 'coffee maker'];
    check(game === `Mind the ${wanted[0]}. ${quick ? 'Quick Round' : `The Round, ${rounds} ${rounds === 1 ? 'turn' : 'turns'} each`}. ${wanted[1]}. Too young for the ${wanted[2]}? Nominate a grown-up.`, `the wrong words: ${game}`);
    check(/^“[KMT].+\.”$/.test(nan), `Nan said ${nan}`);

    // The awards, worked out from what was on the screen during the game.
    const steady = list.filter(([, ml]) => ml === list[0][1]).map(([name]) => name);
    const most = (all, ml) => all.reduce((best, one) => (ml(one) > (best ? ml(best) : 0) ? one : best), null);
    const biggest = most((await evaluate(() => window.slops)).filter(([name]) => names.includes(name)), ([, ml]) => ml);
    const worst = most(passes.filter((pass) => pass.names.every((name) => names.includes(name))), ({ ml }) => ml);
    const due = [];
    if (steady.length < 3) due.push(['steadiest', steady, null]);
    if (worst) due.push(['handover', worst.names, worst.ml]);
    if (biggest) due.push(['slop', [biggest[0]], biggest[1]]);
    if (dry.size && dry.size < names.length && (rounds > 1 || steady.length > 2)) due.push(['dry', list.map(([name]) => name).filter((name) => dry.has(name)), null]);
    const same = ([kind, names, ml], other) => kind === other?.[0] && names.join() === other[1].join() && (ml ?? other[2]) === other[2];
    const seen = quick ? awards.filter(([kind]) => ['steadiest', 'slop'].includes(kind)) : awards;
    const expected = quick ? due.filter(([kind]) => kind !== 'dry') : due.slice(0, 3);
    // Tea that goes over in a drop pops up on the screen, and is then given back.
    if (count.drops === dropsBefore) {
      check(seen.length === expected.length && seen.every((award, i) => same(award, expected[i])), `awards: ${JSON.stringify(seen)}, not ${JSON.stringify(expected)}`);
      for (const [kind] of awards) count[kind] = (count[kind] ?? 0) + 1;
    }

    // One tap plays the same again.
    if (chance() < 0.3) {
      await p.settled();
      const seen = await evaluate(() => document.querySelector('[data-is="again"]').getBoundingClientRect().bottom <= innerHeight);
      check(seen || reduce, '“Play again” is off the screen');
      if (!seen) await evaluate(() => scrollTo(0, 9999));
      await touch('[data-is="again"]');
      await run(100);
      const now = await evaluate(watch);
      check(now.step === 'pour', `“Play again” went to ${now.step}`);
      check(now.whose.startsWith(names[0]), `“Play again” started with ${now.whose}`);
      count.again++;
    }
  } catch (error) {
    faults.add(`stopped: ${error.message.split('\n')[0]}`);
  }
  p.errors.forEach((error) => faults.add(error));
  await p.close();
  if (faults.size) {
    console.log(`Game ${number}, ${quick ? 'Quick Round' : 'The Round'}, ${size} players, ${width}x${height}, ${drink}:`);
    for (const fault of [...faults].slice(0, 8)) console.log(`  ${fault}`);
  }
  return faults.size > 0;
}

const count = { games: 0, turns: 0, presses: 0, pauses: 0, gone: 0, closed: 0, drops: 0, tables: 0, brewOffs: 0, bars: 0, again: 0 };
let faulty = 0;
for (let number = first; number < first + many; number++) {
  if (await playOne(number, count)) faulty++;
  count.games++;
}
await stop();
console.log(`${faulty} with faults.`, Object.entries(count).map(([what, n]) => `${what} ${n}`).join(', '));
process.exit(faulty ? 1 : 0);
