/**
 * One-time history seed: reads the last `days` (default 90) of our own feeds and adapters into the local store, so
 * research can draw on months of history from the start instead of only what the daily refresh has seen.
 *
 *   npm run publish:daily -- seed [--days=90] [--dry-run]
 *
 * - Feeds give what they still list; one that does not reach back far enough is paged: Substack through its archive
 *   API, any other feed (or a Substack archive that refuses) by asking for `?paged=N` (WordPress), stopping as soon
 *   as a page adds nothing. A feed that cannot page reports how far back it reached.
 * - Only pages whose own date falls in the window are kept (sitemap dates are edit times, not publication).
 * - At most two fetches at a time per site; arXiv also keeps its own crawl delay (arxiv.mjs), which sets the pace.
 * - Hacker News, Hugging Face papers and Anthropic are read day by day or from the sitemap.
 * - Pages already stored are skipped, so a rerun only adds what is missing. No model calls: seeded pages are filed
 *   into stories by keyword, and a new story is dated by its publication, so it never counts as recent.
 * - Seeded sources (origin `seed:…`) are research history only: they are never scored, so they never become heroes
 *   or spend the model budget, and they are kept like any other source (90 days from the seed). It only adds
 *   sources, as the daily refresh does, so it runs beside the timers' runs without taking their lock.
 */
import { parse } from 'yaml';
import { readFileSync } from 'node:fs';
import { fetchPublic } from './public-fetch.mjs';
import { canonicalUrl, fetchPublisher, groupEvent, parseFeed } from './sources.mjs';
import { anthropicHints, hfPaperHints, hnHints } from './stories.mjs';

const DAY = 86_400_000;
const MAX_PAGES = 20;
const HN_PER_DAY = 5;
const PAPERS_PER_DAY = 3;
const CONCURRENCY = 6;
const PER_HOST = 2;
const FEED_ACCEPT = 'application/xml,text/xml,application/atom+xml,application/rss+xml';

const isoDay = (time) => new Date(time).toISOString().slice(0, 10);
const within =
  (since, now) =>
  ({ date }) => {
    const time = Date.parse(date);
    return Number.isFinite(time) && time >= since && time <= now;
  };
async function text(get, url, accept) {
  const response = await get(url, { accept, limit: 5_000_000 });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.text();
}

/**
 * A feed's items from the last window, paging back when the feed itself stops short of `since`. Returns
 * `{ items, reach }`: reach is the oldest date found, so a feed that cannot go back far enough says how far it went.
 */
export async function feedHistory(source, { since, now, get = fetchPublic, maxPages = MAX_PAGES }) {
  const keep = within(since, now);
  const xml = await text(get, source.url.replace(/^http:/, 'https:'), FEED_ACCEPT);
  const seen = new Map(parseFeed(xml, source, { limit: Infinity }).map((item) => [item.url, item]));
  const oldest = () => Math.min(...[...seen.values()].map(({ date }) => Date.parse(date)).filter(Number.isFinite));
  const short = () => seen.size && oldest() > since;
  if (short() && /<generator>\s*Substack|substack(?:cdn)?\.com/i.test(xml)) {
    // Substack's archive lists every post, newest first, 12 at a time (some publications refuse larger pages). Older
    // publications answer a list and page by offset; newer ones answer { posts, nextCursor } and page by cursor.
    const origin = new URL(source.url).origin;
    let offset = 0;
    let cursor = null;
    try {
      for (let page = 0; page < maxPages && short(); page++) {
        const after = cursor ? `&cursor=${encodeURIComponent(cursor)}` : offset ? `&offset=${offset}` : '';
        const body = JSON.parse(
          await text(get, `${origin}/api/v1/archive?sort=new&limit=12${after}`, 'application/json'),
        );
        const posts = Array.isArray(body) ? body : body?.posts;
        if (!Array.isArray(posts) || !posts.length) break;
        for (const post of posts) {
          if (post?.canonical_url && post.post_date && post.audience !== 'only_paid' && !seen.has(post.canonical_url)) {
            seen.set(post.canonical_url, {
              url: post.canonical_url,
              date: post.post_date,
              primary: source.primary ?? true,
            });
          }
        }
        offset += posts.length;
        if (!Array.isArray(body) && !(cursor = body.nextCursor)) break;
      }
    } catch {
      /* Not a Substack archive after all: page the feed instead. */
    }
  }
  // WordPress feeds page with ?paged=N; other servers ignore it and repeat the feed, which adds nothing and stops.
  for (let page = 2; page <= maxPages && short(); page++) {
    const next = new URL(source.url.replace(/^http:/, 'https:'));
    next.searchParams.set('paged', String(page));
    let items;
    try {
      items = parseFeed(await text(get, next.href, FEED_ACCEPT), source, { limit: Infinity });
    } catch {
      break;
    }
    const added = items.filter((item) => !seen.has(item.url));
    if (!added.length) break;
    for (const item of added) seen.set(item.url, item);
  }
  const items = [...seen.values()].filter(keep);
  return { items, reach: Number.isFinite(oldest()) ? isoDay(oldest()) : null };
}

/** The top AI stories on Hacker News for each day of the window (at least 100 points). */
export async function hackerNewsHistory({ since, now, get = fetchPublic, perDay = HN_PER_DAY }) {
  const items = [];
  for (let start = since; start < now; start += DAY) {
    const from = Math.floor(start / 1000);
    const to = Math.floor(Math.min(start + DAY, now) / 1000);
    const filters = encodeURIComponent(`points>=100,created_at_i>${from},created_at_i<=${to}`);
    const json = JSON.parse(
      await text(
        get,
        `https://hn.algolia.com/api/v1/search_by_date?tags=story&hitsPerPage=200&numericFilters=${filters}`,
        'application/json',
      ),
    );
    items.push(...hnHints(json).slice(0, perDay));
  }
  return { items };
}

/** The most upvoted Hugging Face daily papers for each day of the window. */
export async function paperHistory({ since, now, get = fetchPublic, perDay = PAPERS_PER_DAY }) {
  const items = [];
  for (let start = since; start < now; start += DAY) {
    const json = JSON.parse(
      await text(get, `https://huggingface.co/api/daily_papers?date=${isoDay(start)}`, 'application/json'),
    );
    items.push(...hfPaperHints(json, perDay));
  }
  return { items };
}

/** Every Anthropic news and research page changed within the window (each page's own date decides later). */
export async function anthropicHistory({ since, now, get = fetchPublic }) {
  const xml = await text(get, 'https://www.anthropic.com/sitemap.xml', 'application/xml,text/xml');
  return { items: anthropicHints(xml, now, Infinity, Math.ceil((now - since) / DAY)) };
}

/** The window's discovery tasks: [name, origin, discover]. */
function historyTasks({ since, now, get, feeds }) {
  return [
    ...feeds.map((source) => [
      source.publisher,
      `feed:${source.publisher}`,
      () => feedHistory(source, { since, now, get }),
    ]),
    ['Hacker News', 'adapter:hacker-news', () => hackerNewsHistory({ since, now, get })],
    ['Hugging Face Papers', 'adapter:hf-papers', () => paperHistory({ since, now, get })],
    ['Anthropic', 'adapter:anthropic', () => anthropicHistory({ since, now, get })],
  ];
}

/** Hints ordered so that consecutive fetches go to different hosts. */
export function interleaveByHost(hints) {
  const byHost = new Map();
  for (const hint of hints) {
    const host = new URL(hint.url).host;
    if (!byHost.has(host)) byHost.set(host, []);
    byHost.get(host).push(hint);
  }
  const queues = [...byHost.values()];
  const ordered = [];
  for (let index = 0; ordered.length < hints.length; index++) {
    for (const queue of queues) if (queue[index]) ordered.push(queue[index]);
  }
  return ordered;
}

/**
 * Seeds the store with the window's history. Idempotent: anything already stored is skipped. With `dryRun` it only
 * discovers and reports what it would fetch.
 */
export async function seedHistory(
  db,
  {
    days = 90,
    now = Date.now(),
    dryRun = false,
    get = fetchPublic,
    fetchPage = fetchPublisher,
    log = console.log,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    feeds = parse(readFileSync(new URL('../../src/data/feeds.yaml', import.meta.url), 'utf8')).feeds,
  } = {},
) {
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error('The seed window must be 1 to 365 days.');
  const since = now - days * DAY;
  const tasks = historyTasks({ since, now, get, feeds });
  const results = await Promise.allSettled(tasks.map(([, , discover]) => discover()));
  const hints = new Map();
  const report = [];
  results.forEach((result, index) => {
    const [name, origin] = tasks[index];
    if (result.status === 'rejected') {
      report.push({ source: name, failed: result.reason?.message ?? String(result.reason) });
      return;
    }
    let found = 0;
    for (const item of result.value.items) {
      try {
        const url = canonicalUrl(item.url);
        const previous = hints.get(url);
        if (!previous || (item.primary && !previous.primary)) hints.set(url, { ...item, url, origin });
        found++;
      } catch {
        /* Ignore malformed or non-public URLs. */
      }
    }
    report.push({ source: name, found, ...(result.value.reach && { reach: result.value.reach }) });
  });
  const stored = db.storedUrls([...hints.keys()]);
  const queue = interleaveByHost([...hints.values()].filter(({ url }) => !stored.has(url)));
  const summary = {
    days,
    since: isoDay(since),
    discovered: hints.size,
    alreadyStored: stored.size,
    toFetch: queue.length,
  };
  log(JSON.stringify({ seed: 'discovered', ...summary, sources: report }));
  if (dryRun) return { ...summary, sources: report };

  const events = db.recentEvents(now);
  const keep = within(since, now);
  const busy = new Map();
  const hostOf = ({ url }) => new URL(url).host;
  let saved = 0;
  let skipped = 0;
  let outside = 0;
  const savedBy = {};
  async function worker() {
    while (queue.length) {
      const index = queue.findIndex((hint) => (busy.get(hostOf(hint)) ?? 0) < PER_HOST);
      if (index < 0) {
        await sleep(250);
        continue;
      }
      const [hint] = queue.splice(index, 1);
      const host = hostOf(hint);
      busy.set(host, (busy.get(host) ?? 0) + 1);
      let page = null;
      try {
        page = await fetchPage(hint, now);
      } catch {
        /* Counted as skipped. */
      } finally {
        busy.set(host, busy.get(host) - 1);
      }
      if (!page) {
        skipped++;
        continue;
      }
      if (!keep(page)) {
        outside++;
        continue;
      }
      const source = { ...page, origin: `seed:${hint.origin}`, signals: hint.signals ?? null };
      const event = groupEvent(source, events);
      if (!events.some(({ id }) => id === event.id)) events.push(event);
      db.saveSource({ ...source, role: 'coverage' }, event, now, { firstSeen: Date.parse(source.date ?? '') || now });
      saved++;
      savedBy[hint.origin] = (savedBy[hint.origin] ?? 0) + 1;
      if (saved % 50 === 0) log(JSON.stringify({ seed: 'progress', saved, skipped, outside, remaining: queue.length }));
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  const outcome = { ...summary, saved, skipped, outside, savedBy };
  log(JSON.stringify({ seed: 'done', ...outcome }));
  return outcome;
}
