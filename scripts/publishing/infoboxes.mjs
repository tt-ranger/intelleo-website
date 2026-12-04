/**
 * Info boxes: short, scannable summaries placed in an article body. The
 * architect stage proposes them; this module validates them and turns them
 * into the frontmatter that src/plugins/remark-infoboxes.mjs renders.
 *
 * Numbers and belief-vs-evidence claims must be quoted from a source, like
 * figures and the claim ledger, because readers skim boxes more than prose.
 */
import { clean, locateQuote, quotedSource, valueInQuote } from './quotes.mjs';
import { EXPERIENCE_KIND } from './experience.mjs';
import { TEMPLATES } from './templates.mjs';

export const INFOBOX_TYPES = ['tldr', 'metrics', 'steps', 'mythPairs', 'verdict', 'checklist', 'callout'];
export const EXPERIENCE_TITLE = "From Intelleo's work";

const ITEMS = { tldr: [2, 4], metrics: [2, 4], steps: [2, 6], mythPairs: [2, 3], verdict: [2, 4], checklist: [3, 6], callout: [1, 2] };
const QUOTED = new Set(['metrics', 'mythPairs']);
const MAX_WORDS = 14;
const MAX_LABEL_WORDS = 8;

const words = (value) => clean(value).split(' ').filter(Boolean).length;

function fail(index, message) {
  throw new Error(`Info box ${index + 1}: ${message}`);
}

/**
 * Validates proposed boxes against the template, the sources and the number
 * of H2 sections (placement N puts a box after the opening paragraph of
 * section N; 0 puts it before the first section). Returns frontmatter boxes.
 */
export function validateInfoboxes(boxes, { template, sources, sections }) {
  const spec = TEMPLATES[template];
  if (!Array.isArray(boxes) || boxes.length > 4) throw new Error('Supply at most four info boxes.');
  if (spec) {
    const missing = spec.boxes.required.filter((type) => !boxes.some((box) => box.type === type));
    if (missing.length) throw new Error(`The ${template} template requires these info boxes: ${missing.join(', ')}.`);
  }
  const experience = sources.filter(({ kind }) => kind === EXPERIENCE_KIND);
  if (experience.length && !boxes.some((box) => box.type === 'callout' && box.title === EXPERIENCE_TITLE
    && box.items.some((item) => experience.some(({ id }) => id === item.sourceId) && quotedSource(item, sources)))) {
    throw new Error(`Add a callout titled "${EXPERIENCE_TITLE}" quoting the Intelleo experience source.`);
  }
  if (new Set(boxes.map(({ type }) => type)).size !== boxes.length) throw new Error('Use each info box type at most once.');

  // Quote problems are collected across every box, so one rewrite can fix them all.
  const problems = [];
  const validated = boxes.map((box, index) => {
    if (!INFOBOX_TYPES.includes(box.type)) fail(index, `type must be one of ${INFOBOX_TYPES.join(', ')}.`);
    if (!Number.isInteger(box.placement) || box.placement < 0 || box.placement > sections) {
      fail(index, `placement must be 0 to ${sections}.`);
    }
    if (clean(box.title).length > 40) fail(index, 'title must be at most 40 characters.');
    const [min, max] = ITEMS[box.type];
    if (box.items.length < min || box.items.length > max) fail(index, `${box.type} needs ${min}–${max} items.`);
    const items = box.items.map((item) => {
      const text = clean(item.text);
      const label = clean(item.label);
      if (words(text) < 2 || words(text) > MAX_WORDS) fail(index, `item text must be 2–${MAX_WORDS} words.`);
      if (words(label) > MAX_LABEL_WORDS || label.length > 80) fail(index, `item labels must be at most ${MAX_LABEL_WORDS} words.`);
      if (['mythPairs', 'verdict'].includes(box.type) && words(label) < 2) fail(index, `${box.type} items need a label.`);
      let source = null;
      if (QUOTED.has(box.type) || item.sourceId >= 0) {
        source = locateQuote(item, sources);
        if (!source) problems.push(`Info box ${index + 1}, item "${text}": ${unquotedReason(item, sources)}`);
      }
      if (box.type === 'metrics') {
        const value = clean(item.value);
        if (!value || value.length > 24) fail(index, 'each metric needs a value of at most 24 characters.');
        if (source && !valueInQuote(value, item.excerpt)) problems.push(`Info box ${index + 1}: the metric "${value}" must appear in its quoted passage.`);
      }
      return {
        ...(label && { label }), text,
        ...(box.type === 'metrics' && { value: clean(item.value) }),
        ...(source && { source: source.url }),
      };
    });
    return { placement: box.placement, box: { type: box.type, ...(clean(box.title) && { title: clean(box.title) }), items } };
  });
  if (problems.length === 1) throw new Error(problems[0]);
  if (problems.length) throw new Error(`Fix all of these: ${problems.map((problem, n) => `(${n + 1}) ${problem}`).join(' ')}`);
  return validated;
}

/**
 * Clears the "From Intelleo's work" title from boxes when no Intelleo experience source is supplied: the title claims
 * first-hand experience the fact-check would block, and the box reads the same under its default heading.
 */
export function withoutUnbackedExperience(boxes, sources) {
  if (sources.some(({ kind }) => kind === EXPERIENCE_KIND)) return boxes;
  return boxes.map((box) => (clean(box.title) === EXPERIENCE_TITLE ? { ...box, title: '' } : box));
}

/** Why an item's quote was not accepted, with the fix. */
function unquotedReason({ sourceId, excerpt }, sources) {
  if (!sources.some(({ id }) => id === sourceId)) return `source ID ${sourceId ?? '(none)'} is not one of the brief's sources; each sourced item needs a source ID and an exact quote from that source.`;
  if (clean(excerpt).length < 12) return 'the quote is missing or shorter than 12 characters; give an exact quote from that source.';
  return `the quote "${clean(excerpt).slice(0, 120)}" is not in source ${sourceId}; copy an exact quote from that source's excerpts, or drop the source ID if the item is your own summary.`;
}

/**
 * Inserts {{box-N}} and {{figure-N}} markers into the body. Placement 0 goes
 * before the first H2; placement N after the first paragraph of the Nth H2.
 * Figures may not go before the first section.
 */
export function placeMarkers(body, placements) {
  const blocks = body.split(/\n{2,}/);
  const headings = blocks.map((block, index) => (/^##\s/.test(block) ? index : -1)).filter((index) => index >= 0);
  const after = new Map();
  for (const { marker, placement } of placements) {
    if (placement < 0 || placement > headings.length) throw new Error(`${marker} has no section ${placement}.`);
    const anchor = placement === 0
      ? (headings[0] ?? blocks.length) - 1
      : Math.min(headings[placement - 1] + 1, (headings[placement] ?? blocks.length) - 1);
    after.set(anchor, [...(after.get(anchor) ?? []), marker]);
  }
  return [...(after.get(-1) ?? []), ...blocks.flatMap((block, index) => [block, ...(after.get(index) ?? [])])].join('\n\n');
}

export const sectionCount = (body) => body.split('\n').filter((line) => /^##\s/.test(line)).length;
