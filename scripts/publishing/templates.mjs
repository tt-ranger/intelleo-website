/**
 * Article templates: the structure an article follows, the info boxes it must
 * carry (`required`; `optional` lists the ones that suit it, but any type may be
 * added) and the figures that suit it. The planner picks one per brief,
 * avoiding templates used in the most recent articles, so consecutive
 * articles read and look different.
 *
 * Supersedes the older `shape` field; published articles that only have a
 * shape are mapped to the template it became, for rotation.
 */
export const TEMPLATES = Object.freeze({
  dispatch: {
    label: 'Dispatch',
    formats: ['news'],
    words: [450, 700],
    boxes: { required: ['tldr'], optional: ['metrics', 'callout'] },
    figures: ['timeline', 'stat', 'comparison'],
    titleStyles: ['casual', 'contrarian', 'question'],
    structure: `News. Open with the change in two or three sentences. Then: what was announced and when; what it changes
compared with before; who should act now and who can wait; and what to watch. Keep the announcement summary short.`,
  },
  teardown: {
    label: 'Teardown',
    formats: ['explainer'],
    words: [800, 1200],
    boxes: { required: ['tldr', 'checklist'], optional: ['callout', 'metrics'] },
    figures: ['flow', 'quadrant', 'comparison'],
    titleStyles: ['casual', 'question', 'equation'],
    structure: `How something works. Open with a concrete scenario where it matters. Build from the simplest piece to the
full picture, then cover the failure modes and how to diagnose them.`,
  },
  scorecard: {
    label: 'Scorecard',
    formats: ['analysis', 'explainer'],
    words: [700, 1100],
    boxes: { required: ['metrics', 'verdict'], optional: ['tldr', 'callout'] },
    figures: ['comparison', 'chart', 'quadrant'],
    titleStyles: ['versus', 'equation', 'question', 'contrarian'],
    // The planner must find this many quoted numbers before it may choose a scorecard.
    minMetrics: 3,
    structure: `Compare two to four options a team is choosing between, on evidence. Open with the decision and who faces
it. Organise sections by criterion, not by option. End with a verdict per situation.`,
  },
  mythbuster: {
    label: 'Mythbuster',
    formats: ['analysis'],
    words: [700, 1100],
    boxes: { required: ['mythPairs'], optional: ['tldr', 'metrics', 'callout'] },
    figures: ['stat', 'chart', 'comparison'],
    titleStyles: ['contrarian', 'equation', 'question'],
    structure: `Open with a belief practitioners commonly hold. Each section takes one belief, states what the sources actually
show, and what to do instead. Close with what remains genuinely uncertain.`,
  },
  explained: {
    label: 'Explained',
    formats: ['analysis', 'explainer'],
    words: [700, 1000],
    boxes: { required: ['tldr'], optional: ['metrics', 'callout'] },
    figures: ['paper', 'chart', 'paired', 'flow', 'comparison', 'stat'],
    titleStyles: ['casual', 'question'],
    // A research paper explained to a smart reader outside the field; used whenever the hero is a paper.
    forPapers: true,
    structure: `A piece of research explained to a smart reader outside the field, in five short sections whose headings
are reader questions. 1. The idea: what the big concept is, in plain words, and which part of it this work tests.
2. The finding: the one problem or result the work unearthed, made concrete with one everyday analogy and the one
example from the work. 3. How they tested it: very simply, in about 120 words, without counts or terms the reader does
not need. 4. The results: how the subjects fared, with the work's own figure and at most three takeaways. 5. Where it
fits: other work exists; what makes this one strong; its main caveat, said once.`,
  },
  playbook: {
    label: 'Playbook',
    formats: ['explainer', 'analysis'],
    words: [700, 1100],
    boxes: { required: ['steps', 'checklist'], optional: ['tldr', 'callout'] },
    figures: ['flow', 'decision'],
    titleStyles: ['casual', 'question'],
    structure: `A practical how-to. Open with the outcome and the prerequisites. Sections are ordered steps, each saying what
to do, how to tell it worked, and a common mistake. Close with what to do when it goes wrong.`,
  },
});

export const TEMPLATE_NAMES = Object.keys(TEMPLATES);
/** Templates a paper-led brief may use: the reader-first explainer, whatever the rotation. */
export const PAPER_TEMPLATES = TEMPLATE_NAMES.filter((name) => TEMPLATES[name].forPapers);

/** The template each older `shape` became. */
export const LEGACY_SHAPES = Object.freeze({
  'what-changed': 'dispatch',
  comparison: 'scorecard',
  'decision-guide': 'scorecard',
  'myth-vs-evidence': 'mythbuster',
  playbook: 'playbook',
  'how-it-works': 'teardown',
  'field-guide': 'teardown',
});
export const LEGACY_SHAPE_NAMES = Object.keys(LEGACY_SHAPES);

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
  const allowed = TEMPLATE_NAMES.filter((name) => !TEMPLATES[name].forPapers && fits(name));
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
