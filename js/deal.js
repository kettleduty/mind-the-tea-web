// Deals the dares, and holds the game's one source of chance.

import { GROUP, LEVELS } from './rules.js';

// Chance that can be played back: the same seed gives the same game. `state` is where
// it has got to, and dice that start from there carry on from there.
export function dice(seed = (Math.random() * 2 ** 32) >>> 0) {
  let a = seed >>> 0;
  const roll = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return Object.defineProperty(roll, 'state', { get: () => a });
}

// How hard the dares in a round may be.
export function levelsFor(round, rounds) {
  if (rounds === 1) return LEVELS.only;
  if (round === 1) return LEVELS.first;
  return round === rounds ? LEVELS.last : LEVELS.middle;
}

// Some dares need more than two people.
export const suits = (dare, people) => (dare.minPlayers ?? GROUP.fewest) <= people;

export class Dealer {
  constructor(dares, chance, people = GROUP.most) {
    this.dares = dares;
    this.chance = chance;
    this.people = people;
    this.used = new Set();
  }

  get pack() {
    return this.dares.filter((dare) => suits(dare, this.people));
  }

  // No dare comes back until the pack has run out. If nothing left fits the
  // round, the round's rule gives way first, and never the one about two hard
  // dares running.
  deal({ levels = null, noHard = false } = {}) {
    const fits = (dare, strict) =>
      !(noHard && dare.level === 'hard') && (!strict || !levels || levels.includes(dare.level));
    const fresh = this.pack.filter((dare) => !this.used.has(dare.id));
    let choice = fresh.filter((dare) => fits(dare, true));
    if (!choice.length) choice = fresh.filter((dare) => fits(dare, false));
    if (!choice.length) {
      // Shuffle the pack again, but not the dare that was just seen.
      this.used = new Set(this.last ? [this.last.id] : []);
      choice = this.pack.filter((dare) => !this.used.has(dare.id) && fits(dare, true));
    }
    const dare = choice[Math.floor(this.chance() * choice.length)];
    this.used.add(dare.id);
    this.last = dare;
    return dare;
  }

  // For a brew-off, which is always hard. With only a few hard dares in the
  // pack, one may come back rather than give somebody an easier time.
  dealForBrewOff() {
    const hard = this.pack.filter((dare) => LEVELS.brewOff.includes(dare.level));
    if (!hard.length) return this.deal();
    const fresh = hard.filter((dare) => !this.used.has(dare.id));
    const others = hard.filter((dare) => dare !== this.last);
    const choice = fresh.length ? fresh : others.length ? others : hard;
    const dare = choice[Math.floor(this.chance() * choice.length)];
    this.used.add(dare.id);
    this.last = dare;
    return dare;
  }
}
