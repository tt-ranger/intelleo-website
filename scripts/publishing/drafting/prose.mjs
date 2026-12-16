/** Code checks on the written prose: fields, evidence, verbatim copying and the reader-first rules. */
import { checkSectionCitations, uncitedSections } from '../../lib/checks.mjs';
import { headerProblems } from '../headers.mjs';
import { comparable, numbersIn } from '../quotes.mjs';
import { TEMPLATES } from '../templates.mjs';
import { bodyParagraphs, clean, FIELD_LENGTHS } from './common.mjs';
import { validateMarkdown, verifyEvidence } from './evidence.mjs';

/** Title, description and answer lengths, with the counts, so the writer can fix them in one go. */
export function fieldProblems(draft) {
  return FIELD_LENGTHS.filter(
    ([field, min, max]) => clean(draft[field]).length < min || clean(draft[field]).length > max,
  ).map(([field, min, max]) => `The ${field} is ${clean(draft[field]).length} characters; use ${min}–${max}.`);
}

/**
 * The writer's draft checked in code, every problem at once: markers, header and field lengths, the evidence ledger,
 * section citations and links. Each issue names the parts of the draft that fix it (`parts`: a field or a section
 * heading) when a patch can fix it, or none when only a rewrite can. Cleans the title, description and answer, and
 * records the claims that rest on a single publisher on the draft (`singleSource`) for the fact-check.
 */
// Wording copied from a source must be quoted: a run of COPY_RUN words outside quotation marks is copying, and a
// quotation may run to MAX_QUOTE_WORDS. Commentary and short attributed quotes are fine; long verbatim runs are not.
export const COPY_RUN = 15;

export const MAX_QUOTE_WORDS = 30;

const wordsOf = (text) =>
  comparable(text)
    .toLowerCase()
    .match(/[\p{L}\p{N}]+(?:['.][\p{L}\p{N}]+)*/gu) ?? [];

/**
 * Paragraphs that copy a source's wording without quotation marks (COPY_RUN or more consecutive words, at least two
 * thirds of them words rather than numbers: numbers alone are facts, not wording), or quote more than MAX_QUOTE_WORDS
 * words. Link text (usually a page's title) is not counted. Returns issues `{ message, parts: [{ paragraph }] }`.
 */
export function verbatimIssues(body, sources) {
  const runs = new Map();
  for (const source of sources) {
    for (const line of [...(source.excerpts ?? []), ...(source.passages ?? [])]) {
      const words = wordsOf(line);
      for (let start = 0; start + COPY_RUN <= words.length; start++)
        runs.set(words.slice(start, start + COPY_RUN).join(' '), source.id);
    }
  }
  const issues = [];
  bodyParagraphs(body).forEach((paragraph, index) => {
    const text = comparable(paragraph);
    const parts = [{ paragraph: index + 1 }];
    const long = [...text.matchAll(/"([^"]+)"/g)]
      .map((match) => match[1])
      .find((quote) => wordsOf(quote).length > MAX_QUOTE_WORDS);
    if (long) {
      issues.push({
        message: `Paragraph ${index + 1} quotes ${wordsOf(long).length} words ("${long.slice(0, 80)}…"): quote at most ${MAX_QUOTE_WORDS} words, or say it in your own words.`,
        parts,
      });
    }
    for (const segment of text.split(/"[^"]*"|\[[^\]]*\]\([^)]*\)/)) {
      const words = wordsOf(segment);
      for (let start = 0; start + COPY_RUN <= words.length; start++) {
        const window = words.slice(start, start + COPY_RUN);
        if (window.filter((word) => /\p{L}/u.test(word)).length < (COPY_RUN * 2) / 3) continue;
        const source = runs.get(window.join(' '));
        if (source === undefined) continue;
        issues.push({
          message: `Paragraph ${index + 1} copies "${window.join(' ')}…" word for word from source ${source} without quotation marks: say it in your own words, or quote it (at most ${MAX_QUOTE_WORDS} words, in quotation marks).`,
          parts,
        });
        return;
      }
    }
  });
  return issues;
}

// Wording that exposes the machinery: a reader never sees "passages" or "the brief".
const META_REFERENCE =
  /\b(?:the |these |those )?(?:supplied|provided) (?:sources?|passages?|material)\b|\b(?:the|these|those) passages\b|\bthe (?:reader )?brief\b/i;

/**
 * The reader brief an article is written to: every new article ("story", for a general reader) and the legacy
 * "explained" template have one; other legacy templates (stored drafts, corrections) are checked as they were.
 */
export const readerFirst = (brief) =>
  (brief.readerBrief && (brief.template === 'explained' || TEMPLATES[brief.template]?.current) && brief.readerBrief) ||
  null;

const sectionsOf = (body) =>
  body
    .split(/^## /m)
    .slice(1)
    .map((section) => ({ heading: clean(section.split('\n')[0]), text: section }));

const words = (text) => new Set((text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).map((word) => word.replace(/s$/, '')));

/** The section whose wording is closest to `text`: where a missing piece of evidence belongs. Empty if none shares a word. */
function closestSection(body, text) {
  const wanted = words(text);
  let best = null;
  let bestScore = 0;
  for (const section of sectionsOf(body)) {
    const have = words(section.text);
    const score = [...wanted].filter((word) => have.has(word)).length;
    if (score > bestScore) [best, bestScore] = [section.heading, score];
  }
  return best ? [{ section: best }] : [];
}

// A general reader's article carries few numbers: more than this many in the body is a data dump.
export const MAX_READER_NUMBERS = 8;

/**
 * Reader-first problems, for a brief with a reader brief (and meta-references for every draft): wording about the
 * machinery, too many numbers, and a core finding or result whose numbers the draft leaves out. Returns issues
 * `{ message, parts }` that a patch can fix.
 */
export function readerIssues(draft, brief) {
  const issues = [];
  const paragraphs = bodyParagraphs(draft.body ?? '');
  const prose = (text) => text.replace(/\]\([^)]*\)/g, ']');
  paragraphs.forEach((paragraph, index) => {
    const found = prose(paragraph).match(META_REFERENCE);
    if (found)
      issues.push({
        message: `Paragraph ${index + 1} mentions "${found[0]}": write as a journalist who read the work, never about passages, supplied sources or a brief.`,
        parts: [{ paragraph: index + 1 }],
      });
  });
  for (const field of ['description', 'answer']) {
    const found = clean(draft[field] ?? '').match(META_REFERENCE);
    if (found)
      issues.push({
        message: `The ${field} mentions "${found[0]}": say it as a journalist would.`,
        parts: [{ field }],
      });
  }
  const reader = readerFirst(brief);
  if (!reader) return issues;
  // Data points only: not years, and not the digits of a name ("GPT-5", "Qwen3", "Gemini 4 Argon" counts its 4 once
  // at most, which is acceptable).
  const dataPoints = (text) =>
    (text.match(/(?<![\p{L}\d.,-])\d[\d,]*(?:\.\d+)?(?![\p{L}\d])/gu) ?? [])
      .map((value) => Number(value.replace(/,/g, '')))
      .filter((value) => !(Number.isInteger(value) && value >= 1900 && value <= 2100));
  // The reader brief's own numbers (core finding and results) must stay, so they do not count against the budget:
  // otherwise trimming numbers and restoring the results undo each other on every patch.
  // The essential evidence must survive drafting and every revision, with its numbers.
  const points = [
    ['core finding', reader.coreFinding, 2],
    ...reader.results.map((result, n) => [`result ${n + 1}`, result, 4]),
    ...(reader.essentialEvidence ?? []).map((item, n) => [`essential evidence ${n + 1}`, item, null]),
  ];
  const required = points.flatMap(([, point]) => (point ? dataPoints(point.text) : []));
  const isRequired = (value) => required.some((kept) => kept === value || Math.round(kept) === value);
  const counted = paragraphs.map((paragraph) => dataPoints(prose(paragraph)).filter((value) => !isRequired(value)));
  const total = counted.reduce((sum, values) => sum + values.length, 0);
  if (total > MAX_READER_NUMBERS) {
    const heavy = counted
      .map((values, index) => ({ index, n: values.length }))
      .filter(({ n }) => n >= 2)
      .sort((a, b) => b.n - a.n)
      .slice(0, 3)
      .map(({ index }) => ({ paragraph: index + 1 }));
    const keep = required.length
      ? ` Keep the key results' numbers (${[...new Set(required)].join(', ')}); cut others.`
      : '';
    issues.push({
      message: `The body uses ${total} numbers beyond the key results; a general reader can follow at most ${MAX_READER_NUMBERS}. Keep the few that carry the finding, round them, and say what each means.${keep}`,
      parts: heavy,
    });
  }
  const body = numbersIn(prose(paragraphs.join(' ')));
  // The explained template's sections: 2 carries the finding, 4 the results (by position, whatever their headings
  // say). A story follows its own outline, so the fix goes to the section closest to the missing point.
  const headings = (draft.body ?? '')
    .split('\n')
    .filter((line) => /^##\s/.test(line))
    .map((line) => clean(line.slice(3)));
  const explained = brief.template === 'explained';
  const section = (n, text) =>
    explained && n ? (headings[n - 1] ? [{ section: headings[n - 1] }] : []) : closestSection(draft.body ?? '', text);
  const reported = new Set();
  for (const [label, point, at] of points) {
    const values = point ? dataPoints(point.text) : [];
    if (!values.length || reported.has(point.text)) continue;
    reported.add(point.text);
    if (!values.some((value) => body.includes(value) || body.includes(Math.round(value)))) {
      const context = [
        point.unit,
        point.denominator && `out of ${point.denominator}`,
        point.baseline && `compared with ${point.baseline}`,
        point.scope,
        point.attribution,
      ]
        .filter(Boolean)
        .join('; ');
      issues.push({
        message: `The article leaves out the reader brief's ${label} ("${point.text.slice(0, 140)}"${context ? `; ${context.slice(0, 160)}` : ''}): state it, with its number and what gives it meaning, where it belongs, without adding other numbers.`,
        parts: section(at, point.text),
      });
    }
  }
  return issues;
}

export function proseIssues(draft, brief, { template, publishDate, allowedInternal }) {
  const issues = [];
  const add = (message, parts = []) => issues.push({ message, parts });
  if (/\{\{/.test(draft.body)) add('Remove {{…}} markers; boxes and figures are placed by another step.');
  for (const field of ['title', 'description', 'answer']) draft[field] = clean(draft[field] ?? '');
  if (template) {
    draft.kicker = clean(draft.kicker ?? '');
    for (const message of headerProblems(draft.title, draft.kicker, { required: Boolean(brief.kickerStyle) }))
      add(message, [{ field: /kicker/i.test(message) ? 'kicker' : 'title' }]);
  }
  for (const [field, min, max] of FIELD_LENGTHS) {
    const length = draft[field].length;
    if (length < min || length > max) add(`The ${field} is ${length} characters; use ${min}–${max}.`, [{ field }]);
  }
  try {
    draft.singleSource = verifyEvidence(draft, brief.sources);
  } catch (error) {
    add(error.message);
  }
  const article = { data: { automated: true, publishDate }, body: draft.body };
  const bare = uncitedSections(article);
  if (bare.length)
    add(
      checkSectionCitations(article)[0].message,
      bare.map((section) => ({ section })),
    );
  try {
    validateMarkdown(draft.body, brief.sources, allowedInternal);
  } catch (error) {
    // Too few citations is fixed in place by linking sources in the sections; other markup problems need a rewrite.
    const sections = /inline citations/.test(error.message)
      ? draft.body
          .split('\n')
          .filter((line) => /^##\s/.test(line))
          .map((line) => ({ section: clean(line.slice(3)) }))
      : [];
    add(error.message, sections);
  }
  issues.push(...verbatimIssues(draft.body, brief.sources));
  issues.push(...readerIssues(draft, brief));
  return issues;
}

/** The prose problems found in code, as messages (see `proseIssues`). */
export function proseProblems(draft, brief, context) {
  return proseIssues(draft, brief, context).map(({ message }) => message);
}
