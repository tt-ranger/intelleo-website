// @ts-check
/**
 * Published-content and editorial-capacity statistics: subject caps, cluster balance, news-hook share and per-article
 * rows. One calculation for the review dashboard (src/pages/review.astro) and `npm run stats`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wordCount } from './words.mjs';

const DAY = 86_400_000;

/**
 * An article as both readers see it: Astro collection entries and scripts/lib/articles.mjs records both fit, with
 * dates as Date objects or ISO strings.
 * @typedef {{
 *   slug: string,
 *   body?: string,
 *   data: {
 *     title: string, cluster: string, subject: string,
 *     publishDate: Date | string, updatedDate?: Date | string,
 *     sources?: unknown[], newsHook?: unknown, originalData?: boolean,
 *   },
 * }} StatsArticle
 * @typedef {{ id: string, cluster: string, cap: number, count: number, state: 'ok' | 'near' | 'full' }} SubjectStat
 * @typedef {{ slug: string, reasons: string[] }} Rejected
 */

const toDate = (/** @type {Date | string} */ value) => (value instanceof Date ? value : new Date(value));

/**
 * Rejected drafts written by the quality gate's --quarantine mode.
 * @param {string} [dir]
 * @returns {Rejected[]}
 */
export function readRejected(dir = './drafts') {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.rejected.txt'))
    .map((f) => {
      const body = readFileSync(join(dir, f), 'utf8');
      return {
        slug: f.replace(/\.rejected\.txt$/, ''),
        reasons: body.split('\n').filter((l) => l.startsWith('[')),
      };
    });
}

/**
 * @param {{
 *   posts: StatsArticle[],
 *   registry: { subjects: { id: string, cluster: string, cap: number }[],
 *     balance: { subjectWindowDays: number, maxClusterShare: number, minNewsHookShare: number } },
 *   rejected?: Rejected[],
 *   now?: number,
 * }} input Published (non-draft) articles; they are ordered newest first here.
 */
export function computeStats({ posts: input, registry, rejected = [], now = Date.now() }) {
  const posts = [...input].sort((a, b) => toDate(b.data.publishDate).valueOf() - toDate(a.data.publishDate).valueOf());
  const total = posts.length;

  /** @type {Record<string, number>} */
  const counts = {};
  /** @type {Record<string, number>} */
  const clusters = {};
  const windowStart = now - registry.balance.subjectWindowDays * DAY;
  for (const p of posts) {
    if (toDate(p.data.publishDate).valueOf() > windowStart) counts[p.data.subject] = (counts[p.data.subject] ?? 0) + 1;
    clusters[p.data.cluster] = (clusters[p.data.cluster] ?? 0) + 1;
  }

  /** @type {SubjectStat[]} */
  const subjects = registry.subjects
    .map((s) => {
      const count = counts[s.id] ?? 0;
      const ratio = count / s.cap;
      return {
        ...s,
        count,
        state: /** @type {SubjectStat['state']} */ (ratio >= 1 ? 'full' : ratio >= 0.8 ? 'near' : 'ok'),
      };
    })
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));

  const thirtyDaysAgo = now - 30 * DAY;
  const sixMonthsAgo = now - 182 * DAY;

  const rows = posts.map((p) => {
    const body = p.body ?? '';
    const published = toDate(p.data.publishDate);
    const updated = p.data.updatedDate ? toDate(p.data.updatedDate) : undefined;
    const last = (updated ?? published).valueOf();
    return {
      slug: p.slug,
      title: p.data.title,
      cluster: p.data.cluster,
      subject: p.data.subject,
      publishDate: published.toISOString().slice(0, 10),
      updatedDate: updated?.toISOString().slice(0, 10) ?? '',
      words: wordCount(body, { mode: 'reading' }),
      sources: p.data.sources?.length ?? 0,
      internalLinks: [...body.matchAll(/\]\((\/[^)\s]+)\)/g)].length,
      newsHook: Boolean(p.data.newsHook),
      originalData: Boolean(p.data.originalData),
      stale: last < sixMonthsAgo,
    };
  });

  const clusterShare = Object.entries(clusters)
    .map(([id, count]) => ({ id, count, share: total ? count / total : 0 }))
    .sort((a, b) => b.count - a.count);

  return {
    total,
    subjectWindowDays: registry.balance.subjectWindowDays,
    last30: posts.filter((p) => toDate(p.data.publishDate).valueOf() >= thirtyDaysAgo).length,
    subjects,
    subjectsAtCap: subjects.filter((s) => s.state === 'full').length,
    subjectsNearCap: subjects.filter((s) => s.state === 'near').length,
    headroom: subjects.reduce((n, s) => n + Math.max(0, s.cap - s.count), 0),
    clusterShare,
    clustersOverShare: clusterShare.filter((c) => total >= 10 && c.share > registry.balance.maxClusterShare),
    avgWords: total ? Math.round(rows.reduce((n, r) => n + r.words, 0) / total) : 0,
    newsHookShare: total ? rows.filter((r) => r.newsHook).length / total : 0,
    minNewsHookShare: registry.balance.minNewsHookShare,
    originalDataCount: rows.filter((r) => r.originalData).length,
    staleCount: rows.filter((r) => r.stale).length,
    rejected,
    rows,
  };
}
