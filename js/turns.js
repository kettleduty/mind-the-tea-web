// The rules of play. There is no screen and no sensor in here, so a whole game
// can be played by a test.
//
// A turn goes: pour, read, level, count, dare, pass. The tea is live in the dare
// and the pass. Taking hold of the cup ends one turn and starts the next. After
// the very last dare comes "down" (still live) and then "after" (not live).

import { whole } from './slosh.js';
import { Dealer, dice, levelsFor } from './deal.js';

export const TIMES = Object.freeze({
  pour: 1.5,       // seconds for a top-up
  quickPour: 1,    // the same in Quick Round, with the level check inside it
  count: 0.8,      // each of 3, 2, 1
  after: 3,        // time to say "Didn't do it" once the last cup is down
});
export const PENALTY = Object.freeze({ skip: 10, table: 10, dodge: 20 });

const LIVE = ['dare', 'pass', 'down'];

export class Game {
  constructor({ mode, players, rounds = 3, pack, chance = dice(), tell = () => {} }) {
    this.quick = mode === 'quick';
    this.rounds = this.quick ? 1 : rounds;
    this.players = players.map(({ name, cup }) => ({ name, cup, total: 0, lastHard: false }));
    this.tell = tell;
    this.dealer = new Dealer(pack.filter((d) => (d.minPlayers ?? 2) <= players.length), chance);
    this.brewOff = false;
    this.paused = null;
    this.handover = null;
    const lap = this.players.map((_, i) => i);
    this.order = Array.from({ length: this.rounds }, () => lap).flat();
    this.at = 0;
  }

  begin() {
    this.startTurn();
  }

  get player() {
    return this.players[this.order[this.at]];
  }

  get next() {
    return this.isLast ? null : this.players[this.order[this.at + 1]];
  }

  get isLast() {
    return this.at === this.order.length - 1;
  }

  get round() {
    return this.brewOff ? null : Math.floor(this.at / this.players.length) + 1;
  }

  get live() {
    return !this.paused && LIVE.includes(this.step);
  }

  // What this turn has cost the player so far, penalties and all.
  get turnTotal() {
    return this.turn.ml + this.turn.extra;
  }

  go(step) {
    this.step = step;
    this.time = 0;
    this.tell('step', step);
  }

  startTurn() {
    this.turn = { ml: 0, extra: 0, swapped: false, skipped: false, dodged: false, table: false };
    this.step = 'pour';
    this.time = 0;
    this.tell('pour', { cup: this.player.cup, seconds: this.quick ? TIMES.quickPour : TIMES.pour });
    this.tell('step', 'pour');
    this.dealDare();
  }

  dealDare() {
    const { player } = this;
    if (this.quick) this.dare = this.dealer.deal();
    else if (this.brewOff) this.dare = this.dealer.dealHard();
    else {
      this.dare = this.dealer.deal({
        levels: levelsFor(this.round, this.rounds),
        noHard: player.lastHard,
      });
    }
    this.left = this.dare.seconds;
    this.tell('dare', this.dare);
  }

  charge(ml) {
    this.player.total += ml;
    this.turn.extra += ml;
    this.tell('charge', ml);
  }

  // `feel` is what the phone feels: ml lost since the top-up, and whether it is
  // level, tipped well over, left on a table, or put down flat.
  tick(dt, feel = {}) {
    if (this.paused) return;
    this.time += dt;
    const { lost = 0, level = false, tipped = false, table = false, down = false } = feel;
    switch (this.step) {
      case 'pour':
        if (this.time < (this.quick ? TIMES.quickPour : TIMES.pour)) break;
        if (!this.quick) this.go('read');
        else if (level) this.goLive('dare');
        break;
      case 'level':
        if (!level) break;
        if (this.quick) this.goLive(this.after);
        else {
          this.count = 3;
          this.go('count');
          this.tell('count', 3);
        }
        break;
      case 'count': {
        // Starting on a slope would not be fair, so begin again.
        if (tipped) {
          this.go('level');
          break;
        }
        const n = 3 - Math.floor(this.time / TIMES.count + 1e-9);
        if (n < 1) this.goLive(this.after);
        else if (n !== this.count) {
          this.count = n;
          this.tell('count', n);
        }
        break;
      }
      case 'dare':
        this.left = Math.max(0, this.left - dt);
        if (table && !this.turn.table) {
          this.turn.table = true;
          this.charge(PENALTY.table);
          this.tell('table');
        }
        if (this.left <= 0) this.dareOver(lost);
        break;
      case 'down':
        if (down) this.cupDown(lost);
        break;
      case 'after':
        if (this.time >= TIMES.after) this.finish();
        break;
      default:
    }
  }

  goLive(step) {
    this.after = null;
    this.tell('live');
    this.go(step);
  }

  ready() {
    if (this.paused || this.step !== 'read') return;
    this.after = 'dare';
    this.go('level');
  }

  get canChange() {
    if (this.paused || this.turn.skipped) return false;
    return this.quick ? ['pour', 'dare'].includes(this.step) : this.step === 'read';
  }

  // One free swap a turn. In Quick Round the five seconds start again.
  swap() {
    if (!this.canChange || this.turn.swapped) return;
    this.turn.swapped = true;
    this.dealDare();
  }

  // Refusing costs 10 ml and never gets rid of the cup any sooner. In The Round
  // the player goes straight to the pass.
  skip() {
    if (!this.canChange) return;
    this.turn.skipped = true;
    this.charge(PENALTY.skip);
    if (this.quick) return;
    this.after = this.isLast ? 'down' : 'pass';
    this.go('level');
  }

  dareOver(lost) {
    const { player, turn } = this;
    turn.ml = whole(lost);
    player.total += turn.ml;
    player.lastHard = this.dare.level === 'hard' && !turn.skipped;
    this.go(this.isLast ? 'down' : 'pass');
    this.tell('dareOver', { ml: this.turnTotal, player, next: this.next });
  }

  // The next player's thumb is on the pad. What went over since the ring ran out
  // is shared between them, rounded up, so neither gains by being careless.
  take(lost) {
    if (this.paused || this.step !== 'pass') return;
    const giver = this.player;
    const taker = this.next;
    const ml = Math.max(0, whole(lost) - this.turn.ml);
    const each = Math.ceil(ml / 2);
    giver.total += each;
    taker.total += each;
    this.handover = { ml, each, giver, taker };
    this.tell('taken', this.handover);
    this.at += 1;
    this.startTurn();
  }

  get canDodge() {
    return !this.paused && !this.turn.dodged && !this.turn.skipped
      && ['pass', 'down', 'after'].includes(this.step);
  }

  // The group agrees that the dare was not done.
  dodge() {
    if (!this.canDodge) return;
    this.turn.dodged = true;
    this.charge(PENALTY.dodge);
  }

  cupDown(lost) {
    if (this.paused || this.step !== 'down') return;
    const ml = Math.max(0, whole(lost) - this.turn.ml);
    this.turn.ml += ml;
    this.player.total += ml;
    this.go('after');
    this.tell('cupDown');
  }

  finish() {
    const most = Math.max(...this.players.map((p) => p.total));
    const tied = this.players.flatMap((p, i) => (p.total === most ? [i] : []));
    if (tied.length > 1) {
      this.order = tied;
      this.at = 0;
      this.brewOff = true;
      this.handover = null;
      this.go('tie');
      return;
    }
    this.loser = this.players[tied[0]];
    this.go('done');
  }

  // Everybody is ready for the brew-off.
  brew() {
    if (this.step === 'tie') this.startTurn();
  }

  // Lowest first. Players with the same total stay in seat order.
  get standings() {
    return [...this.players].sort((a, b) => a.total - b.total);
  }

  pause(why = 'pause') {
    if (['tie', 'done'].includes(this.step) || this.paused) return;
    this.paused = why;
    this.tell('pause', why);
  }

  // Carrying on goes back through the level check if the tea was live, or was
  // about to be.
  resume() {
    if (!this.paused) return;
    this.paused = null;
    if (LIVE.includes(this.step)) {
      this.after = this.step;
      this.go('level');
    } else if (this.step === 'count') this.go('level');
    else this.tell('step', this.step);
  }
}
