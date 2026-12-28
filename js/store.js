// Remembers choices on this phone. Nothing is sent anywhere.

import { ROUNDS } from './rules.js';

const KEY = 'mind-the-tea';

// Only the numbers the game knows, and only if they are numbers.
export const known = (normal, saved) => Object.fromEntries(
  Object.keys(normal).map((key) => [key, Number.isFinite(saved?.[key]) ? saved[key] : normal[key]]),
);

export class Store {
  constructor(box = globalThis.localStorage) {
    this.box = box;
    let saved = {};
    try {
      saved = JSON.parse(box?.getItem(KEY)) ?? {};
    } catch {
      saved = {};
    }
    this.drink = saved.drink === 'coffee' ? 'coffee' : 'tea';
    this.rounds = ROUNDS.choices.includes(saved.rounds) ? saved.rounds : ROUNDS.usual;
    this.aloud = saved.aloud ?? true;
    this.sound = saved.sound ?? true;
    this.seated = saved.seated ?? false;
    this.played = saved.played ?? false;
    this.players = Array.isArray(saved.players) ? saved.players : null;
    this.streak = saved.streak ?? null;  // of games lost by the same player
    this.game = saved.game ?? null;      // the one going on, and `at` when it was put away
    this.numbers = saved.numbers ?? {};
    this.sensing = saved.sensing ?? {};
  }

  save() {
    const { box, ...all } = this;
    try {
      box?.setItem(KEY, JSON.stringify(all));
    } catch {
      // A private tab may refuse. The game still works; it just forgets.
    }
  }
}
