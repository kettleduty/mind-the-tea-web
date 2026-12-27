// A pretend iPhone: the real page in a real browser, with made-up hands, touches
// that work like fingers, a clock that can be run fast, and a note of whatever
// is said aloud. Needs Playwright and its Chromium.

import { createRequire } from 'node:module';
import { serve } from './server.mjs';
import { layoutFaults } from './layout.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');

// One browser for all the phones, however many are asked for at once.
let shared = null;
const start = () => {
  shared ??= Promise.all([
    serve(),
    chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }),
  ]);
  return shared;
};

export async function stop() {
  if (!shared) return;
  const [site, browser] = await shared;
  shared = null;
  await browser.close();
  site.close();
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

// Also runs in the page first: the sensors, the voice, and what was saved.
const pretend = ({ permission, sensor, iPhone, asks, store }) => {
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
  width = 402, height = 714, scale = 1,       // Safari's page on an iPhone 17 Pro
  permission = 'granted', sensor = true, iPhone = true, asks = iPhone,
  store = null, reduce = false, safe = null,  // safe: points under the camera, and over the home bar
} = {}) {
  const [site, browser] = await start();
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: scale, hasTouch: true, isMobile: true,
    locale: 'en-GB', reducedMotion: reduce ? 'reduce' : 'no-preference',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (line) => { if (line.type() === 'error') errors.push(line.text()); });
  page.on('request', (request) => {
    if (!request.url().startsWith(site.url)) errors.push(`asked for ${request.url()}`);
  });
  await page.addInitScript(fastClock);
  await page.addInitScript(pretend, { permission, sensor, iPhone, asks, store });
  const remote = await context.newCDPSession(page);
  if (safe) {
    const [top, bottom] = safe;
    await remote.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, topMax: top, bottom, bottomMax: bottom } });
  }
  await page.goto(`${site.url}/`);
  await page.evaluate(() => { setInterval(window.feel, 1000 / 60); });

  const run = (ms) => page.evaluate((ms) => window.run(ms), ms);
  const step = () => page.evaluate(() => (
    document.getElementById('stage').hidden ? 'menu' : document.getElementById('play').dataset.step));
  return {
    page, errors, run, step,
    // How the phone is held: a function of the seconds since now, and any data it
    // needs, that gives { pull, own, spin } in g and in degrees a second.
    hand: (how, data) => page.evaluate(([how, data]) => {
      const from = performance.now() / 1000;
      const move = new Function(`return ${how}`)();
      window.hand = (now) => move(now - from, data);
    }, [how.toString(), data]),
    // Real touches, sent the way a finger would send them.
    touch: async (selector, ms = 0) => {
      const box = await page.locator(selector).first().boundingBox();
      if (!box) throw new Error(`not on screen: ${selector}`);
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
      await remote.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
      if (ms) await run(ms);
      await remote.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
    until: async (want, limit = 60000) => {
      for (let t = 0; t < limit; t += 100) {
        if ((await step()) === want) return;
        await run(100);
      }
      throw new Error(`never got to ${want}, stuck at ${await step()} ${errors.join(' | ')}`);
    },
    // Quick changes to the page's own style run on the real clock, so wait for them.
    shot: async (file) => {
      await page.waitForTimeout(250);
      await page.evaluate(() => { window.drawing = true; });
      await run(34);
      await page.screenshot({ path: file });
      await page.evaluate(() => { window.drawing = false; });
    },
    faults: () => page.evaluate(layoutFaults),
    said: () => page.evaluate(() => window.said.splice(0).filter((words) => words.trim())),
    close: () => context.close(),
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
