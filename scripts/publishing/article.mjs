/**
 * Article drafting: orchestration (produceDraft) and the checks that gate a finished draft. Each stage lives in
 * scripts/publishing/drafting/:
 *   plan.mjs       candidate planning from the ranked source pool
 *   writer.mjs     the writer prompt and its structured output
 *   evidence.mjs   claims and links traced to sources
 *   prose.mjs      code checks on the prose (fields, copying, reader-first rules)
 *   patch.mjs      in-place fixes of failing fields, sections and paragraphs
 *   factcheck.mjs  the model fact-check and how its blockers are fixed
 *   visuals.mjs    info boxes, figures and the hero
 *   serialize.mjs  frontmatter, figure placement, Markdown and digest
 *   context.mjs    corpus and timing context; budgets.mjs retry limits; common.mjs shared helpers
 * Everything those modules exported from here before is still exported from here.
 */
import { parseArticleText } from '../lib/articles.mjs';
import { runPureChecks } from '../lib/checks.mjs';
import { DRAFT_ATTEMPTS, FACT_ROUNDS, PATCH_ROUNDS, VISUAL_TRIES } from './drafting/budgets.mjs';
import { bodyParagraphs } from './drafting/common.mjs';
import { draftContext } from './drafting/context.mjs';
import { repairClaims, syncLedger } from './drafting/evidence.mjs';
import { draftFix, editorialBlockers, factIssues, openIssues, verifyFactually } from './drafting/factcheck.mjs';
import { patchDraft } from './drafting/patch.mjs';
import { proseIssues, proseProblems } from './drafting/prose.mjs';
import { betterRevision } from './drafting/repairs.mjs';
import { digestOf, figureSrc, formatArticle } from './drafting/serialize.mjs';
import { checkVisuals, chooseHero, designVisuals, titleCardHero } from './drafting/visuals.mjs';
import { draftSchema, WRITER } from './drafting/writer.mjs';
import { reviewEditorial } from './editorial.mjs';
import { renderFigure } from './figures.mjs';
import { MODELS } from './models.mjs';
import { READER } from './style-guide.mjs';

export { bodyParagraphs } from './drafting/common.mjs';
export {
  groundingBlockers,
  repairClaims,
  SOURCED_SHARE,
  syncLedger,
  validateMarkdown,
  verifyEvidence,
} from './drafting/evidence.mjs';
export { BEATS, checkOutline, DEFAULT_OUTLINE, planCandidates, rankedPool, validEvent } from './drafting/plan.mjs';
export { articleContext, draftContext } from './drafting/context.mjs';
export { digestOf, figureCredits, figureSrc, placeFigures, redateArtifact } from './drafting/serialize.mjs';
export {
  COPY_RUN,
  fieldProblems,
  MAX_QUOTE_WORDS,
  MAX_READER_NUMBERS,
  proseIssues,
  proseProblems,
  readerFirst,
  readerIssues,
  verbatimIssues,
} from './drafting/prose.mjs';
export {
  draftFix,
  editorialBlockers,
  factFix,
  factIssues,
  openIssues,
  verifyFactually,
} from './drafting/factcheck.mjs';
export {
  betterRevision,
  classifyIssue,
  DEFECTS,
  prioritisedFix,
  REVIEW_TARGETS,
  revisionRank,
  routeIssue,
} from './drafting/repairs.mjs';
export { checkVisuals, expandPaperFigures, illustrationMeta } from './drafting/visuals.mjs';
export { applyPatch, patchDraft, replaceParagraphs, replaceSection } from './drafting/patch.mjs';
export { DRAFT_ATTEMPTS, FACT_ROUNDS, PATCH_ROUNDS, PATCHABLE_SHARE, VISUAL_TRIES } from './drafting/budgets.mjs';

/** The site's own checks (the gate's pure checks) on the formatted article. Returns `{ artifact, problems }`. */
export function articleProblems(prose, visuals, brief, { publishDate, checks, existing, correction }) {
  const combined = { ...prose, body: visuals.body, infoboxes: visuals.infoboxes, figures: visuals.figures };
  const artifact = formatArticle(combined, brief, publishDate, { existing, correction, hero: titleCardHero(combined) });
  const article = parseArticleText(artifact.markdown, `${artifact.slug}.md`);
  const problems = runPureChecks(article, checks)
    .filter((issue) => issue.level === 'error')
    .map(({ message }) => message);
  return { artifact, combined, problems };
}

/**
 * Every check that costs nothing, on a draft and (optionally) the architect's proposal, as lists grouped by what
 * fixes them: `prose` (the writer), `visuals` (the architect) and `article` (the site's checks on the result).
 * Visuals are checked only on prose that passes, as in drafting.
 */
export function preflight(proposed, proposal, brief, context) {
  const { draft } = repairClaims(proposed, brief.sources);
  const prose = proseProblems(draft, brief, context);
  const result = { prose, visuals: [], article: [] };
  if (prose.length || !proposal) return result;
  let visuals;
  try {
    visuals = checkVisuals(proposal, draft, brief, context.template);
  } catch (error) {
    result.visuals.push(error.message);
    return result;
  }
  try {
    result.article = articleProblems(draft, visuals, brief, context).problems;
  } catch (error) {
    result.article.push(error.message);
  }
  return result;
}

/**
 * Writes, illustrates with boxes and figures, and checks an article. Each attempt writes the prose once, then fixes
 * what the checks find in place: code-check problems in fields and sections are patched, boxes are repaired or
 * redesigned, and the fact-check's blockers are patched paragraph by paragraph and rechecked, the recheck confirming
 * the earlier blockers and checking the changed paragraphs; the editorial review's issues are fixed the same way. A
 * draft is rewritten (with all the feedback) only when its problems cannot be located or run through it. `onAttempt` receives each
 * outcome (the stage, the feedback, the draft, the visuals and the paid checks' verdicts) for the run's record;
 * `onRepair` each fix made in place.
 * A draft that passes every code check and the editorial review but still has fact-check blockers after every
 * attempt is returned held (`facts.pass` false, `held` true), the one with the fewest blockers: it waits in the desk
 * for the editor to fix or publish over, and is never published on its own. Anything else that fails returns null.
 */
export async function produceDraft(
  run,
  brief,
  {
    corpus,
    registry,
    now = Date.now(),
    existing,
    correction,
    onRejection,
    onAttempt,
    onRepair,
    illustrate,
    drawMascot,
    mascotEvery,
    publishAt = now,
  } = {},
) {
  const context = draftContext(brief, { corpus, registry, now, existing, correction, publishAt });
  const { allowedInternal, template, spec, words, header, publishDate } = context;
  let prose = null;
  let visuals = null;
  let proseFeedback = [];
  let visualFeedback = [];
  let priorDraft;
  let priorVisuals;
  let started = Date.now();
  let latest = {};
  const record = (stage, attempt, passed, feedback, checks = null) =>
    onAttempt?.({
      attempt,
      stage,
      passed,
      feedback,
      draft: latest.draft ?? null,
      visuals: latest.visuals ?? null,
      checks,
      context: { publishAt: publishDate, now, existing: existing?.slug ?? null },
      startedAt: started,
    });
  const reject = (stage, attempt, feedback, extra = {}) => {
    onRejection?.({ stage, attempt, feedback, ...extra });
    record(stage, attempt, false, feedback, extra.checks ?? null);
  };

  // Code-checks prose, patching problems a patch can fix. Returns the prose, or null with the feedback for a rewrite.
  const settleProse = async (draft, attempt) => {
    // Evidence quotes that do not check are dropped from the claim ledger first, in code.
    // The ledger then follows the text: claims whose numbers a revision removed are dropped.
    const quoted = (candidate) => {
      const { draft: repaired, dropped } = repairClaims(candidate, brief.sources);
      if (dropped.length) onRepair?.({ stage: 'claim repairs', attempt, dropped });
      const { draft: synced, dropped: stale } = syncLedger(repaired);
      if (stale.length) onRepair?.({ stage: 'ledger sync', attempt, dropped: stale });
      return synced;
    };
    let current = quoted(draft);
    let issues = proseIssues(current, brief, context);
    for (let round = 1; round <= PATCH_ROUNDS && issues.length && issues.every(({ parts }) => parts.length); round++) {
      current = quoted(await patchDraft(run, current, issues, brief, context));
      onRepair?.({ stage: 'patch', attempt, round, fixed: issues.map(({ message }) => message) });
      issues = proseIssues(current, brief, context);
    }
    priorDraft = { ...current, tags: [] };
    latest = { ...latest, draft: current };
    if (!issues.length) return current;
    proseFeedback = [issues.map(({ message }) => message).join(' ')];
    reject('draft checks', attempt, proseFeedback);
    return null;
  };

  // Boxes and figures for the prose: the given proposal re-placed if it still fits, otherwise up to VISUAL_TRIES
  // designs, so a rejected design costs a design call, not a new draft. Returns the visuals or null.
  const settleVisuals = async (attempt, reuse = null) => {
    if (reuse) {
      try {
        return checkVisuals(reuse, prose, brief, template);
      } catch (error) {
        visualFeedback = [error.message];
      }
    }
    for (let tries = 1; tries <= VISUAL_TRIES; tries++) {
      try {
        const designed = await designVisuals(run, prose, brief, template, {
          feedback: visualFeedback,
          prior: priorVisuals,
          existing,
        });
        priorVisuals = designed.raw;
        latest.visuals = designed.raw;
        if (designed.repairs.length) onRepair?.({ stage: 'visual repairs', attempt, repairs: designed.repairs });
        return designed;
      } catch (error) {
        visualFeedback = [error.message];
        priorVisuals = error.visuals ?? priorVisuals;
        latest.visuals = error.visuals ?? null;
        reject('visual checks', attempt, visualFeedback);
      }
    }
    return null;
  };

  // The site's checks on the formatted article, with the figures rendered. Returns `{ artifact, combined }` or null.
  const settleArticle = async (attempt) => {
    try {
      const checked = articleProblems(prose, visuals, brief, context);
      if (checked.problems.length) throw new Error(checked.problems.join(' '));
      checked.artifact.figures = await Promise.all(
        visuals.figures.map(async (figure, index) => ({
          src: figureSrc(checked.artifact.slug, index + 1),
          image: (await renderFigure(figure)).toString('base64'),
        })),
      );
      return checked;
    } catch (error) {
      proseFeedback = [error.message];
      reject('article checks', attempt, proseFeedback);
      return null;
    }
  };

  const factDraft = () => ({ ...prose, infoboxes: visuals.raw.infoboxes, figures: visuals.figures });
  // The review reads the article as assembled: the opening answer, the body, and the boxes and figures with captions.
  const editorialInput = () => ({
    ...prose,
    claims: undefined,
    illustration: undefined,
    singleSource: undefined,
    format: brief.format,
    paragraphs: bodyParagraphs(prose.body).map((text, index) => ({ n: index + 1, text })),
    infoboxes: (visuals?.infoboxes ?? []).map(({ type, title, items }) => ({
      type,
      ...(title && { title }),
      items: items.map(({ label, text, value }) => ({ ...(label && { label }), text, ...(value && { value }) })),
    })),
    figures: (visuals?.figures ?? []).map(({ kind, title, caption, columns, items = [] }) => ({
      kind,
      title,
      caption,
      ...(columns?.length && { columns }),
      items: items.map(({ label, detail, cells, value, value2 }) => ({ label, detail, cells, value, value2 })),
    })),
    context: {
      centralQuestion: brief.centralQuestion,
      gaps: brief.composition?.gaps ?? [],
      reader: READER,
      ...(brief.basis && { basis: brief.basis }),
      ...(brief.readerBrief && { readerBrief: brief.readerBrief }),
      ...(brief.outline && { outline: brief.outline }),
      sources: brief.sources.map(({ id, publisher, kind, date }) => ({
        id,
        publisher,
        kind,
        date,
        role: brief.composition?.sources.find((entry) => entry.publisher === publisher)?.role,
      })),
    },
  });

  // The finished artifact: hero image, final formatting and the evidence the desk shows.
  const finish = async (state, attempt) => {
    const { artifact, combined } = state.built;
    // A held draft waits in the desk until fixed or published over: its editorial-review issues join the fact-check's
    // blockers, so the desk lists them and the publish gate holds the draft until they are dealt with.
    // Every open issue, classified (factual, interpretive, clarity, presentation) with its severity, for the desk.
    const issues = openIssues(state.facts, state.editorial);
    const facts = state.editorial.pass
      ? { ...state.facts, issues }
      : {
          ...state.facts,
          pass: false,
          blockers: [...state.facts.blockers, ...editorialBlockers(state.editorial)],
          issues,
        };
    state = { ...state, facts };
    const hero = await chooseHero(combined, brief, artifact.slug, {
      existing,
      illustrate,
      drawMascot,
      corpus,
      now,
      mascotEvery,
    });
    const final = {
      ...formatArticle(combined, brief, publishDate, { existing, correction, hero: hero.meta, mascot: hero.mascot }),
      figures: artifact.figures,
    };
    final.image = hero.image.toString('base64');
    latest = { draft: state.prose, visuals: state.visuals.raw };
    record(
      state.facts.pass ? 'passed' : 'held',
      attempt,
      state.facts.pass,
      state.facts.pass ? [] : state.facts.blockers,
      { facts: state.facts, editorial: state.editorial },
    );
    return {
      ...final,
      eventId: brief.eventId,
      cluster: brief.cluster,
      format: brief.format,
      ...(correction && { correction }),
      ...(!state.facts.pass && { held: true }),
      digest: digestOf(final),
      facts: state.facts,
      editorial: state.editorial,
      evidence: {
        brief,
        claims: state.prose.claims,
        figures: state.visuals.figures,
        infoboxes: state.visuals.raw.infoboxes,
        grounding: state.facts.grounding,
      },
    };
  };
  // The best version that passed every code check but not the fact-check or the editorial review: held for the editor
  // if no attempt passes. Chosen by factual objections first, then the reader's comprehension, coherence and
  // originality (drafting/repairs.mjs revisionRank).
  let held = null;

  for (let attempt = 1; attempt <= DRAFT_ATTEMPTS; attempt++) {
    started = Date.now();
    if (!prose) {
      const draft = await run({
        model: MODELS.opus,
        name: 'write_article',
        schema: draftSchema,
        maxOutput: 12000,
        effort: 'medium',
        instructions: WRITER,
        data: {
          // What the sources cannot support comes first, so the writer reads it before the brief.
          gaps: brief.composition?.gaps ?? [],
          brief: { ...brief, dossier: undefined, paperFigures: undefined, outline: undefined },
          outline: brief.outline ?? spec?.structure ?? null,
          template: spec && { name: template, structure: spec.structure, proseWords: words },
          ...(!spec && { proseWords: words }),
          header,
          allowedInternal,
          feedback: proseFeedback,
          priorDraft,
          existing: existing?.body,
          correction,
        },
      });
      latest = { draft };
      prose = await settleProse(draft, attempt);
      if (!prose) continue;
      visuals = null;
    }
    latest = { ...latest, draft: prose };
    if (!visuals) visuals = await settleVisuals(attempt);
    if (!visuals) continue;
    let built = await settleArticle(attempt);
    if (!built) {
      prose = null;
      continue;
    }
    // The fact-check and the editorial review read the same draft, so they run together; their issues are fixed
    // together, in place where they are located, and each recheck narrows to what changed.
    let [facts, editorial] = await Promise.all([
      verifyFactually(run, factDraft(), brief, { allowedInternal }),
      reviewEditorial(run, editorialInput()),
    ]);
    let rewrite = false;
    for (let round = 1; !(facts.pass && editorial.pass) && round <= FACT_ROUNDS; round++) {
      const count = bodyParagraphs(prose.body).length;
      const fix = draftFix(facts, editorial, count);
      if (!editorial.pass) {
        reject('editorial review', attempt, editorial.issues, {
          target: fix.kind,
          round,
          scores: editorial.scores,
          checks: { facts, editorial },
        });
      }
      if (!facts.pass) reject('fact-check', attempt, facts.blockers, { target: fix.kind, round, checks: { facts } });
      if (fix.kind === 'rewrite') {
        rewrite = true;
        break;
      }
      if (fix.deferred?.length)
        onRepair?.({ stage: 'deferred', attempt, round, deferred: fix.deferred.map(({ issue }) => issue) });
      let changed = [];
      if (fix.prose.length) {
        const parts = factIssues(fix.prose);
        const patched = await patchDraft(run, prose, parts, brief, context);
        onRepair?.({ stage: 'fact fix', attempt, round, fixed: fix.prose.map(({ issue }) => issue) });
        const settled = await settleProse(patched, attempt);
        if (!settled) {
          rewrite = true;
          break;
        }
        changed = [...new Set(fix.prose.flatMap(({ paragraphs }) => paragraphs))].sort((a, b) => a - b);
        prose = settled;
      }
      if (fix.visuals.length) {
        visualFeedback = fix.visuals.map(({ issue }) => issue);
        visuals = await settleVisuals(attempt);
      } else {
        visuals = await settleVisuals(attempt, visuals.raw);
      }
      if (!visuals) break;
      built = await settleArticle(attempt);
      if (!built) {
        rewrite = true;
        break;
      }
      // A patch can break a fact that passed, so the fact-check always rechecks; the review rechecks when it failed or
      // the prose changed, since a fix can break the article's coherence.
      [facts, editorial] = await Promise.all([
        verifyFactually(run, factDraft(), brief, { allowedInternal, previous: { blockers: facts.blockers, changed } }),
        editorial.pass && !changed.length
          ? editorial
          : reviewEditorial(run, editorialInput(), { previous: { issues: editorial.issues, changed } }),
      ]);
    }
    if (!(facts.pass && editorial.pass)) {
      // Every code check passed on this version: keep it in case no attempt does better.
      // (A failed patch or redesign leaves the checked version in place; a failed article check clears `built`.)
      const candidate = { prose, visuals, built, facts, editorial, attempt };
      if (visuals && built && (!held || betterRevision(candidate, held))) held = candidate;
      if (rewrite || visuals) {
        const issues = editorial.pass
          ? []
          : editorial.issues.length
            ? editorial.issues
            : ['Improve the lowest-scored editorial dimensions.'];
        proseFeedback = [...issues, ...facts.blockers];
        if (!proseFeedback.length) proseFeedback = ['The fact-check did not pass.'];
        prose = null;
      }
      continue;
    }
    return finish({ prose, visuals, built, facts, editorial }, attempt);
  }
  return held ? finish(held, held.attempt) : null;
}
