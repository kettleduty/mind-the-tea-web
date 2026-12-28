// The rules of play. There is no screen and no sensor in here, so a whole game
// can be played by a test. Every number is in rules.js.
//
// A turn goes: pour, read, level, count, dare, pass. The tea is live in the dare
// and the pass. Taking hold of the cup ends one turn and starts the next. After the
// very last dare comes "down" (still live) and then "after" (not live).
//
// Sometimes a turn has to wait, with the tea frozen. "between" shows the bars before
// a new round. "tie" says who is in the brew-off. "hand" is for taking hold of the cup
// when whoever had it has left the game.

import { COUNT_FROM, GROUP, PENALTY, ROUNDS, TIMES } from './rules.js';
import { whole } from './slosh.js';
import { awardsFor } from './awards.js';
import { Dealer, dice, levelsFor, suits } from './deal.js';

const LIVE = ['dare', 'pass', 'down'];
const FORMAT = 1; // of a game that has been put away

// One turn for each of these players.
const lap = (players, round = null) => players.map((player) => ({ player, round }));

export class Game {
  constructor({ mode, players, rounds = ROUNDS.usual, pack, chance = dice(), tell = () => {} }) {
    this.quick = mode === 'quick';
    this.rounds = this.quick ? 1 : rounds;
    this.players = players.map(({ name, cup }) => ({ name, cup, total: 0, lastHard: false, dry: false }));
    this.tell = tell;
    this.chance = chance;
    this.dealer = new Dealer(pack, chance, players.length);
    this.tied = null;      // whoever is in the brew-off
    this.paused = null;
    this.after = null;     // the step that a level cup leads to
    this.turn = null;
    this.begun = null;     // the newest round to have had its first turn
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
    this.startTurn();
  }

  // Whoever has the cup, or is about to take it.
  get player() {
    return this.turn?.player;
  }

  get next() {
    return this.queue[0]?.player ?? null;
  }

  // Whose thumb goes on the pad.
  get taker() {
    return this.step === 'hand' ? this.player : this.next;
  }

  get isLast() {
    return !this.queue.length;
  }

  // From 1. A brew-off has none.
  get round() {
    return this.turn.round;
  }

  get brewOff() {
    return !!this.tied;
  }

  get live() {
    return !this.paused && LIVE.includes(this.step);
  }

  // Seconds for a top-up.
  get pouring() {
    return this.quick ? TIMES.quickPour : TIMES.pour;
  }

  // Seconds for the whole of this dare.
  get whole() {
    return this.quick ? TIMES.quickDare : this.dare.seconds;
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

  // `shared` is this player's half of what was lost on the way to them. Whatever the last
  // player was levelling the cup for is no business of theirs.
  nextTurn(shared = 0) {
    this.after = null;
    this.turn = {
      ...this.queue.shift(),
      ml: 0, extra: 0, shared, slop: 0, swapped: false, skipped: false, dodged: false, table: false,
    };
  }

  // They have hold of the cup.
  takeUp() {
    if (this.round > this.begun) this.go('between');
    else this.startTurn();
  }

  // The cup has left the player's hands, so what the turn cost is settled.
  endTurn() {
    const { player, round, ml, extra, shared, slop } = this.turn;
    if (slop) this.slops.push({ player, ml: slop });
    if (round && !(ml + extra + shared)) player.dry = true;
  }

  startTurn() {
    this.begun = this.round;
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
    if (this.paused) return;
    if (this.step === 'hand') {
      this.tell('taken');
      this.takeUp();
      return;
    }
    if (this.step !== 'pass') return;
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
    this.takeUp();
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
    this.go(this.settle());
  }

  // Whoever has lost the most, or a brew-off between everybody who has.
  settle() {
    const most = Math.max(...this.players.map((p) => p.total));
    const tied = this.players.filter((p) => p.total === most);
    if (tied.length > 1) {
      this.tied = tied;
      this.queue = lap(tied);
      this.handover = null;
      this.nextTurn();
      return 'tie';
    }
    [this.loser] = tied;
    this.luck = this.chance();  // picks the line at the foot of the receipt
    return 'done';
  }

  // Everybody is ready for the brew-off.
  brew() {
    if (!this.paused && this.step === 'tie') this.startTurn();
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

  // Carrying on, without anybody who is `leaving`. It goes back through the level
  // check if the tea was live, or was about to be.
  resume(leaving = []) {
    if (!this.paused) return;
    this.paused = null;
    if (leaving.length) this.leave(leaving);
    if (LIVE.includes(this.step)) {
      this.after = this.step;
      this.go('level');
    } else if (this.step === 'count') this.go('level');
    else this.tell('step', this.step);
  }

  // They take their score with them, and everybody else keeps theirs. If one of them
  // had the cup, that turn counts for nothing, and the next player takes hold of it.
  leave(leaving) {
    const stays = (player) => !leaving.includes(player);
    const both = ({ giver, taker }) => stays(giver) && stays(taker);
    const players = this.players.filter(stays);
    if (players.length < GROUP.fewest) return;
    this.players = players;
    this.dealer.people = players.length;
    this.queue = this.queue.filter(({ player }) => stays(player));
    this.tied &&= this.tied.filter(stays);
    this.slops = this.slops.filter(({ player }) => stays(player));
    this.handovers = this.handovers.filter(both);
    if (this.handover && !both(this.handover)) this.handover = null;

    const holding = stays(this.player);
    // With nobody left to play, or only one of those who tied, it is over.
    if ((this.tied && this.tied.length < 2) || (!holding && this.isLast)) {
      this.step = this.settle();
    } else if (!holding) {
      this.nextTurn();
      this.step = 'hand';
    } else {
      if (this.isLast && this.step === 'pass') this.step = 'down';
      if (this.isLast && this.after === 'pass') this.after = 'down';
      // Too few people now for this dare, so here is another.
      const facing = ['pour', 'read', 'dare'].includes(this.step) || this.after === 'dare';
      if (facing && !this.turn.skipped && !suits(this.dare, players.length)) {
        if (!this.quick && this.step !== 'pour') this.step = 'read';
        this.dealDare();
      }
    }
    this.time = 0;
  }

  // The whole game in plain words and numbers, with a seat in place of each player.
  save() {
    const seat = (player) => this.players.indexOf(player);
    const pass = ({ ml, each, giver, taker }) => ({ ml, each, giver: seat(giver), taker: seat(taker) });
    const turnOf = ({ player, ...rest }) => ({ player: seat(player), ...rest });
    const { rounds, players, begun, step, after, left, lost, dealer } = this;
    return {
      format: FORMAT,
      mode: this.quick ? 'quick' : 'round',
      rounds,
      players: players.map((player) => ({ ...player })),
      tied: this.tied?.map(seat) ?? null,
      turn: turnOf(this.turn),
      queue: this.queue.map(turnOf),
      begun, step, after, left, lost,
      dare: this.dare.id,
      used: [...dealer.used],
      last: dealer.last.id,
      chance: this.chance.state,
      handover: this.handover && pass(this.handover),
      handovers: this.handovers.map(pass),
      slops: this.slops.map(turnOf),
    };
  }

  // Picks up a game that was put away, on hold. It throws if there is anything wrong
  // with it. The step it had got to starts again from the beginning.
  static load(saved, { pack, tell }) {
    const need = (thing) => {
      if (thing === undefined) throw new Error('This is not a game that was put away');
      return thing;
    };
    need(saved.format === FORMAT || undefined);
    const game = new Game({ ...saved, pack, tell, chance: dice(need(saved.chance)) });
    const player = (seat) => need(game.players[seat]);
    const dare = (id) => need(pack.find((one) => one.id === id));
    const pass = ({ ml, each, giver, taker }) => ({ ml, each, giver: player(giver), taker: player(taker) });
    const turnOf = (turn) => ({ ...turn, player: player(turn.player) });
    const { players, begun, step, after, left, lost } = saved;
    game.players.forEach((one, seat) => Object.assign(one, players[seat]));
    Object.assign(game, {
      begun, step: need(step), after, left, lost, time: 0, paused: 'closed',
      tied: saved.tied?.map(player) ?? null,
      turn: turnOf(saved.turn),
      queue: saved.queue.map(turnOf),
      dare: dare(saved.dare),
      handover: saved.handover && pass(saved.handover),
      handovers: saved.handovers.map(pass),
      slops: saved.slops.map(turnOf),
    });
    game.dealer.used = new Set(saved.used);
    game.dealer.last = dare(saved.last);
    return game;
  }
}
