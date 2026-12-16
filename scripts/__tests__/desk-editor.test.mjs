import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDesk, rejectionAdvice } from '../desk.mjs';
import { DailyPublisher, changeFiles, contentHash } from '../daily-publish.mjs';
import { EditorialStore } from '../publishing/local-store.mjs';
import { parseArticleText } from '../lib/articles.mjs';
import { figures as figureData, fixture, slug } from './fixtures/edit-article.mjs';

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

async function setup(t, overrides = {}) {
  const base = await fixture();
  const store = new EditorialStore();
  const id = store.startRun('2026-12-02', 'article');
  store.updateRun(id, {
    status: 'pending',
    slug,
    publish_at: '2026-12-02T09:00:00.000Z',
    draft: {
      ...base,
      hero: { src: `/images/editorial/${slug}.webp` },
      facts: { pass: true, blockers: [] },
      editorial: { pass: true },
    },
  });
  const jobs = [];
  const reviews = [];
  const drawn = [];
  const people = async (concept) => {
    drawn.push(['people', concept]);
    return { image: Buffer.from('new-hero'), model: 'MAI' };
  };
  const { desk, preview } = createDesk({
    store,
    home: mkdtempSync(join(tmpdir(), 'editor-')),
    token: 'secret',
    deskPort: 0,
    previewPort: 0,
    job: async (args) => {
      jobs.push(args);
      return 0;
    },
    review: async (_run, artifact, markdown) => {
      reviews.push({ artifact, markdown });
      return {
        artifact: { ...artifact, markdown, editorial: { pass: true, reviewedBy: 'Sandeep Sudheendra' } },
        facts: { pass: true, blockers: [] },
      };
    },
    reviewPublished: async (_run, { markdown }) => ({ markdown, facts: { pass: true, blockers: [] } }),
    addSource: async ({ url }) => ({
      url,
      title: 'Added',
      publisher: 'Added Co',
      published_at: '2026-12-01T00:00:00.000Z',
      source_type: 'independent',
      excerpts: ['An added passage.'],
    }),
    heroClients: () => ({ people, intelleo: null }),
    catalog: {
      list: () => [{ slug, data: parseArticleText(base.markdown, `${slug}.md`).data }],
      markdown: () => base.markdown,
      file: (path) =>
        path.endsWith(`${slug}.webp`)
          ? base.image
          : (base.figures.find(({ src }) => `public${src}` === path)?.image ?? null),
    },
    context: () => ({ corpus: [], registry: {}, now: Date.now() }),
    ...overrides,
  });
  await new Promise((done) => desk.listen(0, '127.0.0.1', done));
  t.after(() => {
    desk.close();
    preview.close();
  });
  return { base, store, id, jobs, reviews, drawn, port: desk.address().port };
}

test('the editor page, its script and the site styles are served; the document loads with images', async (t) => {
  const { port, id } = await setup(t);
  assert.match((await call(port, 'GET', `/edit?draft=${id}`)).text, /name="desk-token" content="secret"/);
  assert.match((await call(port, 'GET', '/js/editor.js')).text, /from '\/js\/doc-citations\.mjs'/);
  assert.match((await call(port, 'GET', '/js/doc-citations.mjs')).text, /export function citations/);
  assert.match((await call(port, 'GET', '/site/article.css')).text, /\.article-hero/);
  assert.equal((await call(port, 'GET', '/site/secret.css')).status, 404);
  const loaded = (await call(port, 'GET', `/api/edit/draft/${id}`)).json();
  assert.equal(loaded.doc.slug, slug);
  assert.equal(loaded.images.figures.length, 2);
  assert.match(loaded.images.hero, /^data:image\/webp;base64,/);
  const published = (await call(port, 'GET', `/api/edit/article/${slug}`)).json();
  assert.equal(published.status, 'published');
  assert.equal(published.images.figures.length, 0, 'no evidence on file: figures are not editable');
});

test('sources are added through the pool, figures preview as SVG with problems, and changes need the token', async (t) => {
  const { port } = await setup(t);
  assert.equal(
    (await call(port, 'POST', '/api/edit/source', { body: { url: 'https://added.example/a' } })).status,
    403,
  );
  const added = (
    await call(port, 'POST', '/api/edit/source', { token: 'secret', body: { url: 'https://added.example/a' } })
  ).json();
  assert.deepEqual(added.source, {
    url: 'https://added.example/a',
    title: 'Added',
    publisher: 'Added Co',
    date: '2026-12-01T00:00:00.000Z',
    kind: 'independent',
    lead: false,
    excerpts: ['An added passage.'],
  });
  const figures = figureData;
  const ok = (
    await call(port, 'POST', '/api/edit/figure', { token: 'secret', body: { figure: figures[0], sources: [] } })
  ).json();
  assert.match(ok.svg, /^<svg/);
  assert.equal(ok.problem, null);
  const bad = (
    await call(port, 'POST', '/api/edit/figure', {
      token: 'secret',
      body: { figure: { ...figures[0], caption: 'short' }, sources: [] },
    })
  ).json();
  assert.match(bad.problem, /caption must be/);
});

test('a new hero image is held until save; saving a draft re-reviews it with the new image, figures and evidence', async (t) => {
  const { port, id, store, reviews, jobs, drawn, base } = await setup(t);
  assert.equal(
    (await call(port, 'POST', '/api/edit/hero', { token: 'secret', body: { instructions: 'short' } })).status,
    400,
  );
  assert.equal(
    (
      await call(port, 'POST', '/api/edit/hero', {
        token: 'secret',
        body: { instructions: 'Intelleo by a sunlit shelf of plain boxes.', style: 'intelleo' },
      })
    ).status,
    503,
  );
  const hero = (
    await call(port, 'POST', '/api/edit/hero', {
      token: 'secret',
      body: { instructions: 'Two engineers at a sunlit bench sort plain folders.', style: 'people' },
    })
  ).json();
  assert.deepEqual(drawn, [['people', 'Two engineers at a sunlit bench sort plain folders.']]);
  assert.match(hero.alt, /^AI-generated photo: Two engineers/);
  assert.equal(store.getRun(id).draft.image, base.image, 'nothing is written before save');

  const doc = (await call(port, 'GET', `/api/edit/draft/${id}`)).json().doc;
  doc.front.title = 'Build retrieval for the files agents use';
  doc.hero.alt = hero.alt;
  const saved = await call(port, 'POST', `/api/edit/draft/${id}/save`, {
    token: 'secret',
    body: { doc, heroCandidate: hero.id },
  });
  assert.equal(saved.status, 200);
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].artifact.image, Buffer.from('new-hero').toString('base64'));
  assert.match(reviews[0].markdown, /title: Build retrieval for the files agents use/);
  assert.equal(store.getRun(id).draft.image, Buffer.from('new-hero').toString('base64'));
  assert.deepEqual(jobs, [['preview', String(id)]]);
  const again = await call(port, 'POST', `/api/edit/draft/${id}/save`, {
    token: 'secret',
    body: { doc, heroCandidate: hero.id },
  });
  assert.equal(again.status, 410, 'a used image cannot be reused');
  const wrong = await call(port, 'POST', `/api/edit/draft/${id}/save`, {
    token: 'secret',
    body: { doc: { ...doc, slug: 'other' } },
  });
  assert.equal(wrong.status, 400);
});

test('saving a published article queues a change carrying the changed images only', async (t) => {
  const { port, store, jobs, base } = await setup(t);
  const hero = (
    await call(port, 'POST', '/api/edit/hero', {
      token: 'secret',
      body: { instructions: 'Two engineers at a sunlit bench sort plain folders.' },
    })
  ).json();
  const doc = (await call(port, 'GET', `/api/edit/article/${slug}`)).json().doc;
  doc.front.kicker = 'A new kicker line';
  const queued = (
    await call(port, 'POST', `/api/edit/article/${slug}/save`, {
      token: 'secret',
      body: { doc, heroCandidate: hero.id },
    })
  ).json();
  const change = store.getRun(queued.id).draft;
  assert.equal(change.action, 'edit');
  assert.equal(change.base, contentHash(base.markdown));
  assert.deepEqual(change.files, [
    [`public/images/editorial/${slug}.webp`, Buffer.from('new-hero').toString('base64')],
  ]);
  assert.match(change.markdown, /kicker: A new kicker line/);
  assert.deepEqual(jobs, [['apply', String(queued.id)]]);
});

test("apply writes and deletes only this article's images", async (t) => {
  assert.throws(() => changeFiles('my-article', [['public/images/editorial/other.webp', 'eA==']]), /may not write/);
  assert.throws(() => changeFiles('my-article', [['src/content/blog/my-article.md', 'eA==']]), /may not write/);
  assert.equal(changeFiles('my-article', [['public/images/editorial/my-article-figure-2.webp', null]]).length, 1);

  const dir = mkdtempSync(join(tmpdir(), 'apply-files-'));
  mkdirSync(join(dir, 'src/content/blog'), { recursive: true });
  mkdirSync(join(dir, 'public/images/editorial'), { recursive: true });
  const current = '---\ntitle: My article title\n---\nBody.\n';
  writeFileSync(join(dir, 'src/content/blog/my-article.md'), current);
  writeFileSync(join(dir, 'public/images/editorial/my-article-figure-2.webp'), 'old');
  const cwd = process.cwd();
  process.chdir(dir);
  t.after(() => process.chdir(cwd));
  const store = new EditorialStore();
  const id = store.startRun('2026-12-02', 'change');
  store.updateRun(id, {
    status: 'queued',
    slug: 'my-article',
    draft: {
      action: 'edit',
      slug: 'my-article',
      markdown: current.replace('Body', 'New body'),
      base: contentHash(current),
      files: [
        ['public/images/editorial/my-article.webp', Buffer.from('hero').toString('base64')],
        ['public/images/editorial/my-article-figure-2.webp', null],
      ],
    },
  });
  const calls = [];
  const sh = (command, args) => {
    const line = `${command} ${args.join(' ')}`;
    calls.push(line);
    if (line === 'git status --porcelain') return '';
    if (line === 'git rev-parse --abbrev-ref HEAD') return 'HEAD';
    if (line.startsWith('git rev-parse')) return 'abc';
    if (line.startsWith('gh pr create')) return 'https://github.com/o/r/pull/5';
    if (line.startsWith('gh pr view')) return JSON.stringify({ state: 'MERGED' });
    return '';
  };
  const publisher = new DailyPublisher({
    store,
    run: null,
    sh,
    log: () => {},
    sleep: async () => {},
    waits: { merge: 1000, live: 1000, poll: 0 },
  });
  assert.equal((await publisher.applyChange(id)).status, 'applied');
  assert.equal(readFileSync(join(dir, 'public/images/editorial/my-article.webp'), 'utf8'), 'hero');
  assert.equal(existsSync(join(dir, 'public/images/editorial/my-article-figure-2.webp')), false);
  assert.ok(
    calls.includes(
      'git add -- src/content/blog/my-article.md public/images/editorial/my-article.webp public/images/editorial/my-article-figure-2.webp',
    ),
  );
  assert.ok(
    calls.some(
      (line) =>
        line.startsWith('gh pr create') &&
        line.includes('Images: updated `public/images/editorial/my-article.webp`, removed'),
    ),
  );
});

test('edits autosave without checks, come back on reload with their new image, and clear on save or discard', async (t) => {
  const { port, id, store, reviews } = await setup(t);
  const hero = (
    await call(port, 'POST', '/api/edit/hero', {
      token: 'secret',
      body: { instructions: 'Two engineers at a sunlit bench sort plain folders.' },
    })
  ).json();
  const doc = (await call(port, 'GET', `/api/edit/draft/${id}`)).json().doc;
  doc.front.title = 'A title still being written';
  assert.equal((await call(port, 'POST', `/api/edit/draft/${id}/autosave`, { body: { state: { doc } } })).status, 403);
  const kept = (
    await call(port, 'POST', `/api/edit/draft/${id}/autosave`, {
      token: 'secret',
      body: { state: { doc, removed: [{ url: 'https://x.example' }] }, heroCandidate: hero.id },
    })
  ).json();
  assert.match(kept.savedAt, /^\d{4}-/);
  assert.equal(reviews.length, 0, 'autosave runs no checks');
  assert.equal(
    store.getRun(id).draft.markdown.includes('A title still being written'),
    false,
    'the draft itself is untouched',
  );

  const reopened = (await call(port, 'GET', `/api/edit/draft/${id}`)).json();
  assert.equal(reopened.autosave.state.doc.front.title, 'A title still being written');
  assert.deepEqual(reopened.autosave.state.removed, [{ url: 'https://x.example' }]);
  assert.equal(reopened.autosave.stale, false);
  assert.equal(reopened.autosave.hero.id, hero.id);
  assert.match(reopened.autosave.hero.preview, /^data:image\/webp;base64,/);

  const saved = await call(port, 'POST', `/api/edit/draft/${id}/save`, {
    token: 'secret',
    body: { doc: reopened.autosave.state.doc, heroCandidate: hero.id },
  });
  assert.equal(saved.status, 200, 'the autosaved image is still usable');
  assert.equal((await call(port, 'GET', `/api/edit/draft/${id}`)).json().autosave, null, 'a save clears the autosave');

  await call(port, 'POST', `/api/edit/draft/${id}/autosave`, { token: 'secret', body: { state: { doc } } });
  const draft = store.getRun(id).draft;
  store.updateRun(id, { draft: { ...draft, markdown: `${draft.markdown}\nA later paragraph.\n` } });
  assert.equal(
    (await call(port, 'GET', `/api/edit/draft/${id}`)).json().autosave.stale,
    true,
    'flagged when the article changed underneath',
  );
  await call(port, 'POST', `/api/edit/draft/${id}/discard`, { token: 'secret' });
  assert.equal((await call(port, 'GET', `/api/edit/draft/${id}`)).json().autosave, null);
});

test('an empty "New image" says what to change', () => {
  assert.match(
    rejectionAdvice(['text', 'text', 'charts']),
    /^No image passed the checks: lettering crept in.*; it drew a chart/,
  );
  assert.match(rejectionAdvice([]), /budget is spent/);
});
