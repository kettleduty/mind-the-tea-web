// Starts everything and moves between the menus and the cup.

import { NUMBERS, amount } from './slosh.js';
import { SENSING } from './sense.js';
import { Stage } from './stage.js';
import { Store, known } from './store.js';
import { Tuner } from './tune.js';
import { WhoIsIn } from './who.js';
import { Play } from './play.js';
import { Voice } from './voice.js';
import { Sound } from './sound.js';

const find = (id) => document.getElementById(id);
const named = (name) => document.querySelector(`[data-is="${name}"]`);

const PAGES = ['home', 'who', 'totals'];
const CUPS = ['tune', 'play'];
const NUMBERS_IN_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const turnsEach = (rounds) => `${NUMBERS_IN_WORDS[rounds]} ${rounds === 1 ? 'turn' : 'turns'} each`;

const store = new Store();
const voice = new Voice();
const sound = new Sound();
const stageBox = find('stage');
const stage = new Stage(stageBox, {
  numbers: known(NUMBERS, store.numbers),
  sensing: known(SENSING, store.sensing),
  sound,
});
const tuner = new Tuner(find('tune'), stage, store);
const who = new WhoIsIn(find('who'), store);
const play = new Play(find('play'), stage, store, voice, { over: gameOver, leave: () => show('who') });
let mode = 'round';

const say = (words) => {
  named('words').textContent = words;
  find('note').showModal();
};

const WHY = {
  refused: 'The phone was told not to share movement, so the tea can’t move.\n\nOn an iPhone, close Safari completely, open this page again and tap Allow when it asks.',
  none: 'This device can’t feel tilt, so the tea won’t move. Try it on an iPhone.',
  drawing: 'This browser can’t draw the tea. Try Safari on an iPhone.',
};

// Called straight from a tap, because Safari only allows movement and speech then.
async function openCup() {
  if (!stage.tea.works) {
    say(WHY.drawing);
    return false;
  }
  voice.on = store.aloud;
  sound.on = store.sound;
  voice.wake();
  sound.wake();
  const answer = await stage.sense.ask();
  if (answer === 'yes') return true;
  say(WHY[answer]);
  return false;
}

function show(screen) {
  const cup = CUPS.includes(screen);
  tuner.end();
  document.documentElement.classList.toggle('playing', cup);
  for (const page of PAGES) find(page).hidden = page !== screen;
  for (const over of CUPS) find(over).hidden = over !== screen;
  stageBox.hidden = !cup;
  if (screen === 'who') who.open(mode);
  if (screen === 'home') named('turns').textContent = turnsEach(store.rounds);
  if (screen === 'tune') tuner.begin();
  if (!cup) scrollTo(0, 0);
}

let opening = false;
async function startGame() {
  if (opening) return;
  opening = true;
  const ready = await openCup();
  opening = false;
  if (!ready) return;
  show('play');
  play.begin({ mode, players: who.players, rounds: store.rounds });
}

function gameOver(game) {
  store.played = true;
  store.save();
  named('result').textContent = `${game.loser.name} makes the ${store.drink}.`;
  named('played').textContent = game.quick ? 'Quick Round' : `The Round, ${turnsEach(game.rounds).toLowerCase()}`;
  named('totals').replaceChildren(...game.standings.map((player) => {
    const row = document.createElement('li');
    const name = document.createElement('span');
    const total = document.createElement('b');
    name.textContent = player.name;
    total.textContent = amount(player.total);
    row.append(name, total);
    row.classList.toggle('last', player === game.loser);
    return row;
  }));
  show('totals');
}

function pickDrink(drink) {
  store.drink = drink;
  store.save();
  stage.picture.drink = drink;
  document.documentElement.dataset.drink = drink;
  const last = drink === 'coffee' ? 'the Coffee' : 'the Tea';
  document.title = `Mind ${last}`;
  named('name').replaceChildren('Mind', document.createElement('br'), last);
  named('tagline').textContent = `Loser makes the ${drink}.`;
  named('tune-name').textContent = `Tune the ${drink}`;
  named('pour').textContent = `Pour the ${drink}`;
  document.querySelectorAll('input[name="drink"]').forEach((dot) => { dot.checked = dot.value === drink; });
}

document.querySelectorAll('input[name="drink"]').forEach((dot) => {
  dot.addEventListener('change', () => pickDrink(dot.value));
});
document.querySelectorAll('[data-go]').forEach((button) => {
  button.addEventListener('click', async () => {
    const to = button.dataset.go;
    if (to === 'tune' && !(await openCup())) return;
    show(to);
  });
});
document.querySelectorAll('[data-mode]').forEach((button) => {
  button.addEventListener('click', () => { mode = button.dataset.mode; show('who'); });
});
named('pour').addEventListener('click', startGame);
named('again').addEventListener('click', startGame);

pickDrink(store.drink);
show('home');
sound.prepare();
