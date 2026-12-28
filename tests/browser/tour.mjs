// Goes to every screen there is, the same way each time, and calls `look` at each
// one with its name.
//
//   round   the menus, and one round with three long names
//   quick   Quick Round with ten players, a drop and a brew-off
//   four    three rounds with four players, as in most games
//   ten     the same with ten long names, which are the hardest to fit

import { inGame, HANDS } from './phone.mjs';

const THREE = [{ name: 'Two Sugars', cup: 'china' }, { name: 'Dad', cup: 'mug' }, { name: 'Bartholomew', cup: 'beaker' }];
const TEN = ['Bartholomew Jo', 'Bartholomew Jo', 'WWWWWWWWWWWWWW', 'Jo', 'Christopher', 'Nan & Grandad', 'Élodie Müller', 'Two Sugars', 'Dad', 'iiiiiiiiiiiiii']
  .map((name, i) => ({ name, cup: ['beaker', 'mug', 'china'][i % 3] }));

const FOUR = [{ name: 'Nan', cup: 'china' }, { name: 'Dan', cup: 'mug' }, { name: 'Ellie', cup: 'beaker' }, { name: 'Mo', cup: 'mug' }];

export const TOURS = ['round', 'quick', 'four', 'ten'];
export const lineUp = (mode) => ({
  round: { players: THREE, rounds: 1 },
  quick: { players: TEN, rounds: 3, played: true },
  four: { players: FOUR, rounds: 3, played: true },
  ten: { players: TEN, rounds: 3, played: true },
}[mode]);

export async function tour(p, mode, look) {
  const { evaluate, run, hand, touch, until } = p;
  const jolt = async (x, y, ms) => { await hand(HANDS.jolt, [x, y, ms / 1000]); await run(ms + 60); };
  const open = async (selector) => { await touch(selector); await run(100); };

  const menus = async () => {
    await look('home');
    // What it says if the phone was told not to share movement.
    await evaluate(() => {
      window.ask = DeviceMotionEvent.requestPermission;
      DeviceMotionEvent.requestPermission = async () => 'denied';
    });
    await open('[data-go="tune"]');
    await look('refused');
    await open('#note button');
    await evaluate(() => { DeviceMotionEvent.requestPermission = window.ask; });

    await open('[data-go="tune"]');
    await run(3000);
    await look('tune');
    // Copying by hand, for a browser that will not do it.
    await evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('no'); }; });
    await open('#tune [data-is="copy"]');
    await look('tune-copy');
    await evaluate(() => {
      document.querySelector('#tune [data-is="by-hand"]').hidden = true;
      document.querySelector('#tune .scroll').scrollTo(0, 9999);
    });
    await run(2000);
    await look('tune-end');
    await open('#tune [data-go="home"]');
  };

  const round = async () => {
    for (let turn = 0; turn < 3; turn++) {
      await until('read');
      await run(150);
      await look('read');
      if (turn === 1) {
        await open(inGame('pause'));
        await look('paused');
        await open(inGame('change'));
        await look('change');
        await open(inGame('carryon'));
      }
      await hand(() => ({ pull: [0.16, -0.1, -1] }));
      await touch(inGame('ready'), 700);
      await run(400);
      if (turn === 0) await look('level');
      await hand(HANDS.steady);
      await until('count');
      await run(200);
      if (turn === 0) await look('count');
      await until('dare');
      await run(1000);
      if (turn === 0) { await jolt(0.4, 0.24, 300); await look('dare'); }
      if (turn === 1) {
        await jolt(0.4, -0.2, 260);
        await hand(HANDS.table);
        await run(2000);
        await look('no-tables');
      }
      if (turn === 2) { await jolt(-0.3, 0.44, 300); await look('dare'); }
      await hand(HANDS.steady);
      if (turn < 2) {
        await until('pass');
        await run(700);
        await look('pass');
        // The first pass spills some more, to be shared out on the next screen.
        if (turn === 0) { await jolt(0.55, 0.4, 400); await hand(HANDS.steady); }
        await touch(inGame('pad'), 1100);
      }
    }
  };

  const quick = async () => {
    for (let turn = 0; turn < 10; turn++) {
      await until('dare');
      await run(500);
      if (turn < 2) await look('dare');
      if (turn === 2) {
        await hand(HANDS.falling);
        await run(300);
        await look('dropped');
        await hand(HANDS.steady);
        await run(900);
        await open(inGame('carryon'));
      }
      if (turn < 9) {
        await until('pass');
        await run(300);
        if (turn < 2) await look('pass');
        await touch(inGame('pad'), 1100);
      }
    }
  };

  // One turn with nothing to look at, losing a little or a lot on the way.
  const turn = async (size) => {
    await until('read');
    await touch(inGame('ready'), 700);
    await until('dare');
    if (size) { await jolt(size, size / 2, 300); await hand(HANDS.steady); }
    const ends = await evaluate(() => performance.now()) + 20000;
    while (!['pass', 'down'].includes(await p.step()) && await evaluate(() => performance.now()) < ends) await run(200);
  };

  const long = async () => {
    const { length } = lineUp(mode).players;
    for (let n = 0; n < length; n++) {
      await turn([0.1, 0.5, 0, 0.32][n % 4]);
      await touch(inGame('pad'), 1100);
    }
    await until('between');
    await look('bars');
    await open(inGame('moveon'));
    if (mode === 'ten') {
      // The first two go home, one of them with the cup.
      await until('read');
      await open(inGame('pause'));
      await open(inGame('change'));
      await look('change');
      for (const gone of [1, 2]) await touch(`${inGame('staying')} li:nth-child(${gone}) label`);
      await look('gone');
      await open(inGame('carryon'));
      await look('hand');
      return;
    }
    // The page closes, and somebody opens it again.
    await until('read');
    await p.reopen();
    await hand(HANDS.steady);
    await look('unfinished');
    await open('[data-is="unfinished"]');
    await look('read');
    for (let n = 0; n < length; n++) { await turn([0, 0.4, 0.3, 0.2][n]); await touch(inGame('pad'), 1100); }
    await until('between');
    await look('bars');
    for (let n = 0; n < length - 1; n++) { await turn([0.2, 0.45, 0, 0.3][n]); await touch(inGame('pad'), 1100); }
    await turn(0.25);
  };

  const ending = async () => {
    await until('down');
    await run(500);
    await look('down');
    await run(9000);
    await look('still-not-down');
    await hand(HANDS.table);
    await until('after');
    await run(200);
    await look('after');
    await hand(HANDS.steady);
  };

  if (mode === 'round') await menus();
  await open(`[data-mode="${mode === 'quick' ? 'quick' : 'round'}"]`);
  await look('who');
  await hand(HANDS.steady);
  await touch('[data-is="pour"]');
  await run(700);
  await look('pour');
  await { round, quick, four: long, ten: long }[mode]();
  if (mode === 'ten') return;
  await ending();
  if (mode === 'quick') {
    await until('tie');
    await run(100);
    await look('tie');
    await open(inGame('brew'));
    await until('dare');
    await jolt(0.4, 0.2, 300);
    await hand(HANDS.steady);
    for (let turn = 0; turn < 9; turn++) {
      await until('pass');
      await touch(inGame('pad'), 1100);
    }
    await until('down');
    await hand(HANDS.table);
  }
  await until('menu', 90000);
  await run(1500);
  await look('printing');
  await run(2500);
  await look('receipt');
}
