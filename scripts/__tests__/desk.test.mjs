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
  assert.equal((await call(previewPort, 'GET', '/', { host: '127.0.0.1:0' })).status, 404, 'nothing chosen yet');
  const chosen = (await call(port, 'POST', `/api/drafts/${id}/preview`, { host: '127.0.0.1:0', token })).json();
  assert.equal(chosen.path, '/blog/batch-or-streaming-start-with-the-deadline/');
  const ph = '127.0.0.1:0';
  assert.equal((await call(previewPort, 'GET', '/blog/batch-or-streaming-start-with-the-deadline/', { host: ph })).text, '<h1>Preview</h1>');
  const escape = await call(previewPort, 'GET', '/../../secret.txt', { host: ph });
  assert.notEqual(escape.text, 'private');
  assert.notEqual((await call(previewPort, 'GET', '/%2e%2e/%2e%2e/secret.txt', { host: ph })).text, 'private');
  assert.equal((await call(previewPort, 'GET', '/blog/batch-or-streaming-start-with-the-deadline/', { host: 'evil.example:4401' })).status, 421);
});

test('the Sources API lists the pool, adds a URL, validates and saves briefs, and starts a draft', async (t) => {
  const row = (n, type = 'independent') => ({ url: `https://example${n}.org/a`, title: `Article ${n}`, publisher: `P${n}`, source_type: type,
    event_id: 'e1', published_at: '2026-11-23T10:00:00.000Z', excerpts: ['An excerpt.'], verdict: { qualifies: n === 1, scores: { relevance: 3 } } });
  const pool = [row(1, 'primary'), row(2), row(3)];
  const added = [];
  const { port, token, jobs, store } = await setup(t, {
    pool: () => pool,
    addSource: async (body) => { added.push(body); return { ...row(9), url: body.url, verdict: { qualifies: false } }; },
  });
  const host = '127.0.0.1:0';
  const listing = (await call(port, 'GET', '/api/sources', { host })).json();
  assert.equal(listing.groups[0].sources.length, 3);

  assert.equal((await call(port, 'POST', '/api/sources', { host, body: { url: 'https://new.example/x' } })).status, 403);
  assert.equal((await call(port, 'POST', '/api/sources', { host, token, body: { url: 'not a url' } })).status, 400);
  const add = await call(port, 'POST', '/api/sources', { host, token, body: { url: 'https://new.example/x', primary: true } });
  assert.equal(add.status, 200);
  assert.deepEqual(added, [{ url: 'https://new.example/x', primary: true }]);

  const bad = await call(port, 'POST', '/api/briefs', { host, token, body: { leadUrl: pool[1].url, sourceUrls: [pool[2].url] } });
  assert.equal(bad.status, 400);
  assert.match(bad.json().error, /three to six/);

  const queued = (await call(port, 'POST', '/api/briefs', { host, token, body: { leadUrl: pool[0].url, sourceUrls: [pool[1].url, pool[2].url, pool[0].url], notes: '  Cost first. ' } })).json();
  assert.deepEqual(store.getBrief(queued.id).source_urls, [pool[1].url, pool[2].url]);
  assert.equal(store.getBrief(queued.id).notes, 'Cost first.');
  assert.equal(store.getBrief(queued.id).status, 'queued');
  assert.deepEqual(jobs, []);

  const generated = (await call(port, 'POST', '/api/briefs', { host, token, body: { leadUrl: pool[0].url, sourceUrls: [pool[1].url, pool[2].url], generate: true, format: 'analysis' } })).json();
  assert.equal(store.getBrief(generated.id).status, 'generating');
  assert.deepEqual(jobs, [['draft', '--brief', String(generated.id)]]);

  assert.equal((await call(port, 'POST', `/api/briefs/${queued.id}/discard`, { host, token })).status, 200);
  assert.equal(store.getBrief(queued.id).status, 'discarded');
  assert.equal((await call(port, 'POST', `/api/briefs/${generated.id}/discard`, { host, token })).status, 409);
});

test('network mode answers on the LAN address only with the access key, via a cookie', async (t) => {
  const key = 'k'.repeat(24);
  const { port, previewPort } = await setup(t, { networkHost: '192.168.0.105', accessKey: key });
  const lan = '192.168.0.105:0';
  assert.equal((await call(port, 'GET', '/', { host: lan })).status, 401);
  const entry = await new Promise((resolve) => {
    request({ host: '127.0.0.1', port, path: `/?key=${key}`, headers: { host: lan } }, resolve).end();
  });
  assert.equal(entry.statusCode, 303);
  assert.equal(entry.headers.location, '/');
  assert.match(entry.headers['set-cookie'][0], /desk_key=k{24}; HttpOnly; SameSite=Strict/);
  const withCookie = (target, path, host) => new Promise((resolve) => {
    request({ host: '127.0.0.1', port: target, path, headers: { host, cookie: `desk_key=${key}` } }, resolve).end();
  });
  assert.equal((await withCookie(port, '/', lan)).statusCode, 200);
  assert.equal((await withCookie(previewPort, '/', '192.168.0.105:0')).statusCode, 404, 'admitted to the preview (nothing chosen yet)');
  assert.equal((await call(port, 'GET', `/?key=wrong`, { host: lan })).status, 401);
  assert.throws(() => createDesk({ store: new EditorialStore(), networkHost: '192.168.0.105', accessKey: 'short' }), /at least 16/);
});
