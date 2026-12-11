import { readFileSync } from 'node:fs';
import { load } from 'cheerio';
import { parse } from 'yaml';
import { fetchPublic, publicUrl } from './public-fetch.mjs';
import { hash, saveSource } from './store.mjs';
import { anthropicNews, cachedText, hackerNewsAlgolia, hfDailyPapers } from './stories.mjs';
import { arxivAbsUrl, arxivId, fetchArxivPaper } from './arxiv.mjs';

const HOUR = 3600000;
export const RELEASE_REPOS = ['vllm-project/vllm', 'huggingface/transformers', 'duckdb/duckdb', 'apache/iceberg', 'kubernetes/kubernetes', 'pytorch/pytorch'];
// Sites where an organization announces its own work: a page found on one by search is a primary source.
const PRIMARY_DOMAINS = [
  'openai.com', 'anthropic.com', 'huggingface.co', 'arxiv.org', 'developers.googleblog.com', 'research.google', 'nvidia.com', 'microsoft.com',
  'aws.amazon.com', 'linuxfoundation.org', 'w3.org',
  'aboutamazon.com', 'amazon.science', 'blog.google', 'deepmind.google', 'ai.google.dev', 'cloud.google.com', 'ai.meta.com', 'about.fb.com',
  'mistral.ai', 'x.ai', 'machinelearning.apple.com', 'ibm.com', 'cohere.com', 'allenai.org', 'deepseek.com', 'databricks.com', 'servicenow.com',
  'engineering.fb.com', 'blog.cloudflare.com', 'github.blog', 'duckdb.org', 'developers.google.com', 'bair.berkeley.edu', 'aisi.gov.uk',
];
// Content farms, AI-written aggregators, stock-ticker and user-blog sites: never used as supporting sources.
const BLOCKED_DOMAINS = [
  'note.com', 'news.lavx.hu', 'nocode.mba', 'biggo.com', 'lapaasvoice.com', 'wisevoter.com', 'finance.yahoo.com', 'markets.ft.com',
  'simplywall.st', 'stocktitan.net', 'tradingview.com', 'longbridge.com', 'aitoolly.com', 'media4k.pages.dev', 'crowdgpt.net',
  'agifans.com', 'syncai.news', 'wpnews.pro', 'aienews.org', 'digestai.news', 'thetoolnerd.com', 'paidfreedroid.com',
  'thedigitalbriefnews.com', 'coingabbar.com', 'briefs.co', 'futuremarketinsights.com', 'analyticsinsight.net', 'rswebsols.com',
  'techgenyz.com', 'aiedgeinsights.com', 'kbbfocus.com', 'undercodetesting.com', 'fenixara.com', 'globalbrandsmagazine.com', 'itvoice.in',
];

/** Whether `url` is on a site we never use as a source (see BLOCKED_DOMAINS). */
export function blockedSource(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return BLOCKED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}
const robotsByOrigin = new Map();

/** Up to 40 passages of at most 600 characters, about 12k characters in all. */
export function cappedPassages(lines, { count = 40, length = 600, total = 12000 } = {}) {
  const out = [];
  let size = 0;
  for (const line of lines.slice(0, count)) {
    const passage = line.slice(0, length);
    if (size + passage.length > total) break;
    out.push(passage);
    size += passage.length;
  }
  return out;
}

export function canonicalUrl(value) {
  const url = publicUrl(value);
  url.hash = '';
  // A paper is one source whichever page names it (arXiv abstract, PDF or HTML, any version, or its Hugging Face
  // paper page): its unversioned arXiv abstract page, which arXiv asks us to link.
  const paper = arxivId(url.href);
  if (paper) return arxivAbsUrl(paper);
  for (const name of [...url.searchParams.keys()]) {
    if (/^utm_|^(fbclid|gclid|mc_cid|mc_eid|ref_src|trk)$/i.test(name)) url.searchParams.delete(name);
  }
  url.searchParams.sort();
  return url.href;
}

function dateOrNull(value, now = Date.now()) {
  const date = Date.parse(value);
  return Number.isFinite(date) && date <= now ? new Date(date).toISOString() : null;
}

async function publicText(url, accept, { get = fetchPublic, limit } = {}) {
  const response = await get(url, { accept, ...(limit && { limit }) });
  if (!response.ok) throw new Error(`Publisher HTTP ${response.status}.`);
  return response.text();
}

export function parseFeed(xml, source, { limit = 12 } = {}) {
  const $ = load(xml, { xml: true });
  // A feed with `categories` keeps only the items tagged with one of them (RSS <category>, Atom <category term>).
  const wanted = source.categories?.length ? new Set(source.categories.map((name) => name.toLowerCase())) : null;
  const rows = $('item, entry').toArray().map((item) => {
    const node = $(item);
    const links = node.children('link');
    const link = links.filter('[rel="alternate"]').first().attr('href') ?? links.first().attr('href') ?? links.first().text();
    const date = node.children('pubDate, published, dc\\:date').first().text();
    const tags = node.children('category').toArray().map((tag) => ($(tag).attr('term') ?? $(tag).text()).trim().toLowerCase());
    return { url: link, date, primary: source.primary ?? true, tags };
  }).filter((row) => row.url && (!wanted || row.tags.some((tag) => wanted.has(tag))))
    .map(({ tags, ...row }) => row);
  // Newest first when every item is dated: some feeds (mirrors among them) list oldest first, and only `limit` are kept.
  if (rows.every(({ date }) => !Number.isNaN(Date.parse(date)))) rows.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return rows.slice(0, limit);
}

/** Feeds from src/data/feeds.yaml, fetched with conditional requests (an unchanged feed costs a 304). */
function rssSources(db, now) {
  const { feeds } = parse(readFileSync(new URL('../../src/data/feeds.yaml', import.meta.url), 'utf8'));
  return feeds.map((source) => [source.publisher, async () => {
    const { body } = await cachedText(db, source.url.replace(/^http:/, 'https:'), 'application/xml,text/xml,application/atom+xml,application/rss+xml', { now });
    return parseFeed(body, source);
  }, `feed:${source.publisher}`]);
}

export async function releases(repo, { perPage = 3, get = fetchPublic, limit } = {}) {
  const data = JSON.parse(await publicText(`https://api.github.com/repos/${repo}/releases?per_page=${perPage}`, 'application/vnd.github+json', { get, limit }));
  return data.filter((release) => !release.draft && !release.prerelease && release.published_at)
    .map((release) => ({ url: release.html_url, date: release.published_at, primary: true, signals: { reactions: release.reactions?.total_count ?? 0 } }));
}

/**
 * Whether robots.txt lets us read `url`. A missing file allows everything; a refusal or error disallows. A server
 * error or network failure is not remembered, so the next lookup asks again instead of skipping the site for the run.
 */
export async function allowedByRobots(url) {
  const { origin, pathname } = new URL(url);
  if (!robotsByOrigin.has(origin)) {
    const forget = () => { robotsByOrigin.delete(origin); return null; };
    robotsByOrigin.set(origin, fetchPublic(`${origin}/robots.txt`, { accept: 'text/plain', limit: 200000 })
      .then(async (response) => {
        if ([404, 410].includes(response.status)) return '';
        if (response.ok) return response.text();
        return response.status >= 500 || response.status === 429 ? forget() : null;
      }).catch(forget));
  }
  const text = await robotsByOrigin.get(origin);
  if (text === null) return false;
  const groups = [];
  let group;
  for (const line of text.split(/\r?\n/)) {
    const [key, ...parts] = line.split('#', 1)[0].trim().split(':');
    const value = parts.join(':').trim();
    if (key.toLowerCase() === 'user-agent') {
      if (!group || group.rules.length) {
        group = { agents: [], rules: [] };
        groups.push(group);
      }
      group.agents.push(value.toLowerCase());
    } else if (group && /^(allow|disallow)$/i.test(key) && value) {
      group.rules.push({ allow: key.toLowerCase() === 'allow', value });
    }
  }
  const specific = groups.filter(({ agents }) => agents.includes('intelleoeditorial'));
  const rules = (specific.length ? specific : groups.filter(({ agents }) => agents.includes('*'))).flatMap(({ rules }) => rules);
  const matches = rules.filter(({ value }) => {
    const anchored = value.endsWith('$');
    const pattern = (anchored ? value.slice(0, -1) : value).split('*')
      .map((part) => part.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')).join('.*');
    return new RegExp(`^${pattern}${anchored ? '$' : ''}`).test(pathname);
  });
  matches.sort((a, b) => b.value.length - a.value.length || Number(b.allow) - Number(a.allow));
  return matches[0]?.allow ?? true;
}

function compact(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function articleMetadata($) {
  const documents = $('script[type="application/ld+json"]').toArray().flatMap((node) => {
    try {
      const parsed = JSON.parse($(node).text());
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      return [];
    }
  });
  return documents.flatMap((document) =>
    Array.isArray(document?.['@graph']) ? [...document['@graph'], document] : [document],
  ).find((document) => {
    const types = [document?.['@type']].flat();
    return types.some((type) => ['Article', 'NewsArticle', 'TechArticle', 'ScholarlyArticle', 'BlogPosting', 'Report'].includes(type));
  });
}

const RESTRICTED = /\b(noai|none|noindex|nosnippet|noarchive)\b|\bmax-snippet:\s*0\b/i;

export function extractPublisher(html, responseUrl, hint = {}, now = Date.now()) {
  const $ = load(html);
  const meta = (name) => $(
    `meta[property="${name}"], meta[name="${name}"], meta[itemprop="${name}"]`,
  ).first().attr('content');
  const structured = articleMetadata($);
  if (structured?.isAccessibleForFree === false || structured?.isAccessibleForFree === 'false'
      || [meta('robots'), meta('intelleoeditorial')].some((item) => RESTRICTED.test(item ?? ''))) return null;
  const canonical = $('link[rel="canonical"]').first().attr('href');
  let url = canonicalUrl(responseUrl);
  if (canonical) {
    const resolved = new URL(canonical, url);
    if (resolved.origin === new URL(url).origin) url = canonicalUrl(resolved);
  }
  const host = new URL(url).hostname.replace(/^www\./, '');
  const title = compact(meta('og:title') ?? structured?.headline ?? $('h1').first().text()) || compact($('title').text());
  if (title.length < 10 || /^(access denied|just a moment|verify you are human|page not found)/i.test(title)) return null;
  const publisher = compact(meta('og:site_name') ?? structured?.publisher?.name) || host;
  const date = dateOrNull(
    meta('article:published_time') ?? meta('datePublished') ?? meta('citation_publication_date') ?? structured?.datePublished
      ?? $('article time[datetime], main time[datetime], relative-time[datetime]').first().attr('datetime')
      // Pages without a machine-readable date fall back to the date the feed or search reported for them.
      ?? hint.date ?? null, now,
  );
  // React streaming (Next.js and others) sends the page's content in hidden <div id="S:n"> segments that a script
  // swaps into place: they are the article, not hidden text.
  $('script, style, nav, header, footer, aside, form, .sr-only').remove();
  $('[hidden]').not('[id^="S:"]').remove();
  const root = $('article').first().length ? $('article').first() : $('main, [role="main"]').first();
  // Scholarly pages (arXiv) keep the abstract in metadata, outside the page's paragraphs: it leads the passages.
  const abstract = compact(meta('citation_abstract'));
  const passages = [...(abstract.length > 70 ? [abstract] : []), ...(root.length ? root : $('body')).find('p, li, td, dd').toArray()
    .map((node) => compact($(node).text())).filter((line) => line.length > 70)];
  const primary = hint.primary || PRIMARY_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`))
    || (host === 'github.com' && /\/releases\/tag\//.test(new URL(url).pathname));
  if (!passages.length) return null;
  // Keep short publisher passages for source verification. Pages with an explicit
  // archiving/text restriction are filtered before this point.
  return {
    url, title: title.slice(0, 240), publisher: publisher.slice(0, 120), date, lang: compact($('html').attr('lang') ?? '').slice(0, 12) || null,
    type: primary ? 'primary' : host === 'news.ycombinator.com' ? 'community' : 'independent',
    hash: hash(passages.join('\n').slice(0, 12000)),
    excerpts: [...new Set(passages)].slice(0, 10).map((line) => line.slice(0, 380)),
    // The fuller text (about 12k characters): the writer and the fact-check work from the passages relevant to
    // an article's central question (coherence.mjs), not just the opening paragraphs. Internal only.
    passages: cappedPassages([...new Set(passages)]),
  };
}

export async function fetchPublisher(hint, now) {
  const url = canonicalUrl(hint.url);
  const paper = arxivId(url);
  if (paper) return fetchArxivPaper(paper, { hint, now, get: fetchPublic, permitted: allowedByRobots });
  if (!await allowedByRobots(url)) return null;
  // Some publisher pages (heavy announcement pages) exceed the default limit; 5 MB still bounds the download.
  const response = await fetchPublic(url, { limit: 5_000_000 });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')
      || RESTRICTED.test(response.headers.get('x-robots-tag') ?? '')) return null;
  if (new URL(response.url).origin !== new URL(url).origin && !await allowedByRobots(response.url)) return null;
  return extractPublisher(await response.text(), response.url, hint, now);
}

const STOP_WORDS = new Set(['about', 'after', 'could', 'first', 'their', 'these', 'using', 'which', 'would', 'release', 'launches', 'official', 'latest']);
function keywords(title) {
  return [...new Set(title.toLowerCase().match(/[a-z0-9][a-z0-9.-]{2,}/g) ?? [])]
    .filter((word) => !STOP_WORDS.has(word)).slice(0, 18).sort();
}

export function groupEvent(source, events) {
  const words = keywords(source.title);
  for (const event of events) {
    const shared = event.keywords.filter((word) => words.includes(word)).length;
    const union = new Set([...words, ...event.keywords]).size;
    if (shared >= 3 && shared / union >= 0.48) return event;
  }
  return { id: hash(words.join(' ') || source.url).slice(0, 32), title: source.title, keywords: words };
}

/**
 * Files fetched sources into stories. `cluster(items, events)` (stories.mjs `clusterStories`) groups them by event in
 * one model call; anything it leaves out, or everything when it fails or is absent, falls back to keyword grouping.
 */
export async function fileSources(fetched, events, cluster, now) {
  let assigned = new Map();
  if (cluster && fetched.length) {
    try {
      assigned = await cluster(fetched, events);
    } catch (error) {
      console.log(JSON.stringify({ clustering: 'failed', reason: error.message }));
    }
  }
  const newStories = new Map();
  return fetched.map((source) => {
    const match = assigned.get(source.url);
    if (match?.eventId) {
      const event = events.find(({ id }) => id === match.eventId);
      if (event) return { source: { ...source, role: match.role }, event };
    }
    if (match?.newKey) {
      if (!newStories.has(match.newKey)) {
        const event = { id: hash(`story ${match.summary} ${now}`).slice(0, 32), title: match.summary, summary: match.summary, keywords: keywords(match.summary) };
        newStories.set(match.newKey, event);
        events.push(event);
      }
      return { source: { ...source, role: match.role }, event: newStories.get(match.newKey) };
    }
    const event = groupEvent(source, events);
    if (!events.some(({ id }) => id === event.id)) events.push(event);
    return { source: { ...source, role: 'coverage' }, event };
  });
}

export async function ingestSources(db, { now = Date.now(), cluster = null } = {}) {
  // Each task: [name, run, origin]: our own feeds and adapters. Search is used only to find support for a chosen
  // hero (research.mjs gatherSupport); broad daily search brought in mostly noise and was dropped.
  const tasks = [...rssSources(db, now),
    ['Hacker News', () => hackerNewsAlgolia(db, { now }), 'adapter:hacker-news'],
    ['Hugging Face Papers', () => hfDailyPapers(db, { now }), 'adapter:hf-papers'],
    ['Anthropic', () => anthropicNews(db, { now }), 'adapter:anthropic'],
    ...RELEASE_REPOS.map((repo) => [repo, () => releases(repo), 'adapter:github-releases'])];
  const results = await Promise.allSettled(tasks.map(([, run]) => run()));
  const hints = new Map();
  const failures = new Set();
  function add(items, origin) {
    for (const item of items) {
      try {
        const url = canonicalUrl(item.url);
        const previous = hints.get(url);
        // The primary hint wins for the same page.
        if (!previous || item.primary) {
          hints.set(url, { ...item, url, origin });
        }
      } catch { /* Ignore malformed or non-public discovery URLs. */ }
    }
  }
  const originOf = (index) => tasks[index][2];
  results.forEach((result, index) => {
    if (result.status === 'rejected') failures.add(tasks[index][0]);
  });
  for (let rank = 0; rank < 8; rank++) {
    results.forEach((result, index) => {
      if (result.status === 'fulfilled' && result.value[rank]) add([result.value[rank]], originOf(index));
    });
  }
  const events = db.recentEvents(now);
  const recentlyFetched = db.recentlyFetched([...hints.keys()], now);
  const queue = [...hints.values()].filter((item) => !recentlyFetched.has(item.url)).slice(0, 100);
  const refetched = [];
  const fresh = [];
  for (let start = 0; start < queue.length; start += 10) {
    const batch = queue.slice(start, start + 10);
    const pages = await Promise.allSettled(batch.map((hint) => fetchPublisher(hint, now)));
    for (const [index, result] of pages.entries()) {
      if (result.status !== 'fulfilled' || !result.value) continue;
      const source = { ...result.value, origin: batch[index].origin, signals: batch[index].signals ?? null };
      // A source already filed keeps its story (and role); only new ones are clustered.
      const event = events.find(({ id }) => id === db.sourceEventId(source.url));
      if (event) refetched.push({ source: { ...source, role: db.sourceRole(source.url) }, event });
      else fresh.push(source);
    }
  }
  const filed = [...refetched, ...await fileSources(fresh, events, cluster, now)];
  for (const { source, event } of filed) await saveSource(db, source, event);
  const saved = filed.length;
  console.log(JSON.stringify({ discovery: hints.size, saved, clustered: fresh.length, providerFailures: [...failures] }));
  return { saved, failures: [...failures] };
}
