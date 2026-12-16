import {
  CURRENT_TEMPLATE,
  LEGACY_SHAPE_NAMES,
  LEGACY_SHAPES,
  TEMPLATE_NAMES,
  TEMPLATES,
  templateWords,
} from '../../shared/content-types.mjs';

// Template and shape definitions live in shared/content-types.mjs, so the site's schema and CMS use the same lists.
// New briefs are all CURRENT_TEMPLATE ("story"); the rotation helpers below serve legacy articles and stored drafts.
export { CURRENT_TEMPLATE, LEGACY_SHAPE_NAMES, LEGACY_SHAPES, TEMPLATE_NAMES, TEMPLATES, templateWords };
/** Templates a paper-led brief may use: the reader-first explainer, whatever the rotation. */
export const PAPER_TEMPLATES = TEMPLATE_NAMES.filter((name) => TEMPLATES[name].forPapers);

const RECENT = 3;

export const templateOf = (data) => data.template ?? LEGACY_SHAPES[data.shape] ?? null;

/** Templates of the most recent articles, newest first. */
export function recentTemplates(corpus, count = RECENT) {
  return [...corpus]
    .filter(({ data }) => templateOf(data))
    .sort((a, b) => new Date(b.data.publishDate) - new Date(a.data.publishDate))
    .slice(0, count)
    .map(({ data }) => templateOf(data));
}

/**
 * Templates the planner may use for these formats. Recently used ones are
 * excluded unless that would leave a format with none. A paper-led brief gets
 * the paper templates whatever the rotation; other briefs never get them.
 */
export function availableTemplates(formats, recent = [], { paper = false } = {}) {
  const fits = (name) => TEMPLATES[name].formats.some((format) => formats.includes(format));
  if (paper) return PAPER_TEMPLATES.filter(fits);
  const allowed = TEMPLATE_NAMES.filter((name) => !TEMPLATES[name].forPapers && !TEMPLATES[name].current && fits(name));
  const fresh = allowed.filter((name) => !recent.includes(name));
  const covers = formats.every((format) => fresh.some((name) => TEMPLATES[name].formats.includes(format)));
  return covers ? fresh : allowed;
}

/**
 * A template whose data quota the brief cannot meet is swapped for one that
 * needs no quota, so a scorecard never ships with invented or missing numbers.
 */
const FALLBACK = Object.freeze({ news: 'dispatch', explainer: 'teardown', analysis: 'playbook' });

export function fitTemplate(name, format, metricCount) {
  const template = TEMPLATES[name];
  if (template && template.formats.includes(format) && metricCount >= (template.minMetrics ?? 0)) return name;
  return FALLBACK[format];
}
