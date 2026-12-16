/**
 * The publishing pipeline's large modules were split into stage modules (drafting/, research/, delivery/, store/).
 * The original modules remain the entry points the desk, the gate and the daily run import, so their export
 * surfaces must not change, and what they re-export must be the stage modules' own functions.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as article from '../publishing/article.mjs';
import * as research from '../publishing/research.mjs';
import * as daily from '../daily-publish.mjs';
import * as localStore from '../publishing/local-store.mjs';
import * as plan from '../publishing/drafting/plan.mjs';
import * as prose from '../publishing/drafting/prose.mjs';
import * as factcheck from '../publishing/drafting/factcheck.mjs';
import * as serialize from '../publishing/drafting/serialize.mjs';
import * as budgets from '../publishing/drafting/budgets.mjs';
import * as rank from '../publishing/research/rank.mjs';
import * as compose from '../publishing/research/compose.mjs';
import * as artifacts from '../publishing/delivery/artifacts.mjs';
import * as checkout from '../publishing/delivery/checkout.mjs';
import { migrateSchema, RUN_COLUMNS, EXTRA_COLUMNS } from '../publishing/store/migrations.mjs';

const SURFACES = {
  'article.mjs': [
    article,
    'COPY_RUN DRAFT_ATTEMPTS FACT_ROUNDS MAX_QUOTE_WORDS MAX_READER_NUMBERS PATCHABLE_SHARE PATCH_ROUNDS SOURCED_SHARE ' +
      'VISUAL_TRIES applyPatch articleContext articleProblems bodyParagraphs checkVisuals digestOf draftContext draftFix ' +
      'editorialBlockers expandPaperFigures factFix factIssues fieldProblems figureCredits figureSrc groundingBlockers ' +
      'illustrationMeta patchDraft placeFigures planCandidates preflight produceDraft proseIssues proseProblems rankedPool ' +
      'readerFirst readerIssues redateArtifact repairClaims replaceParagraphs replaceSection validEvent validateMarkdown ' +
      'verbatimIssues verifyEvidence verifyFactually ' +
      // Added with the general-reader pipeline: narrative outlines, repair routing, issue classes and ledger sync.
      'BEATS DEFAULT_OUTLINE DEFECTS REVIEW_TARGETS betterRevision checkOutline classifyIssue openIssues ' +
      'prioritisedFix revisionRank routeIssue syncLedger',
  ],
  'research.mjs': [
    research,
    'HERO_WEIGHTS MAX_GAP_NEEDS asSource compose gatherSupport heroCandidates historySearch loadDebates ownPage pickHero ' +
      'popularityOf qualityOf resolveGaps scoreAgainstNeeds scoredCandidate',
  ],
  'daily-publish.mjs': [
    daily,
    'DESK_URL DailyPublisher acquireLock branchName changeFiles changedArticle contentHash publishSlot removeSnapshot shell snapshotSite',
  ],
  'local-store.mjs': [localStore, 'EditorialStore OWN_ORIGIN'],
};

test('the entry modules export exactly what they did before the split', () => {
  for (const [name, [mod, list]] of Object.entries(SURFACES)) {
    assert.deepEqual(Object.keys(mod).sort(), list.split(' ').sort(), name);
  }
});

test('entry modules re-export the stage modules’ own bindings', () => {
  assert.equal(article.planCandidates, plan.planCandidates);
  assert.equal(article.proseIssues, prose.proseIssues);
  assert.equal(article.verifyFactually, factcheck.verifyFactually);
  assert.equal(article.digestOf, serialize.digestOf);
  assert.equal(article.FACT_ROUNDS, budgets.FACT_ROUNDS);
  assert.equal(research.heroCandidates, rank.heroCandidates);
  assert.equal(research.compose, compose.compose);
  assert.equal(daily.contentHash, artifacts.contentHash);
  assert.equal(daily.acquireLock, checkout.acquireLock);
});

test('DailyPublisher carries the delivery methods as ordinary, non-enumerable methods', () => {
  const proto = daily.DailyPublisher.prototype;
  for (const name of [
    'git',
    'prepareCheckout',
    'discardChanges',
    'stage',
    'validate',
    'ship',
    'prBody',
    'changeBody',
    'prState',
    'awaitLive',
    'settle',
    'checkOpenRuns',
  ]) {
    assert.equal(typeof proto[name], 'function', name);
    assert.equal(Object.getOwnPropertyDescriptor(proto, name).enumerable, false, name);
  }
  assert.deepEqual(Object.keys(proto), []);
});

test('store migrations add every later column once and are idempotent', () => {
  const store = new localStore.EditorialStore();
  const columns = (table) =>
    store.db
      .prepare(`pragma table_info(${table})`)
      .all()
      .map(({ name }) => name);
  for (const column of Object.keys(RUN_COLUMNS)) assert.ok(columns('runs').includes(column), column);
  for (const [table, added] of Object.entries(EXTRA_COLUMNS)) {
    for (const column of Object.keys(added)) assert.ok(columns(table).includes(column), `${table}.${column}`);
  }
  const before = store.db.prepare('select name, sql from sqlite_master order by name').all();
  migrateSchema(store.db);
  store.migrate();
  assert.deepEqual(store.db.prepare('select name, sql from sqlite_master order by name').all(), before);
  store.close();
});
