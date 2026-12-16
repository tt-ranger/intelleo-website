import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDesk, deskRows } from '../desk.mjs';
import { DailyPublisher, changedArticle, contentHash } from '../daily-publish.mjs';
import { EditorialStore } from '../publishing/local-store.mjs';
import { reviewPublishedEdit, setFrontmatter } from '../publishing/review.mjs';
import { listPublished, loadRegistry, parseArticleText } from '../lib/articles.mjs';

const article = (slug, front) => ({
  slug,
  data: {
    title: `Title of ${slug}`,
    publishDate: new Date('2026-11-20T09:00:00Z'),
    automated: true,
    template: 'playbook',
    ...front,
  },
});
const text = (slug, extra = '') => `---\ntitle: Title of ${slug}\n${extra}---\n${'Body text. '.repeat(30)}`;

function fakeCatalog(articles) {
  return {
    list: () => articles,
    markdown: (slug) => {
      const found = articles.find((a) => a.slug === slug);
      if (!found) throw Object.assign(new Error('That article is not on main.'), { status: 404 });
      return text(slug, found.data.draft ? 'draft: true\n' : '');
    },
  };
}

function call(port, method, path, { body, token } = {}) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        method,
        path,
        headers: {
          host: '127.0.0.1:0',
          'content-type': 'application/json',
          ...(token && { 'x-desk-token': token }),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => resolve({ status: res.statusCode, text: data, json: () => JSON.parse(data) }));
      },
    );
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

test('the table lists drafts first, then articles on main and closed drafts, newest first, with changes attached', () => {
  const store = new EditorialStore();
  const draft = store.startRun('2026-11-25', 'article');
  store.updateRun(draft, {
    status: 'pending',
    slug: 'a-new-draft-slug',
    publish_at: '2026-11-25T09:00:00.000Z',
    draft: { markdown: text('a-new-draft-slug') },
  });
  const nixed = store.startRun('2026-11-23', 'article');
  store.updateRun(nixed, {
    status: 'nixed',
    slug: 'a-nixed-draft-slug',
    publish_at: '2026-10-01T09:00:00.000Z',
    draft: { markdown: text('a-nixed-draft-slug') },
  });
  const change = store.startRun('2026-11-25', 'change');
  store.updateRun(change, { status: 'opened', slug: 'older-article', pr: 9, draft: { action: 'unpublish' } });
  const failed = store.startRun('2026-11-25', 'change');
  store.updateRun(failed, {
    status: 'failed',
    slug: 'newer-article',
    reason: 'Gate failed.',
    draft: { action: 'edit' },
  });
  const catalog = fakeCatalog([
    article('older-article', { publishDate: new Date('2026-11-01T09:00:00Z') }),
    article('newer-article', { kicker: 'A kicker here', reviewedBy: 'Sandeep Sudheendra' }),
    article('hand-written-one', { automated: false, draft: true, publishDate: new Date('2026-09-15') }),
  ]);
  const rows = deskRows({ store, catalog, home: mkdtempSync(join(tmpdir(), 'rows-')) });
  assert.deepEqual(
    rows.map(({ slug, status }) => [slug, status]),
    [
      ['a-new-draft-slug', 'pending'],
      ['newer-article', 'published'],
      ['older-article', 'published'],
      ['a-nixed-draft-slug', 'nixed'],
      ['hand-written-one', 'unpublished'],
    ],
  );
  assert.deepEqual(rows[2].change, { id: change, action: 'unpublish', status: 'opened', pr: 9, reason: null });
  assert.equal(rows[1].change.reason, 'Gate failed.');
  assert.equal(rows[1].url, 'https://www.intelleo.in/blog/newer-article');
  assert.equal(rows[4].origin, 'hand-written');
  store.updateRun(change, { status: 'applied' });
  assert.equal(deskRows({ store, catalog, home: tmpdir() })[2].change, null, 'a merged change needs no mention');
});

async function deskWith(t, overrides = {}) {
  const store = new EditorialStore();
  const jobs = [];
  const catalog = fakeCatalog([article('live-article'), article('hidden-article', { draft: true })]);
  const { desk, preview, token } = createDesk({
    store,
    home: mkdtempSync(join(tmpdir(), 'desk-')),
    token: 'secret',
    deskPort: 0,
    previewPort: 0,
    catalog,
    job: async (args) => {
      jobs.push(args);
      return 0;
    },
    reviewPublished: async (_run, { markdown }) => ({ markdown: `${markdown}\n`, facts: { pass: true, blockers: [] } }),
    context: () => ({ corpus: [], registry: {}, now: Date.now() }),
    ...overrides,
  });
  await new Promise((done) => desk.listen(0, '127.0.0.1', done));
  t.after(() => {
    desk.close();
    preview.close();
  });
  return { store, jobs, token, port: desk.address().port };
}

test('published articles can be unpublished, resumed and edited; each change is queued once and shipped by the launcher', async (t) => {
  const { store, jobs, token, port } = await deskWith(t);
  const listing = (await call(port, 'GET', '/api/articles')).json();
  assert.deepEqual(
    listing.rows.map(({ slug, status }) => [slug, status]),
    [
      ['live-article', 'published'],
      ['hidden-article', 'unpublished'],
    ],
  );
  assert.match((await call(port, 'GET', '/api/articles/live-article/markdown')).text, /title: Title of live-article/);
  assert.equal((await call(port, 'GET', '/api/articles/missing-one/markdown')).status, 404);

  assert.equal(
    (await call(port, 'POST', '/api/articles/live-article/unpublish', { body: {} })).status,
    403,
    'token required',
  );
  assert.equal((await call(port, 'POST', '/api/articles/hidden-article/unpublish', { token, body: {} })).status, 409);
  assert.equal((await call(port, 'POST', '/api/articles/live-article/republish', { token, body: {} })).status, 409);
  const gone = (
    await call(port, 'POST', '/api/articles/live-article/unpublish', { token, body: { reason: 'Outdated advice.' } })
  ).json();
  assert.deepEqual(jobs, [['apply', String(gone.id)]]);
  const queued = store.getRun(gone.id);
  assert.deepEqual(
    [queued.kind, queued.status, queued.slug, queued.draft.action, queued.draft.note],
    ['change', 'queued', 'live-article', 'unpublish', 'Outdated advice.'],
  );
  const again = await call(port, 'POST', '/api/articles/live-article/edit', {
    token,
    body: { markdown: text('live-article') },
  });
  assert.equal(again.status, 409, 'one change at a time per article');

  const back = (await call(port, 'POST', '/api/articles/hidden-article/republish', { token, body: {} })).json();
  assert.equal(store.getRun(back.id).draft.action, 'republish');
});

test('an edit to a published article is checked: objections ship as "published with errors", a clean check clears them', async (t) => {
  const objection = 'The 40% figure is not in the sources.';
  const verdicts = [
    { pass: false, blockers: [objection] },
    { pass: true, blockers: [] },
    { pass: false, blockers: [objection] },
  ];
  const { store, jobs, token, port } = await deskWith(t, {
    reviewPublished: async (_run, { markdown }) => ({ markdown, facts: verdicts.shift() }),
  });
  store.recordIssues('live-article', {
    runId: 1,
    issues: ['Paragraph 4 overstates.'],
    open: ['No independent replication.'],
  });
  const status = async () =>
    (await call(port, 'GET', '/api/articles')).json().rows.find(({ slug }) => slug === 'live-article');
  assert.deepEqual(await status().then(({ status: s, blockers }) => [s, blockers]), [
    'published-errors',
    ['Paragraph 4 overstates.', 'Open gap: No independent replication.'],
  ]);
  const edited = text('live-article').replace('Body text.', 'Edited text.');
  assert.equal(
    (await call(port, 'POST', '/api/articles/live-article/edit', { token, body: { markdown: 'short' } })).status,
    400,
  );

  // The fact-check still objects: the edit ships anyway, and the objections replace the old ones (the gaps stay).
  const shipped = (
    await call(port, 'POST', '/api/articles/live-article/edit', { token, body: { markdown: edited } })
  ).json();
  assert.deepEqual(shipped.issues, [objection]);
  assert.equal(jobs.length, 1);
  const run = store.getRun(shipped.id);
  assert.deepEqual(
    [run.draft.markdown, run.draft.base, run.edited_by],
    [edited, contentHash(text('live-article')), 'Sandeep Sudheendra'],
  );
  assert.match(run.edit_note, /^Published with errors: 1 open issues/);
  assert.deepEqual((await status()).blockers, [objection, 'Open gap: No independent replication.']);

  // A clean fact-check on the next edit clears the record: the article is published, no longer with errors.
  store.updateRun(shipped.id, { status: 'applied' });
  const clean = (
    await call(port, 'POST', '/api/articles/live-article/edit', { token, body: { markdown: edited } })
  ).json();
  assert.deepEqual(clean.issues, []);
  assert.deepEqual(await status().then(({ status: s, blockers }) => [s, blockers]), ['published', []]);

  // An editor's reason is kept in the edit note, and the objections it shipped over stay listed until fixed.
  store.updateRun(clean.id, { status: 'applied' });
  const forced = (
    await call(port, 'POST', '/api/articles/live-article/edit', {
      token,
      body: { markdown: edited, override: 'The figure is in the cited survey, page 4.' },
    })
  ).json();
  assert.match(store.getRun(forced.id).edit_note, /^Published over fact-check: The figure is in the cited survey/);
  assert.deepEqual(forced.issues, [objection]);
  assert.equal((await status()).status, 'published-errors');
});

test('a change rewrites only what it should, and an edit never overwrites a newer article on main', () => {
  const current = text('some-article', 'publishDate: 2026-11-20\n');
  assert.match(changedArticle(current, { action: 'unpublish' }), /\ndraft: true\n---\n/);
  assert.equal(changedArticle(changedArticle(current, { action: 'unpublish' }), { action: 'republish' }), current);
  assert.equal(
    changedArticle(current, { action: 'edit', markdown: 'new text', base: contentHash(current) }),
    'new text',
  );
  assert.throws(
    () => changedArticle(`${current} more`, { action: 'edit', markdown: 'new text', base: contentHash(current) }),
    /changed on main/,
  );
  assert.throws(() => changedArticle(current, { action: 'delete' }), /Unknown change/);
  assert.equal(setFrontmatter('---\na: 1\nb: 2\n---\nx', 'a', null), '---\nb: 2\n---\nx');
});

test('a published edit is dated, credited and fact-checked against the evidence on file', async () => {
  const corpus = listPublished();
  const target = corpus.find(({ data }) => data.automated);
  const current = readFileSync(target.path, 'utf8');
  const markdown = current.replace(/\n\n([A-Z][^\n]{40,}?)\./, '\n\n$1, as edited.');
  assert.notEqual(markdown, current);
  const checked = [];
  const factCheck = async (_run, draft, brief) => {
    checked.push([draft.title, brief]);
    return { pass: true, blockers: [] };
  };
  const now = Date.parse('2026-12-02T05:00:00Z');
  const options = { corpus, registry: loadRegistry(), now, factCheck };
  const result = await reviewPublishedEdit(
    null,
    { slug: target.slug, current, markdown, evidence: { brief: { id: 'b' }, claims: [] } },
    options,
  );
  const data = parseArticleText(result.markdown, `${target.slug}.md`).data;
  assert.equal(new Date(data.updatedDate).toISOString(), '2026-12-02T05:00:00.000Z');
  assert.equal(data.reviewedBy, 'Sandeep Sudheendra');
  assert.deepEqual(checked, [[target.data.title, { id: 'b' }]]);
  assert.equal(result.facts.pass, true);

  const noEvidence = await reviewPublishedEdit(null, { slug: target.slug, current, markdown }, options);
  assert.equal(noEvidence.facts, null, 'no evidence on file: only the structural checks run');
  await assert.rejects(
    reviewPublishedEdit(
      null,
      {
        slug: target.slug,
        current,
        markdown: markdown.replace(/src: \/images\/editorial\/[^\n]+/, 'src: /images/editorial/other.webp'),
      },
      options,
    ),
    /hero image/,
  );
  await assert.rejects(
    reviewPublishedEdit(
      null,
      { slug: target.slug, current, markdown: setFrontmatter(markdown, 'draft', 'true') },
      options,
    ),
    /Unpublish or Resume/,
  );
});

test('apply ships a queued change as its own PR and records it once merged', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'apply-'));
  mkdirSync(join(dir, 'src/content/blog'), { recursive: true });
  const current = text('live-article');
  writeFileSync(join(dir, 'src/content/blog/live-article.md'), current);
  const cwd = process.cwd();
  process.chdir(dir);
  t.after(() => process.chdir(cwd));

  const store = new EditorialStore();
  const id = store.startRun('2026-12-02', 'change');
  store.updateRun(id, {
    status: 'queued',
    slug: 'live-article',
    draft: { action: 'unpublish', slug: 'live-article', note: 'Outdated.', by: 'Sandeep Sudheendra' },
  });
  const calls = [];
  const states = ['OPEN', 'MERGED'];
  const sh = (command, args) => {
    const line = `${command} ${args.join(' ')}`;
    calls.push(line);
    if (line === 'git status --porcelain') return '';
    if (line === 'git rev-parse --abbrev-ref HEAD') return 'HEAD';
    if (line.startsWith('git rev-parse')) return 'abc123';
    if (line.startsWith('gh pr create')) return 'https://github.com/tt-ranger/intelleo-website/pull/91';
    if (line.startsWith('gh pr view')) return JSON.stringify({ state: states.length > 1 ? states.shift() : states[0] });
    return '';
  };
  const publisher = new DailyPublisher({
    store,
    run: null,
    sh,
    now: Date.parse('2026-12-02T05:00:00Z'),
    log: () => {},
    sleep: async () => {},
    live: async () => assert.fail('a change is not checked like a new article'),
    waits: { merge: 1000, live: 1000, poll: 0 },
  });
  const outcome = await publisher.applyChange(id);
  assert.deepEqual(outcome, { status: 'applied', pr: 91, slug: 'live-article' });
  assert.match(readFileSync(join(dir, 'src/content/blog/live-article.md'), 'utf8'), /draft: true/);
  assert.ok(calls.some((line) => line.endsWith('scripts/quality-gate.mjs src/content/blog/live-article.md')));
  assert.ok(calls.includes('npm run build'));
  assert.ok(calls.includes('git checkout --quiet -b editorial/2026-12-02-change-live-article'));
  assert.ok(calls.includes('git commit --quiet -m content: unpublish live-article'));
  assert.ok(
    calls.some(
      (line) =>
        line.startsWith('gh pr create') &&
        line.includes('--title Unpublish: Title of live-article') &&
        line.includes('Note: Outdated.'),
    ),
  );
  assert.equal(store.getRun(id).status, 'applied');
  await assert.rejects(publisher.applyChange(id), /not a queued change/);
});
