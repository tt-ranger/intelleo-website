import { listPublished, loadRegistry } from '../lib/articles.mjs';
import { planCandidates, produceDraft, validEvent } from './article.mjs';
import { RUBRIC_VERSION, scoreSources, scoredSources } from './editorial.mjs';
import { ingestSources, fetchPublisher } from './sources.mjs';
import { attachExperience, EXPERIENCE_KIND } from './experience.mjs';
import { clusterStories } from './stories.mjs';
import { focusSources, sourceProblems } from './coherence.mjs';
import { checkSources } from '../link-check.mjs';
import { asSource, compose, gatherSupport, heroCandidates, pickHero, scoredCandidate } from './research.mjs';
import { assessHero, needsMet } from './sufficiency.mjs';
import { preparePaperFigures } from './paper-figures.mjs';
import { arxivId } from './arxiv.mjs';

// One article a day. A new domain earns trust through depth, not volume, and
// scaled-content signals are site-wide.
export const DAILY_FORMATS = ['analysis', 'explainer', 'news'];
/** Discovers (from our feeds and adapters) and scores today's sources. */
export async function refreshSources(db, run, { now = Date.now(), log = console.log } = {}) {
  const cluster = (items, events) => clusterStories(run, items, events);
  await ingestSources(db, { now, cluster });
  const assessed = await scoreSources(db, run, { limit: 36 });
  db.expire(now);
  log(JSON.stringify({ stage: 'sources', assessed }));
}

/**
 * Re-fetches a brief's publisher sources so the draft is written against what is live now. A page that cannot be
 * re-fetched (blocked, briefly down, redirected) keeps the copy we stored, which the brief's quotes were checked
 * against; only a lead that no longer resolves drops the brief.
 * Every source is also link-checked the way the publishing gate will check it. One the gate would fail (a dead link,
 * a page that no longer matches its title) is dropped before writing; the brief is dropped if that loses its lead or
 * breaks the source rules. A site that only refuses automated checks is kept, as the gate only warns about it.
 */
export async function refreshBriefSources(
  brief,
  now,
  { fetchPage = fetchPublisher, checkLinks = checkSources, log = () => {} } = {},
) {
  const linked = brief.sources.filter(({ kind }) => kind !== EXPERIENCE_KIND);
  const results = await checkLinks(linked.map(({ url, title }) => ({ url, title })));
  const failing = new Map(
    results
      .filter((result) => !result.ok && (result.level ?? 'error') === 'error')
      .map((result) => [result.url, result]),
  );
  if (failing.size) {
    log({
      stage: 'link check',
      dropped: [...failing.values()].map(({ url, code, message }) => `${url}: ${code} (${message})`),
    });
    const kept = linked.filter(({ url }) => !failing.has(url));
    if (failing.has(brief.lead.url) || sourceProblems(kept, { basis: brief.basis ?? null }).length) return null;
    brief = withoutSources(brief, new Set(failing.keys()));
  }
  const external = brief.sources.filter(({ kind }) => kind !== EXPERIENCE_KIND);
  const fresh = await Promise.allSettled(
    external.map((source) =>
      fetchPage({ url: source.url, primary: source.kind === 'primary', date: source.date }, now),
    ),
  );
  const usable = (index) => fresh[index].status === 'fulfilled' && fresh[index].value?.url === external[index].url;
  const leadIndex = external.findIndex(({ id }) => id === brief.lead.id);
  if (leadIndex >= 0 && fresh[leadIndex].status === 'fulfilled' && fresh[leadIndex].value === null) return null;
  const sources = external.map((source, index) =>
    usable(index)
      ? { ...source, excerpts: fresh[index].value.excerpts, passages: fresh[index].value.passages ?? [] }
      : source,
  );
  const lead = sources.find(({ id }) => id === brief.lead.id);
  if (!lead || !validEvent(brief, lead, now)) return null;
  return attachExperience({ ...brief, sources, lead });
}

/**
 * How to support a hero, from its reader brief (sufficiency.mjs). A hero that is not itself a primary source needs
 * the original behind it, so that becomes a need; an editor's added sources are always composed in. Returns
 * `{ verdict, needs, route, standAlone }`: route "single" writes from the hero alone, "search" looks for the needs
 * (or, with none, composes the editor's sources); `standAlone` says the hero may still go alone if no support fits.
 */
export function supportPlan(assessment, hero, { mustInclude = [] } = {}) {
  const needs = [...assessment.brief.needs];
  if (hero.kind !== 'primary' && needs.length < 3) {
    needs.push({
      need: 'The original paper, documentation or announcement behind this story',
      why: 'The hero is not a primary source.',
      query: String(hero.title ?? '')
        .split(/\s+/)
        .slice(0, 6)
        .join(' '),
      essential: true,
    });
  }
  const verdict = assessment.verdict === 'sufficient' && needs.length ? 'needs-support' : assessment.verdict;
  const route = verdict === 'sufficient' && !mustInclude.length ? 'single' : 'search';
  const standAlone =
    verdict !== 'insufficient' &&
    hero.kind === 'primary' &&
    !mustInclude.length &&
    !needs.some(({ essential }) => essential);
  return { verdict, needs, route, standAlone };
}

/** The composition of an article written from its hero alone (basis "single"). */
export function singleComposition(hero) {
  return {
    sources: [hero],
    composition: {
      sources: [
        {
          url: hero.url,
          publisher: hero.publisher,
          role: 'hero',
          asOf: String(hero.date).slice(0, 10),
          use: "the article's only source",
          found: 'hero',
        },
      ],
      timeline: [],
      notes: [],
      gaps: [],
      resolved: [],
      limits: [],
      open: [],
    },
  };
}

/**
 * The composer's autocorrect, second half: one search for what its gaps say outside sources could supply
 * (`gapNeeds`), then one recompose with what was found. A gap nothing filled stays open, recorded for fixing later.
 * Bounded: never more than one search, and an editor's own picks are not re-opened (their gaps stay open, unsearched).
 */
export async function fillGapNeeds(
  db,
  run,
  option,
  composed,
  {
    hero,
    support,
    needs = [],
    searched = [],
    now = Date.now(),
    mustInclude = [],
    log = () => {},
    gather = gatherSupport,
    recompose = compose,
  },
) {
  const extra = composed.gapNeeds ?? [];
  const settle = (result, missed, found = []) => {
    const { gapNeeds: _unused, ...rest } = result;
    const unsearched = (result.gapNeeds ?? []).map(({ gap }) => gap);
    return {
      ...rest,
      composition: {
        ...rest.composition,
        resolved: [
          ...(rest.composition.resolved ?? []),
          ...found.map(({ gap }) => ({ gap, how: 'searched and found new sources', quotes: [] })),
        ],
        open: [...(rest.composition.open ?? []), ...missed, ...unsearched],
      },
    };
  };
  // No gap needs, or an editor's own picks: whatever was not searched stays open as it is.
  if (!extra.length || !needs.length) return settle(composed, []);
  const gathered = await gather(db, run, option, { now, mustInclude, log, needs: extra });
  const none = extra.map(({ gap }) => `${gap} (searched; none found)`);
  if (!gathered.filled.length || !gathered.shortlist.length) return settle({ ...composed, gapNeeds: [] }, none);
  // The new finds join the shortlist with their needs numbered after the hero's own, so the composer sees both.
  const offset = needs.length;
  const known = new Set(support.map(({ url }) => url));
  const pool = [
    ...support,
    ...gathered.shortlist
      .filter(({ url, found }) => !known.has(url) && found !== 'editor')
      .map((source) => ({ ...source, coherence: { ...source.coherence, need: source.coherence.need + offset } })),
  ].map((source, index) => ({ ...source, id: index + 1 }));
  const attempt = await recompose(run, {
    option,
    hero,
    shortlist: pool,
    now,
    mustInclude,
    needs: [...needs, ...extra.map(({ gap: _gap, ...need }) => need)],
    searched: [...searched, ...extra.map(({ need }) => need)],
  });
  if (!attempt.sources) {
    log({ stage: 'gaps', hero: option.row.title, recompose: attempt.reason });
    return settle({ ...composed, gapNeeds: [] }, none);
  }
  const kept = new Set(attempt.sources.map((source) => source.coherence?.need));
  const found = extra.filter((_need, index) => kept.has(offset + index));
  const missed = extra
    .filter((_need, index) => !kept.has(offset + index))
    .map(({ gap }) => `${gap} (searched; none found)`);
  return settle(attempt, missed, found);
}

/**
 * Whether a hero can carry a news piece: a primary source published in the last 72 hours (the news rules' window).
 * Checked before planning, so a hero that cannot be news does not cost a planning call first.
 */
export function newsEligible(row, now = Date.now()) {
  const published = Date.parse(row?.published_at ?? '');
  return (
    row?.source_type === 'primary' &&
    Number.isFinite(published) &&
    published <= now &&
    now - published <= 72 * 3_600_000
  );
}

/** The brief without the given source URLs, and without every reference to them (IDs, dossier, composition). */
export function withoutSources(brief, urls) {
  const gone = new Set(brief.sources.filter(({ url }) => urls.has(url)).map(({ id }) => id));
  return {
    ...brief,
    sources: brief.sources.filter(({ id }) => !gone.has(id)),
    ...(brief.sourceIds && { sourceIds: brief.sourceIds.filter((id) => !gone.has(id)) }),
    ...(brief.relevance && { relevance: brief.relevance.filter(({ sourceId }) => !gone.has(sourceId)) }),
    ...(brief.dossier && { dossier: brief.dossier.filter(({ sourceId }) => !gone.has(sourceId)) }),
    ...(brief.coherence && { coherence: brief.coherence.filter(({ url }) => !urls.has(url)) }),
    ...(brief.composition && {
      composition: { ...brief.composition, sources: brief.composition.sources.filter(({ url }) => !urls.has(url)) },
    }),
  };
}

/** What the planner is told about a composed brief: the question to answer, each source's role, and the limits. */
function plannerNotes(option, composition, editorNotes = '') {
  return [
    `Central question (the article answers exactly this): ${option.centralQuestion}`,
    `Sources and their roles: ${composition.sources.map(({ publisher, role, asOf, use }) => `${publisher} (${role}, as of ${asOf}): ${use}`).join(' | ')}`,
    ...(composition.notes.length ? [`Composer's notes: ${composition.notes.join(' ')}`] : []),
    ...(composition.gaps.length ? [`What the sources cannot support: ${composition.gaps.join(' ')}`] : []),
    ...(clean(editorNotes) ? [`Editor's notes: ${editorNotes}`] : []),
  ].join('\n');
}
const clean = (value) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
const DAY = 86_400_000;
// The daily run tries this many heroes before giving up for the day; a story that fails is skipped for this many days.
const HEROES_PER_RUN = 5;
const FAILED_STORY_DAYS = 7;

/**
 * Hero-first drafting (research.mjs): pick the day's hero from our own feeds (or take the editor's), gather material
 * on its central question from history, Bing News and web search, let the composing editor decide what belongs
 * together, plan the brief around that set, then write and check it. `stage(artifact)` must prove the article builds
 * and passes the gate. Returns null when no hero gathers enough support: a missed day beats an incoherent article.
 */
export async function draftArticle(
  db,
  run,
  {
    now = Date.now(),
    publishAt = now,
    illustrate,
    drawMascot,
    stage,
    curated = null,
    log = console.log,
    record = null,
  } = {},
) {
  const corpus = listPublished();
  const registry = loadRegistry();
  // An editor's pick may redraft a story whose earlier draft they nixed; the daily run never does.
  const usedEvents = db.usedEvents({ nixed: !curated });
  const note = (entry) => log(JSON.stringify(entry));
  // A story the daily run could not use is skipped for a week, so one stubborn story cannot take every day's slot.
  // An editor's own pick is never remembered as failed.
  const failed = (option) => {
    if (!curated) db.failEvent(option.row.event_id, now);
  };
  let options;
  let mustInclude = [];
  if (curated) {
    const [heroRow] = db.scoredByUrl(RUBRIC_VERSION, [curated.leadUrl]);
    if (!heroRow?.published_at)
      throw new Error('The chosen hero is not in the source pool, or has no publication date.');
    mustInclude = db.scoredByUrl(
      RUBRIC_VERSION,
      (curated.sourceUrls ?? []).filter((url) => url !== curated.leadUrl),
    );
    options = await pickHero(run, [scoredCandidate(heroRow, { now })], {
      now,
      corpus,
      registry,
      formats: curated.format ? [curated.format] : DAILY_FORMATS,
      limit: 1,
      editorNotes: curated.notes ?? '',
    });
    if (!options.length) throw new Error('The chosen hero could not be framed (its subject may be at its cap).');
  } else {
    const skipped = [...usedEvents, ...db.failedEvents(now - FAILED_STORY_DAYS * DAY)];
    options = await pickHero(run, heroCandidates(scoredSources(db), { now, usedEvents: skipped }), {
      now,
      corpus,
      registry,
      formats: DAILY_FORMATS,
      limit: HEROES_PER_RUN,
    });
  }
  // A hero on the organisation's own site is the primary source for its story, whatever its feed was typed as.
  for (const option of options) {
    if (option.firstParty && option.row.source_type !== 'primary') {
      db.setSourceType(option.row.url, 'primary');
      option.row = { ...option.row, source_type: 'primary' };
    }
  }
  note({
    stage: 'hero',
    options: options.map(({ row, total, scores, reason, centralQuestion, searchQueries }) => ({
      title: row.title,
      publisher: row.publisher,
      origin: row.origin,
      total,
      scores,
      reason,
      centralQuestion,
      searchQueries,
    })),
  });

  for (const option of options) {
    let hero = asSource(option.row, 0, 'hero');
    // A paper read before its figures were recorded (or recorded wrongly) is read again, so its own figures can be used.
    if (arxivId(hero.url) && !hero.paper?.figures?.length) {
      const page = await fetchPublisher({ url: hero.url, primary: true, date: hero.date }, now).catch(() => null);
      if (page?.paper) hero = { ...hero, excerpts: page.excerpts, passages: page.passages, paper: page.paper };
    }
    // Sufficiency first: does the hero carry an article alone, and if not, what exactly is missing?
    const assessment = await assessHero(run, hero, option);
    const plan = supportPlan(assessment, hero, { mustInclude });
    note({
      stage: 'sufficiency',
      hero: option.row.title,
      verdict: plan.verdict,
      route: plan.route,
      concept: assessment.brief.concept.term,
      needs: plan.needs.map(({ need, essential }) => `${need}${essential ? ' (essential)' : ''}`),
      dropped: assessment.dropped,
    });
    let composed = null;
    let support = [];
    if (plan.route === 'single') {
      composed = singleComposition(hero);
    } else {
      if (plan.needs.length) {
        const gathered = await gatherSupport(db, run, option, { now, mustInclude, log: note, needs: plan.needs });
        const met = needsMet({ verdict: plan.verdict, brief: { needs: plan.needs } }, gathered.filled);
        note({
          stage: 'support',
          hero: option.row.title,
          filled: gathered.filled.map((index) => plan.needs[index]?.need),
          unfilled: met.unfilled.map(({ need }) => need),
        });
        if (!met.ok) {
          const reason = `essential material was not found: ${
            met.unfilled
              .filter(({ essential }) => essential)
              .map(({ need }) => need)
              .join('; ') || 'nothing filled a need'
          }`;
          note({ stage: 'research', hero: option.row.title, rejected: reason });
          if (curated) throw new Error(`The hero cannot carry an article: ${reason}.`);
          failed(option);
          continue;
        }
        support = gathered.shortlist;
      } else {
        support = mustInclude.map((row, index) => ({
          ...asSource(row, index + 1, 'editor'),
          coherence: { need: -1, score: 2, reason: "the editor's pick" },
        }));
      }
      if (support.length) {
        const searched = plan.needs.map(({ need }) => need);
        const attempt = await compose(run, {
          option,
          hero,
          shortlist: support,
          now,
          mustInclude,
          needs: plan.needs,
          searched,
        });
        if (attempt.sources) {
          composed = await fillGapNeeds(db, run, option, attempt, {
            hero,
            support,
            needs: plan.needs,
            searched,
            now,
            mustInclude,
            log: note,
          });
        } else note({ stage: 'compose', hero: option.row.title, rejected: attempt.reason });
      }
      // Support that fills no need is not padding: a hero with all it needs goes alone.
      if (!composed && plan.standAlone) composed = singleComposition(hero);
      if (!composed) {
        if (curated) throw new Error('The sources do not compose into an article; see the log.');
        failed(option);
        continue;
      }
    }
    const basis = composed.sources.length === 1 ? 'single' : 'supported';
    const { resolved = [], limits = [], open = [] } = composed.composition;
    if (resolved.length || limits.length || open.length) {
      note({
        stage: 'gaps',
        hero: option.row.title,
        resolved: resolved.map(({ gap, how }) => `${gap} -> ${how}`),
        open,
        limits,
      });
    }
    note({
      stage: 'compose',
      hero: option.row.title,
      basis,
      kept: composed.composition.sources.map(
        ({ publisher, role, asOf, found }) => `${publisher} (${role}, ${asOf}, ${found})`,
      ),
      dropped: (composed.composition.dropped ?? []).map(({ publisher, reason }) => `${publisher}: ${reason}`),
      gaps: composed.composition.gaps,
    });
    const urls = composed.sources.map(({ url }) => url);
    // News needs a primary hero dated in the last 72 hours; otherwise (or if the news rules reject it) the piece is analysis.
    const formats = [
      ...new Set([option.format === 'news' && !newsEligible(option.row, now) ? 'analysis' : option.format, 'analysis']),
    ].filter((format) => !curated?.format || format === curated.format);
    const { needs: _needs, ...readerBrief } = assessment.brief;
    let planned;
    for (const format of formats) {
      try {
        [planned] = await planCandidates(run, {
          sources: db.scoredByUrl(RUBRIC_VERSION, urls),
          corpus,
          registry,
          formats: [format],
          excludedEvents: usedEvents,
          now,
          log,
          curated: {
            leadUrl: urls[0],
            sourceUrls: urls.slice(1),
            notes: plannerNotes(option, composed.composition, curated?.notes),
            format,
            question: option.centralQuestion,
            basis,
            readerBrief,
            paper: Boolean(hero.paper) && format !== 'news',
            origin: curated ? 'curated' : 'automatic',
          },
        });
        break;
      } catch (error) {
        note({ stage: 'plan', hero: option.row.title, format, rejected: error.message });
      }
    }
    if (!planned) {
      if (curated)
        throw new Error(`The planner could not make a sound brief around "${option.row.title}"; see the log.`);
      failed(option);
      continue;
    }
    const idOf = new Map(planned.sources.map(({ url, id }) => [url, id]));
    const coherenceOf = new Map(support.map((source) => [source.url, source.coherence]));
    const brief = {
      ...planned,
      centralQuestion: option.centralQuestion,
      searchQuery: option.searchQueries[0],
      hero: {
        url: option.row.url,
        title: option.row.title,
        origin: option.row.origin,
        total: option.total,
        scores: option.scores,
        reason: option.reason,
      },
      composition: composed.composition,
      basis,
      readerBrief,
      ...(option.concept && { concept: option.concept }),
      ...(option.debate && { debate: option.debate }),
      coherence: urls.slice(1).map((url) => ({
        id: idOf.get(url),
        url,
        publisher: composed.sources.find((source) => source.url === url).publisher,
        ...(coherenceOf.get(url) ?? { score: 2, reason: "the editor's pick" }),
      })),
    };
    const current = await refreshBriefSources(brief, now, { log: note });
    if (!current) {
      note({
        stage: 'sources changed',
        title: brief.title,
        reason: 'the lead no longer resolves, or a dead link left too few sources',
      });
      failed(option);
      continue;
    }
    // The paper's own figures, reused or redrawn; their values' passages and the reader brief's stay in front of the
    // writer and the checks.
    let prepared = { figures: [], quotes: [] };
    if (hero.paper && readerBrief.figures.length && planned.template === 'explained') {
      try {
        prepared = await preparePaperFigures(
          run,
          { ...hero, excerpts: current.lead.excerpts, passages: current.lead.passages ?? hero.passages },
          readerBrief.figures,
          { sourceId: current.lead.id, log: note },
        );
      } catch (error) {
        note({ stage: 'paper figures', failed: error.message });
      }
    }
    // The reader brief's quotes, the figures' values, and the hero passages the composer found for its own gaps.
    const gapQuotes = resolved.flatMap(({ quotes = [] }) => quotes);
    const keepQuotes = [...assessment.quotes, ...prepared.quotes, ...gapQuotes].map((quote) => ({
      sourceId: current.lead.id,
      quote,
    }));
    const focused = focusSources(
      { ...current, ...(prepared.figures.length && { paperFigures: prepared.figures }) },
      { keep: keepQuotes },
    );
    // Each attempt is kept with its brief, so it can be re-checked later without paying for a new draft.
    const keep = (entry) => {
      try {
        record?.({ ...entry, brief: focused });
      } catch (error) {
        note({ stage: 'record', reason: error.message });
      }
    };
    let last = null;
    const artifact = await produceDraft(run, focused, {
      corpus,
      registry,
      now,
      publishAt,
      illustrate,
      drawMascot,
      mascotEvery: Number(process.env.MASCOT_EVERY ?? 2),
      onRejection: ({ stage: step, attempt, feedback }) => note({ stage: step, attempt, rejected: feedback }),
      onAttempt: (entry) => {
        last = entry;
        keep(entry);
      },
      onRepair: (entry) => note(entry),
    });
    if (!artifact) {
      failed(option);
      continue;
    }
    artifact.origin = curated ? 'curated' : 'automatic';
    const staged = Date.now();
    try {
      // A held draft (fact-check blockers left for the editor) must still build and pass the gate's other checks.
      await stage(artifact, { verified: !artifact.held });
      if (artifact.format === 'news') db.setEventTime(artifact.eventId, current.eventAt);
      return artifact;
    } catch (error) {
      note({ stage: 'validation', slug: artifact.slug, reason: error.message });
      keep({ ...last, stage: 'validation', passed: false, feedback: [error.message], startedAt: staged });
      failed(option);
    }
  }
  return null;
}
