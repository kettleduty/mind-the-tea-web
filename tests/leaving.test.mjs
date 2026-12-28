// Somebody going home in the middle of a game, and a game that is put away and picked
// up again because the page was closed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PENALTY, TIMES } from '../js/rules.js';
import { Game } from '../js/turns.js';
import { dice } from '../js/deal.js';
import { HOUSE_BLEND, QUICK } from '../js/dares.js';

const names = ['Nan', 'Dad', 'Mo', 'Ellie', 'Priya', 'Jo'];
const make = ({ mode = 'round', players = 4, rounds = 3, seed = 5, pack = mode === 'quick' ? QUICK : HOUSE_BLEND } = {}) => {
  const log = [];
  const game = new Game({
    mode, rounds, pack,
    players: names.slice(0, players).map((name) => ({ name, cup: 'mug' })),
    chance: dice(seed),
    tell: (what, detail) => log.push([what, detail]),
  });
  game.begin();
  return { game, log };
};

// Moves on until `there`, losing `spill` in each dare and nothing in the passes. To get
// to the end, everybody needs a spill of their own, or they would tie for ever.
const own = (game) => 3 + names.indexOf(game.player.name);
const play = (game, there, lose = 0) => {
  for (let i = 0; i < 60000; i++) {
    if (there(game) || game.step === 'done') return game;
    const spill = typeof lose === 'function' ? lose(game) : lose;
    if (game.step === 'read') game.ready();
    else if (game.step === 'tie') game.brew();
    else if (['pass', 'hand'].includes(game.step)) game.take(spill);
    else game.tick(1 / 60, { lost: ['dare', 'down'].includes(game.step) ? spill : 0, level: true, down: true });
  }
  throw new Error(`stuck at ${game.step}`);
};
const at = (step, name, round) => (game) => game.step === step && game.player.name === name && (!round || game.round === round);
const who = (list) => list.map(({ name }) => name).join();
const totals = (game) => Object.fromEntries(game.players.map(({ name, total }) => [name, total]));
const leaves = (game, ...leaving) => {
  game.pause();
  game.resume(game.players.filter(({ name }) => leaving.includes(name)));
};

test('somebody who leaves takes their score with them, and everybody else keeps theirs', () => {
  for (const mode of ['round', 'quick']) {
    const { game } = make({ mode, players: 4, rounds: 3 });
    play(game, at('dare', 'Dad'), 6);
    game.players.forEach((player, i) => { player.total = 10 * (i + 1); });
    leaves(game, 'Mo');
    assert.equal(who(game.players), 'Nan,Dad,Ellie');
    assert.deepEqual(totals(game), { Nan: 10, Dad: 20, Ellie: 40 });
    assert.equal(game.step, 'level', 'live tea comes back through the level check');
    play(game, at('dare', 'Dad'));
    assert.equal(game.next.name, 'Ellie');
    const seen = new Set();
    play(game, () => { seen.add(game.player.name); return false; }, own);
    assert.equal(game.step, 'done');
    assert.ok(!seen.has('Mo'));
    assert.equal(who(game.standings).includes('Mo'), false);
  }
});

// None of the dares on this page needs three people, so here are some that do.
test('whoever takes over from a player who left has a turn of their own, whatever that player was doing', () => {
  for (const mode of ['round', 'quick']) {
    const pack = (mode === 'quick' ? QUICK : HOUSE_BLEND).map((dare) => ({ ...dare, minPlayers: 3 }));
    const { game } = make({ mode, players: 4, rounds: 1, pack: [...pack, { ...HOUSE_BLEND[0], id: 'for-two' }] });
    play(game, at(mode === 'quick' ? 'dare' : 'level', 'Nan'));
    leaves(game);
    assert.equal(game.after, 'dare');
    leaves(game, 'Nan');
    assert.equal(game.step, 'hand');
    leaves(game, 'Ellie');
    assert.equal(game.step, 'hand', 'Dad has not taken hold of it yet');
    play(game, at('dare', 'Dad'));
    assert.equal(game.left, game.whole);
  }
});

test('if whoever has the cup leaves, their turn counts for nothing and the next player takes hold of it', () => {
  for (const mode of ['round', 'quick']) {
    for (const step of ['pour', 'read', 'level', 'count', 'dare', 'pass']) {
      if (mode === 'quick' && ['read', 'level', 'count'].includes(step)) continue;
      const { game, log } = make({ mode, players: 4, rounds: 1 });
      play(game, at('dare', 'Nan'), 7);
      play(game, at(step, 'Dad'), 7);
      if (step === 'dare') game.tick(1 / 60, { lost: 30 });
      leaves(game, 'Dad');
      assert.equal(game.step, 'hand', `${mode} ${step}`);
      assert.equal(game.live, false);
      assert.equal(who([game.player, game.taker]), 'Mo,Mo');
      assert.deepEqual(totals(game), { Nan: 7, Mo: 0, Ellie: 0 });
      // Nothing is at stake until they have it, however long that takes.
      for (let i = 0; i < 600; i++) game.tick(1 / 60, { lost: 80, table: true, level: true, down: true });
      game.dodge();
      game.skip();
      assert.equal(game.step, 'hand');
      game.take(80);
      assert.equal(game.step, 'pour');
      assert.deepEqual(totals(game), { Nan: 7, Mo: 0, Ellie: 0 });
      assert.deepEqual(log.filter(([what]) => what === 'pour').map(([, { cup }]) => cup).length, 3);
      assert.equal(who(game.slops.map(({ player }) => player)), 'Nan');
      play(game, () => false, own);
      assert.equal(game.step, 'done');
    }
  }
});

test('if the next player leaves, the cup goes to the one after them, or is put down', () => {
  const { game } = make({ players: 4, rounds: 1 });
  play(game, at('pass', 'Dad'));
  assert.equal(game.taker.name, 'Mo');
  leaves(game, 'Mo');
  play(game, at('pass', 'Dad'));
  assert.equal(game.taker.name, 'Ellie');
  leaves(game, 'Ellie');
  assert.deepEqual([game.step, game.after], ['level', 'down']);
  play(game, at('down', 'Dad'));
  play(game, () => false, own);
  assert.deepEqual([game.step, game.loser.name], ['done', 'Dad']);

  // The same if the last dare was skipped, and the cup was on its way to them.
  const { game: skipped } = make({ players: 3, rounds: 1 });
  play(skipped, at('read', 'Dad'));
  skipped.skip();
  assert.equal(skipped.after, 'pass');
  leaves(skipped, 'Mo');
  assert.equal(skipped.after, 'down');
  play(skipped, () => false);
  assert.equal(skipped.step, 'done');
  assert.deepEqual(totals(skipped), { Nan: 0, Dad: PENALTY.skip });
});

test('if the very last player leaves with the cup, the game is over', () => {
  for (const step of ['read', 'dare', 'down', 'after']) {
    const { game } = make({ players: 3, rounds: 1 });
    play(game, at('dare', 'Dad'), 9);
    game.players[0].total = 30;
    play(game, at(step, 'Mo'), 9);
    leaves(game, 'Mo');
    assert.equal(game.step, 'done', step);
    assert.equal(game.loser.name, 'Nan');
    assert.ok(game.luck >= 0 && game.luck < 1);
    assert.equal(who(game.standings), 'Dad,Nan');
  }
});

test('at least two people stay', () => {
  const { game } = make({ players: 3 });
  play(game, at('dare', 'Dad'));
  leaves(game, 'Nan', 'Mo');
  assert.equal(game.players.length, 3);
  leaves(game, 'Mo');
  leaves(game, 'Nan');
  assert.equal(who(game.players), 'Nan,Dad');
});

test('leaving in a brew-off: it goes on if two are left in it, and is over if one is', () => {
  const brewOff = () => {
    const { game } = make({ players: 4, rounds: 1 });
    play(game, (g) => g.step === 'after' && g.player.name === 'Ellie', 0);
    game.players.forEach((player, i) => { player.total = [20, 20, 20, 5][i]; });
    play(game, (g) => g.step === 'tie');
    assert.equal(who(game.tied), 'Nan,Dad,Mo');
    game.brew();
    play(game, at('dare', 'Dad'));
    return game;
  };
  const three = brewOff();
  leaves(three, 'Mo');
  assert.equal(who(three.tied), 'Nan,Dad');
  play(three, () => false, 3);
  assert.deepEqual([three.step, three.loser.name], ['done', 'Dad']);

  const cup = brewOff();
  leaves(cup, 'Dad');
  assert.deepEqual([cup.step, cup.player.name], ['hand', 'Mo']);
  play(cup, at('dare', 'Mo'));
  assert.equal(cup.dare.level, 'hard');
  play(cup, () => false, 8);
  assert.equal(cup.loser.name, 'Mo');

  const one = brewOff();
  leaves(one, 'Nan', 'Dad');
  assert.deepEqual([one.step, one.loser.name], ['done', 'Mo']);

  // Somebody who was not in it makes no difference.
  const other = brewOff();
  leaves(other, 'Ellie');
  assert.deepEqual([other.step, other.after, who(other.tied)], ['level', 'dare', 'Nan,Dad,Mo']);
});

test('the bars still come up before a new round, whoever has left', () => {
  const { game, log } = make({ players: 4, rounds: 2 });
  play(game, at('dare', 'Ellie', 1), 2);
  leaves(game, 'Ellie');
  assert.deepEqual([game.step, game.player.name, game.round], ['hand', 'Nan', 2]);
  game.take(0);
  assert.equal(game.step, 'between');
  // Now whoever is first in the new round goes too, with the bars up.
  leaves(game, 'Nan');
  assert.deepEqual([game.step, game.player.name], ['hand', 'Dad']);
  game.take(0);
  assert.equal(game.step, 'between');
  game.moveOn();
  assert.equal(game.step, 'pour');
  assert.equal(who(game.standings), 'Dad,Mo');
  play(game, () => false, own);
  assert.equal(log.filter(([what, step]) => what === 'step' && step === 'between').length, 2);
});

test('the awards forget whoever has left', () => {
  const { game } = make({ players: 4, rounds: 1 });
  const [nan, dad, mo, ellie] = game.players;
  play(game, at('dare', 'Ellie'));
  game.slops = [{ player: nan, ml: 30 }, { player: dad, ml: 12 }];
  game.handovers = [{ ml: 9, each: 5, giver: nan, taker: dad }, { ml: 4, each: 2, giver: dad, taker: mo }];
  [nan, dad, mo, ellie].forEach((player, i) => { player.total = [0, 17, 2, 3][i]; });
  leaves(game, 'Nan');
  play(game, () => false);
  assert.deepEqual(game.awards.map(({ kind, players, ml }) => [kind, who(players), ml ?? null]), [
    ['steadiest', 'Mo', null], ['handover', 'Dad,Mo', 4], ['slop', 'Dad', 12],
  ]);
});

test('a dare for three or more goes once there are only two', () => {
  const pack = [...HOUSE_BLEND.map((dare) => ({ ...dare, minPlayers: dare.id === 'house-1' ? 2 : 3 }))];
  const { game, log } = make({ players: 3, rounds: 1, pack });
  play(game, at('read', 'Nan'));
  const first = game.dare;
  assert.equal(first.minPlayers, 3);
  leaves(game, 'Mo');
  assert.equal(game.step, 'read');
  assert.equal(game.dare.id, 'house-1', 'another dare, for two');
  assert.equal(game.turn.swapped, false, 'and it did not use up the free swap');
  assert.equal(game.left, game.dare.seconds);

  // The same with the tea live, or about to be. They read the new one first.
  for (const step of ['level', 'count', 'dare']) {
    const { game: live } = make({ players: 3, rounds: 1, pack });
    play(live, at(step, 'Nan'));
    if (live.dare.minPlayers === 2) continue;
    leaves(live, 'Dad');
    assert.deepEqual([live.step, live.dare.id], ['read', 'house-1'], step);
  }
  // One that was skipped stays too, and in Quick Round its ring runs on.
  const { game: quick } = make({ mode: 'quick', players: 3, pack });
  play(quick, at('dare', 'Nan'));
  while (quick.dare.minPlayers === 2) quick.swap();
  for (let i = 0; i < 60; i++) quick.tick(1 / 60);
  quick.skip();
  const { dare, left } = quick;
  leaves(quick, 'Mo');
  assert.deepEqual([quick.dare.id, quick.left], [dare.id, left]);
  // Once it has been done, it stays.
  const { game: done } = make({ players: 3, rounds: 1, pack });
  play(done, at('pass', 'Nan'));
  const { id } = done.dare;
  leaves(done, 'Mo');
  assert.equal(done.dare.id, id);
  assert.ok(log.length);
});

test('a game that was put away goes on exactly as it would have', () => {
  // Two games with the same dice, the same tea and the same presses. One is only ever put
  // on hold. The other is put away as words in the phone's memory, and picked up again.
  for (let seed = 1; seed <= 150; seed++) {
    const run = (putAway) => {
      const random = dice(seed);
      const mode = seed % 3 ? 'round' : 'quick';
      const pack = mode === 'quick' ? QUICK : HOUSE_BLEND;
      const log = [];
      const tell = (what, detail) => log.push(what === 'dare' ? `dare ${detail.id}`
        : what === 'taken' ? `taken ${detail ? `${detail.ml} ${detail.giver.name} ${detail.taker.name}` : ''}`
          : what === 'dareOver' ? `over ${detail.ml}` : what === 'pour' ? `pour ${detail.cup}` : `${what} ${detail}`);
      let game = new Game({
        mode, pack, tell, rounds: [1, 3, 5][seed % 5 % 3],
        players: names.slice(0, 2 + (seed % 5)).map((name, i) => ({ name, cup: ['beaker', 'mug', 'china'][i % 3] })),
        chance: dice(seed * 31),
      });
      game.begin();
      let spill = 0;
      for (let i = 0; i < 100000 && game.step !== 'done'; i++) {
        const before = `${game.step} ${game.player.name}`;
        if (game.step === 'read') {
          const luck = random();
          if (luck < 0.2 && !game.turn.swapped) game.swap();
          else if (luck < 0.35) game.skip();
          else game.ready();
        } else if (game.step === 'tie') game.brew();
        else if (['pass', 'hand'].includes(game.step)) {
          if (random() < 0.2) game.dodge();
          game.take(spill + (random() < 0.4 ? Math.floor(random() * 9) : 0));
        } else if (game.step === 'between') game.moveOn();
        else {
          if (game.step === 'pour') spill = 0;
          if (game.step === 'dare' && random() < 0.01) spill += random() * 12;
          game.tick(1 / 60, { lost: spill, level: true, down: true, table: random() < 0.001 });
        }
        if (game.step === 'done' || (`${game.step} ${game.player.name}` === before && random() > 0.004)) continue;
        // Now and then somebody closes the page, and sometimes somebody has gone by the time it is opened.
        if (random() > 0.3 || game.step === 'tie') continue;
        const goer = random() < 0.15 && game.players.length > 2 ? Math.floor(random() * game.players.length) : -1;
        game.pause();
        const { time } = game;
        if (putAway) game = Game.load(JSON.parse(JSON.stringify(game.save())), { pack, tell });
        else game.time = 0;
        assert.ok(putAway ? game.time === 0 : time >= 0);
        game.resume(goer < 0 ? [] : [game.players[goer]]);
        spill = Math.min(spill, game.lost);
      }
      assert.equal(game.step, 'done');
      const list = (pairs) => pairs.map(({ name, total }) => `${name} ${total}`).join();
      return [log.filter((line) => !line.startsWith('pause')), list(game.standings), game.loser.name, game.luck,
        JSON.stringify(game.awards.map(({ kind, players, ml }) => [kind, who(players), ml]))];
    };
    assert.deepEqual(run(true), run(false), `game ${seed}`);
  }
});

// Everything that a game is made of, with names in place of players.
const inside = (game) => {
  const named = (one) => ({ ...one, player: one.player.name });
  const pass = (one) => one && { ...one, giver: one.giver.name, taker: one.taker.name };
  const { rounds, quick, begun, step, after, left, lost, dare, dealer } = game;
  return {
    rounds, quick, begun, step, after, left, lost, dare: dare.id, chance: game.chance.state,
    used: [...dealer.used], last: dealer.last.id, people: dealer.people,
    players: game.players.map((player) => ({ ...player })), tied: game.tied && who(game.tied),
    turn: named(game.turn), queue: game.queue.map(named), slops: game.slops.map(named),
    handover: pass(game.handover), handovers: game.handovers.map(pass),
  };
};

test('a game can be put away at every step, and starts that step again', () => {
  for (const step of ['pour', 'read', 'level', 'count', 'dare', 'pass', 'between', 'hand', 'down', 'after', 'tie']) {
    const { game } = make({ players: 4, rounds: 2 });
    // Get on a bit first, so that there is something of everything to remember.
    play(game, at('pass', 'Nan'), 4);
    game.take(9);
    play(game, at('pass', 'Dad'), 6);
    game.take(7);
    play(game, at('dare', 'Mo'));
    if (step === 'hand') leaves(game, 'Mo');
    if (step === 'tie') {
      play(game, (g) => g.step === 'after');
      game.players.forEach((player) => { player.total = 12; });
    }
    play(game, (g) => g.step === step, own);
    assert.equal(game.step, step);
    assert.ok(game.slops.length && game.handovers.length);
    const log = [];
    const other = Game.load(JSON.parse(JSON.stringify(game.save())), { pack: HOUSE_BLEND, tell: (what, detail) => log.push([what, detail]) });
    assert.deepEqual([other.step, other.paused, other.live], [step, 'closed', false]);
    assert.deepEqual(inside(other), inside(game));
    assert.deepEqual(log, [], 'nothing happens until somebody carries on');
    other.resume();
    const back = { count: 'level', dare: 'level', pass: 'level', down: 'level' }[step] ?? step;
    assert.deepEqual(log.at(-1), ['step', back]);
    assert.equal(who([other.player]), who([game.player]));
    play(other, () => false, own);
    assert.equal(other.step, 'done');
  }
});

test('anything that is not a whole game is refused', () => {
  const { game } = make({ players: 3 });
  play(game, at('dare', 'Dad'), 5);
  const saved = () => JSON.parse(JSON.stringify(game.save()));
  const load = (one) => Game.load(one, { pack: HOUSE_BLEND, tell: () => {} });
  assert.equal(load(saved()).player.name, 'Dad');
  assert.throws(() => load({}));
  assert.throws(() => load({ ...saved(), format: 0 }), 'a game from an older version of the page');
  for (const part of ['players', 'turn', 'queue', 'step', 'dare', 'last', 'chance', 'handovers', 'slops']) {
    const broken = saved();
    delete broken[part];
    assert.throws(() => load(broken), part);
  }
  assert.throws(() => load({ ...saved(), dare: 'house-999' }), 'a dare that has gone');
  assert.throws(() => load({ ...saved(), turn: { ...saved().turn, player: 7 } }), 'a player that has gone');
  assert.equal(TIMES.carryOn, 3600);
});
