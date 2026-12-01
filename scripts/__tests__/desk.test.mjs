import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDesk } from '../desk.mjs';
import { EditorialStore } from '../publishing/local-store.mjs';

const markdown = `---\ntitle: Batch or streaming? Start with the deadline\nkicker: For teams on call\ntemplate: scorecard\n---\n${'Body text. '.repeat(40)}`;

function call(port, method, path, { body, token, host = `127.0.0.1:${port}` } = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers: {
      host, 'content-type': 'application/json', ...(token && { 'x-desk-token': token }),
    } }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, text: data, json: () => JSON.parse(data) }));
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function setup(t, overrides = {}) {
  const home = mkdtempSync(join(tmpdir(), 'desk-'));
  const store = new EditorialStore();
  const id = store.startRun('2026-11-24', 'article');
  const draft = { slug: 'batch-or-streaming-start-with-the-deadline', markdown, facts: { pass: true, blockers: [] }, editorial: { pass: true } };
  store.updateRun(id, { status: 'pending', slug: draft.slug, draft, publish_at: '2026-11-24T09:00:00.000Z', origin: 'automatic' });
  const jobs = [];
  const reviews = [];
  const { desk, preview, token, state } = createDesk({
    store, home, token: 'secret', deskPort: 0, previewPort: 0,
    job: async (args) => { jobs.push(args); return 0; },
    review: async (_run, artifact, text) => {
      reviews.push(text);
      return { artifact: { ...artifact, markdown: text, editorial: { pass: true, reviewedBy: 'Sandeep Sudheendra' } }, facts: { pass: true, blockers: [] } };
    },
    context: () => ({ corpus: [], registry: {}, now: Date.now() }),
    ...overrides,
  });
  await new Promise((done) => desk.listen(0, '127.0.0.1', done));
  await new Promise((done) => preview.listen(0, '127.0.0.1', done));
  t.after(() => { desk.close(); preview.close(); });
  return { store, id, home, jobs, reviews, token, state, port: desk.address().port, previewPort: preview.address().port };
}

test('the desk refuses other hosts and changes without its token', async (t) => {
  const { port, id, store } = await setup(t);
  // createDesk was told port 0, so only a Host of 127.0.0.1:0 or localhost:0 is accepted.
  assert.equal((await call(port, 'GET', '/', { host: 'evil.example:4400' })).status, 421);
  const page = await call(port, 'GET', '/', { host: '127.0.0.1:0' });
  assert.equal(page.status, 200);
  assert.match(page.text, /const TOKEN = "secret"/);
  const refused = await call(port, 'POST', `/api/drafts/${id}/nix`, { host: '127.0.0.1:0' });
  assert.equal(refused.status, 403);
  assert.equal(store.getRun(id).status, 'pending');
});

test('drafts are listed, paused, resumed and nixed through the API', async (t) => {
  const { port, id, store, token, home } = await setup(t);
  const host = '127.0.0.1:0';
  const list = (await call(port, 'GET', '/api/drafts', { host })).json();
  assert.equal(list.drafts.length, 1);
  assert.deepEqual([list.drafts[0].title, list.drafts[0].kicker, list.drafts[0].template, list.drafts[0].hasPreview],
    ['Batch or streaming? Start with the deadline', 'For teams on call', 'scorecard', false]);
  assert.equal((await call(port, 'POST', `/api/drafts/${id}/resume`, { host, token })).status, 409);
  assert.equal((await call(port, 'POST', `/api/drafts/${id}/pause`, { host, token })).status, 200);
  assert.equal(store.getRun(id).status, 'paused');
  assert.equal((await call(port, 'POST', `/api/drafts/${id}/resume`, { host, token })).status, 200);
  assert.equal(store.getRun(id).status, 'pending');
  mkdirSync(join(home, 'pending', String(id)), { recursive: true });
  assert.equal((await call(port, 'POST', `/api/drafts/${id}/nix`, { host, token })).status, 200);
  assert.equal(store.getRun(id).status, 'nixed');
  assert.equal((await call(port, 'POST', `/api/drafts/${id}/pause`, { host, token })).status, 409, 'a nixed draft is out of the window');
  assert.equal((await call(port, 'GET', '/api/drafts', { host })).json().drafts.length, 0);
});

test('an edit is reviewed, saved with the editor recorded, and the preview is rebuilt; an override needs a reason', async (t) => {
  const { port, id, store, token, jobs, reviews } = await setup(t);
  const host = '127.0.0.1:0';
  assert.equal((await call(port, 'POST', `/api/drafts/${id}/edit`, { host, token, body: { markdown: 'short' } })).status, 400);
  const edited = markdown.replace('Start with the deadline', 'Pick by the deadline');
  const saved = await call(port, 'POST', `/api/drafts/${id}/edit`, { host, token, body: { markdown: edited } });
  assert.equal(saved.status, 200);
  assert.deepEqual(reviews, [edited]);
  assert.equal(store.getRun(id).edited_by, 'Sandeep Sudheendra');
  assert.match(store.getRun(id).draft.markdown, /Pick by the deadline/);
  assert.deepEqual(jobs, [['preview', String(id)]]);
  assert.match((await call(port, 'GET', `/api/drafts/${id}/markdown`, { host })).text, /Pick by the deadline/);

  assert.equal((await call(port, 'POST', `/api/drafts/${id}/override`, { host, token, body: { reason: 'no' } })).status, 400);
  assert.equal((await call(port, 'POST', `/api/drafts/${id}/override`, { host, token, body: { reason: 'The figure is in the cited report.' } })).status, 200);
  assert.equal(store.getRun(id).draft.override.by, 'Sandeep Sudheendra');
  assert.match(store.getRun(id).edit_note, /Published over fact-check/);
});

test('the preview serves only the chosen draft snapshot, never files outside it', async (t) => {
  const { port, previewPort, id, token, home } = await setup(t);
  const site = join(home, 'pending', String(id), 'site', 'blog', 'batch-or-streaming-start-with-the-deadline');
  mkdirSync(site, { recursive: true });
  writeFileSync(join(site, 'index.html'), '<h1>Preview</h1>');
  writeFileSync(join(home, 'secret.txt'), 'private');
  assert.equal((await call(previewPort, 'GET', '/')).status, 404, 'nothing chosen yet');
  const chosen = (await call(port, 'POST', `/api/drafts/${id}/preview`, { host: '127.0.0.1:0', token })).json();
  assert.equal(chosen.url, 'http://127.0.0.1:0/blog/batch-or-streaming-start-with-the-deadline/');
  assert.equal((await call(previewPort, 'GET', '/blog/batch-or-streaming-start-with-the-deadline/')).text, '<h1>Preview</h1>');
  const escape = await call(previewPort, 'GET', '/../../secret.txt');
  assert.notEqual(escape.text, 'private');
  assert.notEqual((await call(previewPort, 'GET', '/%2e%2e/%2e%2e/secret.txt')).text, 'private');
});
