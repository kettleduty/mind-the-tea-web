// The receipt. It prints from the top, line by line, and the stamp lands last.

import { TIMES } from './rules.js';
import { amount } from './slosh.js';
import { fitName } from './fit.js';

const WORDS = {
  tea: { game: 'Mind the Tea', duty: 'Kettle duty', young: 'Too young for the kettle?' },
  coffee: { game: 'Mind the Coffee', duty: 'Coffee duty', young: 'Too young for the coffee maker?' },
};
const AWARD = {
  steadiest: 'Steadiest hands',
  handover: 'Worst handover',
  slop: 'Biggest single slop',
  dry: 'Dry round',
};
const NAN = ['Kettle’s that way.', 'Milk, two sugars. Ta.', 'The carpet had more than I did.'];

const SQUEEZE = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7];
const LANDING = 130;  // milliseconds for the stamp to come down
const BUTTONS = 400;  // and until the buttons appear, so that a double tap cannot press one

const make = (kind, words = '') => Object.assign(document.createElement(kind), { textContent: words });

export class Receipt {
  constructor(page, sound) {
    this.page = page;
    this.sound = sound;
    this.is = Object.fromEntries([...page.querySelectorAll('[data-is]')].map((e) => [e.dataset.is, e]));
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    page.addEventListener('pointerup', () => { if (page.dataset.at === 'printing') this.finish(); });
    addEventListener('resize', () => { if (!page.hidden && innerWidth !== this.wide) this.fit(); });
  }

  // The page has to be on screen already, because what fits is measured.
  show(game, drink) {
    const { page, is } = this;
    const words = WORDS[drink];
    this.loser = game.loser.name;
    is.result.textContent = `${this.loser} makes the ${drink}.`;
    is.shop.textContent = words.game;
    is.played.textContent = game.quick ? 'Quick Round' : `The Round, ${game.rounds} ${game.rounds === 1 ? 'turn' : 'turns'} each`;
    is.totals.replaceChildren(...game.standings.map((player) => {
      const row = make('li');
      row.className = player === game.loser ? 'line loser' : 'line';
      row.append(make('span', player.name), make('b', amount(player.total)));
      return row;
    }));
    is.awards.replaceChildren(...game.awards.map(({ kind, players, ml }) => {
      const row = make('div');
      const who = make('dd');
      row.className = 'line';
      row.dataset.award = kind;
      players.forEach(({ name }, i) => who.append(make('span', i < players.length - 1 ? `${name},` : name), ' '));
      if (ml) who.append(make('b', amount(ml)));
      row.append(make('dt', AWARD[kind]), who);
      return row;
    }));
    is.duty.textContent = words.duty;
    is.nan.textContent = `“${NAN[Math.floor(game.luck * NAN.length)]}”`;
    is.young.replaceChildren(make('span', words.young), ' ', make('span', 'Nominate a grown-up.'));
    page.dataset.at = 'printing';
    this.fit();
    is.result.focus({ preventScroll: true });
    this.sound.wake();
    if (this.calm) this.finish();
    else this.print();
  }

  // On one screen, buttons and all, or at least all of the paper. A long one scrolls.
  fit() {
    const { page, is } = this;
    this.wide = innerWidth;
    // The most lost in a handover is left out if it would need a line of its own.
    for (const ml of is.awards.querySelectorAll('[data-award="handover"] b')) {
      const who = ml.parentElement;
      const award = who.previousSibling;
      const lines = () => Math.round((who.offsetTop + who.offsetHeight - award.offsetTop) / award.offsetHeight);
      ml.hidden = false;
      const most = lines();
      ml.hidden = true;
      ml.hidden = lines() < most;
    }
    for (const end of [() => page.offsetHeight, () => is.paper.offsetTop + is.paper.offsetHeight + 16]) {
      for (const part of SQUEEZE) {
        page.style.setProperty('--part', part);
        fitName(is.who, this.loser, { width: is.who.clientWidth, one: 58 * part, two: 42 * part });
        if (end() <= innerHeight) return;
      }
    }
  }

  print() {
    const { roll, paper } = this.is;
    const lines = [...roll.querySelectorAll('.line')].map((line) => line.offsetTop + line.offsetHeight);
    const wait = (TIMES.receipt * 1000 - LANDING) / (lines.length + 1);
    roll.style.height = 0;
    const next = () => {
      const line = lines.shift();
      if (!line) { this.finish(); return; }
      roll.style.height = `${line}px`;
      this.sound.play('till', 0.8, 0.96 + 0.08 * Math.random());
      this.follow(paper.offsetTop + line + 40);
      this.timer = setTimeout(next, wait);
    };
    next();
  }

  // All the rest at once, and then the stamp.
  finish() {
    const { page, is, sound } = this;
    clearTimeout(this.timer);
    is.roll.style.height = '';
    page.dataset.at = 'stamped';
    // Down to the buttons, as long as the whole of the stamp stays in sight.
    if (!this.calm) this.follow(Math.min(page.offsetHeight, is.paper.offsetTop + is.place.offsetTop + innerHeight));
    setTimeout(() => sound.play('stamp'), LANDING);
    setTimeout(() => { page.dataset.at = 'done'; sound.sleep(); }, BUTTONS);
  }

  // Keep the end of a long one in sight.
  follow(bottom) {
    if (bottom - innerHeight > scrollY) scrollTo({ top: bottom - innerHeight, behavior: 'smooth' });
  }
}
