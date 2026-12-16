/**
 * Pure content checks — no network, no filesystem writes, so they are
 * directly unit-testable. Network checks live in link-check.mjs.
 *
 * Every function returns an array of { level, code, message }.
 * level: 'error' blocks publication, 'warn' is advisory.
 */
import { wordCount, editorialDay } from './articles.mjs';
import { TEMPLATES, templateWords } from '../publishing/templates.mjs';

const err = (code, message) => ({ level: 'error', code, message });
const warn = (code, message) => ({ level: 'warn', code, message });

export const MIN_WORDS = 1200;
export const MIN_SOURCES = 3;
// An article that declares its basis may rest on fewer sources (scripts/publishing/sufficiency.mjs).
export const BASIS_SOURCES = Object.freeze({ single: 1, supported: 2 });
export const MIN_INTERNAL_LINKS = 2;
export const DUPLICATE_THRESHOLD = 0.5;
/** Share of distinctive title+answer words two articles may have in common. */
export const ANGLE_THRESHOLD = 0.5;

/** Strip fenced code so prose checks don't trip over sample code. */
function prose(body) {
  return body.replace(/```[\s\S]*?```/g, '\n');
}

export function checkSubstance(article) {
  const n = wordCount(article.body);
  // Templated articles carry boxes and figures, so their prose floor is the template's.
  const words = templateWords(article.data.template, article.data.format);
  const minimum = words ? words[0] : article.data.format === 'news' ? 500 : MIN_WORDS;
  return n < minimum ? [err('thin-content', `${n} words; minimum is ${minimum}.`)] : [];
}

export function checkSources(article) {
  const out = [];
  const sources = article.data.sources ?? [];
  const minimum = BASIS_SOURCES[article.data.basis] ?? MIN_SOURCES;
  if (sources.length < minimum) {
    out.push(
      err(
        'few-sources',
        `${sources.length} sources; minimum is ${minimum}${article.data.basis ? ` for basis "${article.data.basis}"` : ''}.`,
      ),
    );
  }
  // Every figure taken from a paper is credited, and every credit names a figure the body shows with the credit.
  for (const { src, credit } of article.data.figureCredits ?? []) {
    const shown = [...(article.body ?? '').matchAll(/!\[[^\]]*\]\(([^)\s]+)\)\s*\n\s*\n\*Figure \d+: (.*)\*/g)].find(
      ([, url]) => url === src,
    );
    if (!shown) out.push(err('figure-credit', `${src} is credited but not shown in the body.`));
    else if (!shown[2].includes(credit.slice(0, 40)))
      out.push(err('figure-credit', `${src} must carry its credit in its caption.`));
  }
  if (new Set(sources.map((source) => source?.url)).size < sources.length) {
    out.push(err('duplicate-source', 'Each citation must refer to a distinct URL.'));
  }
  sources.forEach((s, i) => {
    if (!s?.url || !/^https?:\/\//.test(s.url)) out.push(err('bad-source-url', `sources[${i}] has no valid URL.`));
    if (!s?.publisher) out.push(err('source-no-publisher', `sources[${i}] has no publisher.`));
    if (!s?.date) out.push(err('source-no-date', `sources[${i}] has no date.`));
  });
  return out;
}

export function checkAnswerFirst(article) {
  const a = (article.data.answer ?? '').trim();
  if (!a) return [err('no-answer', 'Missing `answer` — the answer-first summary is required.')];
  const sentences = a.split(/[.!?]+\s/).filter((s) => s.trim().length > 12);
  if (sentences.length < 2 || sentences.length > 4) {
    return [warn('answer-length', `answer has ${sentences.length} sentences; aim for 2-3.`)];
  }
  return [];
}

export function checkQuestionHeadings(article) {
  const h2s = prose(article.body).match(/^##\s+.+$/gm) ?? [];
  if (h2s.length < 2) return [err('too-few-sections', `${h2s.length} H2 sections; need at least 2.`)];
  const questions = h2s.filter((h) => h.trim().endsWith('?'));
  const ratio = questions.length / h2s.length;
  // Templates set their own section style (steps, criteria), so question headings are advisory there.
  const level = article.data.template ? warn : err;
  return ratio < 0.5
    ? [
        level(
          'headings-not-questions',
          `${questions.length}/${h2s.length} H2s are questions; need at least half. Question headings match how people query engines.`,
        ),
      ]
    : [];
}

const BOX_MARKER = /^\{\{box-(\d+)\}\}$/gm;
const itemWords = (value = '') => value.trim().split(/\s+/).filter(Boolean).length;

/** Templated articles must carry their required boxes, each placed exactly once and short enough to scan. */
export function checkTemplateIntegrity(article) {
  const out = [];
  const boxes = article.data.infoboxes ?? [];
  const markers = [...prose(article.body).matchAll(BOX_MARKER)].map(([, n]) => Number(n));
  const expected = boxes.map((_, index) => index + 1);
  if (markers.length !== expected.length || expected.some((n) => !markers.includes(n))) {
    out.push(
      err(
        'infobox-markers',
        `Place each of the ${boxes.length} info boxes exactly once with {{box-N}}; found ${markers.length} markers.`,
      ),
    );
  }
  const template = TEMPLATES[article.data.template];
  if (template) {
    const missing = template.boxes.required.filter((type) => !boxes.some((box) => box.type === type));
    if (missing.length)
      out.push(err('infobox-missing', `The ${article.data.template} template needs ${missing.join(', ')} boxes.`));
    // A story's summary is its opening answer: a box that repeats it, or boxes beyond the few that add something, fail.
    const excluded = boxes.filter(({ type }) => template.boxes.excluded?.includes(type)).map(({ type }) => type);
    if (excluded.length)
      out.push(
        err('infobox-excluded', `The ${article.data.template} template does not use ${excluded.join(', ')} boxes.`),
      );
    if (boxes.length > (template.boxes.max ?? Infinity))
      out.push(
        err('infobox-count', `The ${article.data.template} template allows at most ${template.boxes.max} info boxes.`),
      );
  }
  boxes.forEach((box, index) =>
    box.items.forEach((item) => {
      if (itemWords(item.text) > 14 || itemWords(item.label) > 8) {
        out.push(err('infobox-wordy', `Info box ${index + 1} has an item over 14 words (or a label over 8).`));
      }
      if (box.type === 'metrics' && (!item.value || !item.source)) {
        out.push(err('infobox-unsourced', `Info box ${index + 1}: each metric needs a value and a source.`));
      }
    }),
  );
  return out;
}

export function checkInternalLinks(article, { publishedSlugs = [], batchSlugs = [], published = [] } = {}) {
  const out = [];
  const links = [...prose(article.body).matchAll(/\]\((\/[^)\s]+)\)/g)].map((m) => m[1]);
  const pillar = `/topics/${article.data.cluster}`;
  // A story navigates by its breadcrumb (which links the pillar) and its related-reading list, so it carries no
  // compulsory in-body links; every link it does include must still resolve.
  const quotas = !TEMPLATES[article.data.template]?.current;

  if (quotas && !links.some((l) => l === pillar || l.startsWith(`${pillar}#`))) {
    out.push(
      err('no-pillar-link', `No link to the cluster pillar ${pillar}. Orphaned articles are not crawled or cited.`),
    );
  }
  const articleLinks = links.filter((l) => l.startsWith('/blog/'));
  // Same-batch articles resolve as link targets, but the sibling minimum below only counts already-published ones.
  const resolvable = new Set([...publishedSlugs, ...batchSlugs]);
  const valid = articleLinks.filter((l) => resolvable.has(l.replace(/^\/blog\//, '').replace(/\/$/, '')));
  const broken = articleLinks.filter((l) => !valid.includes(l));

  for (const b of broken)
    out.push(err('broken-internal-link', `Internal link ${b} does not resolve to a published article.`));

  // Only enforce sibling linking once the article's own cluster has enough published articles to link to.
  // Counting other clusters would push writers into forced, off-topic links.
  const prior = new Set(publishedSlugs);
  const siblings = published.filter(
    ({ slug, data }) => slug !== article.slug && prior.has(slug) && data.cluster === article.data.cluster,
  );
  if (
    quotas &&
    siblings.length >= MIN_INTERNAL_LINKS &&
    new Set(valid.map((link) => link.replace(/\/$/, ''))).size < MIN_INTERNAL_LINKS
  ) {
    out.push(
      err(
        'few-internal-links',
        `${valid.length} in-body links to existing articles; need ${MIN_INTERNAL_LINKS} (${siblings.length} published in the ${article.data.cluster} cluster).`,
      ),
    );
  }
  return out;
}

export function checkNewsFreshness(article, { maxAgeDays = 30, asOf = Date.now() } = {}) {
  const hook = article.data.newsHook;
  if (!hook) return article.data.format === 'news' ? [err('missing-news-hook', 'News requires a verified event.')] : [];
  const age = (new Date(asOf).valueOf() - new Date(hook.date).valueOf()) / 86_400_000;
  if (age < 0) return [err('future-news-hook', 'The news event is dated in the future.')];
  if (Number.isNaN(age)) return [err('bad-news-date', 'newsHook.date is not a valid date.')];
  const limit = article.data.format === 'news' ? 3 : maxAgeDays;
  return age > limit ? [err('stale-news-hook', `News event is ${Math.round(age)} days old; limit is ${limit}.`)] : [];
}

export function checkSubjectCap(article, { registry, subjectCounts = {} }) {
  const meta = registry.byId[article.data.subject];
  if (!meta) {
    return [err('unknown-subject', `subject "${article.data.subject}" is not in subjects.yaml.`)];
  }
  if (meta.cluster !== article.data.cluster) {
    return [
      err(
        'subject-cluster-mismatch',
        `subject "${article.data.subject}" belongs to cluster "${meta.cluster}", not "${article.data.cluster}".`,
      ),
    ];
  }
  const current = subjectCounts[article.data.subject] ?? 0;
  if (current >= meta.cap) {
    return [
      err(
        'subject-at-cap',
        `subject "${article.data.subject}" already has ${current}/${meta.cap} articles in the rolling window.`,
      ),
    ];
  }
  if (current + 1 >= meta.cap - 1) {
    return [
      warn(
        'subject-near-cap',
        `subject "${article.data.subject}" will be at ${current + 1}/${meta.cap}. Plan replacements.`,
      ),
    ];
  }
  return [];
}

export function checkClusterBalance(article, { clusterCounts = {}, total = 0, maxShare = 0.35 }) {
  const next = (clusterCounts[article.data.cluster] ?? 0) + 1;
  const nextTotal = total + 1;
  if (nextTotal < 10) return []; // share is meaningless on a tiny corpus
  const share = next / nextTotal;
  return share > maxShare
    ? [
        warn(
          'cluster-imbalance',
          `cluster "${article.data.cluster}" would be ${(share * 100).toFixed(0)}% of output; target is under ${(maxShare * 100).toFixed(0)}%.`,
        ),
      ]
    : [];
}

/**
 * Statistics must be attributable. A bare percentage with no year and no
 * nearby citation is the classic unverifiable AI-written claim.
 */
export function checkClaimShape(article) {
  const out = [];
  const text = prose(article.body);
  const lines = text.split(/\n/);
  lines.forEach((line, i) => {
    if (/^\s*[|>]/.test(line)) return; // tables and quotes carry their own context
    const hasStat = /\b\d+(\.\d+)?\s?%|\b\d+(\.\d+)?x\b/.test(line);
    if (!hasStat) return;
    const hasYear = /\b(19|20)\d{2}\b/.test(line);
    const hasLink = /\]\(https?:\/\//.test(line);
    if (!hasYear || !hasLink) {
      out.push(
        warn(
          'unsourced-stat',
          `line ${i + 1}: statistic without ${!hasYear ? 'a date' : ''}${!hasYear && !hasLink ? ' and ' : ''}${!hasLink ? 'a source link' : ''}.`,
        ),
      );
    }
  });
  return out;
}

/** Shingled Jaccard similarity — dependency-free near-duplicate detection. */
export function similarity(a, b, k = 5) {
  const shingles = (t) => {
    const w = t
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    const set = new Set();
    for (let i = 0; i + k <= w.length; i++) set.add(w.slice(i, i + k).join(' '));
    return set;
  };
  const A = shingles(a);
  const B = shingles(b);
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const s of A) if (B.has(s)) inter++;
  return inter / (A.size + B.size - inter);
}

const ANGLE_STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'what',
  'how',
  'why',
  'when',
  'does',
  'are',
  'can',
  'your',
  'you',
  'its',
  'into',
  'than',
  'then',
  'they',
  'their',
  'will',
  'should',
  'about',
  'more',
  'not',
]);

/**
 * Word-set Jaccard over title + answer. Catches two articles that make the
 * same point in different words, which body shingles cannot see.
 */
export function angleOverlap(a, b) {
  const words = ({ data }) =>
    new Set(
      `${data.title ?? ''} ${data.answer ?? ''}`
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2 && !ANGLE_STOPWORDS.has(w)),
    );
  const A = words(a);
  const B = words(b);
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

export function checkDuplication(article, { corpus = [], asOf = Date.now(), angleWindowDays = 90 } = {}) {
  const out = [];
  for (const other of corpus) {
    if (other.slug === article.slug) continue;
    const age = (new Date(asOf).valueOf() - new Date(other.data.publishDate).valueOf()) / 86_400_000;
    const angle = age <= angleWindowDays ? angleOverlap(article, other) : 0;
    if (angle > ANGLE_THRESHOLD) {
      out.push(
        err(
          'duplicate-angle',
          `title and answer overlap ${(angle * 100).toFixed(0)}% with ${other.slug}; threshold is ${ANGLE_THRESHOLD * 100}%.`,
        ),
      );
    }
    if (article.data.eventId && article.data.eventId === other.data.eventId) {
      out.push(err('duplicate-event', `Event already covered by ${other.slug}.`));
    }
    const s = similarity(article.body, other.body);
    if (s > DUPLICATE_THRESHOLD) {
      out.push(
        err(
          'duplicate-topic',
          `${(s * 100).toFixed(0)}% similar to ${other.slug}; threshold is ${DUPLICATE_THRESHOLD * 100}%.`,
        ),
      );
    }
    if (article.data.title.trim().toLowerCase() === other.data.title.trim().toLowerCase()) {
      out.push(err('duplicate-title', `title is identical to ${other.slug}.`));
    }
  }
  return out;
}

export function checkRateLimit(article, { published = [], maxPerDay = 4, dayLimits = {} }) {
  if (!Number.isFinite(new Date(article.data.publishDate).valueOf()))
    return [err('bad-publish-date', 'Invalid publication date.')];
  const day = editorialDay(article.data.publishDate);
  // Dated one-off exceptions (e.g. a launch batch) from subjects.yaml balance.dayLimits.
  const limit = dayLimits[day] ?? maxPerDay;
  const sameDay = published.filter(
    (p) =>
      p.slug !== article.slug &&
      Number.isFinite(new Date(p.data.publishDate).valueOf()) &&
      editorialDay(p.data.publishDate) === day,
  );
  return sameDay.length >= limit
    ? [err('rate-limit', `${sameDay.length} articles already published on ${day}; limit is ${limit}/day.`)]
    : [];
}

/** Run every pure check. Network citation checks are layered on by the CLI. */
// Automated articles published from this date are written to the grounding rules (scripts/publishing/coherence.mjs).
export const GROUNDING_SINCE = '2026-12-04';

/** The headings of H2 sections of a grounded automated article that cite no source with an inline external link. */
export function uncitedSections(article) {
  const { data, body } = article;
  if (!data.automated || !data.publishDate || new Date(data.publishDate) < new Date(GROUNDING_SINCE)) return [];
  return body
    .split(/^## /m)
    .slice(1)
    .filter((section) => !/\]\(https?:\/\/[^)]+\)/.test(section))
    .map((section) => section.split('\n')[0].trim());
}

/** Each H2 section of a grounded automated article cites at least one source with an inline external link. */
export function checkSectionCitations(article) {
  const bare = uncitedSections(article);
  return bare.length
    ? [
        err(
          'uncited-section',
          `Each section must cite a source; these do not: ${bare.map((title) => `"${title}"`).join(', ')}.`,
        ),
      ]
    : [];
}

export function runPureChecks(article, ctx) {
  return [
    ...checkSubstance(article),
    ...checkSources(article),
    ...checkAnswerFirst(article),
    ...checkQuestionHeadings(article),
    ...checkTemplateIntegrity(article),
    ...checkSectionCitations(article),
    ...checkInternalLinks(article, ctx),
    ...checkNewsFreshness(article, { maxAgeDays: ctx.registry.balance.newsHookMaxAgeDays, asOf: ctx.asOf }),
    ...checkSubjectCap(article, ctx),
    ...checkClusterBalance(article, { ...ctx, maxShare: ctx.registry.balance.maxClusterShare }),
    ...checkClaimShape(article),
    ...checkDuplication(article, ctx),
    ...checkRateLimit(article, {
      ...ctx,
      maxPerDay: ctx.registry.balance.maxPerDay,
      dayLimits: ctx.registry.balance.dayLimits,
    }),
  ];
}
