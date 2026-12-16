// @ts-check
/**
 * Article taxonomy shared by the content schema (src/content/config.ts), the CMS config, the Markdown plugin and the
 * publishing pipeline. Each list is defined once here; the name lists are typed as non-empty tuples so Astro's
 * `z.enum` keeps literal types.
 */

/** Article formats. A news article needs a news hook no more than three days old. */
export const ARTICLE_FORMATS = /** @type {const} */ (['news', 'analysis', 'explainer']);

/** Kinds of first-hand experience entry (src/content/experience). */
export const EXPERIENCE_KINDS = /** @type {const} */ (['case-study', 'benchmark', 'field-note']);

/** How each experience kind is named to readers and editors. */
export const EXPERIENCE_KIND_LABELS = Object.freeze({
  'case-study': 'Case study',
  benchmark: 'Benchmark',
  'field-note': 'Field note',
});

/**
 * Display label for a kebab-case id: "decision-guide" -> "Decision Guide".
 * @param {string} id
 */
export const labelFromId = (id) => id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Article templates: the structure an article follows, the info boxes it must
 * carry (`required`; `optional` lists the ones that suit it, but any type may be
 * added) and the figures that suit it.
 *
 * New articles are all `story`: an example-led explanation for a curious general reader whose structure comes from
 * the brief's narrative outline, not from a fixed template. The other templates are legacy: published articles and
 * stored drafts still carry them, so they stay valid and keep their checks, but the planner no longer assigns them.
 * A template may limit its boxes (`boxes.max`, `boxes.excluded`), its figures (`figureRange`) and its word range by
 * format (`wordsByFormat`, over `words`).
 *
 * Supersedes the older `shape` field; published articles that only have a
 * shape are mapped to the template it became.
 */
export const TEMPLATES = Object.freeze({
  story: {
    label: 'Story',
    formats: ['news', 'analysis', 'explainer'],
    words: [700, 1000],
    // A news report is shorter; an explainer may run longer when the material needs it.
    wordsByFormat: { news: [450, 750], analysis: [700, 1000], explainer: [700, 1200] },
    // The opening answer ("In short") is the summary, so no tldr box repeats it; boxes are supplementary.
    boxes: { required: [], optional: ['metrics', 'callout', 'steps'], max: 2, excluded: ['tldr'] },
    figures: ['flow', 'paired', 'chart', 'comparison', 'paper', 'stat', 'timeline'],
    figureRange: [0, 2],
    titleStyles: [],
    current: true,
    structure: `An example-led explanation for a curious reader with no specialist background, following the brief's
narrative outline. By default: a concrete example or surprising observation; the question it naturally raises; the
concept in plain language; what the researchers or builders actually did; what they found and why it matters; the
limitations and a closing insight. Sections may merge, disappear or change order when the material calls for it.`,
  },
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

/** @typedef {keyof typeof TEMPLATES} TemplateName */
export const TEMPLATE_NAMES = /** @type {[TemplateName, ...TemplateName[]]} */ (Object.keys(TEMPLATES));

/** The template every new brief is written to. */
export const CURRENT_TEMPLATE = 'story';

/**
 * The prose word range of a template for a format: its `wordsByFormat` entry, else its `words`; null for no template.
 * @param {string | undefined} name
 * @param {string | undefined} format
 * @returns {[number, number] | null}
 */
export function templateWords(name, format) {
  const template = name ? /** @type {Record<string, any>} */ (TEMPLATES)[name] : null;
  if (!template) return null;
  return (format && template.wordsByFormat?.[format]) ?? template.words;
}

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
/** @typedef {keyof typeof LEGACY_SHAPES} LegacyShapeName */
export const LEGACY_SHAPE_NAMES = /** @type {[LegacyShapeName, ...LegacyShapeName[]]} */ (Object.keys(LEGACY_SHAPES));

/**
 * Headline styles. The title style rotates so consecutive headlines do not read alike (scripts/publishing/headers.mjs).
 */
export const TITLE_STYLES = Object.freeze({
  casual: 'Plain and conversational, as a senior engineer would say it to a colleague.',
  contrarian: 'Pushes back on a common assumption, without clickbait or exaggeration.',
  versus: 'Names the two options being weighed: "X vs Y" or "X or Y?".',
  equation: 'A compact formula such as "Latency budget = deadline − queue" or "Recall ≠ relevance".',
  question: 'The direct question the article answers.',
});
/** @typedef {keyof typeof TITLE_STYLES} TitleStyleName */
export const TITLE_STYLE_NAMES = /** @type {[TitleStyleName, ...TitleStyleName[]]} */ (Object.keys(TITLE_STYLES));

/** Info box types, in the order editors see them. Boxes are placed in the body with {{box-N}} markers. */
export const INFOBOX_TYPES = /** @type {const} */ ([
  'tldr',
  'metrics',
  'steps',
  'mythPairs',
  'verdict',
  'checklist',
  'callout',
]);

/** Heading shown on each info box type (src/plugins/remark-infoboxes.mjs). */
export const INFOBOX_LABELS = Object.freeze({
  tldr: 'In brief',
  metrics: 'By the numbers',
  steps: 'The steps',
  mythPairs: 'Belief vs evidence',
  verdict: 'Verdict',
  checklist: 'Checklist',
  callout: 'Note',
});
