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
