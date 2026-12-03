import { listPublished, loadRegistry } from '../lib/articles.mjs';
import { planCandidates, produceDraft, validEvent } from './article.mjs';
import { scoreSources, scoredSources } from './editorial.mjs';
import { ingestSources, fetchPublisher } from './sources.mjs';
import { attachExperience, EXPERIENCE_KIND } from './experience.mjs';
import { clusterStories } from './stories.mjs';
import { ensureCoherent, focusSources } from './coherence.mjs';

// One article a day. A new domain earns trust through depth, not volume, and
// scaled-content signals are site-wide.
export const DAILY_FORMATS = ['analysis', 'explainer', 'news'];
// The search queries come in two halves; a daily run uses both.
const SEARCH_WINDOWS = [0, 1];

/** Discovers and scores today's sources. Search spend is capped per provider and day by the store. */
export async function refreshSources(db, run, { now = Date.now(), env = process.env, log = console.log } = {}) {
  const cluster = (items, events) => clusterStories(run, items, events);
  for (const searchWindow of SEARCH_WINDOWS) await ingestSources(db, { now, searchWindow, env, cluster });
  const assessed = await scoreSources(db, run, { limit: 36 });
  db.expire(now);
  log(JSON.stringify({ stage: 'sources', assessed }));
}

/** Re-fetches a brief's publisher sources so the draft is written against what is live now. */
export async function refreshBriefSources(brief, now) {
  const external = brief.sources.filter(({ kind }) => kind !== EXPERIENCE_KIND);
  const fresh = await Promise.allSettled(external.map((source) =>
    fetchPublisher({ url: source.url, primary: source.kind === 'primary', date: source.date }, now)));
  if (fresh.some((item, index) => item.status !== 'fulfilled' || item.value?.url !== external[index].url)) return null;
  const sources = external.map((source, index) => ({ ...source, excerpts: fresh[index].value.excerpts, passages: fresh[index].value.passages ?? [] }));
  const lead = sources.find(({ id }) => id === brief.lead.id);
  if (!lead || !validEvent(brief, lead, now)) return null;
  return attachExperience({ ...brief, sources, lead });
}

/**
 * Plans today's briefs and drafts them best first. `stage(artifact)` must
 * prove the article builds and passes the gate; the first draft it accepts is
 * returned. Returns null when nothing qualifies: a missed day beats a weak article.
 */
export async function draftArticle(db, run, { now = Date.now(), publishAt = now, illustrate, drawMascot, stage, curated = null, log = console.log } = {}) {
  const corpus = listPublished();
  const registry = loadRegistry();
  const briefs = await planCandidates(run, {
    sources: scoredSources(db), corpus, registry, formats: DAILY_FORMATS, excludedEvents: db.usedEvents(), now, curated, log,
  });
  log(JSON.stringify({ stage: 'plan', briefs: briefs.map(({ title, format, template, titleStyle }) => ({ title, format, template, titleStyle })) }));
  for (const planned of briefs) {
    // Every source must address the brief's central question; off-topic ones are dropped or the brief is.
    const coherent = await ensureCoherent(db, run, planned, {
      curated: Boolean(curated), now, pool: () => scoredSources(db), log: (entry) => log(JSON.stringify(entry)),
    });
    if (!coherent.brief) {
      log(JSON.stringify({ stage: 'coherence', title: planned.title, rejected: coherent.reason }));
      if (curated) throw new Error(`The chosen sources do not hold together: ${coherent.reason}.`);
      continue;
    }
    log(JSON.stringify({ stage: 'coherence', title: planned.title, centralQuestion: planned.centralQuestion,
      kept: coherent.brief.coherence.map(({ publisher, score, added }) => `${publisher} ${score}${added ? ' (added)' : ''}`), dropped: coherent.dropped }));
    const current = await refreshBriefSources(coherent.brief, now);
    if (!current) {
      log(JSON.stringify({ stage: 'sources changed', title: planned.title }));
      continue;
    }
    const artifact = await produceDraft(run, focusSources(current), {
      corpus, registry, now, publishAt, illustrate, drawMascot, mascotEvery: Number(process.env.MASCOT_EVERY ?? 2),
      onRejection: ({ stage: step, attempt, feedback }) => log(JSON.stringify({ stage: step, attempt, rejected: feedback })),
    });
    if (!artifact) continue;
    artifact.origin = curated ? 'curated' : 'automatic';
    try {
      await stage(artifact);
      if (artifact.format === 'news') db.setEventTime(artifact.eventId, current.eventAt);
      return artifact;
    } catch (error) {
      log(JSON.stringify({ stage: 'validation', slug: artifact.slug, reason: error.message }));
    }
  }
  return null;
}
