/**
 * Replay: re-checks a run's stored drafting attempts with today's checks, without writing anything new. The free
 * checks (`preflight`) always run; `factCheck` also re-runs the paid fact-check on drafts whose prose passes.
 * Used to test a rule change against real drafts before it meets a live run.
 */
import { draftContext, preflight, verifyFactually } from './article.mjs';

const count = (list) => list.length;

/** One attempt re-checked: what was recorded then, and what the checks find now. */
export async function replayAttempt(entry, { corpus, registry, run = null, factCheck = false, exclude = [] }) {
  const others = corpus.filter(({ slug }) => !exclude.includes(slug));
  const context = draftContext(entry.brief, {
    corpus: others,
    registry,
    now: entry.context.now,
    publishAt: entry.context.publishAt,
  });
  const draft = structuredClone(entry.draft);
  const found = preflight(draft, entry.visuals, entry.brief, context);
  let facts = null;
  if (factCheck && run && !found.prose.length) {
    const checked = { ...draft, infoboxes: entry.visuals?.infoboxes ?? [], figures: entry.visuals?.figures ?? [] };
    facts = await verifyFactually(run, checked, entry.brief, { allowedInternal: context.allowedInternal });
  }
  return {
    attempt: entry.attempt,
    then: {
      stage: entry.stage,
      passed: entry.passed,
      feedback: entry.feedback,
      costUsd: (entry.cost_micros ?? 0) / 1e6,
    },
    now: { ...found, ...(facts && { facts: { pass: facts.pass, blockers: facts.blockers } }) },
    summary:
      `attempt ${entry.attempt}: then ${entry.passed ? 'passed' : `failed at ${entry.stage}`}; now ${count(found.prose)} prose, ` +
      `${count(found.visuals)} visual and ${count(found.article)} article problem(s)${facts ? `, fact-check ${facts.pass ? 'passes' : `${facts.blockers.length} blocker(s)`}` : ''}`,
  };
}

/** Re-checks every stored attempt of `runId` that has a draft (or only attempt `attempt`). */
export async function replayRun(store, runId, { attempt = null, ...options }) {
  const entries = store
    .attemptsFor(runId)
    .filter((entry) => entry.draft && (attempt === null || entry.attempt === attempt));
  if (!entries.length)
    throw new Error(`Run ${runId} has no stored attempts${attempt === null ? '' : ` numbered ${attempt}`}.`);
  // The run's own article, if it has since been published, is not counted as an earlier article.
  const slug = store.getRun(runId)?.slug;
  const results = [];
  for (const entry of entries) results.push(await replayAttempt(entry, { ...options, exclude: slug ? [slug] : [] }));
  return results;
}
