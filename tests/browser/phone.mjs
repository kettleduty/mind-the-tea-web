// A pretend iPhone: the real page in a real browser, with made-up hands, touches
// that work like fingers, a clock that can be run fast, and a note of whatever
// is said aloud. It runs in Chromium, or in Safari's engine with ENGINE=safari.

import { ENGINES, stopEngines } from './engines.mjs';
import { layoutFaults } from './layout.mjs';
import { serve } from './server.mjs';

// One website for all the phones, however many are asked for at once, and one for each
// other folder that has a page in it.
const sites = new Map();

const wait = (ms) => new Promise((ready) => { setTimeout(ready, ms); });

export async function stop() {
  for (const site of sites.values()) (await site).close();
  sites.clear();
  await stopEngines();
}

// Runs in the page before anything else. Playwright's own clock waits about 4 ms
// for every tick; this one plays a minute in a second.
const fastClock = () => {
  const FRAME = 1000 / 60;
  let now = 100;
  let id = 1;
  let frames = [];
  const timers = new Map();
  const add = (f, ms, args, every) => {
    timers.set(id, { at: now + Math.max(0, Number(ms) || 0), f, args, every });
    return id++;
  };
  performance.now = () => now;
  window.setTimeout = (f, ms, ...args) => add(f, ms, args);
  window.setInterval = (f, ms, ...args) => add(f, ms, args, Math.max(1, Number(ms) || 0));
  window.clearTimeout = (n) => timers.delete(n);
  window.clearInterval = (n) => timers.delete(n);
  window.requestAnimationFrame = (f) => { frames.push({ id, f }); return id++; };
  window.cancelAnimationFrame = (n) => { frames = frames.filter((x) => x.id !== n); };
  const safely = (f, ...args) => {
    try { f(...args); } catch (error) { queueMicrotask(() => { throw error; }); }
  };
  window.run = async (ms) => {
    const end = now + ms;
    while (now < end - 1e-6) {
      const frame = (Math.floor(now / FRAME + 1e-6) + 1) * FRAME;
      let next = Math.min(end, frame);
      for (const t of timers.values()) if (t.at < next) next = Math.max(now, t.at);
      now = next;
      for (const [n, t] of [...timers].sort((a, b) => a[1].at - b[1].at || a[0] - b[0])) {
        if (t.at > now || !timers.has(n)) continue;
        if (t.every) t.at += t.every;
        else timers.delete(n);
        safely(t.f, ...t.args);
      }
      if (now >= frame - 1e-6) {
        const due = frames;
        frames = [];
        for (const { f } of due) safely(f, now);
      }
      // Let anything that was promised happen.
      for (let i = 0; i < 6; i++) await null;
    }
  };
};

// Also runs in the page first: luck, the sensors, the voice, and what was saved.
const pretend = ({ permission, sensor, iPhone, asks, store, luck }) => {
  // The same luck deals the same dares.
  Math.random = () => { luck = (luck * 16807) % 2147483647; return luck / 2147483647; };
  if (store && !sessionStorage.seeded) {
    localStorage.setItem('mind-the-tea', JSON.stringify(store));
    sessionStorage.seeded = 'yes';
  }
  // Drawing without a graphics chip is slow, so only draw for a picture.
  window.drawing = false;
  const draw = WebGL2RenderingContext.prototype.drawArrays;
  WebGL2RenderingContext.prototype.drawArrays = function (...args) {
    if (window.drawing) draw.apply(this, args);
  };

  if (iPhone) window.GestureEvent = class {};
  if (asks) DeviceMotionEvent.requestPermission = async () => permission;
  else delete DeviceMotionEvent.requestPermission;

  window.said = [];
  speechSynthesis.speak = (line) => {
    window.said.push(line.text);
    setTimeout(() => line.onend?.({}), 600);
  };
  speechSynthesis.cancel = () => {};

  // An iPhone lying flat reads -9.81, and every other phone +9.81.
  const sign = 9.81 * (iPhone ? 1 : -1);
  const vector = ([x, y, z]) => ({ x: x * sign, y: y * sign, z: z * sign });
  window.hand = () => ({ pull: [0, 0, -1] });
  window.feel = () => {
    if (!sensor) return;
    const { pull, own = [0, 0, 0], spin = 0 } = window.hand(performance.now() / 1000);
    window.dispatchEvent(new DeviceMotionEvent('devicemotion', {
      accelerationIncludingGravity: vector(pull),
      acceleration: vector(own),
      rotationRate: { alpha: spin, beta: 0, gamma: 0 },
      interval: 0.016,
    }));
  };
};

export async function phone({
  engine = process.env.ENGINE ?? 'chrome',
  folder = undefined,                         // where the page is, if it is not this one
  width = 402, height = 714, scale = 1,       // Safari's page on an iPhone 17 Pro
  permission = 'granted', sensor = true, iPhone = true, asks = iPhone,
  store = null, reduce = false, safe = null,  // safe: points under the camera, and over the home bar
  luck = 1,                                   // any whole number from 1
} = {}) {
  if (!sites.has(folder)) sites.set(folder, serve(folder));
  const { evaluate, finger, picture, reload, errors, close } = await ENGINES[engine]({
    url: `${(await sites.get(folder)).url}/`, width, height, scale, reduce, safe,
    script: `(${fastClock})();\n(${pretend})(${JSON.stringify({ permission, sensor, iPhone, asks, store, luck })});`,
  });
  // The page says which drink it is for once it is ready.
  const ready = async () => {
    while (!await evaluate(() => document.documentElement.dataset.drink)) await wait(20);
    await evaluate(() => { setInterval(window.feel, 1000 / 60); });
  };
  await ready();

  const run = (ms) => evaluate((ms) => window.run(ms), ms);
  const step = () => evaluate(() => (
    document.getElementById('stage').hidden ? 'menu' : document.getElementById('play').dataset.step));
  return {
    evaluate, errors, run, step, finger,
    // Closes the page and opens it again, with nothing but what it kept on the phone.
    reopen: async () => { await reload(); await ready(); },
    // How the phone is held: a function of the seconds since now, and any data it
    // needs, that gives { pull, own, spin } in g and in degrees a second.
    hand: (how, data) => evaluate(([how, data]) => {
      const from = performance.now() / 1000;
      const move = new Function(`return ${how}`)();
      window.hand = (now) => move(now - from, data);
    }, [how.toString(), data]),
    touch: async (selector, ms = 0) => {
      const at = await evaluate((selector) => {
        const box = document.querySelector(selector)?.getBoundingClientRect();
        return box?.width ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null;
      }, selector);
      if (!at) throw new Error(`not on screen: ${selector}`);
      await finger(at);
      if (ms) await run(ms);
      await finger(null);
    },
    until: async (want, limit = 60000) => {
      for (let t = 0; t < limit; t += 100) {
        if ((await step()) === want) return;
        await run(100);
      }
      throw new Error(`never got to ${want}, stuck at ${await step()} ${errors.join(' | ')}`);
    },
    // Quick changes to the page's own style run on the real clock, and so does a scroll.
    settled: async () => {
      const at = () => evaluate(() => scrollY);
      for (let last = NaN, now = await at(); now !== last;) {
        last = now;
        await wait(250);
        now = await at();
      }
    },
    async shot(file, whole) {
      await this.settled();
      await evaluate(() => { window.drawing = true; });
      // Safari's engine shows each drawing when the next one is made.
      for (let i = 0; i < 3; i++) { await run(17); await wait(50); }
      await picture(file, whole);
      await evaluate(() => { window.drawing = false; });
    },
    faults: () => evaluate(layoutFaults),
    said: () => evaluate(() => window.said.splice(0).filter((words) => words.trim())),
    close,
  };
}

export const inGame = (name) => `#play [data-is="${name}"]`;

// Ways that people hold a phone.
export const HANDS = {
  flat: () => ({ pull: [0, 0, -1] }),
  // Steady, for a person: a slow sway with a tremble on top.
  steady: (t) => ({
    pull: [
      0.018 * Math.sin(t * 2.1) + 0.006 * Math.sin(t * 9 + 1) + 0.004 * Math.sin(t * 57),
      0.016 * Math.sin(t * 1.7 + 2) + 0.006 * Math.sin(t * 8) + 0.004 * Math.sin(t * 61),
      -1,
    ],
    spin: 4 + 3 * Math.sin(t * 7),
  }),
  table: (t) => ({
    pull: [0.0004 * Math.sin(t * 90), 0.0004 * Math.cos(t * 77), -1.008],
    own: [0, 0, -0.008],
    spin: 0.08,
  }),
  // One quick tip or shove, and then steady.
  jolt: (t, [x, y, seconds]) => ({ pull: t < seconds ? [x, y, -1] : [0.01 * Math.sin(t * 5), 0, -1], spin: 9 }),
  falling: (t) => ({ pull: t < 0.3 ? [0.05, 0.02, -0.04] : [0, 0, -1], spin: 30 }),
};
