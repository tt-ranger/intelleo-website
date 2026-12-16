import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorialStore } from '../publishing/local-store.mjs';
import { feedHistory, interleaveByHost, seedHistory } from '../publishing/seed.mjs';

const DAY = 86_400_000;
const now = Date.parse('2026-12-11T06:00:00Z');
const since = now - 90 * DAY;
const dayAgo = (days) => new Date(now - days * DAY).toUTCString();
const rss = (items, extra = '') =>
  `<?xml version="1.0"?><rss><channel>${extra}${items
    .map(([url, days]) => `<item><link>${url}</link><pubDate>${dayAgo(days)}</pubDate></item>`)
    .join('')}</channel></rss>`;

/** A fetch stub serving `routes` (exact URL -> body) and recording every request. */
function server(routes) {
  const asked = [];
  const get = async (url) => {
    asked.push(url);
    return url in routes ? new Response(routes[url]) : new Response('missing', { status: 404 });
  };
  return { get, asked };
}

test('a feed that stops short is paged back (?paged=N) until it passes the window, keeping only the window', async () => {
  const feed = { url: 'https://blog.example/feed/', publisher: 'Blog' };
  const { get, asked } = server({
    'https://blog.example/feed/': rss([
      ['https://blog.example/a', 1],
      ['https://blog.example/b', 40],
    ]),
    'https://blog.example/feed/?paged=2': rss([
      ['https://blog.example/c', 80],
      ['https://blog.example/d', 120],
    ]),
    'https://blog.example/feed/?paged=3': rss([['https://blog.example/e', 200]]),
  });
  const { items, reach } = await feedHistory(feed, { since, now, get });
  assert.deepEqual(
    items.map(({ url }) => url),
    ['https://blog.example/a', 'https://blog.example/b', 'https://blog.example/c'],
  );
  assert.equal(reach, '2026-08-13');
  assert.ok(!asked.includes('https://blog.example/feed/?paged=3'), 'stops once a page reaches past the window');
});

test('a feed that ignores paging stops after one repeat; one already reaching past the window is not paged', async () => {
  const same = rss([
    ['https://x.example/1', 2],
    ['https://x.example/2', 5],
  ]);
  const repeat = server({ 'https://x.example/rss.xml': same, 'https://x.example/rss.xml?paged=2': same });
  const { items, reach } = await feedHistory(
    { url: 'https://x.example/rss.xml', publisher: 'X' },
    { since, now, get: repeat.get },
  );
  assert.equal(items.length, 2);
  assert.equal(reach, '2026-12-06', 'says how far back the feed went');
  assert.equal(repeat.asked.length, 2);

  const deep = server({
    'https://y.example/rss.xml': rss([
      ['https://y.example/1', 3],
      ['https://y.example/old', 100],
    ]),
  });
  const result = await feedHistory({ url: 'https://y.example/rss.xml', publisher: 'Y' }, { since, now, get: deep.get });
  assert.deepEqual(
    result.items.map(({ url }) => url),
    ['https://y.example/1'],
  );
  assert.equal(deep.asked.length, 1);
});

test('a Substack feed is paged through its archive API, skipping paid-only posts', async () => {
  const feed = { url: 'https://letter.example/feed', publisher: 'Letter', primary: false };
  const post = (slug, days, audience = 'everyone') => ({
    canonical_url: `https://letter.example/p/${slug}`,
    post_date: new Date(now - days * DAY).toISOString(),
    audience,
  });
  const { get, asked } = server({
    'https://letter.example/feed': rss(
      [['https://letter.example/p/new', 1]],
      '<image><url>https://substackcdn.com/x.png</url></image>',
    ),
    'https://letter.example/api/v1/archive?sort=new&limit=12': JSON.stringify([
      post('new', 1),
      post('paid', 10, 'only_paid'),
      post('mid', 30),
    ]),
    'https://letter.example/api/v1/archive?sort=new&limit=12&offset=3': JSON.stringify([
      post('older', 85),
      post('oldest', 95),
    ]),
  });
  const { items } = await feedHistory(feed, { since, now, get });
  assert.deepEqual(
    items.map(({ url }) => url),
    ['https://letter.example/p/new', 'https://letter.example/p/mid', 'https://letter.example/p/older'],
  );
  assert.ok(
    items.every(({ primary }) => primary === false),
    "the feed's primary flag carries over",
  );
  assert.ok(!asked.some((url) => url.includes('offset=5')), 'stops once the archive passes the window');

  // Newer publications answer { posts, nextCursor } and page by cursor.
  const cursors = server({
    'https://news.example/feed': rss([['https://news.example/p/new', 1]], '<generator>Substack</generator>'),
    'https://news.example/api/v1/archive?sort=new&limit=12': JSON.stringify({
      posts: [post('new', 1), post('mid', 30)].map((p) => ({
        ...p,
        canonical_url: p.canonical_url.replace('letter', 'news'),
      })),
      nextCursor: 'c1',
    }),
    'https://news.example/api/v1/archive?sort=new&limit=12&cursor=c1': JSON.stringify({
      posts: [{ ...post('old', 100), canonical_url: 'https://news.example/p/old' }],
      nextCursor: null,
    }),
  });
  const result = await feedHistory(
    { url: 'https://news.example/feed', publisher: 'News' },
    { since, now, get: cursors.get },
  );
  assert.deepEqual(
    result.items.map(({ url }) => url),
    ['https://news.example/p/new', 'https://news.example/p/mid'],
  );
  assert.equal(cursors.asked.length, 3);
});

test('a feed that mentions Substack but has no archive is paged as a feed instead', async () => {
  const feed = { url: 'https://radar.example/feed/', publisher: 'Radar' };
  const { get } = server({
    'https://radar.example/feed/': rss(
      [['https://radar.example/a', 2]],
      '<description>Also on substackcdn.com</description>',
    ),
    'https://radar.example/feed/?paged=2': rss([
      ['https://radar.example/b', 50],
      ['https://radar.example/c', 100],
    ]),
  });
  const { items } = await feedHistory(feed, { since, now, get });
  assert.deepEqual(
    items.map(({ url }) => url),
    ['https://radar.example/a', 'https://radar.example/b'],
  );
});

test('fetches alternate between hosts', () => {
  const hints = [
    'https://a.example/1',
    'https://a.example/2',
    'https://a.example/3',
    'https://b.example/1',
    'https://c.example/1',
  ].map((url) => ({ url }));
  assert.deepEqual(
    interleaveByHost(hints).map(({ url }) => url),
    ['https://a.example/1', 'https://b.example/1', 'https://c.example/1', 'https://a.example/2', 'https://a.example/3'],
  );
});

test('the seed stores the window as research history: dated stories, never scored, and a rerun adds nothing', async () => {
  const db = new EditorialStore();
  const feeds = [{ url: 'https://lab.example/feed.xml', publisher: 'Lab' }];
  const { get } = server({
    'https://lab.example/feed.xml': rss([
      ['https://lab.example/known', 1],
      ['https://lab.example/fresh', 3],
      ['https://lab.example/redated', 5],
      ['https://lab.example/old', 60],
      ['https://lab.example/gone', 70],
      ['https://lab.example/ancient', 400],
    ]),
    'https://www.anthropic.com/sitemap.xml': '<urlset></urlset>',
  });
  // Hacker News, Hugging Face and GitHub answer 404 here: each fails alone and is reported, the rest go on.
  const titles = {
    'https://lab.example/known': 'Known release notes for the inference server',
    'https://lab.example/fresh': 'Faster speculative decoding on consumer graphics cards',
    'https://lab.example/old': 'Sparse attention kernels for very long documents',
  };
  const page = (url, days) => ({
    url,
    title: titles[url],
    publisher: 'Lab',
    date: new Date(now - days * DAY).toISOString(),
    type: 'primary',
    hash: url,
    excerpts: [`Text of ${url}.`],
    passages: [`Text of ${url}.`],
  });
  // The page's own date decides: "redated" was listed 5 days ago but was published 200 days ago.
  const ages = { 'https://lab.example/fresh': 3, 'https://lab.example/old': 60, 'https://lab.example/redated': 200 };
  const fetched = [];
  let inFlight = 0;
  let most = 0;
  const fetchPage = async (hint) => {
    fetched.push(hint.url);
    most = Math.max(most, ++inFlight);
    await new Promise((resolve) => setTimeout(resolve, 5));
    inFlight--;
    return ages[hint.url] ? page(hint.url, ages[hint.url]) : null;
  };
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.min(ms, 2)));
  db.saveSource(
    { ...page('https://lab.example/known', 1), origin: 'feed:Lab' },
    { id: 'e-known', title: 'Known', keywords: [] },
    now,
  );

  const dry = await seedHistory(db, { now, feeds, get, fetchPage, sleep, dryRun: true, log: () => {} });
  assert.equal(dry.discovered, 5, 'the 400-day-old item is outside the window');
  assert.equal(dry.alreadyStored, 1);
  assert.equal(dry.toFetch, 4);
  assert.deepEqual(fetched, [], 'a dry run fetches no pages');
  assert.ok(dry.sources.find(({ source }) => source === 'Hacker News').failed);
  assert.equal(dry.sources.find(({ source }) => source === 'Lab').found, 5);

  const outcome = await seedHistory(db, { now, feeds, get, fetchPage, sleep, log: () => {} });
  assert.deepEqual(
    { saved: outcome.saved, skipped: outcome.skipped, outside: outcome.outside },
    { saved: 2, skipped: 1, outside: 1 },
  );
  assert.ok(most <= 2, 'at most two fetches at a time from one site');
  assert.deepEqual(db.sourcesByUrl(['https://lab.example/redated']), [], 'a page dated outside the window is not kept');
  assert.deepEqual(outcome.savedBy, { 'feed:Lab': 2 });
  const [old] = db.sourcesByUrl(['https://lab.example/old']);
  assert.equal(old.origin, 'seed:feed:Lab');
  const story = db.db.prepare('select first_seen from events where id = ?').get(old.event_id);
  assert.equal(story.first_seen, new Date(now - 60 * DAY).toISOString(), 'a seeded story is dated by its publication');
  assert.ok(!db.recentEvents(now).some(({ id }) => id === old.event_id), 'so it never counts as a recent story');
  assert.deepEqual(
    db.unassessedSources('rubric', 10).map(({ url }) => url),
    ['https://lab.example/known'],
    'seeded sources are never scored',
  );
  assert.ok(
    db.searchSources('sparse attention kernels', { now }).some(({ url }) => url === 'https://lab.example/old'),
    'research finds them',
  );

  const again = await seedHistory(db, { now, feeds, get, fetchPage, sleep, log: () => {} });
  assert.equal(again.toFetch, 2, 'only the pages not kept are tried again');
  assert.equal(again.saved, 0);
});

test('the seed window is bounded', async () => {
  await assert.rejects(seedHistory(new EditorialStore(), { days: 0, feeds: [] }), /1 to 365 days/);
  await assert.rejects(seedHistory(new EditorialStore(), { days: 400, feeds: [] }), /1 to 365 days/);
});
