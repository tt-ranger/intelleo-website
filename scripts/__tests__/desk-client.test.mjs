// The editor's browser modules: every module /js/editor.js imports, directly or through another module, is served.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDesk } from '../desk.mjs';
import { EditorialStore } from '../publishing/local-store.mjs';

const catalog = { list: () => [], markdown: () => null, file: () => null };

// fetch() would drop the Host header, which the desk checks.
function get(port, path) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, headers: { host: '127.0.0.1:0' } }, (res) => {
      let text = '';
      res.on('data', (chunk) => (text += chunk));
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], text }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('every module the editor imports is served as JavaScript, and nothing else under /js/', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'desk-client-'));
  const store = new EditorialStore();
  const { desk, preview } = createDesk({ store, home, catalog, token: 'secret', deskPort: 0, previewPort: 0 });
  await new Promise((done) => desk.listen(0, '127.0.0.1', done));
  t.after(() => {
    desk.close();
    preview.close();
    store.close();
  });
  const port = desk.address().port;

  const seen = new Set();
  const queue = ['/js/editor.js'];
  while (queue.length) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    seen.add(path);
    const { status, type, text } = await get(port, path);
    assert.equal(status, 200, `${path} is served`);
    assert.match(type, /^text\/javascript/, `${path} is JavaScript`);
    for (const [, spec] of text.matchAll(/^import [^;]*? from '([^']+)';$/gm)) {
      queue.push(new URL(spec, `http://desk${path}`).pathname);
    }
  }
  assert.ok(seen.has('/js/doc-citations.mjs'));
  assert.ok(seen.has('/js/desk/client/state.js'));
  assert.ok(seen.size >= 10, `the editor loads ${seen.size} modules`);

  for (const path of ['/js/desk/client/nope.js', '/js/desk/client/../../desk.mjs', '/js/desk.mjs', '/js/routes.mjs']) {
    assert.notEqual((await get(port, path)).status, 200, `${path} is not served`);
  }
});
