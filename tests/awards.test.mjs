// The awards on the receipt: who gets them, and when nobody does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AWARDS, PENALTY, TIMES } from '../js/rules.js';
import { Game } from '../js/turns.js';
import { dice } from '../js/deal.js';
import { HOUSE_BLEND, QUICK } from '../js/dares.js';

const FRAME = 1 / 60;
const NAMES = ['Nan', 'Dan', 'Ellie', 'Mo', 'Priya', 'Dad', 'Jo', 'Zoë', 'Sam', 'Kit'];

// A game in the hands of a test. `lose` tips some out over the next few frames.
class Hand {
  constructor({ players = 4, mode = 'round', rounds = 1, seed = 3 } = {}) {
    this.lost = 0;
    this.game = new Game({
      mode, rounds, pack: mode === 'quick' ? QUICK : HOUSE_BLEND, chance: dice(seed),
      players: NAMES.slice(0, players).map((name) => ({ name, cup: 'mug' })),
      tell: (what) => { if (what === 'pour') this.lost = 0; },
    });
    this.game.begin();
  }

  wait(seconds, feel = {}) {
    for (let i = 0; i < Math.round(seconds / FRAME); i++) this.game.tick(FRAME, { lost: this.lost, level: true, ...feel });
  }

  lose(ml, seconds = 0.1) {
    const frames = Math.round(seconds / FRAME);
    for (let i = 0; i < frames; i++) { this.lost += ml / frames; this.wait(FRAME); }
  }

  until(...steps) {
    for (let i = 0; i < 9000 && !steps.includes(this.game.step); i++) {
      if (this.game.step === 'read') this.game.ready();
      else if (this.game.step === 'tie') this.game.brew();
      else this.wait(FRAME);
    }
    assert.ok(steps.includes(this.game.step), `at ${this.game.step}, not ${steps}`);
  }

  // One turn: what goes over in the dare, in one go for each number, and then in the pass.
  turn(dare = [], pass = 0) {
    this.until('dare');
    for (const ml of dare) { this.lose(ml); this.wait(1); }
    this.until('pass', 'down');
    if (pass) this.lose(pass);
    if (this.game.step === 'pass') this.game.take(this.lost);
    else { this.wait(FRAME, { down: true }); this.until('done', 'tie'); }
  }

  play(turns) {
    for (const [dare, pass] of turns) this.turn(dare, pass);
    assert.equal(this.game.step, 'done');
    return this.awards;
  }

  get awards() {
    return this.game.awards.map(({ kind, players, ml }) => [kind, players.map((p) => p.name).join(), ml]);
  }
}

test('the receipt in the plan: steadiest hands, the worst handover and the biggest slop', () => {
  const awards = new Hand().play([[[2], 2], [[17, 6], 9], [[3], 4], [[4], 0]]);
  assert.deepEqual(awards, [['steadiest', 'Nan', null], ['handover', 'Dan,Ellie', 9], ['slop', 'Dan', 17]]);
});

test('a slop is what goes over in one go', () => {
  const { slop: gap } = TIMES;
  for (const [pause, slops] of [[gap - 0.1, [9]], [gap + 0.1, [5, 4]]]) {
    const hand = new Hand({ players: 2 });
    hand.until('dare');
    hand.lose(5);
    hand.wait(pause);
    hand.lose(4);
    hand.until('pass');
    assert.equal(hand.game.turn.slop, Math.max(...slops), `after ${pause.toFixed(1)} s`);
  }
});

test('a slop that starts in the dare and ends in the pass is only partly the player’s own', () => {
  const hand = new Hand({ players: 2 });
  hand.until('dare');
  while (hand.game.left > 0.1) hand.wait(FRAME);
  hand.lose(20, 0.2);
  assert.equal(hand.game.step, 'pass');
  const { ml, slop } = hand.game.turn;
  assert.ok(slop > 0 && slop < 20);
  assert.equal(slop, ml);
  // The next one, in the pass, belongs to nobody.
  hand.lose(40);
  assert.equal(hand.game.turn.slop, slop);
});

test('the last player’s slops count until the cup is down', () => {
  const awards = new Hand({ players: 2 }).play([[[6], 0], [[1], 11]]);
  assert.deepEqual(awards.at(-1), ['slop', 'Dan', 11]);
});

test('a pause cuts a slop in two, because the tea was frozen', () => {
  const hand = new Hand({ players: 2 });
  hand.until('dare');
  hand.lose(5);
  hand.game.pause();
  hand.game.resume();
  hand.until('dare');
  hand.lose(4);
  assert.equal(hand.game.turn.slop, 5);
});

test('a record stands until it is beaten, not matched', () => {
  const awards = new Hand().play([[[8], 5], [[8], 5], [[2], 0], [[30, 7], 0]]);
  assert.deepEqual(awards, [['steadiest', 'Ellie', null], ['handover', 'Nan,Dan', 5], ['slop', 'Mo', 30]]);
  const [, , matched] = new Hand().play([[[8], 5], [[8], 5], [[2], 0], [[8, 7, 7], 0]]);
  assert.deepEqual(matched, ['slop', 'Nan', 8]);
});

test('two people may share steadiest hands, but not a crowd', () => {
  const share = (n) => new Hand({ players: 5 }).play([...Array(n).fill([[1], 0]), ...Array(4 - n).fill([[3], 0]), [[9], 0]])[0];
  assert.deepEqual(share(1), ['steadiest', 'Nan', null]);
  assert.deepEqual(share(2), ['steadiest', 'Nan,Dan', null]);
  assert.equal(AWARDS.shared, 2);
  assert.deepEqual(share(3), ['slop', 'Priya', 9]);
});

test('a dry round is a whole turn that cost nothing, from taking the cup to giving it away', () => {
  // In the first round only Ellie's costs nothing. Mo is spared the dare but not the pass.
  const first = [[[2], 0], [[1], 0], [[], 0], [[], 3]];
  const second = [[[4], 0], [[2], 0], [[5], 0], [[1], 0]];
  const third = [[[4], 0], [[2], 0], [[5], 0], [[19], 0]];
  const hand = new Hand({ rounds: 3 });
  const awards = hand.play([...first, ...second, ...third]);
  assert.deepEqual(hand.game.players.filter((p) => p.dry).map((p) => p.name), ['Ellie']);
  // Nobody drops the other three for it, because it comes last.
  assert.deepEqual(awards.map(([kind]) => kind), ['steadiest', 'handover', 'slop']);

  const noPass = new Hand({ rounds: 3 }).play([[[2], 0], [[1], 0], [[], 0], [[3], 0], ...second, ...third]);
  assert.deepEqual(noPass, [['steadiest', 'Dan', null], ['slop', 'Mo', 19], ['dry', 'Ellie', null]]);
});

test('a penalty spoils a dry round, and so does half of a spill from somebody else', () => {
  for (const spoil of [
    (hand) => { hand.until('read'); hand.game.skip(); },
    (hand) => { hand.until('dare'); hand.wait(FRAME, { table: true }); },
    (hand) => { hand.until('pass'); hand.game.dodge(); },
  ]) {
    const hand = new Hand({ players: 3, rounds: 3 });
    spoil(hand);
    hand.until('pass');
    hand.game.take(hand.lost);
    assert.ok([PENALTY.skip, PENALTY.table, PENALTY.dodge].includes(hand.game.players[0].total));
    assert.equal(hand.game.players[0].dry, false);
    hand.turn([], 1);
    hand.turn([], 0);
    assert.deepEqual(hand.game.players.map((p) => p.dry), [false, false, false]);
    hand.turn([], 0);
    assert.deepEqual(hand.game.players.map((p) => p.dry), [true, false, false]);
  }
});

test('a brew-off is not a round, so losing nothing in it is not a dry round', () => {
  const round = [[[5]], [[5]], [[2]]];
  const awards = new Hand({ players: 3, rounds: 3 }).play([...round, ...round, ...round, [[]], [[4]]]);
  assert.deepEqual(awards, [['steadiest', 'Ellie', null], ['slop', 'Nan', 5]]);
});

test('in a game of one round, a dry round is not said twice, and an award for everybody is no award', () => {
  // Two at nothing are the steadiest hands already.
  assert.deepEqual(new Hand().play([[[], 0], [[], 0], [[2], 0], [[9], 0]]),
    [['steadiest', 'Nan,Dan', null], ['slop', 'Mo', 9]]);
  // Three are a crowd for that one, so this says it instead.
  assert.deepEqual(new Hand().play([[[], 0], [[], 0], [[], 0], [[9], 0]]),
    [['slop', 'Mo', 9], ['dry', 'Nan,Dan,Ellie', null]]);
  // Nobody loses a drop, and one of them slips in the brew-off.
  assert.deepEqual(new Hand().play([...Array(4).fill([[], 0]), [[], 0], [[4], 0], [[], 0], [[], 0]]), [['slop', 'Dan', 4]]);
});

test('nothing is given for nothing', () => {
  const hand = new Hand({ players: 2 });
  hand.until('read');
  hand.game.skip();
  hand.until('pass');
  hand.game.take(0);
  hand.turn();
  assert.deepEqual(hand.awards, [['steadiest', 'Dan', null]]);
});

test('hundreds of random games agree with a second count', () => {
  let full = 0;
  const seen = new Set();
  for (let seed = 1; seed <= 400; seed++) {
    const luck = dice(seed * 77);
    const pick = (n) => Math.floor(luck() * n);
    const players = 2 + pick(9);
    const quick = luck() < 0.4;
    const hand = new Hand({ players, mode: quick ? 'quick' : 'round', rounds: [1, 3, 5][pick(3)], seed });
    const { game } = hand;
    const who = game.players;
    const cost = new Map();  // what each player's turn has cost so far
    const pay = (player, ml) => cost.set(player, (cost.get(player) ?? 0) + ml);
    const [slops, passes, dry] = [[], [], new Set()];
    while (game.step !== 'done') {
      const { player, round } = game;
      hand.until('dare');
      let biggest = 0;
      for (let i = pick(3); i > 0; i--) { const ml = pick(12); hand.lose(ml); biggest = Math.max(biggest, ml); hand.wait(0.6); }
      hand.until('pass', 'down');
      const spilt = pick(2) * pick(9);
      if (game.step === 'pass') {
        const { next } = game;
        const dare = Math.round(hand.lost);
        if (luck() < 0.1) { game.dodge(); pay(player, PENALTY.dodge); }
        hand.lose(spilt);
        game.take(hand.lost);
        pay(player, dare + Math.ceil(spilt / 2));
        if (spilt) passes.push([spilt, player, next]);
        if (biggest) slops.push([biggest, player]);
        if (round && !cost.get(player)) dry.add(player);
        cost.set(player, 0);
        pay(next, Math.ceil(spilt / 2));
      } else {
        hand.wait(1);
        hand.lose(spilt);
        hand.wait(FRAME, { down: true });
        if (Math.max(biggest, spilt)) slops.push([Math.max(biggest, spilt), player]);
        if (round && !cost.get(player) && !Math.round(hand.lost)) dry.add(player);
        cost.clear();
        hand.until('done', 'tie');
        if (game.step === 'tie') game.brew();
      }
    }
    const lowest = Math.min(...who.map((p) => p.total));
    const steady = who.filter((p) => p.total === lowest);
    const top = (list) => list.filter(([ml]) => ml === Math.max(...list.map(([m]) => m)))[0];
    const names = (list) => list.map((p) => p.name).sort().join();
    const wanted = [];
    if (steady.length < 3) wanted.push(['steadiest', names(steady), null]);
    if (passes.length) wanted.push(['handover', names(top(passes).slice(1)), top(passes)[0]]);
    if (slops.length) wanted.push(['slop', names([top(slops)[1]]), top(slops)[0]]);
    if (dry.size && dry.size < players && (game.rounds > 1 || steady.length > 2)) wanted.push(['dry', names([...dry]), null]);
    const got = game.awards.map((a) => [a.kind, names(a.players), a.ml]);
    assert.deepEqual(got, wanted.slice(0, 3), `game ${seed}`);
    if (wanted.length > 3) full++;
    got.forEach(([kind]) => seen.add(kind));
  }
  assert.equal(seen.size, 4, 'every award was given in one game or another');
  assert.ok(full > 20, `${full} games had more awards than fit`);
});

test('the line at the foot of the receipt comes from the same dice as the dares', () => {
  const luck = (seed) => { const hand = new Hand({ players: 2, seed }); hand.play([[[2], 0], [[5], 0]]); return hand.game.luck; };
  assert.equal(luck(9), luck(9));
  const lines = new Set(Array.from({ length: 40 }, (_, seed) => Math.floor(luck(seed) * 3)));
  assert.deepEqual([...lines].sort(), [0, 1, 2]);
});
