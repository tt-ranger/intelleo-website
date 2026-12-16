/**
 * Hero-first research: one anchor article from our own data sources, then material that addresses the same idea.
 *
 * 1. pickHero: only items our feeds and adapters collected can be a hero. Each is scored on explicit criteria:
 *    recency, popularity (the source's own signals and how many publishers covered the story), source quality
 *    (Luna's scores), novelty and interest (judged by Opus against our recent articles) and balance (subject caps,
 *    clusters already published today).
 * 2. gatherSupport: only once a hero is fixed, candidates come from our stored history (full-text search), Bing
 *    News and Claude web search. Every candidate is fetched from its publisher and scored for coherence against
 *    the hero's central question.
 * 3. compose: an Opus editor decides what belongs together: each source gets a role, older material is used only
 *    as dated background, and anything superseded by newer material is dropped.
 *
 * Each stage lives in scripts/publishing/research/ (rank, select, support, gaps, compose); this module re-exports
 * their public functions so callers keep importing from research.mjs.
 */
export { HERO_WEIGHTS, heroCandidates, popularityOf, qualityOf, scoredCandidate } from './research/rank.mjs';
export { loadDebates, ownPage, pickHero } from './research/select.mjs';
export { asSource, gatherSupport, historySearch, scoreAgainstNeeds } from './research/support.mjs';
export { MAX_GAP_NEEDS, resolveGaps } from './research/gaps.mjs';
export { compose } from './research/compose.mjs';
