// Serves this repository to a browser on the same computer, and to nobody else.

import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('../../', import.meta.url));
const KINDS = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};

export const serve = (root = here) => new Promise((ready) => {
  const server = http.createServer(async (request, answer) => {
    let name = decodeURIComponent(new URL(request.url, 'http://here').pathname);
    if (name.endsWith('/')) name += 'index.html';
    try {
      const file = await readFile(path.join(root, path.normalize(name)));
      answer.writeHead(200, { 'content-type': KINDS[path.extname(name)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      answer.end(file);
    } catch {
      answer.writeHead(404).end('Not here');
    }
  });
  server.listen(0, '127.0.0.1', () => ready({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }));
});
