import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUP, LOSSES } from '../js/rules.js';
import { NAMES, easierCup, losing, numbered, spareName, tidy } from '../js/who.js';

test('nobody has to type a thing', () => {
  const players = tidy(null);
  assert.deepEqual(players.map((p) => p.name), NAMES.slice(0, 4));
  assert.ok(players.every((p) => p.cup === 'mug'));
});

test('players who share a name can be told apart', () => {
  assert.deepEqual(numbered(['Sam', 'sam', 'Sam', 'Jo']), ['Sam', 'sam 2', 'Sam 3', 'Jo']);
  assert.deepEqual(numbered(['Sam', 'Sam 2', 'Sam']), ['Sam', 'Sam 2', 'Sam 3']);
});

test('a new player gets a name that nobody has', () => {
  assert.equal(spareName(['milk', 'Two Sugars']), 'Biscuit');
  const names = [];
  for (let i = 0; i < GROUP.most; i++) names.push(spareName(names));
  assert.equal(new Set(names).size, GROUP.most);
});

test('whatever was saved, there is always a line-up that can be played', () => {
  const rubbish = [undefined, 7, 'Dad', {}, [], [null, 3, { name: ' ' }], [{ name: 'Dad', cup: 'bucket' }],
    Array.from({ length: 30 }, () => ({ name: 'A name that goes on for far too long', cup: 'china' }))];
  for (const saved of rubbish) {
    const players = tidy(saved);
    assert.ok(players.length >= GROUP.fewest && players.length <= GROUP.most);
    assert.equal(new Set(players.map((p) => p.name.toLowerCase())).size, players.length);
    for (const { name, cup } of players) {
      assert.ok(name.trim() && name.length < 24);
      assert.ok(['beaker', 'mug', 'china'].includes(cup));
    }
  }
});

// The end of a game that `loser` lost.
const lost = (loser, names, cups = {}) => {
  const players = names.map((name) => ({ name, cup: cups[name] ?? 'mug' }));
  return { players, loser: players.find(({ name }) => name === loser) };
};

test('whoever loses two games running with the same group is offered the next easier cup', () => {
  assert.equal(LOSSES, 2);
  const names = ['Nan', 'Dan', 'Mo'];
  const offered = (cup, games = 2, line = names) => {
    let streak = null;
    for (let i = 0; i < games; i++) streak = losing(streak, lost('Dan', names, { Dan: cup }));
    return easierCup(streak, lost('Dan', line, { Dan: cup }).players);
  };
  assert.equal(offered('china', 0), null);
  assert.equal(offered('china', 1), null);
  assert.deepEqual(offered('china'), { name: 'Dan', cup: 'mug' });
  assert.deepEqual(offered('mug'), { name: 'Dan', cup: 'beaker' });
  assert.deepEqual(offered('mug', 5), { name: 'Dan', cup: 'beaker' });
  assert.equal(offered('beaker'), null, 'there is no easier cup than a beaker');
  // Changing seats makes no difference, but a new face does.
  assert.deepEqual(offered('mug', 2, ['Mo', 'Dan', 'Nan']), { name: 'Dan', cup: 'beaker' });
  assert.equal(offered('mug', 2, ['Nan', 'Dan', 'Mo', 'Jo']), null);
  assert.equal(offered('mug', 2, ['Nan', 'Dan']), null);
});

test('losing now and then, or with other people, is not losing two games running', () => {
  const names = ['Nan', 'Dan', 'Mo'];
  const after = (...games) => games.reduce((streak, game) => losing(streak, game), null);
  const line = lost('Dan', names).players;
  assert.equal(easierCup(after(lost('Dan', names), lost('Mo', names), lost('Dan', names)), line), null);
  assert.equal(easierCup(after(lost('Dan', names), lost('Dan', ['Nan', 'Dan'])), line), null);
  assert.equal(easierCup(after(lost('Dan', ['Nan', 'Dan']), lost('Dan', names)), line), null);
  assert.equal(easierCup(after(lost('Mo', names), lost('Dan', names), lost('Dan', names)), line).name, 'Dan');
});

test('the offer goes once the cup has been changed, and comes back only for another loss', () => {
  const names = ['Nan', 'Dan', 'Mo'];
  const line = (cup) => lost('Dan', names, { Dan: cup }).players;
  let streak = losing(losing(null, lost('Dan', names, { Dan: 'china' })), lost('Dan', names, { Dan: 'china' }));
  assert.equal(easierCup(streak, line('mug')), null);
  assert.equal(easierCup(streak, line('beaker')), null);
  streak = losing(streak, lost('Dan', names, { Dan: 'mug' }));
  assert.deepEqual(easierCup(streak, line('mug')), { name: 'Dan', cup: 'beaker' });
});

test('a streak that was saved badly is no offer', () => {
  const line = lost('Dan', ['Nan', 'Dan']).players;
  for (const streak of [null, undefined, 7, 'Dan', {}, [], { games: 9 }, { games: '2', group: 'dan\nnan', loser: 'Mo', cup: 'mug' }, { games: 2, group: 'dan\nnan', loser: 'Dan', cup: 'bucket' }]) {
    assert.equal(easierCup(streak, line), null, JSON.stringify(streak));
  }
});
