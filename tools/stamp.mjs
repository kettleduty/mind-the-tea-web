// Gives every file a fresh address when anything changes, so that a phone never
// mixes an old part of the page with a new one. Run it before each commit:
//   node tools/stamp.mjs
// With --check it changes nothing, and fails if a stamp is out of date.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (name) => readFileSync(new URL(name, root));
const modules = readdirSync(new URL('js/', root)).filter((f) => f.endsWith('.js')).sort().map((f) => `js/${f}`);

const page = read('index.html').toString();
// The page's own words count too, but not the stamps inside it.
const bare = page
  .replace(/\?v=[0-9a-f]+/g, '')
  .replace(/<script type="importmap">[^]*?<\/script>\n/, '')
  .replace(/Version \d+/, 'Version');
const hash = createHash('sha256');
for (const name of ['style.css', 'fonts/Caprasimo.woff2', ...modules]) hash.update(name).update(read(name));
hash.update(bare);
const stamp = hash.digest('hex').slice(0, 8);

const now = page.match(/style\.css\?v=([0-9a-f]+)/)?.[1];
if (process.argv.includes('--check')) {
  if (now !== stamp) {
    console.error('Out of date. Run: node tools/stamp.mjs');
    process.exit(1);
  }
  console.log(`Up to date: ${page.match(/Version \d+/)[0]}`);
} else if (now === stamp) {
  console.log(`Nothing has changed: ${page.match(/Version \d+/)[0]}`);
} else {
  // One more than the last version that was committed, however often this runs.
  const last = execFileSync('git', ['show', 'HEAD:index.html'], { cwd: root }).toString();
  const version = Number(last.match(/Version (\d+)/)?.[1] ?? 0) + 1;
  const map = { imports: Object.fromEntries(modules.map((m) => [`./${m}`, `./${m}?v=${stamp}`])) };
  const next = page
    .replace(/<script type="importmap">[^]*?<\/script>\n/, '')
    .replace(/<link rel="stylesheet" href="style\.css[^"]*">\n/,
      `<link rel="stylesheet" href="style.css?v=${stamp}">\n<script type="importmap">${JSON.stringify(map)}</script>\n`)
    .replace(/src="js\/main\.js[^"]*"/, `src="js/main.js?v=${stamp}"`)
    .replace(/Version \d+/, `Version ${version}`);
  writeFileSync(new URL('index.html', root), next);
  console.log(`Stamped version ${version} (${stamp})`);
}
