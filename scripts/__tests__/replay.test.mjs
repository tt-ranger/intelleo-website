import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listPublished, loadRegistry } from '../lib/articles.mjs';
import { draftContext, preflight } from '../publishing/article.mjs';
import { EditorialStore } from '../publishing/local-store.mjs';
import { replayRun } from '../publishing/replay.mjs';

const golden = JSON.parse(readFileSync(new URL('./fixtures/molmoweb-2-draft.json', import.meta.url), 'utf8'));
const SLUG = 'molmoweb-2-is-a-recipe-you-can-test-not-a-swap-2bd72e85';
const corpus = listPublished().filter(({ slug }) => slug !== SLUG);
const registry = loadRegistry();
const contextFor = ({ brief, context }) => draftContext(brief, { corpus, registry, now: context.now, publishAt: context.publishAt });

test('golden: the published MolmoWeb 2 draft passes every free check', () => {
  const found = preflight(structuredClone(golden.draft), golden.visuals, golden.brief, contextFor(golden));
  assert.deepEqual(found, { prose: [], visuals: [], article: [] });
});

test('preflight reports every prose problem at once, and checks visuals only on prose that passes', () => {
  const draft = { ...structuredClone(golden.draft), description: 'Too short.', body: golden.draft.body.replace(/\]\(https:\/\/[^)]+\)/g, ']()') };
  const found = preflight(draft, golden.visuals, golden.brief, contextFor(golden));
  assert.ok(found.prose.some((problem) => /description is 10 characters/.test(problem)), found.prose.join('\n'));
  assert.ok(found.prose.length >= 2, 'the length and the citation problems are both listed');
  assert.deepEqual([found.visuals, found.article], [[], []]);
  const boxes = structuredClone(golden.visuals);
  boxes.infoboxes[1].items[0].excerpt = 'A passage that appears in no source at all.';
  const visual = preflight(structuredClone(golden.draft), boxes, golden.brief, contextFor(golden));
  assert.deepEqual(visual.prose, []);
  assert.match(visual.visuals[0], /Info box 2/);
});

test('replay re-checks stored attempts and reports what changed since', async () => {
  const store = new EditorialStore();
  const runId = store.startRun('2026-12-03', 'article', golden.context.now);
  const base = { brief: golden.brief, context: golden.context, startedAt: golden.context.now, finishedAt: golden.context.now + 1000 };
  store.saveAttempt(runId, { ...base, attempt: 1, stage: 'fact-check', passed: false, feedback: ['Paragraph 3 overstates.'], draft: golden.draft, visuals: golden.visuals });
  store.saveAttempt(runId, { ...base, attempt: 2, stage: 'passed', passed: true, draft: golden.draft, visuals: golden.visuals });
  store.saveAttempt(runId, { ...base, attempt: 3, stage: 'draft checks', passed: false, feedback: ['x'], draft: { ...golden.draft, title: 'Short' } });
  const stored = store.attemptsFor(runId);
  assert.equal(stored.length, 3);
  assert.equal(new Set(stored.map(({ brief_hash: hash }) => hash)).size, 1, 'the brief is stored once');
  const results = await replayRun(store, runId, { corpus, registry });
  assert.deepEqual(results.map(({ attempt }) => attempt), [1, 2, 3]);
  assert.match(results[0].summary, /then failed at fact-check; now 0 prose, 0 visual and 0 article problem/);
  assert.ok(results[2].now.prose.some((problem) => /title/i.test(problem)));
  assert.deepEqual((await replayRun(store, runId, { attempt: 2, corpus, registry })).map(({ attempt }) => attempt), [2]);
  await assert.rejects(replayRun(store, runId + 1, { corpus, registry }), /no stored attempts/);
});
