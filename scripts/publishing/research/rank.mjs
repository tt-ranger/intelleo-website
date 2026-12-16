/** Hero ranking: recency, popularity, source quality and balance scores for every item our feeds collected. */
import { OWN_ORIGIN } from '../local-store.mjs';
import { storyCoverage } from '../stories.mjs';
import { DAY } from './common.mjs';

/**
 * How the hero criteria add up. Tune here; every pick logs each criterion. Interest is explanatory potential for a
 * general reader (a surprising finding, a relatable example) and salience is significance (does it change what is
 * known, or advance a live debate); together they outweigh recency, so a field-defining result is not outscored by a
 * fresher but narrower one, and immediate engineering applicability counts for little on its own.
 */
export const HERO_WEIGHTS = Object.freeze({
  interest: 0.2,
  salience: 0.2,
  novelty: 0.15,
  recency: 0.15,
  popularity: 0.15,
  quality: 0.1,
  balance: 0.05,
});

const RECENCY_HALF_LIFE_DAYS = 2;

const log10 = (value) => Math.log10(1 + Math.max(0, Number(value) || 0));

/** Popularity from the source's own signals, normalised per kind of signal, or from story coverage, whichever is higher. */
export function popularityOf(row, coverage = 1) {
  const { points, comments, upvotes, reactions } = row.signals ?? {};
  const signal = Math.max(
    points !== undefined ? Math.min(1, log10(points) / 3) : 0, // ~1,000 HN points = 1
    comments !== undefined ? Math.min(1, log10(comments) / 2.7) : 0,
    upvotes !== undefined ? Math.min(1, log10(upvotes) / 2) : 0, // ~100 HF upvotes = 1
    reactions !== undefined ? Math.min(1, log10(reactions) / 2) : 0,
  );
  return Math.max(signal, Math.min(1, (coverage - 1) / 3)); // four covering publishers = 1
}

/** Luna's quality scores (0–4) on evidence, specificity and authority, as 0–1. */
export function qualityOf(row) {
  const scores = row.verdict?.scores ?? {};
  const values = ['evidence', 'specificity', 'authority'].map((key) => scores[key]).filter(Number.isFinite);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length / 4 : 0;
}

/**
 * The pool's eligible heroes with the criteria computed in code (recency, popularity, quality). Eligible: found by
 * our own feeds or adapters, fetched in the last 7 days, dated, not a round-up mention, not syndicated, and not
 * from a story already drafted or published. Those that qualify as a lead come first, then by the cheap score.
 */
export function heroCandidates(rows, { now = Date.now(), usedEvents = [] } = {}) {
  const used = new Set(usedEvents);
  const coverage = storyCoverage(rows);
  return (
    rows
      .filter(
        (row) =>
          OWN_ORIGIN.test(row.origin ?? '') &&
          row.role !== 'mention' &&
          row.published_at &&
          !row.verdict?.syndicated &&
          now - Date.parse(row.fetched_at) <= 7 * DAY &&
          !used.has(row.event_id) &&
          row.excerpts?.length,
      )
      .map((row) => scoredCandidate(row, { now, coverage: coverage.get(row.event_id) ?? 1 }))
      // Sources that qualify as a lead come first, so every one of them reaches the hero editor's shortlist.
      .sort((a, b) => Boolean(b.row.verdict?.qualifies) - Boolean(a.row.verdict?.qualifies) || b.cheap - a.cheap)
  );
}

/** The criteria computed in code for one candidate (also used for an editor-chosen hero, which skips eligibility). */
export function scoredCandidate(row, { now = Date.now(), coverage = 1 } = {}) {
  const age = Math.max(0, now - Date.parse(row.published_at)) / DAY;
  const criteria = {
    recency: 0.5 ** (age / RECENCY_HALF_LIFE_DAYS),
    popularity: popularityOf(row, coverage),
    quality: qualityOf(row),
  };
  const cheap =
    (HERO_WEIGHTS.recency * criteria.recency +
      HERO_WEIGHTS.popularity * criteria.popularity +
      HERO_WEIGHTS.quality * criteria.quality) /
    (HERO_WEIGHTS.recency + HERO_WEIGHTS.popularity + HERO_WEIGHTS.quality);
  return { row, criteria, cheap };
}
