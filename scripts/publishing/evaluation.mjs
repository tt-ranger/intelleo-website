/**
 * Evaluation of the writing pipeline against what it published before.
 *
 * - `evaluationSet`: every automated article with the run that made it, its stored brief and attempts, and the
 *   verdicts it was published with. Free.
 * - `compareRun`: drafts a published article's stored brief again with today's pipeline, without publishing anything,
 *   and lays the old and new versions side by side as a blind pair for a human reviewer. Paid (model calls).
 * - `monitorReport`: how the first articles after a rollout fared: editorial scores, objections by class, repairs,
 *   automatic overrides, cost and the defects that keep coming back. Free.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { wordCount } from '../lib/articles.mjs';
import { produceDraft } from './article.mjs';
import { classifyIssue, REVIEW_TARGETS } from './drafting/repairs.mjs';
import { assessHero } from './sufficiency.mjs';
import { CURRENT_TEMPLATE } from './templates.mjs';

/** The five articles used for direct before-and-after comparisons, and what each comparison should show. */
export const EVALUATION_CASES = Object.freeze([
  {
    name: 'AutomationBench',
    slug: 'agent-score-model-scaffold-task-defects-d0bdcd9c',
    improvement: 'Lead with the incorrect grading example.',
  },
  {
    name: 'GPU efficiency',
    slug: 'mfu-s-flops-maths-may-be-the-weak-link-65a12426',
    improvement: 'Explain useful work versus hardware activity.',
  },
  {
    name: 'Open physics',
    slug: 'can-ai-agents-make-real-progress-on-open-physics-4a254b5b',
    improvement: 'Preserve the verification process and its limitations.',
  },
  {
    name: 'Prefix caching',
    slug: 'what-prefix-caching-saves-when-serving-a-shopping-agent-28adfa04',
    improvement: 'Explain the mechanism through a shopping conversation.',
  },
  {
    name: 'Unseen data',
    slug: 'do-ai-agents-research-gains-survive-unseen-data-9296f0e4',
    improvement: 'Sustain the practice-exam analogy and clarify generalization.',
  },
]);

/** The published run that made an article, if the store has it. */
function publishedRun(store, slug) {
  return (
    store
      .recentRuns(1000)
      .find((run) => run.kind === 'article' && run.slug === slug && ['published', 'opened'].includes(run.status)) ??
    null
  );
}

/**
 * Every automated article, newest first, with what the store holds about how it was made: `{ slug, title, template,
 * format, publishDate, words, runId, attempts, finalStage, hasBrief, readerBrief, scores, objections, override, case }`.
 * Articles published before attempts were stored have `runId` or `attempts` empty.
 */
export function evaluationSet(store, corpus) {
  return corpus
    .filter(({ data }) => data.automated)
    .sort((a, b) => new Date(b.data.publishDate) - new Date(a.data.publishDate))
    .map(({ slug, data, body }) => {
      const run = publishedRun(store, slug);
      const attempts = run ? store.attemptsFor(run.id) : [];
      const last = attempts.at(-1) ?? null;
      const evaluation = EVALUATION_CASES.find((entry) => entry.slug === slug);
      return {
        slug,
        title: data.title,
        template: data.template ?? data.shape ?? null,
        format: data.format ?? null,
        publishDate: new Date(data.publishDate).toISOString(),
        words: wordCount(body),
        runId: run?.id ?? null,
        attempts: attempts.length,
        finalStage: last?.stage ?? null,
        hasBrief: Boolean(last?.brief),
        readerBrief: Boolean(last?.brief?.readerBrief),
        scores: run?.draft?.editorial?.scores ?? null,
        objections: run?.draft?.facts?.pass === false ? run.draft.facts.blockers.length : 0,
        override: run?.draft?.override
          ? { by: run.draft.override.by, automatic: Boolean(run.draft.override.automatic) }
          : null,
        ...(evaluation && { case: { name: evaluation.name, improvement: evaluation.improvement } }),
      };
    });
}

/**
 * A stored brief as today's pipeline plans it: the current template, no headline-style rotation, and the default
 * narrative outline when it was planned before outlines existed (`outline` left to the writer's default).
 */
export function currentBrief(brief) {
  const { titleStyle: _titleStyle, kickerStyle: _kickerStyle, ...rest } = brief;
  return { ...rest, template: CURRENT_TEMPLATE };
}

/**
 * The old and new versions as a blind pair: which one is "A" is decided by a hash of the run, so the reviewer cannot
 * tell, and the key is kept apart. Returns `{ A, B, key }`, the key mapping "A" and "B" to "old" or "new".
 */
export function blindPair(runId, before, after) {
  const flip = createHash('sha256').update(`intelleo-eval-${runId}`).digest()[0] % 2 === 1;
  return flip
    ? { A: after, B: before, key: { A: 'new', B: 'old' } }
    : { A: before, B: after, key: { A: 'old', B: 'new' } };
}

/** The sheet a human reviewer fills in for one blind pair. */
export function reviewSheet(entry) {
  return `# Blind comparison: ${entry.title}

Read A.md and B.md without looking at key.json. For each question, note which version does it better (A, B or
same) and why, in a line.

${entry.case ? `What this comparison should show: ${entry.case.improvement}\n\n` : ''}| Question | Better (A/B/same) | Why |
| --- | --- | --- |
| By the end, do I know what happened? | | |
| Do I know why it is interesting? | | |
| Do I understand how it works? | | |
| Do I know how we know? | | |
| Do I know what remains uncertain? | | |
| Did the opening make me want to read on? | | |
| Any factual error or overstatement? (name it) | | |

**Overall winner (A or B):**
`;
}

/**
 * Drafts a published article's stored brief again with today's pipeline and returns the pair for blind review,
 * without staging or publishing anything (no hero illustration is drawn: the comparison is of the writing).
 * `reassess` writes the reader brief again from the stored lead, so the new general-reader fields (opening example,
 * essential evidence, limitations, original insight) are present; without it, an older brief is used as it is.
 * Returns `{ slug, runId, case, before, after, pair, verdicts }`, or throws when the run has no stored brief.
 */
export async function compareRun(
  store,
  runId,
  {
    run,
    corpus,
    registry,
    reassess = false,
    draft = produceDraft,
    readArticle = (article) => readFileSync(article.path, 'utf8'),
  },
) {
  const record = store.getRun(runId);
  const attempts = store.attemptsFor(runId);
  const stored = attempts.at(-1);
  if (!record?.slug || !stored?.brief) throw new Error(`Run ${runId} has no stored brief to compare.`);
  const article = corpus.find(({ slug }) => slug === record.slug);
  // The live file is what readers see, desk edits included; the stored draft is the fallback.
  const before = article ? readArticle(article) : record.draft?.markdown;
  if (!before) throw new Error(`Run ${runId}'s article (${record.slug}) is not on disk or in the store.`);
  let brief = currentBrief(stored.brief);
  if (reassess) {
    const assessed = await assessHero(run, brief.lead, { centralQuestion: brief.centralQuestion });
    const { needs: _needs, ...readerBrief } = assessed.brief;
    brief = { ...brief, readerBrief };
  }
  const others = corpus.filter(({ slug }) => slug !== record.slug);
  const artifact = await draft(run, brief, {
    corpus: others,
    registry,
    now: stored.context?.now ?? Date.now(),
    publishAt: Date.parse(stored.context?.publishAt) || Date.now(),
  });
  if (!artifact) throw new Error(`Today's pipeline produced no draft for run ${runId}.`);
  const entry = EVALUATION_CASES.find(({ slug }) => slug === record.slug);
  return {
    slug: record.slug,
    runId,
    title: article?.data.title ?? record.slug,
    ...(entry && { case: { name: entry.name, improvement: entry.improvement } }),
    before,
    after: artifact.markdown,
    pair: blindPair(runId, before, artifact.markdown),
    verdicts: { facts: artifact.facts, editorial: artifact.editorial, held: Boolean(artifact.held) },
  };
}

const REPAIR_STAGES = new Set(['draft checks', 'visual checks', 'article checks', 'fact-check', 'editorial review']);
const mean = (values) =>
  values.length ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2)) : null;

/** Whether a run's draft was written by the general-reader pipeline (the current template). */
const currentPipeline = (run) =>
  new RegExp(`^template: ${CURRENT_TEMPLATE}$`, 'm').test(String(run.draft?.markdown ?? ''));

/**
 * The first `limit` article runs that reached a draft on or after `since` (YYYY-MM-DD; by default, from the first run
 * written by the general-reader pipeline), oldest first, with totals:
 * editorial scores against their targets, factual and other objections, repair rounds, automatic overrides, model
 * cost and the defects the review raised more than once. Returns `{ since, runs, totals }`.
 */
export function monitorReport(store, { since = null, limit = 14 } = {}) {
  const runs = store
    .recentRuns(1000)
    .filter((run) => run.kind === 'article' && run.draft && (since ? run.editorial_day >= since : currentPipeline(run)))
    .sort((a, b) => a.id - b.id)
    .slice(0, limit)
    .map((run) => {
      const attempts = store.attemptsFor(run.id);
      const issues = (run.draft.facts?.pass === false ? (run.draft.facts.issues ?? run.draft.facts.blockers) : []).map(
        classifyIssue,
      );
      const defects = attempts.flatMap((attempt) =>
        (attempt.checks?.editorial?.items ?? []).map(({ defect }) => defect).filter(Boolean),
      );
      return {
        runId: run.id,
        day: run.editorial_day,
        slug: run.slug,
        status: run.status,
        scores: run.draft.editorial?.scores ?? null,
        objections: {
          factual: issues.filter((issue) => issue.class === 'factual').length,
          other: issues.filter((issue) => issue.class !== 'factual').length,
        },
        repairs: attempts.filter(({ stage, passed }) => !passed && REPAIR_STAGES.has(stage)).length,
        rewrites: new Set(attempts.map(({ attempt }) => attempt)).size - 1,
        repaired: Boolean(run.draft.facts?.pass && attempts.some(({ passed }) => !passed)),
        automaticOverride: Boolean(run.draft.override?.automatic),
        // The run's recorded cost, else what its attempts' model calls cost.
        costUsd: (run.cost_micros ?? attempts.reduce((sum, { cost_micros: cost = 0 }) => sum + cost, 0)) / 1e6,
        defects,
      };
    });
  const counts = {};
  for (const defect of runs.flatMap((entry) => entry.defects)) counts[defect] = (counts[defect] ?? 0) + 1;
  const totals = {
    articles: runs.length,
    meanScores: Object.fromEntries(
      Object.entries(REVIEW_TARGETS).map(([name, target]) => [
        name,
        { mean: mean(runs.map((entry) => entry.scores?.[name]).filter(Number.isFinite)), target },
      ]),
    ),
    factualObjections: runs.reduce((sum, entry) => sum + entry.objections.factual, 0),
    otherObjections: runs.reduce((sum, entry) => sum + entry.objections.other, 0),
    repaired: runs.filter((entry) => entry.repaired).length,
    automaticOverrides: runs.filter((entry) => entry.automaticOverride).length,
    costUsd: Number(runs.reduce((sum, entry) => sum + entry.costUsd, 0).toFixed(2)),
    repeatedDefects: Object.fromEntries(
      Object.entries(counts)
        .filter(([, n]) => n > 1)
        .sort((a, b) => b[1] - a[1]),
    ),
  };
  return { since, runs, totals };
}
