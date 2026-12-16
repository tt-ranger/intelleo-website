/** The corpus, balance and timing context a draft is planned, written and checked against. */
import { articlesInWindow, clusterCounts, subjectCounts } from '../../lib/articles.mjs';
import { KICKER_STYLES, TITLE_STYLES } from '../headers.mjs';
import { TEMPLATES, templateWords } from '../templates.mjs';

export function articleContext(corpus, registry, asOf = Date.now()) {
  const rolling = articlesInWindow(corpus, registry.balance.subjectWindowDays, asOf);
  const recent = articlesInWindow(corpus, 30, asOf);
  return {
    corpus,
    published: corpus,
    publishedSlugs: corpus.map((entry) => entry.slug),
    registry,
    asOf,
    subjectCounts: subjectCounts(rolling),
    clusterCounts: clusterCounts(recent),
    total: recent.length,
  };
}

/**
 * What writing and checking a brief depend on besides the draft: the template, the internal links allowed, the
 * header styles, the publish date and the context the site's own checks run in. Shared with `replay`.
 */
export function draftContext(brief, { corpus, registry, now = Date.now(), existing, correction, publishAt = now }) {
  const nearby = [...corpus]
    .filter((post) => post.slug !== existing?.slug)
    .sort((a, b) => Number(b.data.cluster === brief.cluster) - Number(a.data.cluster === brief.cluster))
    .slice(0, 12);
  const template = brief.template ?? existing?.data.template;
  const spec = template ? TEMPLATES[template] : null;
  const checks = articleContext(
    corpus.filter((entry) => entry.slug !== existing?.slug),
    registry,
    now,
  );
  if (correction) checks.asOf = new Date(existing.data.publishDate).valueOf();
  return {
    allowedInternal: [`/topics/${brief.cluster}`, ...nearby.map(({ slug }) => `/blog/${slug}`)],
    template,
    spec,
    words: templateWords(template, brief.format) ?? (brief.format === 'news' ? [550, 900] : [1250, 1550]),
    header: {
      titleStyle: brief.titleStyle && { name: brief.titleStyle, guide: TITLE_STYLES[brief.titleStyle] },
      kickerStyle: brief.kickerStyle && { name: brief.kickerStyle, guide: KICKER_STYLES[brief.kickerStyle] },
    },
    // A draft held for review is dated for its publish slot, so the one-a-day rule counts it on the right day.
    publishDate: new Date(publishAt).toISOString(),
    checks,
    existing,
    correction,
  };
}
