// "Who's in?" Names in the order people are sitting, a cup for each, and the
// settings. Nobody has to type anything, and it is all remembered on this phone.

import { CUPS } from './slosh.js';

export const NAMES = Object.freeze([
  'Milk', 'Two Sugars', 'Biscuit', 'Teaspoon', 'Saucer', 'Kettle', 'Cosy', 'Crumpet', 'Scone', 'Crumbs',
]);
export const CUP_WORDS = Object.freeze({
  beaker: ['Sippy beaker', 'easy'],
  mug: ['Mug', 'medium'],
  china: ['China cup', 'hard'],
});
export const FEWEST = 2;
export const MOST = 10;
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
    .slice(0, MOST)
    .map((p) => ({ name: p.name.trim().slice(0, LONGEST + 3), cup: CUPS.includes(p.cup) ? p.cup : 'mug' }));
  const wanted = players.length ? FEWEST : 4;
  while (players.length < wanted) {
    players.push({ name: spareName(players.map((p) => p.name)), cup: 'mug' });
  }
  const names = numbered(players.map((p) => p.name));
  return players.map((p, i) => ({ ...p, name: names[i] }));
}

const make = (tag, props = {}, ...inside) => {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...inside);
  return element;
};

export class WhoIsIn {
  constructor(root, store) {
    this.root = root;
    this.store = store;
    this.players = tidy(store.players);
    this.find = (name) => root.querySelector(`[data-is="${name}"]`);
    this.find('add').addEventListener('click', () => {
      this.players.push({ name: spareName(this.players.map((p) => p.name)), cup: 'mug' });
      this.changed();
    });
    root.querySelectorAll('input[name="rounds"]').forEach((dot) => {
      dot.checked = Number(dot.value) === store.rounds;
      dot.addEventListener('change', () => { store.rounds = Number(dot.value); store.save(); });
    });
    for (const name of ['aloud', 'sound', 'seated']) {
      const box = this.find(name);
      box.checked = store[name];
      box.addEventListener('change', () => { store[name] = box.checked; store.save(); });
    }
    this.draw();
  }

  // Shown each time the screen opens.
  open(mode) {
    this.find('rounds').hidden = mode === 'quick';
    this.find('safety').hidden = this.store.played;
    this.draw();
  }

  changed() {
    this.players = tidy(this.players);
    this.store.players = this.players;
    this.store.save();
    this.draw();
  }

  draw() {
    const many = this.players.length;
    this.find('seats').replaceChildren(...this.players.map((player, i) => this.seat(player, i)));
    this.find('add').hidden = many >= MOST;
    this.find('first').textContent = `${this.players[0].name} goes first, holding the phone flat.`;
  }

  seat(player, i) {
    const name = make('input', {
      type: 'text', className: 'name', value: player.name, maxLength: LONGEST,
      autocomplete: 'off', spellcheck: false, enterKeyHint: 'done', autocapitalize: 'words',
    });
    name.setAttribute('autocorrect', 'off');
    name.setAttribute('aria-label', `Name of player ${i + 1}`);
    name.addEventListener('focus', () => name.select());
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
    name.addEventListener('blur', () => {
      const typed = name.value.trim().replace(/\s+/g, ' ');
      if (typed === player.name) { name.value = typed; return; }
      const others = this.players.filter((p) => p !== player).map((p) => p.name);
      player.name = typed || spareName(others);
      this.changed();
    });

    const cup = make('select', {}, ...CUPS.map((key) =>
      make('option', { value: key, selected: key === player.cup }, CUP_WORDS[key].join(', '))));
    cup.setAttribute('aria-label', `Cup for ${player.name}`);
    cup.addEventListener('change', () => { player.cup = cup.value; this.changed(); });
    const [what, level] = CUP_WORDS[player.cup];
    const face = make('span', {}, make('b', {}, what), make('small', {}, level));
    face.setAttribute('aria-hidden', 'true');

    const up = make('button', { type: 'button', className: 'nudge', disabled: i === 0 }, '↑');
    up.setAttribute('aria-label', `Move ${player.name} up`);
    up.addEventListener('click', () => {
      this.players.splice(i - 1, 0, ...this.players.splice(i, 1));
      this.changed();
    });
    const out = make('button', { type: 'button', className: 'nudge', disabled: this.players.length <= FEWEST }, '×');
    out.setAttribute('aria-label', `Remove ${player.name}`);
    out.addEventListener('click', () => { this.players.splice(i, 1); this.changed(); });

    return make('li', {}, name, make('label', { className: 'cup' }, face, cup), up, out);
  }
}
