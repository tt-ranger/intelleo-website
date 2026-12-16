/**
 * Info boxes: short, scannable summaries placed in an article body. The
 * architect stage proposes them; this module validates them and turns them
 * into the frontmatter that src/plugins/remark-infoboxes.mjs renders.
 *
 * Numbers and belief-vs-evidence claims must be quoted from a source, like
 * figures and the claim ledger, because readers skim boxes more than prose.
 */
import { clean, locateQuote, quotedSource, throwAll, valueInQuote } from './quotes.mjs';
import { EXPERIENCE_KIND } from './experience.mjs';
import { INFOBOX_TYPES } from '../../shared/content-types.mjs';
import { TEMPLATES } from './templates.mjs';

// Box types live in shared/content-types.mjs, so the site's schema and CMS use the same list.
export { INFOBOX_TYPES };
export const EXPERIENCE_TITLE = "From Intelleo's work";

const ITEMS = {
  tldr: [2, 4],
  metrics: [2, 4],
  steps: [2, 6],
  mythPairs: [2, 3],
  verdict: [2, 4],
  checklist: [3, 6],
  callout: [1, 2],
};
const QUOTED = new Set(['metrics', 'mythPairs']);
const MAX_WORDS = 14;
const MAX_LABEL_WORDS = 8;

const words = (value) => clean(value).split(' ').filter(Boolean).length;

/** Problems with a box itself (not its items): type, placement and title. */
function boxProblems(box, sections) {
  if (!INFOBOX_TYPES.includes(box.type)) return [`type must be one of ${INFOBOX_TYPES.join(', ')}.`];
  const problems = [];
  if (!Number.isInteger(box.placement) || box.placement < 0 || box.placement > sections)
    problems.push(`placement must be 0 to ${sections}.`);
  if (clean(box.title).length > 40) problems.push('title must be at most 40 characters.');
  return problems;
}

/** Problems with one item of a valid box, and the source its quote was found in. */
function itemCheck(box, item, sources) {
  const problems = [];
  const text = clean(item.text);
  const label = clean(item.label);
  if (words(text) < 2 || words(text) > MAX_WORDS)
    problems.push(`item "${text.slice(0, 60)}" must be 2–${MAX_WORDS} words (it has ${words(text)}).`);
  if (words(label) > MAX_LABEL_WORDS || label.length > 80)
    problems.push(`item labels must be at most ${MAX_LABEL_WORDS} words.`);
  if (['mythPairs', 'verdict'].includes(box.type) && words(label) < 2) problems.push(`${box.type} items need a label.`);
  let source = null;
  if (QUOTED.has(box.type) || item.sourceId >= 0) {
    source = locateQuote(item, sources);
    if (!source) problems.push(`item "${text}": ${unquotedReason(item, sources)}`);
  }
  if (box.type === 'metrics') {
    const value = clean(item.value);
    if (!value || value.length > 24)
      problems.push(`each metric needs a value of at most 24 characters ("${value}" has ${value.length}).`);
    if (source && !valueInQuote(value, item.excerpt))
      problems.push(`the metric "${value}" must appear in its quoted passage.`);
  }
  return { problems, source, text, label };
}

/**
 * Repairs proposed boxes in code, so small faults do not cost another design round: an item that fails its checks
 * is dropped while its box keeps its minimum number of items (extra items beyond the maximum are dropped too), and an
 * optional box that cannot be saved is dropped. A box the template (or the Intelleo experience source) requires is
 * left as it is for `validateInfoboxes` to report. Returns `{ boxes, repairs }`, the repairs in words for the log.
 */
export function repairInfoboxes(boxes, { template, sources, sections }) {
  if (!Array.isArray(boxes)) return { boxes, repairs: [] };
  const spec = TEMPLATES[template]?.boxes;
  const required = new Set(spec?.required ?? []);
  const repairs = [];
  const kept = [];
  boxes.forEach((box, index) => {
    const essential = required.has(box.type) || clean(box.title) === EXPERIENCE_TITLE;
    // A type the template leaves out (a story's tldr repeats its opening answer) is dropped, not sent back.
    if (spec?.excluded?.includes(box.type) && !essential) {
      repairs.push(`Dropped the ${box.type} box: the ${template} template does not use it.`);
      return;
    }
    const ownProblems = boxProblems(box, sections);
    const checked = INFOBOX_TYPES.includes(box.type) ? box.items.map((item) => itemCheck(box, item, sources)) : [];
    const [min, max] = ITEMS[box.type] ?? [1, 0];
    const good = box.items.filter((_item, n) => checked[n] && !checked[n].problems.length).slice(0, max);
    const faults = checked.flatMap(({ problems }) => problems);
    if (!ownProblems.length && good.length >= min) {
      if (good.length < box.items.length) {
        repairs.push(
          `Info box ${index + 1} (${box.type}): dropped ${box.items.length - good.length} item(s)${faults.length ? `: ${faults.join('; ')}` : ' over the maximum'}`,
        );
      }
      kept.push({ ...box, items: good });
    } else if (essential) {
      kept.push(box);
    } else {
      repairs.push(
        `Dropped the optional ${box.type} box: ${[...ownProblems, ...faults, ...(good.length < min ? [`fewer than ${min} usable items`] : [])].join('; ')}`,
      );
    }
  });
  // Beyond the template's maximum, optional boxes are dropped from the end; required ones stay.
  const max = spec?.max ?? Infinity;
  while (kept.length > max) {
    const at = kept.findLastIndex((box) => !required.has(box.type) && clean(box.title) !== EXPERIENCE_TITLE);
    if (at < 0) break;
    repairs.push(`Dropped the ${kept[at].type} box: the ${template} template allows at most ${max}.`);
    kept.splice(at, 1);
  }
  return { boxes: kept, repairs };
}

/**
 * Validates proposed boxes against the template, the sources and the number
 * of H2 sections (placement N puts a box after the opening paragraph of
 * section N; 0 puts it before the first section). Returns frontmatter boxes.
 * Every problem is reported at once, so one revision can fix them all.
 */
export function validateInfoboxes(boxes, { template, sources, sections }) {
  const spec = TEMPLATES[template];
  const max = spec?.boxes.max ?? 4;
  if (!Array.isArray(boxes)) throw new Error(`Supply at most ${max} info boxes.`);
  const problems = [];
  const fail = (index, message) => problems.push(`Info box ${index + 1}: ${message}`);
  if (boxes.length > max) problems.push(`Supply at most ${max} info boxes.`);
  if (spec) {
    const missing = spec.boxes.required.filter((type) => !boxes.some((box) => box.type === type));
    if (missing.length) problems.push(`The ${template} template requires these info boxes: ${missing.join(', ')}.`);
    const excluded = boxes.filter(({ type }) => spec.boxes.excluded?.includes(type)).map(({ type }) => type);
    if (excluded.length)
      problems.push(`The ${template} template does not use these info boxes: ${excluded.join(', ')}.`);
  }
  const experience = sources.filter(({ kind }) => kind === EXPERIENCE_KIND);
  if (
    experience.length &&
    !boxes.some(
      (box) =>
        box.type === 'callout' &&
        box.title === EXPERIENCE_TITLE &&
        box.items.some((item) => experience.some(({ id }) => id === item.sourceId) && quotedSource(item, sources)),
    )
  ) {
    problems.push(`Add a callout titled "${EXPERIENCE_TITLE}" quoting the Intelleo experience source.`);
  }
  if (new Set(boxes.map(({ type }) => type)).size !== boxes.length)
    problems.push('Use each info box type at most once.');

  const validated = boxes.map((box, index) => {
    const own = boxProblems(box, sections);
    own.forEach((message) => fail(index, message));
    if (!INFOBOX_TYPES.includes(box.type)) return null;
    const [min, max] = ITEMS[box.type];
    if (box.items.length < min || box.items.length > max) fail(index, `${box.type} needs ${min}–${max} items.`);
    const items = box.items.map((item) => {
      const { problems: itemProblems, source, text, label } = itemCheck(box, item, sources);
      itemProblems.forEach((message) => fail(index, message));
      return {
        ...(label && { label }),
        text,
        ...(box.type === 'metrics' && { value: clean(item.value) }),
        ...(source && { source: source.url }),
      };
    });
    return {
      placement: box.placement,
      box: { type: box.type, ...(clean(box.title) && { title: clean(box.title) }), items },
    };
  });
  throwAll(problems);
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
  if (!sources.some(({ id }) => id === sourceId))
    return `source ID ${sourceId ?? '(none)'} is not one of the brief's sources; each sourced item needs a source ID and an exact quote from that source.`;
  if (clean(excerpt).length < 12)
    return 'the quote is missing or shorter than 12 characters; give an exact quote from that source.';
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
    const anchor =
      placement === 0
        ? (headings[0] ?? blocks.length) - 1
        : Math.min(headings[placement - 1] + 1, (headings[placement] ?? blocks.length) - 1);
    after.set(anchor, [...(after.get(anchor) ?? []), marker]);
  }
  return [...(after.get(-1) ?? []), ...blocks.flatMap((block, index) => [block, ...(after.get(index) ?? [])])].join(
    '\n\n',
  );
}

export const sectionCount = (body) => body.split('\n').filter((line) => /^##\s/.test(line)).length;
