// Starts everything and moves between the menu and the cup.

import { NUMBERS } from './slosh.js';
import { SENSING } from './sense.js';
import { Stage } from './stage.js';
import { Store, known } from './store.js';
import { Tuner } from './tune.js';

const find = (id) => document.getElementById(id);
const named = (name) => document.querySelectorAll(`[data-is="${name}"]`);

const store = new Store();
const stageBox = find('stage');
const stage = new Stage(stageBox, {
  numbers: known(NUMBERS, store.numbers),
  sensing: known(SENSING, store.sensing),
});
const tuner = new Tuner(find('tune'), stage, store);

const say = (words) => {
  document.querySelector('[data-is="words"]').textContent = words;
  find('note').showModal();
};

const WHY = {
  refused: 'Safari was told not to share movement, so the tea can’t move.\n\nClose Safari completely, open this page again and tap Allow when it asks.',
  none: 'This device can’t feel tilt, so the tea won’t move. Try it on an iPhone.',
  drawing: 'This browser can’t draw the tea. Try Safari on an iPhone.',
};

// Called straight from a tap, because Safari only asks about movement then.
async function openCup() {
  if (!stage.tea.works) {
    say(WHY.drawing);
    return false;
  }
  const answer = await stage.sense.ask();
  if (answer === 'yes') return true;
  say(WHY[answer]);
  return false;
}

function show(screen) {
  const cup = screen === 'tune';
  if (!cup) tuner.end();
  document.documentElement.classList.toggle('playing', cup);
  stageBox.hidden = !cup;
  find('home').hidden = cup;
  find('tune').hidden = screen !== 'tune';
  if (screen === 'tune') tuner.begin();
  else scrollTo(0, 0);
}

function pickDrink(drink) {
  store.drink = drink;
  store.save();
  stage.picture.drink = drink;
  const last = drink === 'coffee' ? 'the Coffee' : 'the Tea';
  document.title = `Mind ${last}`;
  named('name').forEach((e) => e.replaceChildren('Mind', document.createElement('br'), last));
  named('tagline').forEach((e) => { e.textContent = `Loser makes the ${drink}.`; });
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

pickDrink(store.drink);
