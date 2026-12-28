// Every number in the rules, in one place: the times, the penalties, how hard each
// round is, and the size of a group. After a playtest, change them here and nowhere
// else. The app keeps the same ones in Rules.swift, and its tests compare the two.
//
// How the tea moves is in slosh.js, and what counts as level, put down or dropped is
// in sense.js. The tuning panel has a slider for each of those.

// Seconds.
export const TIMES = Object.freeze({
  pour: 1.5,         // a top-up
  quickPour: 1,      // the same in Quick Round, with the level check inside it
  quickDare: 5,      // a dare in Quick Round. The others say how long they last
  count: 0.8,        // each of 3, 2, 1
  hold: 0.6,         // holding a button down in the middle of a game
  take: 1,           // holding the pad, which takes the cup
  down: 1,           // flat and still, before the last cup counts as put down
  stuck: 8,          // until “It’s down” offers to do that instead
  after: 3,          // left for “Didn’t do it” once the last cup is down
  between: 4,        // the bars between rounds
  receipt: 3,        // until the receipt has printed and the stamp has landed
  carryOn: 3600,     // how long a game waits for you if the page closes in the middle of it
  slop: 0.4,         // a longer gap than this, and the next drop starts another slop
});

// Millilitres.
export const PENALTY = Object.freeze({ skip: 10, table: 10, dodge: 20 });

export const COUNT_FROM = 3;

// Degrees from flat that still count as put down, because tables slope.
export const FLAT = 15;
// Tipping this many times further than level allows starts 3, 2, 1 again.
export const TIPPED = 2;

// The levels of dare in each round. A game of one round is the first and the last
// at once, so it uses all three.
export const LEVELS = Object.freeze({
  only: ['easy', 'medium', 'hard'],
  first: ['easy', 'medium'],
  middle: ['easy', 'medium', 'hard'],
  last: ['medium', 'hard'],
  brewOff: ['hard'],
});

// On the receipt: how many awards there may be, and how many people may share the one
// for steadiest hands.
export const AWARDS = Object.freeze({ most: 3, shared: 2 });

// Whoever loses this many games running with the same group is offered an easier cup.
export const LOSSES = 2;

export const GROUP = Object.freeze({ fewest: 2, most: 10, usual: 4 });
export const ROUNDS = Object.freeze({ choices: [1, 3, 5], usual: 3 });
