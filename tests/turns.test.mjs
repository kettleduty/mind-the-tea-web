// Whole games, played by the tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PENALTY, TIMES } from '../js/rules.js';
import { Game } from '../js/turns.js';
import { Dealer, dice, levelsFor } from '../js/deal.js';
import { HOUSE_BLEND, QUICK, wording } from '../js/dares.js';
import { CUPS, whole } from '../js/slosh.js';

const names = ['Milk', 'Two Sugars', 'Biscuit', 'Teaspoon', 'Saucer', 'Kettle', 'Cosy', 'Crumpet', 'Scone', 'Crumbs'];
const group = (n) => names.slice(0, n).map((name, i) => ({ name, cup: CUPS[i % 3] }));

const make = (options) => {
  const log = [];
  const { seed = 5, mode = 'round' } = options;
  const game = new Game({
    pack: mode === 'quick' ? QUICK : HOUSE_BLEND,
    chance: dice(seed),
    tell: (what, detail) => log.push([what, detail]),
    players: group(4),
    ...options,
    mode,
  });
  game.begin();
  return { game, log };
};

// Plays to the end. `spill(turn)` says how much goes over in the dare and in the
// pass; `act(game)` may press buttons at any time.
const play = (game, { spill = () => [0, 0], act = () => {}, limit = 200000 } = {}) => {
  const dt = 1 / 60;
  let turns = 0;
  let lost = 0;
  let plan = null;
  let turn = null;
  const waits = { held: 0 };
  for (let i = 0; i < limit && game.step !== 'done'; i++) {
    if (game.turn !== turn) {
      turn = game.turn;
      plan = spill(turns, game);
      turns += 1;
      lost = 0;
    }
    act(game, turns);
    if (game.step === 'dare' && game.left < 2) lost = plan[0];
    if (['pass', 'down'].includes(game.step)) lost = plan[0] + plan[1];
    if (game.step === 'read') game.ready();
    if (game.step === 'tie') game.brew();
    if (game.step === 'pass') {
      waits.held += dt;
      if (waits.held > 1) { waits.held = 0; game.take(lost); }
    }
    game.tick(dt, { lost, level: true, down: game.step === 'down' && game.time > 1 });
  }
  assert.equal(game.step, 'done', 'the game should finish');
  return turns;
};

// Moves on to a step, with a level cup and nothing lost.
const until = (game, step, feel = {}) => {
  for (let i = 0; i < 6000 && game.step !== step; i++) {
    if (game.step === 'read') game.ready();
    else game.tick(1 / 60, { level: true, ...feel });
  }
  assert.equal(game.step, step);
};

test('every size of group finishes every kind of game, and the sums add up', () => {
  for (const mode of ['quick', 'round']) {
    for (let n = 2; n <= 10; n++) {
      for (const rounds of [1, 3, 5]) {
        const { game } = make({ mode, players: group(n), rounds, seed: n * 10 + rounds });
        const random = dice(n + rounds * 100);
        let expected = 0;
        const turns = play(game, {
          spill: (t, g) => {
            const plan = [Math.floor(random() * 30), Math.floor(random() * 12)];
            expected += plan[0] + (g.isLast ? plan[1] : 2 * Math.ceil(plan[1] / 2));
            return plan;
          },
        });
        const wanted = n * (mode === 'quick' ? 1 : rounds);
        assert.ok(turns >= wanted, `${turns} turns for ${n} players, ${rounds} rounds`);
        if (!game.brewOff) assert.equal(turns, wanted);
        assert.equal(game.players.reduce((sum, p) => sum + p.total, 0), expected);
        const totals = game.standings.map((p) => p.total);
        assert.deepEqual(totals, [...totals].sort((a, b) => a - b));
        assert.equal(game.loser, game.standings.at(-1));
        assert.ok(totals.at(-1) > totals.at(-2), 'only one person makes the tea');
      }
    }
  }
});

test('one turn goes through every step in order', () => {
  const { game, log } = make({ players: group(2), rounds: 1 });
  play(game, { spill: (t) => [t === 0 ? 8 : 3, t === 0 ? 4 : 0] });
  const steps = log.filter(([what]) => what === 'step').map(([, step]) => step);
  assert.deepEqual(steps, ['pour', 'read', 'level', 'count', 'dare', 'pass',
    'pour', 'read', 'level', 'count', 'dare', 'down', 'after', 'done']);
  assert.deepEqual(log.filter(([what]) => what === 'count').map(([, n]) => n), [3, 2, 1, 3, 2, 1]);
  assert.equal(game.players[0].total, 8 + 2);
  assert.equal(game.players[1].total, 3 + 2);
  assert.equal(game.loser.name, 'Milk');
});

test('the bars come up before each new round, once the pass has been settled', () => {
  const seen = [];
  const { game, log } = make({ players: group(3), rounds: 3 });
  play(game, {
    spill: (t) => [t + 1, 4],
    act: (g) => {
      if (g.step === 'between' && seen.at(-1)?.[0] !== g.round) {
        seen.push([g.round, g.player.name, g.live, g.standings.map((p) => p.total)]);
      }
    },
  });
  // The dares cost 1, 2 and 3, then 4, 5 and 6. Everybody takes the cup and gives it
  // away once a round, and pays 2 each time. The last pass of the round counts already.
  assert.deepEqual(seen, [
    [2, 'Milk', false, [1 + 4, 2 + 4, 3 + 4]],
    [3, 'Milk', false, [5 + 4 + 4, 6 + 5 + 4, 7 + 6 + 4]],
  ]);
  const steps = log.filter(([what]) => what === 'step').map(([, step]) => step);
  assert.equal(steps.filter((step) => step === 'between').length, 2);
  steps.forEach((step, i) => {
    if (step === 'between') assert.deepEqual([steps[i - 1], steps[i + 1]], ['pass', 'pour']);
  });
});

test('the bars move on after four seconds or at a tap, and wait while the game is on hold', () => {
  const bars = () => {
    const { game } = make({ players: group(2), rounds: 3 });
    until(game, 'pass');
    game.take(0);
    until(game, 'pass');
    game.take(3);
    assert.equal(game.step, 'between');
    return game;
  };
  const waiting = bars();
  for (let i = 0; i < 60 * TIMES.between - 1; i++) waiting.tick(1 / 60, { lost: 50 });
  assert.equal(waiting.step, 'between');
  for (let i = 0; i < 2; i++) waiting.tick(1 / 60);
  assert.equal(waiting.step, 'pour');
  assert.deepEqual(waiting.players.map((p) => p.total), [2, 2]);

  const tapped = bars();
  tapped.moveOn();
  assert.equal(tapped.step, 'pour');
  tapped.moveOn();
  assert.equal(tapped.step, 'pour');

  const paused = bars();
  paused.pause();
  paused.moveOn();
  for (let i = 0; i < 600; i++) paused.tick(1 / 60);
  assert.equal(paused.step, 'between');
  paused.resume();
  assert.equal(paused.step, 'between');
  paused.moveOn();
  assert.equal(paused.step, 'pour');
});

test('there are no bars in Quick Round, in a game of one round, or in a brew-off', () => {
  for (const options of [{ mode: 'quick' }, { rounds: 1 }]) {
    const { game, log } = make({ players: group(3), ...options });
    play(game, { spill: (t) => [t < 4 ? 0 : t, 0] });
    assert.equal(game.brewOff, true);
    assert.ok(!log.some(([what, step]) => what === 'step' && step === 'between'));
  }
});

test('Quick Round has no Ready and no 3, 2, 1, and each dare lasts five seconds', () => {
  const { game, log } = make({ mode: 'quick', players: group(3) });
  play(game, { spill: (t) => [t * 2, 0] });
  const steps = log.filter(([what]) => what === 'step').map(([, step]) => step);
  assert.deepEqual(steps, ['pour', 'dare', 'pass', 'pour', 'dare', 'pass', 'pour', 'dare', 'down', 'after', 'done']);
  assert.ok(QUICK.every((d) => d.seconds === undefined));
  assert.equal(TIMES.quickDare, 5);
});

test('Quick Round for five people takes about a minute', () => {
  const { game } = make({ mode: 'quick', players: group(5) });
  let seconds = 0;
  play(game, { spill: (t) => [t, 0], act: () => { seconds += 1 / 60; } });
  assert.ok(seconds > 30 && seconds < 75, `${seconds} seconds`);
});

test('Quick Round waits for a level cup, however long that takes', () => {
  const { game } = make({ mode: 'quick' });
  for (let i = 0; i < 600; i++) game.tick(1 / 60, { level: false });
  assert.equal(game.step, 'pour');
  game.tick(1 / 60, { level: true });
  assert.equal(game.step, 'dare');
});

test('tea lost in the pass is shared equally, in whole millilitres', () => {
  for (const [lost, each] of [[0, 0], [0.02, 0], [0.4, 1], [1, 1], [5, 3], [6, 3], [7.4, 4]]) {
    const { game } = make({ players: group(2) });
    until(game, 'pass');
    game.take(lost);
    assert.deepEqual(game.players.map((p) => p.total), [each, each], `${lost} ml`);
  }
});

test('a different dare is free, once a turn', () => {
  const { game, log } = make({});
  until(game, 'read');
  const first = game.dare;
  game.swap();
  const second = game.dare;
  assert.notEqual(first.id, second.id);
  game.swap();
  assert.equal(game.dare, second);
  assert.equal(game.player.total, 0);
  assert.equal(log.filter(([what]) => what === 'dare').length, 2);
});

test('skipping in The Round costs 10 ml and goes to the pass by way of the level check', () => {
  const { game, log } = make({});
  until(game, 'read');
  const { player } = game;
  game.skip();
  game.skip();
  assert.equal(player.total, PENALTY.skip);
  assert.equal(game.step, 'level');
  until(game, 'pass');
  assert.ok(!log.some(([what, step]) => what === 'step' && step === 'dare'));
  assert.equal(game.turnTotal, 10);
  assert.equal(game.canDodge, false);
});

test('in Quick Round a swap restarts the five seconds, and a skip does not', () => {
  const { game } = make({ mode: 'quick' });
  until(game, 'dare');
  for (let i = 0; i < 120; i++) game.tick(1 / 60, { level: true });
  assert.ok(game.left < 3.1);
  game.swap();
  assert.equal(game.left, 5);
  for (let i = 0; i < 60; i++) game.tick(1 / 60, { level: true });
  const before = game.left;
  game.skip();
  assert.equal(game.left, before);
  assert.equal(game.player.total, 10);
  assert.equal(game.step, 'dare');
});

test('"Didn’t do it" adds 20 ml to the player who dodged, once, even at the very end', () => {
  const { game } = make({ players: group(2), rounds: 1 });
  until(game, 'pass');
  game.dodge();
  game.dodge();
  assert.equal(game.players[0].total, 20);
  game.take(0);
  until(game, 'down');
  game.tick(1 / 60, { down: true });
  assert.equal(game.step, 'after');
  game.dodge();
  assert.equal(game.players[1].total, 20);
});

test('leaving the cup on a table costs 10 ml, once a turn', () => {
  const { game, log } = make({});
  until(game, 'dare');
  for (let i = 0; i < 30; i++) game.tick(1 / 60, { table: true });
  assert.equal(game.player.total, 10);
  assert.equal(log.filter(([what]) => what === 'table').length, 1);
});

test('tea lost after the last dare belongs to the last player', () => {
  const { game } = make({ players: group(2), rounds: 1 });
  until(game, 'pass');
  game.take(0);
  until(game, 'down');
  game.tick(1 / 60, { lost: 9, down: true });
  assert.deepEqual(game.players.map((p) => p.total), [0, 9]);
  for (let i = 0; i < 60 * TIMES.after - 5; i++) game.tick(1 / 60);
  assert.equal(game.step, 'after');
  for (let i = 0; i < 10; i++) game.tick(1 / 60);
  assert.equal(game.step, 'done');
});

test('a tie is settled by a brew-off between the players who tied, with hard dares', () => {
  const { game, log } = make({ players: group(4), rounds: 1 });
  // Players 2 and 4 tie on 12. In the first brew-off they tie again.
  const spills = [3, 12, 0, 12, 5, 5, 2, 9];
  play(game, { spill: (t) => [spills[t], 0] });
  assert.equal(game.brewOff, true);
  assert.equal(game.loser.name, 'Teaspoon');
  assert.deepEqual(game.players.map((p) => p.total), [3, 19, 0, 26]);
  const dealt = log.filter(([what]) => what === 'dare').map(([, d]) => d.level);
  assert.deepEqual(dealt.slice(4), ['hard', 'hard', 'hard', 'hard']);
});

test('if nobody loses a drop, everybody plays the brew-off', () => {
  const { game } = make({ players: group(3), rounds: 1 });
  play(game, { spill: (t) => [t === 4 ? 1 : 0, 0] });
  assert.equal(game.loser.name, 'Two Sugars');
});

test('a pause at any step loses nothing, and live tea comes back through the level check', () => {
  for (const mode of ['round', 'quick']) {
    for (const step of ['pour', 'read', 'level', 'count', 'dare', 'pass', 'down', 'after']) {
      if (mode === 'quick' && ['read', 'level', 'count'].includes(step)) continue;
      const { game } = make({ mode, players: group(2), rounds: 1 });
      if (['down', 'after'].includes(step)) { until(game, 'pass'); game.take(0); }
      if (step === 'after') { until(game, 'down'); game.tick(1 / 60, { down: true }); } else until(game, step);
      const { left } = game;
      const totals = game.players.map((p) => p.total);
      game.pause();
      assert.equal(game.live, false);
      for (let i = 0; i < 600; i++) {
        game.tick(1 / 60, { lost: 50, level: true, table: true, down: true });
        game.ready(); game.swap(); game.skip(); game.take(50); game.dodge();
      }
      assert.deepEqual(game.players.map((p) => p.total), totals, `${mode} ${step}`);
      assert.equal(game.left, left);
      game.resume();
      if (['dare', 'pass', 'down'].includes(step)) {
        assert.equal(game.step, 'level');
        until(game, step);
        assert.ok(Math.abs(game.left - left) < 0.05, 'the ring carries on where it was');
      }
    }
  }
});

test('tipping the phone during 3, 2, 1 starts the level check again', () => {
  const { game } = make({});
  until(game, 'count');
  game.tick(1 / 60, { tipped: true });
  assert.equal(game.step, 'level');
});

test('the dares: no repeats until the pack runs out, right levels, never two hard running', () => {
  let bent = 0;
  let dealtInAll = 0;
  for (let seed = 1; seed <= 60; seed++) {
    for (const [n, rounds] of [[2, 1], [4, 3], [6, 3], [8, 3], [4, 5], [10, 5]]) {
      const random = dice(seed);
      let used = new Set();
      let last = null;
      const did = [];
      const { game } = make({
        players: group(n),
        rounds,
        seed,
        tell: (what, detail) => {
          if (what === 'step' && detail === 'dare') did.push(last);
          if (what !== 'dare') return;
          dealtInAll += 1;
          const turn = did.length;
          const noHard = turn >= n && did[turn - n].level === 'hard';
          const allowed = (d) => !(noHard && d.level === 'hard');
          const levels = levelsFor(Math.floor(turn / n) + 1, rounds);
          const unused = HOUSE_BLEND.filter((d) => !used.has(d.id) && allowed(d));
          if (used.has(detail.id)) {
            assert.equal(unused.length, 0, 'a dare came back while the pack still had others');
            assert.notEqual(detail, last, 'the same dare twice running');
            used = new Set([last.id]);
          } else if (!levels.includes(detail.level)) {
            assert.ok(!unused.some((d) => levels.includes(d.level)), 'wrong level for the round');
            bent += 1;
          }
          used.add(detail.id);
          last = detail;
        },
      });
      play(game, {
        // One clear loser, so that no brew-off muddies the count.
        spill: (t) => [t % n === 0 ? 40 : Math.floor(random() * 9), 0],
        act: (g) => { if (g.step === 'read' && random() < 0.3) g.swap(); },
      });
      assert.equal(game.brewOff, false);
      assert.equal(did.length, n * rounds);
      for (let i = n; i < did.length; i++) {
        assert.ok(!(did[i].level === 'hard' && did[i - n].level === 'hard'), 'two hard dares running');
      }
    }
  }
  assert.ok(bent < dealtInAll / 10, `${bent} of ${dealtInAll} dares were the wrong level for the round`);
});

test('the same seed plays the same game', () => {
  const run = () => {
    const { game, log } = make({ seed: 77 });
    play(game, { spill: (t) => [t, 1] });
    return log.filter(([what]) => what === 'dare').map(([, d]) => d.id).join();
  };
  assert.equal(run(), run());
});

test('the dealer still copes when only hard dares are left and none is allowed', () => {
  const dealer = new Dealer(HOUSE_BLEND, dice(1));
  HOUSE_BLEND.forEach((d) => { if (d.level !== 'hard') dealer.used.add(d.id); });
  assert.notEqual(dealer.deal({ noHard: true, levels: ['medium', 'hard'] }).level, 'hard');
});

test('every dare is complete, short enough, different, and never names the drink', () => {
  const ids = new Set();
  const seen = new Set();
  // Words the safety rules forbid. "Phone" and "ferry" are only pretend.
  const banned = /\b(run|jump|hop|kneel|climb|stairs|lie down|eyes shut|close your eyes|throw|balance|behind your back|over your head|drink up|beer|wine|kiss|undress|money|photo|knife|hot)\b/i;
  for (const dare of [...HOUSE_BLEND, ...QUICK]) {
    assert.ok(!ids.has(dare.id));
    ids.add(dare.id);
    for (const text of [dare.text, dare.seated].filter(Boolean)) {
      assert.ok(text.length <= 90, text);
      assert.ok(!seen.has(text.toLowerCase()), `repeated: ${text}`);
      seen.add(text.toLowerCase());
      assert.doesNotMatch(text, /\b(tea|coffee)\b/i);
      assert.doesNotMatch(text, banned);
    }
  }
  assert.ok(HOUSE_BLEND.every((d) => d.seconds >= 10 && d.seconds <= 20));
  assert.equal(HOUSE_BLEND.length, 24);
  assert.equal(QUICK.length, 24);
  assert.ok(HOUSE_BLEND.every((d) => ['easy', 'medium', 'hard'].includes(d.level)));
});

test('the words follow the drink and the chair', () => {
  const blow = QUICK.find((d) => d.text.includes('{drink}'));
  assert.equal(wording(blow, { drink: 'coffee' }), 'Blow on your coffee');
  const stand = QUICK.find((d) => d.text.startsWith('Stand'));
  assert.equal(wording(stand, { seated: true }), 'Lean in, lean out');
  assert.equal(wording(QUICK[0], { seated: true }), 'Swap hands');
});

test('what people see: a drop that shows counts as one', () => {
  assert.deepEqual([0, 0.05, 0.06, 0.4, 1.4, 1.5, 7.6].map(whole), [0, 0, 1, 1, 1, 2, 8]);
});
