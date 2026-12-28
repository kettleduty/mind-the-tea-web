// The game on screen. The rules are in turns.js. This shows each step, says it
// aloud, and tells the rules what the phone feels.

import { FLAT, GROUP, PENALTY, TIMES, TIPPED } from './rules.js';
import { Game } from './turns.js';
import { HOUSE_BLEND, QUICK, wording } from './dares.js';
import { whole, amount } from './slosh.js';
import { Hold } from './hold.js';
import { fitName, keepWhole } from './fit.js';
import { millilitres } from './voice.js';

const SQUEEZE = [1, 0.93, 0.86, 0.79, 0.72, 0.65, 0.58, 0.5];

const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const capital = (words) => words[0].toUpperCase() + words.slice(1);

export class Play {
  constructor(root, stage, store, voice, { over, end, left }) {
    Object.assign(this, { root, stage, store, voice, over });
    this.is = Object.fromEntries([...root.querySelectorAll('[data-is]')]
      .filter((e) => e.dataset.is !== 'label')
      .map((e) => [e.dataset.is, e]));
    this.faces = [...root.querySelectorAll('[data-face]')];
    const { is } = this;
    const hold = (button, act, seconds = TIMES.hold) => new Hold(button, seconds, act, stage);
    this.holds = [
      hold(is.ready, () => this.game.ready()),
      hold(is.swap, () => this.game.swap()),
      hold(is.skip, () => { this.game.skip(); this.show(); }),
      hold(is.dodge, () => { this.game.dodge(); this.show(); }),
      hold(is.pad, () => this.game.take(this.kept), TIMES.take),
      hold(is.isdown, () => this.game.cupDown(this.kept)),
    ];
    is.skip.querySelector('[data-is="label"]').textContent += `, +${amount(PENALTY.skip)}`;
    is.dodge.querySelector('[data-is="label"]').textContent += `, +${amount(PENALTY.dodge)}`;
    is.pause.addEventListener('click', () => this.game.pause());
    is.carryon.addEventListener('click', () => {
      stage.sound.wake();
      const leaving = this.leaving;
      if (leaving.length) left(leaving);
      this.game.resume(leaving);
      this.show();
    });
    is.change.addEventListener('click', () => this.whoIsLeft());
    is.staying.addEventListener('change', () => this.countThem());
    is.endgame.addEventListener('click', () => { this.end(); end(); });
    is.brew.addEventListener('click', () => this.game.brew());
    is.moveon.addEventListener('click', () => this.game.moveOn());

    // A call, a locked phone or another app: freeze at once. The page may never come back,
    // so put the game away too.
    const away = () => {
      if (!this.game) return;
      this.game.pause();
      this.keep();
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
    addEventListener('pagehide', away);
  }

  begin({ mode, players, rounds }) {
    this.open(new Game({ mode, players, rounds, ...this.table(mode) }));
    this.game.begin();
    this.stage.start();
  }

  // A game goes on from where it was when the page closed, with the same tea gone.
  carryOn(game) {
    const { stage } = this;
    this.open(game);
    this.kept = game.lost;
    stage.fill(game.player.cup, game.lost);
    if (game.step === 'pour') stage.topUp(game.player.cup, game.pouring);
    game.resume();
    stage.start();
  }

  open(game) {
    const { stage } = this;
    this.game = game;
    this.kept = 0;
    this.fact = {};
    stage.picture.drain();
    stage.ring = -1;
    stage.onFrame = (dt) => this.frame(dt);
    stage.onSlop = () => {};
    stage.sense.forget();
  }

  // What a game is played with.
  table(mode) {
    return { pack: mode === 'quick' ? QUICK : HOUSE_BLEND, tell: (what, detail) => this.hear(what, detail) };
  }

  // The game that was going on when the page closed, unless that was too long ago.
  get waiting() {
    const { game } = this.store;
    if (!game || Date.now() - game.at > TIMES.carryOn * 1000) return null;
    try {
      return Game.load(game, this.table(game.mode));
    } catch {
      return null; // it came from an older version of this page
    }
  }

  // Puts the game away on this phone, in case the page closes.
  keep() {
    this.stirred = false;
    this.store.game = { ...this.game.save(), at: Date.now() };
    this.store.save();
  }

  end() {
    this.game = null;
    this.store.game = null;
    this.store.save();
    this.stage.stop();
    this.stage.sound.quiet = false;
    this.stage.sound.talking = false;
    this.voice.stop();
  }

  // The rules say what has just happened.
  hear(what, detail) {
    const { stage, voice } = this;
    const { game } = this;
    this.stirred = true;
    switch (what) {
      case 'pour':
        stage.topUp(detail.cup, detail.seconds);
        break;
      case 'dare':
        // Quick Round has no time to spare. Otherwise the pour goes first.
        if (game.quick || game.step === 'read') voice.say(this.dareWords(detail));
        this.show();
        break;
      case 'live':
        stage.settle();
        break;
      case 'count':
        stage.picture.ripple(0, 0, 0.8);
        stage.sound.play('spoon');
        this.show();
        break;
      case 'table':
        this.remark(`Oi, no tables.\n+${amount(PENALTY.table)}`);
        break;
      case 'taken': {
        const { width, height } = stage.picture;
        const pad = this.is.pad.getBoundingClientRect();
        const at = stage.place(pad.left + pad.width / 2, pad.top + pad.height / 2);
        if (Math.abs(at.x) < width && Math.abs(at.y) < height) stage.picture.ripple(at.x, at.y, 1);
        stage.sound.play('clink');
        break;
      }
      case 'cupDown':
        stage.sound.play('setDown');
        break;
      case 'pause':
        stage.live = false; // now, and not after the next frame
        voice.stop();
        stage.sound.hush();
        this.is.staying.hidden = true;
        this.show();
        break;
      case 'step':
        if (['pour', 'level', 'dare', 'down'].includes(detail)) stage.sense.forget();
        if (detail === 'read') voice.say(this.dareWords(game.dare));
        if (detail === 'dare') stage.sound.play('go');
        if (detail === 'pass') {
          voice.say(`Pass to ${game.next.name}.${game.turnTotal ? ` ${capital(millilitres(game.turnTotal))}.` : ''}`);
        }
        if (detail === 'hand') voice.say(`Pass to ${game.player.name}.`);
        if (detail === 'down' && game.turnTotal) voice.say(`${capital(millilitres(game.turnTotal))}.`);
        for (const hold of this.holds) hold.reset();
        if (detail === 'done') {
          this.end();
          this.over(game);
          return;
        }
        this.show();
        break;
      default:
    }
  }

  dareWords(dare) {
    return wording(dare, this.store);
  }

  // Put the right things on screen. Safe to call at any time.
  show() {
    const { game, is, stage } = this;
    if (!game?.player || !game.dare) return;
    const { step, quick, turn, player, paused } = game;
    const heading = game.after ?? step;           // what the level check leads to
    const levelling = ['level', 'count'].includes(step);
    const card = ['read', 'dare'].includes(step) || (levelling && heading === 'dare') || (quick && step === 'pour');
    const passing = ['pass', 'hand', 'down', 'after'].includes(step);
    const faces = {
      dare: card || levelling,
      pass: passing,
      between: step === 'between',
      paused: !!paused,
      tie: step === 'tie',
    };
    for (const face of this.faces) face.hidden = !faces[face.dataset.face] || (!!paused && face.dataset.face !== 'paused');
    this.root.dataset.step = step;
    this.root.classList.toggle('quick', quick);

    const reading = step === 'read';
    is.strip.hidden = !reading;
    is.card.hidden = !card;
    is.flat.hidden = step !== 'level';
    is.spirit.hidden = step !== 'level';
    is.count.hidden = step !== 'count';
    is.remark.hidden = true;
    is.round.textContent = game.brewOff ? 'Brew-off' : `Round ${game.round} of ${game.rounds}`;
    is.whose.textContent = turn.skipped ? player.name : `${player.name}, your\u00a0dare`;
    is.dare.textContent = turn.skipped ? 'Hold it flat' : this.dareWords(game.dare);
    const { handover } = game;
    is.note.hidden = !(reading && handover?.ml && handover.taker === player);
    if (!is.note.hidden) is.note.textContent = `Lost in the pass: ${amount(handover.ml)}, ${amount(handover.each)} each.`;
    is.spilled.hidden = !(step === 'dare' || (quick && step === 'pour'));
    is.spilled.classList.toggle('gone', step !== 'dare');
    is.ready.hidden = !reading;
    is.choices.hidden = !(reading || (quick && ['pour', 'dare'].includes(step)));
    is.swap.classList.toggle('gone', turn.swapped || turn.skipped);
    is.skip.classList.toggle('gone', turn.skipped);
    if (step === 'count') is.count.textContent = game.count;

    if (passing) {
      const { taker } = game;
      const hand = step === 'hand';  // whoever had the cup has gone, so there is nothing to tell
      const to = step === 'pass' || hand;
      is.passto.textContent = to ? 'Pass to' : step === 'down' ? 'Put the cup down. Gently.' : 'Cup’s down.';
      is.passto.classList.toggle('whole', !to);
      is.next.hidden = !to;
      is.pad.hidden = !to;
      is.here.hidden = !to;
      if (to) {
        const { width, height } = stage.picture;
        fitName(is.next, taker.name, { width: width - 64, one: Math.min(132, height * 0.17), two: Math.min(92, height * 0.132) });
        is.passface.style.setProperty('--name', is.next.style.fontSize);
        is.next.style.fontSize = '';
        is.here.textContent = `${taker.name}, hold\u00a0here`;
        is.pad.setAttribute('aria-label', is.here.textContent);
      }
      is.dodge.classList.toggle('gone', !game.canDodge);
      is.isdown.hidden = true;
      is.lost.textContent = `${player.name}, ${amount(game.turnTotal)}.`;
      is.total.textContent = `Total ${amount(player.total)}.`;
      is.loss.classList.toggle('gone', hand);
      is.still.textContent = to ? 'Still live. Spills are shared.' : 'Still live.';
      is.still.classList.toggle('gone', hand || step === 'after');
    }

    if (card) keepWhole(is.whose);
    if (faces.dare) this.squeeze(is.dareface);
    if (passing) this.squeeze(is.passface);

    const { drink } = this.store;
    const changing = !is.staying.hidden;
    is.why.textContent = changing ? 'Who’s still in?'
      : paused === 'dropped' ? 'Let’s pick that up. Everyone all right?' : `${capital(drink)}’s on hold.`;
    is.joining.hidden = !changing;
    is.change.hidden = changing || game.players.length <= GROUP.fewest;
    if (faces.between && !paused) this.bars();
    if (step === 'tie') {
      const { tied } = game;
      const all = tied.length === game.players.length && tied.length > 2 ? 'Everyone' : list(tied.map((p) => p.name));
      is.tied.textContent = `${all} tied on ${amount(tied[0].total)}. One more dare each. ${tied[0].name} goes first.`;
      is.brew.textContent = `Pour the ${drink}`;
    }
    this.fact = {};
    this.numbers();
    this.clear();
  }

  // Everybody in the game, with a tick to take away if they have gone.
  whoIsLeft() {
    const { staying } = this.is;
    staying.replaceChildren(...this.game.players.map(({ name, total }) => {
      const row = document.createElement('li');
      const label = Object.assign(document.createElement('label'), { className: 'switch' });
      const tick = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true });
      label.append(tick, ...[['span', name], ['b', amount(total)]].map(([kind, words]) => (
        Object.assign(document.createElement(kind), { textContent: words }))));
      row.append(label);
      return row;
    }));
    staying.hidden = false;
    this.countThem();
    this.show();
    // If they do not all fit, stop in the middle of a row, to show that there are more.
    staying.style.maxHeight = '';
    const { clientHeight: room, offsetHeight: tall, scrollHeight, children } = staying;
    if (scrollHeight <= room + 1) return;
    const middles = [...children].map((row) => row.offsetTop - children[0].offsetTop + row.offsetHeight / 2);
    staying.style.maxHeight = `${Math.max(...middles.filter((y) => y <= room)) + tall - room}px`;
  }

  // At least two have to stay.
  countThem() {
    const { staying, joining } = this.is;
    const ticks = [...staying.querySelectorAll('input')];
    const enough = ticks.filter((tick) => tick.checked).length > GROUP.fewest;
    for (const tick of ticks) tick.disabled = tick.checked && !enough;
    joining.textContent = enough ? 'Anybody new can join the next game.' : 'It takes two, so nobody else can leave.';
  }

  get leaving() {
    const ticks = this.is.staying.hidden ? [] : [...this.is.staying.querySelectorAll('input')];
    return this.game.players.filter((player, i) => ticks[i]?.checked === false);
  }

  // How everybody is doing, before a new round. The shortest bar comes first.
  bars() {
    const { game, is } = this;
    const { standings } = game;
    const most = standings.at(-1).total;
    is.coming.textContent = `Round ${game.round} of ${game.rounds}`;
    is.bars.replaceChildren(...standings.map(({ name, total }) => {
      const row = document.createElement('li');
      const [who, ml, bar] = ['span', 'b', 'i'].map((kind) => document.createElement(kind));
      who.textContent = name;
      ml.textContent = amount(total);
      bar.style.setProperty('--long', most ? total / most : 0);
      row.append(who, ml, bar);
      return row;
    }));
    this.squeeze(is.betweenface);
  }

  // On a small phone, or with long words, make things smaller until they fit.
  squeeze(face) {
    const room = face.clientHeight - parseFloat(getComputedStyle(face).paddingBottom);
    for (const part of SQUEEZE) {
      face.style.setProperty('--part', part);
      const last = [...face.children].filter((e) => e.offsetHeight).at(-1);
      if (!last || last.offsetTop + last.offsetHeight <= room + 1) return;
    }
  }

  // Tell the cup which parts of the screen have words on, so that the amount
  // that goes over is never hidden behind them.
  clear() {
    const { stage, is } = this;
    const box = (e) => (e && !e.closest('[hidden]') ? e.offsetHeight : 0);
    stage.clearTop = 60 + (box(is.card) ? is.card.offsetTop + is.card.offsetHeight - 20 : 0);
    stage.clearBottom = 60 + (box(is.foot) ? stage.picture.height - is.foot.offsetTop - 20 : 0);
  }

  remark(words) {
    const { is } = this;
    is.remark.textContent = words;
    is.remark.hidden = false;
    this.squeeze(is.dareface);
    clearTimeout(this.quiet);
    this.quiet = setTimeout(() => { is.remark.hidden = true; }, 2200);
  }

  // Runs on every frame of the cup.
  frame(dt) {
    const { game, stage, holds } = this;
    if (!game) return;
    const { sense } = stage;
    for (const hold of holds) hold.tick(dt);
    if (this.game !== game) return;

    // Tea does not count if it went over because the phone was falling, so the rules
    // hear nothing of it until that is settled.
    if (sense.lightSince === null) this.kept = stage.lost;
    else if (sense.dropped && !game.paused && !['tie', 'done'].includes(game.step)) {
      stage.slosh.lost = Math.min(stage.lost, this.kept);
      sense.forget();
      game.pause('dropped');
    }
    game.tick(dt, {
      lost: this.kept,
      level: sense.level,
      tipped: sense.tilt > TIPPED * sense.numbers.levelWithin,
      table: game.step === 'dare' && sense.putDown(),
      down: game.step === 'down' && sense.tilt < FLAT && sense.putDown(TIMES.down),
    });
    if (this.game !== game) return;
    if (this.stirred) this.keep();
    stage.live = game.live;
    stage.sound.quiet = !!game.paused;
    stage.sound.talking = this.voice.talking;
    this.numbers();
  }

  // The things that change from moment to moment.
  numbers() {
    const { game, stage, is } = this;
    const { step } = game;
    const running = step === 'dare' || (['level', 'count'].includes(step) && game.after === 'dare');
    stage.ring = running ? game.left / game.whole : -1;
    this.write(is.seconds, Math.ceil(game.left - 1e-9));
    this.write(is.ml, amount(whole(stage.lost)));
    if (step === 'pour' && game.quick && game.time > 1.2 && is.flat.hidden) {
      is.flat.hidden = false;
      is.spirit.hidden = false;
      this.squeeze(is.dareface);
    }
    if (step === 'level' || (step === 'pour' && game.quick)) this.spirit();
    if (step === 'down' && game.time > TIMES.stuck && is.isdown.hidden) {
      is.isdown.hidden = false;
      this.squeeze(is.passface);
    }
  }

  write(element, value) {
    const words = String(value);
    if (this.fact[element.dataset.is] === words) return;
    this.fact[element.dataset.is] = words;
    element.textContent = words;
  }

  // A spirit level. The bubble floats to the high side, as a real one does.
  spirit() {
    const { stage, is } = this;
    const { sense } = stage;
    const angle = (stage.turned * Math.PI) / 180;
    const { x, y, z } = sense.lean;
    const flat = Math.tan((sense.numbers.levelWithin * Math.PI) / 180) * Math.max(Math.abs(z), 0.3);
    let right = -x / flat;
    let up = -y / flat;
    const far = Math.hypot(right, up);
    if (far > 2.4) { right *= 2.4 / far; up *= 2.4 / far; }
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const px = (right * cos - up * sin) * 34;
    const py = (right * sin + up * cos) * 34;
    is.bubble.style.transform = `translate(${px.toFixed(1)}px, ${(-py).toFixed(1)}px)`;
    is.spirit.classList.toggle('flat', far <= 1);
  }
}
