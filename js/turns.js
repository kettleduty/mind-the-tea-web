// The rules of play. There is no screen and no sensor in here, so a whole game
// can be played by a test. Every number is in rules.js.
//
// A turn goes: pour, read, level, count, dare, pass. The tea is live in the dare
// and the pass. Taking hold of the cup ends one turn and starts the next, after a
// look at the bars ("between") if that is also a new round. After the very last
// dare comes "down" (still live) and then "after" (not live).

import { COUNT_FROM, PENALTY, ROUNDS, TIMES } from './rules.js';
import { whole } from './slosh.js';
import { awardsFor } from './awards.js';
import { Dealer, dice, levelsFor } from './deal.js';

const LIVE = ['dare', 'pass', 'down'];

// One turn for each of these players.
const lap = (players, round = null) => players.map((player) => ({ player, round }));

export class Game {
  constructor({ mode, players, rounds = ROUNDS.usual, pack, chance = dice(), tell = () => {} }) {
    this.quick = mode === 'quick';
    this.rounds = this.quick ? 1 : rounds;
    this.players = players.map(({ name, cup }) => ({ name, cup, total: 0, lastHard: false, dry: false }));
    this.tell = tell;
    this.chance = chance;
    this.dealer = new Dealer(pack.filter((d) => (d.minPlayers ?? 2) <= players.length), chance);
    this.brewOff = false;
    this.paused = null;
    this.turn = null;
    this.lost = 0;         // millilitres gone from this cup, as far as the rules have seen
    this.slop = null;      // the one going over now
    this.handover = null;  // the last pass
    this.handovers = [];   // every pass that lost some, and everybody's biggest slop in
    this.slops = [];       // each of their turns, for the awards
    // The turns that come after this one.
    this.queue = Array.from({ length: this.rounds }, (_, i) => lap(this.players, i + 1)).flat();
  }

  begin() {
    this.nextTurn();
  }

  get player() {
    return this.turn?.player;
  }

  get next() {
    return this.queue[0]?.player ?? null;
  }

  get isLast() {
    return !this.queue.length;
  }

  // From 1. A brew-off has none.
  get round() {
    return this.turn.round;
  }

  get live() {
    return !this.paused && LIVE.includes(this.step);
  }

  // Seconds for a top-up.
  get pouring() {
    return this.quick ? TIMES.quickPour : TIMES.pour;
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

  // The cup has a new player. The bars come first if they start a new round.
  // `shared` is their half of what was lost on the way.
  nextTurn(shared = 0) {
    const last = this.turn?.round;
    this.turn = {
      ...this.queue.shift(), ml: 0, extra: 0, shared, slop: 0, swapped: false, skipped: false, dodged: false, table: false,
    };
    if (last && this.round > last) this.go('between');
    else this.startTurn();
  }

  // The cup has left the player's hands, so what the turn cost is settled.
  endTurn() {
    const { player, round, ml, extra, shared, slop } = this.turn;
    if (slop) this.slops.push({ player, ml: slop });
    if (round && !(ml + extra + shared)) player.dry = true;
  }

  startTurn() {
    this.lost = 0;
    this.slop = null;
    this.step = 'pour';
    this.time = 0;
    this.tell('pour', { cup: this.player.cup, seconds: this.pouring });
    this.tell('step', 'pour');
    this.dealDare();
  }

  dealDare() {
    const { player } = this;
    if (this.quick) this.dare = this.dealer.deal();
    else if (this.brewOff) this.dare = this.dealer.dealForBrewOff();
    else {
      this.dare = this.dealer.deal({
        levels: levelsFor(this.round, this.rounds),
        noHard: player.lastHard,
      });
    }
    this.whole = this.quick ? TIMES.quickDare : this.dare.seconds;
    this.left = this.whole;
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
        if (this.time < this.pouring) break;
        if (!this.quick) this.go('read');
        else if (level) this.goLive('dare');
        break;
      case 'level':
        if (!level) break;
        if (this.quick) this.goLive(this.after);
        else {
          this.count = COUNT_FROM;
          this.go('count');
          this.tell('count', COUNT_FROM);
        }
        break;
      case 'count': {
        // Starting on a slope would not be fair, so begin again.
        if (tipped) {
          this.go('level');
          break;
        }
        const n = COUNT_FROM - Math.floor(this.time / TIMES.count + 1e-9);
        if (n < 1) this.goLive(this.after);
        else if (n !== this.count) {
          this.count = n;
          this.tell('count', n);
        }
        break;
      }
      case 'dare':
        this.watch(lost, dt);
        this.left = Math.max(0, this.left - dt);
        if (table && !this.turn.table) {
          this.turn.table = true;
          this.charge(PENALTY.table);
          this.tell('table');
        }
        if (this.left <= 0) this.dareOver(lost);
        break;
      case 'pass':
        this.lost = lost;
        this.slop = null;
        break;
      case 'down':
        this.watch(lost, dt);
        if (down) this.cupDown(lost);
        break;
      case 'after':
        if (this.time >= TIMES.after) this.finish();
        break;
      case 'between':
        if (this.time >= TIMES.between) this.startTurn();
        break;
      default:
    }
  }

  // The most that goes over in one go. It is the number that pops up beside the spot,
  // so it counts whole millilitres in the same way.
  watch(lost, dt) {
    if (lost > this.lost) {
      this.slop ??= { from: whole(this.lost) };
      this.slop.gap = 0;
      this.turn.slop = Math.max(this.turn.slop, whole(lost) - this.slop.from);
    } else if (this.slop) {
      this.slop.gap += dt;
      if (this.slop.gap > TIMES.slop) this.slop = null;
    }
    this.lost = lost;
  }

  // Everybody has seen the bars.
  moveOn() {
    if (!this.paused && this.step === 'between') this.startTurn();
  }

  goLive(step) {
    this.after = null;
    this.slop = null;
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

  // One free swap a turn. In Quick Round the ring starts again.
  swap() {
    if (!this.canChange || this.turn.swapped) return;
    this.turn.swapped = true;
    this.dealDare();
  }

  // Refusing has a price, and never gets rid of the cup any sooner. In The Round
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
    this.turn.shared += each;
    this.handover = { ml, each, giver, taker };
    if (ml) this.handovers.push(this.handover);
    this.endTurn();
    this.tell('taken', this.handover);
    this.nextTurn(each);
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
    this.endTurn();
    const most = Math.max(...this.players.map((p) => p.total));
    const tied = this.players.filter((p) => p.total === most);
    if (tied.length > 1) {
      this.queue = lap(tied);
      this.brewOff = true;
      this.handover = null;
      this.go('tie');
      return;
    }
    [this.loser] = tied;
    this.luck = this.chance();  // picks the line at the foot of the receipt
    this.go('done');
  }

  // Everybody is ready for the brew-off.
  brew() {
    if (this.step === 'tie') this.nextTurn();
  }

  // Lowest first. Players with the same total stay in seat order.
  get standings() {
    return [...this.players].sort((a, b) => a.total - b.total);
  }

  get awards() {
    return awardsFor(this);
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
