// The page itself: stamps are fresh, and it asks nobody else for anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (name) => readFileSync(new URL(name, root), 'utf8');

test('the version stamp is up to date', () => {
  execFileSync('node', [new URL('tools/stamp.mjs', root).pathname, '--check']);
});

test('nothing is fetched from, or sent to, anywhere else', () => {
  const files = ['index.html', 'style.css', ...readdirSync(new URL('js/', root)).map((f) => `js/${f}`)];
  for (const name of files) {
    assert.doesNotMatch(read(name), /https?:\/\/(?!www\.w3\.org)/, `${name} names another site`);
    assert.doesNotMatch(read(name), /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/, `${name} can send something`);
  }
});

test('the drink is never written into the code where a coffee drinker would see it', () => {
  const page = read('index.html');
  assert.match(page, /data-is="name"/);
  assert.match(page, /data-is="tagline"/);
});

test('it can be opened from the Home Screen, with every icon it promises', () => {
  const page = read('index.html');
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.display, 'standalone');
  // The size of a PNG is written near its start.
  const size = (name) => {
    const file = readFileSync(new URL(name, root));
    return `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`;
  };
  for (const icon of manifest.icons) assert.equal(size(icon.src), icon.sizes);
  assert.equal(size(page.match(/rel="apple-touch-icon" href="([^"]+)"/)[1]), '180x180');
  assert.match(page, /rel="manifest" href="manifest\.webmanifest"/);
});
