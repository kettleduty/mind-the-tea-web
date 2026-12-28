// The two browsers that the pretend iPhone can be: Chromium, and WebKit, which is
// the engine inside Safari. Each one opens the page with a script already run,
// and gives back the same few things: evaluate, finger, picture, reload, errors and close.

import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

let chromium = null;
let webkit = null;

export async function stopEngines() {
  const [browser, driver] = await Promise.all([chromium, webkit]);
  chromium = null;
  webkit = null;
  await browser?.close();
  driver?.stop();
}

/* Chromium, through Playwright */

const startChromium = () => createRequire(import.meta.url)('playwright').chromium.launch({
  // Without the last one, Chromium on Linux rounds letters to whole pixels. Phones don't.
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--font-render-hinting=none'],
});

async function chrome({ url, width, height, scale, reduce, safe, script }) {
  chromium ??= startChromium();
  const context = await (await chromium).newContext({
    viewport: { width, height }, deviceScaleFactor: scale, hasTouch: true, isMobile: true,
    locale: 'en-GB', reducedMotion: reduce ? 'reduce' : 'no-preference',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (line) => { if (line.type() === 'error') errors.push(line.text()); });
  page.on('request', (request) => {
    if (!request.url().startsWith(url)) errors.push(`asked for ${request.url()}`);
  });
  await page.addInitScript(script);
  const remote = await context.newCDPSession(page);
  if (safe) {
    const [top, bottom] = safe;
    await remote.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, topMax: top, bottom, bottomMax: bottom } });
  }
  await page.goto(url);
  return {
    errors,
    evaluate: (code, given) => page.evaluate(code, given),
    // Real touches, sent the way a finger would send them.
    finger: (at) => remote.send('Input.dispatchTouchEvent', { type: at ? 'touchStart' : 'touchEnd', touchPoints: at ? [{ ...at, id: 1 }] : [] }),
    picture: (file, whole = false) => page.screenshot({ path: file, fullPage: whole }),
    reload: () => page.reload(),
    close: () => context.close(),
  };
}

/* WebKit, through safari.py */

const NEEDS = 'Safari’s engine needs Linux with: apt install gir1.2-webkit2-4.1 python3-gi python3-gi-cairo xvfb';

function startWebKit(scale) {
  const python = ['python3', 'python3.12', 'python3.13', 'python3.14'].map((name) => `/usr/bin/${name}`)
    .find((name) => spawnSync(name, ['-c', 'import gi, cairo']).status === 0);
  if (!python) throw new Error(NEEDS);
  const driver = spawn('xvfb-run', ['-a', '-s', '-screen 0 3000x3000x24', python, fileURLToPath(new URL('safari.py', import.meta.url))], {
    env: { ...process.env, GDK_SCALE: String(scale), GDK_BACKEND: 'x11', LIBGL_ALWAYS_SOFTWARE: '1', NO_AT_BRIDGE: '1', no_proxy: '127.0.0.1' },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const waiting = new Map();
  let orders = 0;
  createInterface({ input: driver.stdout }).on('line', (line) => {
    if (!line.startsWith('{"n": ')) return; // the graphics software talks to itself
    const { n, value, error } = JSON.parse(line);
    const [done, failed] = waiting.get(n);
    waiting.delete(n);
    if (error) failed(new Error(error));
    else done(value);
  });
  const ended = () => { for (const [, failed] of waiting.values()) failed(new Error(`Safari’s engine stopped. ${NEEDS}`)); };
  driver.on('error', ended).on('exit', ended);
  return {
    scale,
    ask: (what) => new Promise((done, failed) => {
      waiting.set(++orders, [done, failed]);
      driver.stdin.write(`${JSON.stringify({ n: orders, ...what })}\n`);
    }),
    stop: () => driver.stdin.end(),
  };
}

// An iPhone has these, and WebKit on Linux does not.
const iPhoneOnly = ({ width, height, reduce }) => {
  window.DeviceMotionEvent ??= class extends Event {
    constructor(name, readings) { Object.assign(super(name), readings); }
  };
  window.speechSynthesis ??= { getVoices: () => [], resume() {} };
  window.SpeechSynthesisUtterance ??= class { constructor(text) { this.text = text; } };
  Object.defineProperties(screen, { width: { get: () => width }, height: { get: () => height } });
  const { matchMedia } = window;
  window.matchMedia = (query) => (/reduced-motion/.test(query) ? { matches: reduce } : matchMedia.call(window, query));
  window.errors = [];
  addEventListener('error', (e) => window.errors.push(e.message));
  addEventListener('unhandledrejection', (e) => window.errors.push(String(e.reason)));
};

// How an iPhone draws plain controls before the page's own style is added. Safari
// on a Mac or on Linux starts from something else.
const IPHONE = `
  input, select, textarea, button { margin: 0; border-radius: 5px; font: 11px system-ui; line-height: normal; }
  input, textarea { padding: 0.2em 0.5em 0.3em; border: 1px solid #8a8a8e; color: #000; background: #fff; }
  textarea { padding-block: 2px; }
  button { padding: 0 6px; border: 1px solid #4c4c4c; color: #007aff; background: #e9e9eb; }
  button:disabled, select:disabled { color: #c5c5c7; background: #f2f2f2; }
  select { padding: 0 0.4em; border: 1px solid #4c4c4c; color: #007aff; background: #e9e9eb; }
  input:is([type="radio"], [type="checkbox"]) { box-sizing: border-box; width: 16px; height: 16px; margin: 3px 2px; padding: 0; border: 0; }
  input[type="range"] { margin: 2px; padding: 0; border: 0; color: #909090; }
`;

// The camera and the home bar, which only a real iPhone reports.
const insets = async ([top, bottom]) => {
  const link = document.querySelector('link[rel="stylesheet"]');
  const words = await (await fetch(link.href)).text();
  const style = document.createElement('style');
  style.textContent = words.replace(/env\(safe-area-inset-(\w+)\)/g, (_, side) => `${{ top, bottom }[side] ?? 0}px`);
  link.replaceWith(style);
};

let phones = 0;

async function safari({ url, width, height, scale, reduce, safe, script }) {
  webkit ??= startWebKit(scale);
  if (webkit.scale !== scale) throw new Error('Safari’s engine draws every phone at the same scale');
  const { ask } = webkit;
  const name = String(phones++);
  const errors = [];
  const evaluate = async (code, given = null) => {
    const value = await ask({ do: 'script', name, code: code.toString(), given });
    errors.push(...await ask({ do: 'script', name, code: '() => window.errors.splice(0)', given: null }));
    return value;
  };
  await ask({
    do: 'open', name, url, width, height, style: IPHONE,
    script: `(${iPhoneOnly})(${JSON.stringify({ width, height, reduce })});\n${script}`,
  });
  const settle = () => (safe ? evaluate(insets, safe) : null);
  await settle();
  return {
    errors,
    evaluate,
    finger: (at) => evaluate((at) => {
      const how = { bubbles: true, cancelable: true, view: window, detail: 1, ...window.touching };
      if (at) {
        window.touching = { clientX: at.x, clientY: at.y };
        window.under = document.elementFromPoint(at.x, at.y);
        Object.assign(how, window.touching);
      }
      const finger = { ...how, pointerId: 1, pointerType: 'touch', isPrimary: true };
      window.under.dispatchEvent(new PointerEvent(at ? 'pointerdown' : 'pointerup', finger));
      if (!at && window.under.isConnected) window.under.dispatchEvent(new MouseEvent('click', how));
    }, at),
    picture: (file, whole = false) => ask({ do: 'picture', name, file, whole }),
    reload: async () => { await ask({ do: 'reload', name }); await settle(); },
    close: () => ask({ do: 'close', name }),
  };
}

export const ENGINES = { chrome, safari };
