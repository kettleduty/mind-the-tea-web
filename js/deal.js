// Deals the dares, and holds the game's one source of chance.

// Chance that can be played back: the same seed gives the same game.
export function dice(seed = (Math.random() * 2 ** 32) >>> 0) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

// The first round is easy and medium, the last is medium and hard. A game of
// one round is both at once, so it uses all three.
export function levelsFor(round, rounds) {
  if (rounds === 1) return ['easy', 'medium', 'hard'];
  if (round === 1) return ['easy', 'medium'];
  if (round === rounds) return ['medium', 'hard'];
  return ['easy', 'medium', 'hard'];
}

export class Dealer {
  constructor(pack, chance) {
    this.pack = pack;
    this.chance = chance;
    this.used = new Set();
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
  dealHard() {
    const hard = this.pack.filter((dare) => dare.level === 'hard');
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
