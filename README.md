# Mind the Tea: the web page

Open <https://kettleduty.github.io/mind-the-tea-web/> in Safari on an iPhone. The phone is a cup of tea, full to the brim, and the page draws it.

It is for tuning how the tea moves and for trying out the game. Everything runs on the phone. Nothing is collected or sent.

## What is in here

| File | What it does |
| --- | --- |
| `js/slosh.js` | The sum that moves the tea, and every number behind it |
| `js/sense.js` | What the phone feels: tilt, stillness, a drop |
| `js/picture.js` | Turns the sum into what is drawn |
| `js/tea.js`, `js/sharp.js` | Draws it on the graphics chip, as sharply as the phone can manage |
| `js/stage.js` | Runs all of that on every frame |
| `js/turns.js` | The rules: turns, passes, penalties, ties |
| `js/dares.js`, `js/deal.js` | The dares, and how they are dealt |
| `js/play.js` | The game on screen, with `hold.js`, `fit.js` and `voice.js` |
| `js/sound.js`, `js/samples.js` | Plays the sounds, all of them worked out from scratch |
| `js/who.js` | “Who’s in?” |
| `js/tune.js` | The panel of sliders |
| `icons/`, `manifest.webmanifest` | For adding the page to the Home Screen |
| `tests/` | Checks that need no phone |

## Checking it

```
node --test 'tests/*.test.mjs'
```

Those need nothing but Node. The ones in `tests/browser/` open the real page on a pretend iPhone, so they need [Playwright](https://playwright.dev) and its Chromium too:

```
node tests/browser/games.mjs 1 12
node tests/browser/screens.mjs a-folder 402x714 round tea
node tests/browser/phone-tests.mjs
```

The first plays random games, keeps its own score and checks that nothing overlaps. The second takes a picture of every screen. The third acts out the tests that people do by hand: still on a table, a shove, a tip, and changing hands.

## Before each commit

```
node tools/stamp.mjs
```

This gives the files fresh addresses, so that a phone never mixes old parts with new ones.

The titles use [Caprasimo](https://github.com/docrepair-fonts/caprasimo-fonts), under the SIL Open Font Licence. Its text is in `fonts/`.
