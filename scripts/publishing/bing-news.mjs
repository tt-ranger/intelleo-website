/**
 * News discovery through Bing News's public RSS search feed: no account or
 * key, a handful of queries a day. Results are only discovery hints; every
 * article is then fetched from its publisher and scored before it can be used.
 */
import { load } from 'cheerio';

const HOUR = 3_600_000;
const MAX_RESULTS = 12;
// Bing's "past 7 days" window; results are then narrowed to the last 72 hours.
const FEED = 'https://www.bing.com/news/search?format=rss&qft=interval%3d%228%22&q=';

/** Publisher URLs and dates from a Bing News RSS document, newest window only. */
export function bingNewsUrls(xml, now = Date.now(), maxAgeHours = 72) {
  const $ = load(xml, { xml: true });
  const results = [];
  for (const item of $('item').toArray()) {
    const node = $(item);
    const link = node.children('link').first().text().trim();
    let url;
    try {
      // Links are click-tracking redirects carrying the publisher URL in `url`.
      const parsed = new URL(link);
      url = parsed.hostname.endsWith('bing.com') ? parsed.searchParams.get('url') : link;
      if (!url || !/^https?:\/\//i.test(url)) continue;
    } catch {
      continue;
    }
    const date = Date.parse(node.children('pubDate').first().text());
    if (Number.isFinite(date) && (date > now || now - date > maxAgeHours * HOUR)) continue;
    results.push({ url, date: Number.isFinite(date) ? new Date(date).toISOString() : undefined });
    if (results.length >= MAX_RESULTS) break;
  }
  return results;
}

/**
 * `maxAgeHours` (default 72) bounds result age; research on a chosen hero passes a wider window (e.g. 30 days),
 * which also drops Bing's own 7-day filter.
 */
export async function searchBingNews(query, { now = Date.now(), fetchImpl = fetch, maxAgeHours = 72 } = {}) {
  const feed = maxAgeHours > 7 * 24 ? FEED.replace('qft=interval%3d%228%22&', '') : FEED;
  const response = await fetchImpl(feed + encodeURIComponent(query), {
    redirect: 'follow',
    signal: AbortSignal.timeout(10000),
    headers: {
      accept: 'application/rss+xml,application/xml,text/xml',
      'user-agent': 'Mozilla/5.0 (compatible; intelleo-editorial)',
    },
  });
  if (!response.ok) throw new Error(`Bing News HTTP ${response.status}.`);
  return bingNewsUrls(await response.text(), now, maxAgeHours);
}
