// "Who's in?" Names in the order people are sitting, a cup for each, and the
// settings. Nobody has to type anything, and it is all remembered on this phone.

import { GROUP, ROUNDS } from './rules.js';
import { CUPS } from './slosh.js';
import { fitBox } from './fit.js';

export const NAMES = Object.freeze([
  'Milk', 'Two Sugars', 'Biscuit', 'Teaspoon', 'Saucer', 'Kettle', 'Cosy', 'Crumpet', 'Scone', 'Crumbs',
]);
export const CUP_WORDS = Object.freeze({
  beaker: ['Sippy beaker', 'easy'],
  mug: ['Mug', 'medium'],
  china: ['China cup', 'hard'],
});
const LONGEST = 14; // letters in a name

// If two players share a name, the second one gets a number.
export function numbered(names) {
  const taken = new Set();
  return names.map((name) => {
    let own = name;
    for (let i = 2; taken.has(own.toLowerCase()); i++) own = `${name} ${i}`;
    taken.add(own.toLowerCase());
    return own;
  });
}

export function spareName(names) {
  const taken = new Set(names.map((name) => name.toLowerCase()));
  return NAMES.find((name) => !taken.has(name.toLowerCase())) ?? `Player ${names.length + 1}`;
}

// Whatever was saved, give back a line-up that can be played.
export function tidy(saved) {
  const players = (Array.isArray(saved) ? saved : [])
    .filter((p) => typeof p?.name === 'string' && p.name.trim())
    .slice(0, GROUP.most)
    .map((p) => ({ name: p.name.trim().slice(0, LONGEST + 3), cup: CUPS.includes(p.cup) ? p.cup : 'mug' }));
  const wanted = players.length ? GROUP.fewest : GROUP.usual;
  while (players.length < wanted) {
    players.push({ name: spareName(players.map((p) => p.name)), cup: 'mug' });
  }
  const names = numbered(players.map((p) => p.name));
  return players.map((p, i) => ({ ...p, name: names[i] }));
}

export class WhoIsIn {
  constructor(root, store) {
    this.root = root;
    this.store = store;
    this.players = tidy(store.players);
    this.find = (name) => root.querySelector(`[data-is="${name}"]`);
    this.find('add').addEventListener('click', () => {
      this.players.push({ name: spareName(this.players.map((p) => p.name)), cup: 'mug' });
      this.save();
      this.draw();
    });
    this.find('rounds').append(...ROUNDS.choices.map((rounds) => {
      const choice = document.createElement('label');
      const dot = Object.assign(document.createElement('input'), { type: 'radio', name: 'rounds', value: rounds });
      dot.checked = rounds === store.rounds;
      dot.addEventListener('change', () => { store.rounds = rounds; store.save(); });
      choice.append(dot, Object.assign(document.createElement('span'), { textContent: rounds }));
      return choice;
    }));
    for (const name of ['aloud', 'sound', 'seated']) {
      const box = this.find(name);
      box.checked = store[name];
      box.addEventListener('change', () => { store[name] = box.checked; store.save(); });
    }
    addEventListener('resize', () => this.fit());
    this.draw();
  }

  // Shown each time the screen opens.
  open(mode) {
    this.find('rounds').hidden = mode === 'quick';
    this.find('safety').hidden = this.store.played;
    this.draw();
  }

  save() {
    this.players = tidy(this.players);
    this.store.players = this.players;
    this.store.save();
  }

  // A row for each player, made again when somebody joins, leaves or moves.
  draw() {
    this.find('seats').replaceChildren(...this.players.map((player, i) => this.seat(i)));
    this.find('add').hidden = this.players.length >= GROUP.most;
    this.write();
  }

  // When only a name or a cup changes, the rows stay where they are, so that a tap
  // on the next name still lands while the last one is being saved.
  write() {
    this.find('first').textContent = `${this.players[0].name} goes first, holding the phone flat.`;
    [...this.find('seats').children].forEach((seat, i) => {
      const { name, cup } = this.players[i];
      const [up, out] = seat.querySelectorAll('.nudge');
      seat.querySelector('.name').value = name;
      seat.querySelector('use').setAttribute('href', `#cup-${cup}`);
      seat.querySelector('.which span').textContent = CUP_WORDS[cup].join(', ');
      seat.querySelector('select').value = cup;
      seat.querySelector('select').setAttribute('aria-label', `Cup for ${name}`);
      up.setAttribute('aria-label', `Move ${name} up`);
      out.setAttribute('aria-label', `Remove ${name}`);
    });
    this.fit();
  }

  fit() {
    this.find('seats').querySelectorAll('.name').forEach(fitBox);
  }

  seat(i) {
    const seat = document.getElementById('seat').content.firstElementChild.cloneNode(true);
    const name = seat.querySelector('.name');
    const cup = seat.querySelector('select');
    const [up, out] = seat.querySelectorAll('.nudge');

    name.maxLength = LONGEST;
    name.setAttribute('aria-label', `Name of player ${i + 1}`);
    name.addEventListener('focus', () => name.select());
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
    name.addEventListener('blur', () => {
      const others = this.players.filter((p, at) => at !== i).map((p) => p.name);
      this.players[i].name = name.value.trim().replace(/\s+/g, ' ') || spareName(others);
      this.save();
      this.write();
    });

    cup.append(...CUPS.map((key) => new Option(CUP_WORDS[key].join(', '), key)));
    cup.addEventListener('change', () => { this.players[i].cup = cup.value; this.save(); this.write(); });

    up.disabled = i === 0;
    up.addEventListener('click', () => {
      this.players.splice(i - 1, 0, ...this.players.splice(i, 1));
      this.save();
      this.draw();
    });
    out.disabled = this.players.length <= GROUP.fewest;
    out.addEventListener('click', () => { this.players.splice(i, 1); this.save(); this.draw(); });
    return seat;
  }
}
