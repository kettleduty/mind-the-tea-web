import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUP } from '../js/rules.js';
import { NAMES, numbered, spareName, tidy } from '../js/who.js';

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
