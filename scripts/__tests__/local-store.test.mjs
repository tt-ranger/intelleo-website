import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorialStore } from '../publishing/local-store.mjs';
import { reserveModel, settleModel } from '../publishing/store.mjs';

const day = '2099-01-01';
const now = Date.parse('2026-11-24T09:00:00Z');
const event = { id: 'test-event', title: 'Test event', keywords: ['test', 'event'] };
const source = {
  url: 'https://example.com/test',
  title: 'Test source',
  publisher: 'Test',
  date: '2026-11-23T12:00:00Z',
  type: 'primary',
  hash: 'prior',
  excerpts: ['One supported fact.'],
};

test('model spend is reserved under the daily cap and settled to the reported cost', () => {
  const store = new EditorialStore(':memory:', { dailyBudgetMicros: 2_000_000 });
  const reservations = Array.from({ length: 30 }, () => store.reserveModel('gpt-6-luna', 100_000, day));
  assert.equal(reservations.filter(Boolean).length, 20);
  store.settleModel(reservations[0], 10_000, 'usage-1');
  assert.equal(store.spentMicros(day), 1_910_000);
  // Settling twice must not refund twice.
  store.settleModel(reservations[0], 0, 'usage-1');
  assert.equal(store.spentMicros(day), 1_910_000);
  assert.equal(store.spentMicros('2099-01-02'), 0);
  // The call's name and tokens are kept, so reservations can later be sized from real usage.
  store.settleModel(reservations[1], 20_000, 'usage-2', { name: 'fact_check', inputTokens: 9000, outputTokens: 1200 });
  assert.deepEqual(
    {
      ...store.db
        .prepare('select name, input_tokens, output_tokens from model_calls where id = ?')
        .get(reservations[1]),
    },
    { name: 'fact_check', input_tokens: 9000, output_tokens: 1200 },
  );
  assert.throws(() => store.reserveModel('gpt-6-luna', 0, day), /Invalid/);
  assert.throws(() => new EditorialStore(':memory:', { dailyBudgetMicros: Number.NaN }), /Invalid daily budget/);
});

test('the function wrappers used by the model clients reach the store', async () => {
  const store = new EditorialStore(':memory:', { dailyBudgetMicros: 500 });
  const id = await reserveModel(store, 'gpt-6-luna', 400, day);
  assert.ok(id);
  assert.equal(await reserveModel(store, 'gpt-6-luna', 400, day), null);
  await settleModel(store, id, 100, null);
  assert.ok(await reserveModel(store, 'gpt-6-luna', 400, day));
});

test('search calls are capped per provider and day', () => {
  const store = new EditorialStore();
  assert.equal(Array.from({ length: 16 }, () => store.reserveSearch('you', day)).filter(Boolean).length, 12);
  assert.equal(store.reserveSearch('bing', day), true);
  assert.throws(() => store.reserveSearch('duckduckgo', day), /Unsupported discovery provider/);
  assert.throws(() => store.reserveSearch('brave', day), /Unsupported discovery provider/);
});

test('sources upsert, are assessed once per content hash, and expire', () => {
  const store = new EditorialStore();
  store.saveSource(source, event, now);
  store.saveSource({ ...source, hash: 'newer' }, event, now);
  assert.equal(store.sourceEventId(source.url), 'test-event');
  assert.equal(store.sourceEventId('https://example.com/missing'), null);
  assert.deepEqual(store.recentEvents(now), [
    { id: 'test-event', title: 'Test event', keywords: ['test', 'event'], summary: null },
  ]);
  assert.deepEqual([...store.recentlyFetched([source.url, 'https://example.com/other'], now)], [source.url]);
  assert.equal(store.recentlyFetched([source.url], now + 13 * 3_600_000).size, 0);

  const [pending] = store.unassessedSources('v1', 10);
  assert.equal(pending.content_hash, 'newer');
  assert.deepEqual(pending.excerpts, ['One supported fact.']);
  store.saveAssessment(source.url, 'newer', 'v1', { qualifies: true }, now);
  store.saveAssessment(source.url, 'newer', 'v1', { qualifies: false }, now);
  assert.equal(store.unassessedSources('v1', 10).length, 0);
  const [scored] = store.scoredSources('v1', now);
  assert.deepEqual(scored.verdict, { qualifies: true });

  store.expire(now + 31 * 86_400_000);
  assert.equal(store.scoredSources('v1', now + 31 * 86_400_000).length, 0);
  store.expire(now + 91 * 86_400_000);
  assert.equal(store.sourceEventId(source.url), null);
  assert.equal(store.recentEvents(now).length, 0);
});

test('a source with an unparseable date is stored without one', () => {
  const store = new EditorialStore();
  store.saveSource({ ...source, date: 'not a date' }, event, now);
  store.saveAssessment(source.url, 'prior', 'v1', { qualifies: true }, now);
  // Undated sources cannot lead an article, so they are not offered to the planner.
  assert.equal(store.scoredSources('v1', now).length, 0);
});

test('runs record the day, and only an open or live article counts as done', () => {
  const store = new EditorialStore();
  const failed = store.startRun(day, 'article', now);
  store.updateRun(failed, { status: 'failed', reason: 'gate' });
  assert.equal(store.succeededToday(day, 'article'), false);
  const opened = store.startRun(day, 'article', now);
  store.updateRun(opened, { status: 'opened', pr: 7, slug: 'a-slug', draft: { eventId: 'e1', slug: 'a-slug' } });
  assert.equal(store.succeededToday(day, 'article'), true);
  assert.equal(store.succeededToday(day, 'correction'), false);
  assert.deepEqual(
    store.openRuns().map(({ pr, draft }) => [pr, draft.slug]),
    [[7, 'a-slug']],
  );
  assert.deepEqual(store.usedEvents(), ['e1']);
  store.updateRun(opened, { status: 'published' });
  assert.equal(store.openRuns().length, 0);
  assert.equal(store.publishedDrafts(30, now).length, 1);
  assert.throws(() => store.updateRun(opened, { state: 'x' }), /Unknown run field/);
});
