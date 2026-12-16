/**
 * Repairs: how an objection from the fact-check or the editorial review becomes a fix, how serious each one is, and
 * which revision of a draft is best.
 *
 * Each editorial objection names a defect; the defect decides the repair (a targeted patch, a redesign of the boxes and
 * figures, or a rewrite for structural failures) and the issue's class: factual, interpretive, clarity or
 * presentation. The class sets its severity, which orders repairs within the budget and is shown in the desk.
 */
import { PATCHABLE_SHARE } from './budgets.mjs';

/** Defects the editorial review names, each with its repair. */
export const DEFECTS = Object.freeze({
  unsupported: 'Remove the claim, qualify it, or substantiate it from a cited source.',
  'missing-context': 'Restore the essential evidence: the finding or method detail, with its unit, baseline and scope.',
  terminology: 'Explain the term in plain words where it first appears, or replace it with a plain description.',
  opening: 'Rewrite the opening around the best concrete example, within the first 100 words.',
  narrative: 'Rebuild the outline and rewrite the affected sections around the opening example.',
  repetition: 'Consolidate the overlapping material in one place and cut the repeats.',
  figure: 'Redesign the figure or box, or remove it.',
  insight: 'Revisit the central interpretation: say what the finding implies, framed as interpretation of cited facts.',
  other: '',
});
export const DEFECT_NAMES = Object.freeze(Object.keys(DEFECTS));

/** Issue classes, most serious first. */
export const ISSUE_CLASSES = Object.freeze(['factual', 'interpretive', 'clarity', 'presentation']);

export const SEVERITY = Object.freeze({ factual: 'high', interpretive: 'medium', clarity: 'low', presentation: 'low' });

const CLASS_OF_DEFECT = Object.freeze({
  unsupported: 'factual',
  'missing-context': 'interpretive',
  insight: 'interpretive',
  terminology: 'clarity',
  opening: 'clarity',
  narrative: 'clarity',
  repetition: 'clarity',
  other: 'clarity',
  figure: 'presentation',
});

/** The editorial review's score targets, on its 1–5 scale. */
export const REVIEW_TARGETS = Object.freeze({
  opening: 4,
  accessibility: 4,
  depth: 4,
  narrative: 4,
  evidence: 5,
  insight: 4,
  concision: 4,
});

/** An issue's class and severity, as the desk shows it. */
export const classified = (text, issueClass) => ({
  text,
  class: issueClass,
  severity: SEVERITY[issueClass] ?? 'low',
});

/**
 * Classifies an issue recorded as text before issues carried their class (stored drafts and article records): the
 * review's objections are clarity, the composer's open gaps interpretive, and the fact-check's blockers factual.
 */
export function classifyIssue(issue) {
  if (issue && typeof issue === 'object') return { severity: SEVERITY[issue.class] ?? 'low', ...issue };
  const text = String(issue ?? '');
  if (/^Editorial review:/.test(text)) return classified(text, 'clarity');
  if (/^Open gap:/.test(text)) return classified(text, 'interpretive');
  return classified(text, 'factual');
}

/**
 * An editorial objection routed to its repair: the defect's instruction joins the issue, and the target is "prose"
 * (patch the named paragraphs), "visuals" (redesign boxes and figures) or "rewrite" (a structural failure). An opening
 * defect covers the answer and the first two paragraphs; an insight defect with no paragraphs covers the last two.
 */
export function routeIssue({ issue, defect = 'other', paragraphs = [] }, paragraphCount) {
  const kind = DEFECTS[defect] === undefined ? 'other' : defect;
  const issueClass = CLASS_OF_DEFECT[kind];
  const instruction = DEFECTS[kind];
  const base = {
    issue: instruction ? `${issue} Fix: ${instruction}` : issue,
    defect: kind,
    class: issueClass,
    severity: SEVERITY[issueClass],
  };
  const within = (list) => [...new Set(list)].filter((n) => Number.isInteger(n) && n >= 0 && n <= paragraphCount);
  if (kind === 'figure') return { ...base, target: 'visuals', paragraphs: [] };
  if (kind === 'narrative') return { ...base, target: 'rewrite', paragraphs: within(paragraphs) };
  if (kind === 'opening') return { ...base, target: 'prose', paragraphs: within([0, 1, 2, ...paragraphs]) };
  if (kind === 'insight' && !paragraphs.length)
    return { ...base, target: 'prose', paragraphs: within([paragraphCount - 1, paragraphCount]) };
  return { ...base, target: 'prose', paragraphs: within(paragraphs) };
}

const RANK = { high: 0, medium: 1, low: 2 };

/**
 * How to fix located issues: `patch` the named paragraphs (and redesign the boxes and figures if some issues concern
 * them) while every prose issue is located and together they touch at most `PATCHABLE_SHARE` of the paragraphs;
 * `visuals` when only the boxes and figures are at fault; otherwise `rewrite`. When the patch would touch too much,
 * the least severe issues are deferred first (left open, to be fixed or recorded), so factual repairs get the budget;
 * only if the remaining issues still touch too much is it a rewrite. Returns `{ kind, prose, visuals, deferred }`.
 */
export function prioritisedFix(items, paragraphCount) {
  const located = items.map((item) => ({
    ...item,
    paragraphs: (item.paragraphs ?? []).filter((n) => Number.isInteger(n) && n >= 0 && n <= paragraphCount),
  }));
  const visuals = located.filter(({ target }) => target === 'visuals');
  let prose = located
    .filter(({ target }) => target !== 'visuals')
    .sort((a, b) => (RANK[a.severity] ?? 0) - (RANK[b.severity] ?? 0));
  if (!located.length || located.some(({ target }) => target === 'rewrite'))
    return { kind: 'rewrite', prose, visuals, deferred: [] };
  if (prose.some(({ paragraphs }) => !paragraphs.length)) return { kind: 'rewrite', prose, visuals, deferred: [] };
  const limit = Math.max(1, Math.floor(PATCHABLE_SHARE * paragraphCount));
  const touched = (list) => new Set(list.flatMap(({ paragraphs }) => paragraphs.filter((n) => n > 0))).size;
  const deferred = [];
  while (touched(prose) > limit && prose.length > 1 && (RANK[prose.at(-1).severity] ?? 0) > 0) {
    deferred.unshift(prose.pop());
  }
  if (touched(prose) > limit) return { kind: 'rewrite', prose: [...prose, ...deferred], visuals, deferred: [] };
  return { kind: prose.length ? 'patch' : 'visuals', prose, visuals, deferred };
}

/** Where a score falls short of its target (0 when it meets it, or when the review gave no such score). */
const shortfall = (scores, name) =>
  Number.isFinite(scores?.[name]) ? Math.max(0, (REVIEW_TARGETS[name] ?? 0) - scores[name]) : 0;

/**
 * The order in which revisions of a draft are preferred: fewest factual objections first, then the reader's
 * comprehension (accessibility), coherence (narrative), originality (insight), and finally the fewest issues of any
 * kind. Lower is better; compare with `betterRevision`.
 */
export function revisionRank({ facts, editorial }) {
  const factItems = facts.pass ? [] : (facts.items ?? facts.blockers.map((issue) => ({ issue, class: 'factual' })));
  const factual = factItems.filter((item) => (item.class ?? 'factual') === 'factual').length;
  const scores = editorial.scores ?? {};
  const issues = facts.blockers.length + (editorial.pass ? 0 : Math.max(1, editorial.issues.length));
  return [
    factual,
    shortfall(scores, 'accessibility'),
    shortfall(scores, 'narrative'),
    shortfall(scores, 'insight'),
    editorial.pass ? 0 : 1,
    issues,
  ];
}

/** Whether revision `a` is better than revision `b` (`revisionRank`, compared in order). */
export function betterRevision(a, b) {
  const [x, y] = [revisionRank(a), revisionRank(b)];
  const at = x.findIndex((value, index) => value !== y[index]);
  return at >= 0 && x[at] < y[at];
}
