import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorialStore } from '../publishing/local-store.mjs';
import {
  anthropicHints,
  cachedText,
  clusterStories,
  hfPaperHints,
  hnHints,
  storyCoverage,
} from '../publishing/stories.mjs';
import { fileSources, parseFeed } from '../publishing/sources.mjs';
import { rankedPool } from '../publishing/article.mjs';

const now = Date.parse('2026-12-03T06:00:00Z');

test('Hugging Face daily papers become arXiv primary sources, most upvoted first', () => {
  const json = [
    { paper: { id: '2612.00001', upvotes: 3, publishedAt: '2026-12-02T00:00:00.000Z' } },
    { paper: { id: '2612.00002', upvotes: 40, publishedAt: '2026-12-02T00:00:00.000Z' } },
    { paper: { id: 'not-an-arxiv-id', upvotes: 99 } },
  ];
  assert.deepEqual(hfPaperHints(json), [
    {
      url: 'https://arxiv.org/abs/2612.00002',
      date: '2026-12-02T00:00:00.000Z',
      primary: true,
      signals: { upvotes: 40 },
    },
    {
      url: 'https://arxiv.org/abs/2612.00001',
      date: '2026-12-02T00:00:00.000Z',
      primary: true,
      signals: { upvotes: 3 },
    },
  ]);
  assert.deepEqual(hfPaperHints({ error: 'x' }), []);
});

test('Hacker News keeps high-point AI stories that link out, not other news', () => {
  const json = {
    hits: [
      {
        title: 'Finding faster quantum algorithms with agents and formal verification',
        url: 'https://deepmind.google/blog/x',
        points: 132,
        created_at: '2026-12-02T10:00:00Z',
      },
      { title: 'Ford recalls 700k cars', url: 'https://wsj.com/x', points: 400 },
      { title: 'Ask HN: which LLM do you use?', url: null, points: 300 },
      { title: 'A new open-weight model', url: 'https://example.org/m', points: 60 },
    ],
  };
  assert.deepEqual(
    hnHints(json).map(({ url }) => url),
    ['https://deepmind.google/blog/x'],
  );
  assert.deepEqual(hnHints(json)[0].signals, { points: 132, comments: 0 });
});

test('Anthropic news and research come from its sitemap: recent article pages only, newest first', () => {
  const xml = `<?xml version="1.0"?><urlset>
    <url><loc>https://www.anthropic.com/news/older</loc><lastmod>2026-12-01T00:00:00Z</lastmod></url>
    <url><loc>https://www.anthropic.com/news/newest</loc><lastmod>2026-12-02T00:00:00Z</lastmod></url>
    <url><loc>https://www.anthropic.com/news/stale</loc><lastmod>2026-10-01T00:00:00Z</lastmod></url>
    <url><loc>https://www.anthropic.com/research/agent-memory</loc><lastmod>2026-12-01T12:00:00Z</lastmod></url>
    <url><loc>https://www.anthropic.com/research/</loc><lastmod>2026-12-02T00:00:00Z</lastmod></url>
    <url><loc>https://www.anthropic.com/careers</loc><lastmod>2026-12-02T00:00:00Z</lastmod></url></urlset>`;
  assert.deepEqual(
    anthropicHints(xml, now).map(({ url }) => url),
    [
      'https://www.anthropic.com/news/newest',
      'https://www.anthropic.com/research/agent-memory',
      'https://www.anthropic.com/news/older',
    ],
  );
});

test('a feed marked primary: false yields commentary hints', () => {
  const atom =
    '<feed><entry><link rel="alternate" href="https://simonwillison.net/2026/Dec/2/x/"/><published>2026-12-02T00:00:00Z</published></entry></feed>';
  assert.deepEqual(parseFeed(atom, { primary: false }), [
    { url: 'https://simonwillison.net/2026/Dec/2/x/', date: '2026-12-02T00:00:00Z', primary: false },
  ]);
});

test('a feed listed oldest first keeps its newest 12 items, newest first; an undated feed keeps its order', () => {
  const item = (day) =>
    `<item><link>https://www.aisi.gov.uk/blog/${day}</link><pubDate>${new Date(Date.UTC(2026, 10, day)).toUTCString()}</pubDate></item>`;
  const oldestFirst = `<rss><channel>${Array.from({ length: 15 }, (_, n) => item(n + 1)).join('')}</channel></rss>`;
  const days = parseFeed(oldestFirst, {}).map(({ url }) => Number(url.split('/').pop()));
  assert.deepEqual(days, [15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4]);
  const undated =
    '<rss><channel><item><link>https://a.example/2</link></item><item><link>https://a.example/1</link></item></channel></rss>';
  assert.deepEqual(
    parseFeed(undated, {}).map(({ url }) => url),
    ['https://a.example/2', 'https://a.example/1'],
  );
});

test('a feed with categories keeps only the items tagged with one of them', () => {
  const rss = `<rss><channel>
    <item><link>https://openai.com/index/a</link><category><![CDATA[Research]]></category></item>
    <item><link>https://openai.com/index/b</link><category>Startup</category></item>
    <item><link>https://openai.com/index/c</link></item>
    <item><link>https://openai.com/index/d</link><category>Company</category><category>Safety and Alignment</category></item></channel></rss>`;
  assert.deepEqual(
    parseFeed(rss, { categories: ['Research', 'Safety and Alignment'] }).map(({ url }) => url),
    ['https://openai.com/index/a', 'https://openai.com/index/d'],
  );
  assert.equal(parseFeed(rss, {}).length, 4, 'no categories keeps every item');
  const atom =
    '<feed><entry><link href="https://x.example/1"/><category term="research"/></entry><entry><link href="https://x.example/2"/><category term="product"/></entry></feed>';
  assert.deepEqual(
    parseFeed(atom, { categories: ['Research'] }).map(({ url }) => url),
    ['https://x.example/1'],
  );
});

test('feeds are fetched conditionally: a 304 reuses the cached body', async () => {
  const store = new EditorialStore();
  const seen = [];
  const responses = [
    {
      ok: true,
      status: 200,
      headers: new Headers({ etag: '"v1"', 'last-modified': 'Tue, 01 Dec 2026 00:00:00 GMT' }),
      text: async () => '<rss>v1</rss>',
    },
    { ok: false, status: 304, headers: new Headers(), text: async () => '' },
  ];
  const fetchImpl = async (_url, { headers }) => {
    seen.push(headers);
    return responses.shift();
  };
  assert.deepEqual(await cachedText(store, 'https://feed.example/rss', 'application/xml', { fetchImpl }), {
    body: '<rss>v1</rss>',
    changed: true,
  });
  assert.deepEqual(await cachedText(store, 'https://feed.example/rss', 'application/xml', { fetchImpl }), {
    body: '<rss>v1</rss>',
    changed: false,
  });
  assert.deepEqual(seen[1], { 'if-none-match': '"v1"', 'if-modified-since': 'Tue, 01 Dec 2026 00:00:00 GMT' });
  await assert.rejects(
    cachedText(store, 'https://other.example/rss', 'application/xml', {
      fetchImpl: async () => ({ ok: false, status: 500, headers: new Headers() }),
    }),
    /HTTP 500/,
  );
});

const item = (n, title) => ({
  url: `https://pub${n}.example/a`,
  title,
  publisher: `Pub ${n}`,
  excerpts: [`${title} in detail.`],
  hash: `h${n}`,
});

test('the model files items into one story, starts new ones by key, and marks round-ups as mentions', async () => {
  const events = [{ id: 'gemini-4-live', title: 'Gemini 4 Live', summary: 'Google launches Gemini 4 Live' }];
  const items = [
    item(1, 'Gemini 4 Live hands-on'),
    item(2, 'Mistral releases Clipstral'),
    item(3, 'Mistral Clipstral benchmarks'),
    item(4, 'AI models released in November'),
  ];
  let seen;
  const run = async ({ name, data }) => {
    seen = { name, data };
    return {
      assignments: [
        { item: 0, story: 'gemini-4-live', role: 'coverage' },
        { item: 1, story: 's1', role: 'coverage' },
        { item: 2, story: 's1', role: 'coverage' },
        { item: 3, story: 's1', role: 'mention' },
        { item: 9, story: 's1', role: 'coverage' },
      ],
      newStories: [{ key: 's1', summary: 'Mistral releases the Clipstral multimodal embedding model' }],
    };
  };
  const assigned = await clusterStories(run, items, events);
  assert.equal(seen.name, 'cluster_stories');
  assert.deepEqual(seen.data.stories, [{ id: 'gemini-4-live', summary: 'Google launches Gemini 4 Live' }]);
  assert.deepEqual(assigned.get(items[0].url), {
    eventId: 'gemini-4-live',
    newKey: null,
    summary: null,
    role: 'coverage',
  });
  assert.equal(assigned.get(items[3].url).role, 'mention');

  const filed = await fileSources(items, [...events], async () => assigned, now);
  assert.equal(filed[0].event.id, 'gemini-4-live');
  assert.equal(filed[1].event.id, filed[2].event.id, 'same new story, same event');
  assert.equal(filed[1].event.summary, 'Mistral releases the Clipstral multimodal embedding model');
  assert.equal(filed[3].source.role, 'mention');
});

test('when clustering fails, sources fall back to keyword grouping as coverage', async () => {
  const items = [
    item(1, 'Mistral releases Clipstral embedding model'),
    item(2, 'Mistral releases Clipstral embedding model today'),
  ];
  const filed = await fileSources(
    items,
    [],
    async () => {
      throw new Error('model down');
    },
    now,
  );
  assert.equal(filed[0].event.id, filed[1].event.id);
  assert.deepEqual(
    filed.map(({ source }) => source.role),
    ['coverage', 'coverage'],
  );
  assert.equal((await fileSources(items, [], null, now)).length, 2, 'no clusterer: keyword grouping only');
});

test('the store keeps story summaries and source roles', () => {
  const store = new EditorialStore();
  store.saveSource(
    {
      url: 'https://a.example/x',
      title: 'T',
      publisher: 'A',
      date: '2026-12-02T00:00:00Z',
      type: 'independent',
      hash: 'h',
      excerpts: ['e'],
      role: 'mention',
    },
    { id: 'ev', title: 'Story', keywords: ['story'], summary: 'A story' },
    now,
  );
  assert.equal(store.sourceRole('https://a.example/x'), 'mention');
  assert.equal(store.recentEvents(now)[0].summary, 'A story');
});

test('the pool puts stories covered by more publishers first; a mention cannot lead', () => {
  const row = (url, event, publisher, extra = {}) => ({
    url,
    event_id: event,
    publisher,
    content_hash: url,
    published_at: '2026-12-02T00:00:00Z',
    role: 'coverage',
    source_type: 'independent',
    verdict: { qualifies: true, syndicated: false },
    ...extra,
  });
  const rows = [
    row('https://a/1', 'single', 'A'),
    row('https://b/1', 'covered', 'B'),
    row('https://c/1', 'covered', 'C'),
    row('https://d/1', 'covered', 'D'),
    row('https://e/1', 'roundup-only', 'E', { role: 'mention' }),
  ];
  assert.deepEqual(
    [...storyCoverage(rows)],
    [
      ['single', 1],
      ['covered', 3],
    ],
  );
  const wire = [
    row('https://p/1', 'pr', 'PR Newswire', { title: 'Compal SGX30-2 brings Blackwell Ultra' }),
    row('https://t/1', 'pr', 'TradingView', { title: 'Compal SGX30-2 Brings Blackwell Ultra' }),
  ];
  assert.equal(storyCoverage(wire).get('pr'), 1, 'a reposted press release counts once');
  const pool = rankedPool(rows, now);
  assert.equal(pool[0].event_id, 'covered');
  assert.ok(!pool.slice(0, 2).some(({ event_id: event }) => event === 'roundup-only'), 'a mention never leads');
});
