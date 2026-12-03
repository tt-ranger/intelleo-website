import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRegistry } from '../lib/articles.mjs';
import { planCandidates } from '../publishing/article.mjs';
import { EditorialStore } from '../publishing/local-store.mjs';
import { checkSelection, sourceGroups } from '../desk.mjs';

const now = Date.parse('2026-11-24T09:00:00Z');
const row = (n, { type = 'independent', publisher = `Publisher ${n}`, qualifies = false, event = 'event-a' } = {}) => ({
  url: `https://example${n}.org/article`, title: `Article ${n}`, publisher, source_type: type, event_id: event,
  published_at: '2026-11-23T10:00:00.000Z', content_hash: `hash-${n}`, fetched_at: '2026-11-24T00:00:00.000Z',
  excerpts: [`Excerpt from article ${n} with enough words to quote.`],
  verdict: { qualifies, scores: { relevance: 3, evidence: 3 }, evergreen: true, syndicated: false, rationale: 'ok' },
});
// The lead deliberately does not "qualify" by the scorer: the editor's choice overrides that.
const pool = [row(1, { type: 'primary' }), row(2), row(3), row(4, { event: 'event-b', qualifies: true })];
const curated = { leadUrl: pool[0].url, sourceUrls: [pool[1].url, pool[2].url], notes: 'Stress the cost angle for CTOs.', format: 'analysis' };
const candidate = (overrides = {}) => ({ candidates: [{
  title: 'Where the cost really goes', angle: 'Cost', reader: 'CTOs', subject: 'ai-roi-measurement', format: 'analysis',
  template: 'playbook', leadId: 0, sourceIds: [0, 1, 2], eventAt: '', dateEvidence: '', dossier: [],
  centralQuestion: 'Where does the cost of running these models really go?',
  relevance: [0, 1, 2].map((id) => ({ sourceId: id, quote: `Excerpt from article ${id + 1} with enough words` })), ...overrides,
}] });

test('a curated plan sees only the chosen sources, lead first, with the editor notes, and keeps the lead', async () => {
  let seen;
  const briefs = await planCandidates(async ({ data, instructions }) => { seen = { data, instructions }; return candidate(); },
    { sources: pool, corpus: [], registry: loadRegistry(), formats: ['news', 'analysis', 'explainer'], now, curated });
  assert.deepEqual(seen.data.sources.map(({ url }) => url), [pool[0].url, pool[1].url, pool[2].url]);
  assert.deepEqual(seen.data.formats, ['analysis']);
  assert.equal(seen.data.editorNotes, 'Stress the cost angle for CTOs.');
  assert.match(seen.instructions, /source 0 as the lead/);
  assert.equal(briefs.length, 1);
  assert.equal(briefs[0].lead.url, pool[0].url);
  assert.equal(briefs[0].origin, 'curated');
  assert.equal(briefs[0].editorNotes, 'Stress the cost angle for CTOs.');
  assert.equal(briefs[0].centralQuestion, 'Where does the cost of running these models really go?');
  assert.match(seen.instructions, /centralQuestion/);
  assert.equal(seen.data.sources[0].excerpts.length, 1, 'the planner sees up to four passages per source');
});

test('a curated plan explains why it cannot be used', async () => {
  const plan = (overrides, extra = {}) => planCandidates(async () => candidate(overrides),
    { sources: pool, corpus: [], registry: loadRegistry(), formats: ['analysis'], now, curated, ...extra });
  await assert.rejects(plan({ leadId: 1 }), /changed the chosen lead/);
  await assert.rejects(plan({ sourceIds: [0, 1] }), /three to six/);
  await assert.rejects(plan({}, { curated: { ...curated, sourceUrls: ['https://missing.example/x', pool[1].url] } }), /not in the scored pool/);
  await assert.rejects(plan({}, { excludedEvents: ['event-a'] }), /already been drafted or published/);
  await assert.rejects(plan({}, { curated: { ...curated, sourceUrls: [pool[1].url] } }), /at least three sources/);
  await assert.rejects(plan({ relevance: [{ sourceId: 0, quote: 'Excerpt from article 1 with enough words' }] }), /no exact passage showing it addresses the central question/);
  await assert.rejects(plan({ relevance: [0, 1, 2].map((id) => ({ sourceId: id, quote: 'A passage the source never contained' })) }), /no exact passage/);
  await assert.rejects(plan({ centralQuestion: '' }), /states no central question/);
});

test('the desk checks a selection with the planner rules before saving it', () => {
  assert.deepEqual(checkSelection(pool, curated).problems, []);
  assert.deepEqual(checkSelection(pool, curated).sourceUrls, [pool[1].url, pool[2].url]);
  assert.match(checkSelection(pool, { ...curated, leadUrl: pool[1].url, sourceUrls: [pool[2].url, pool[3].url] }).problems.join(' '), /primary/);
  assert.match(checkSelection(pool, { ...curated, format: 'news', leadUrl: pool[1].url, sourceUrls: [pool[0].url, pool[2].url] }).problems.join(' '), /News needs a primary source as the lead/);
  assert.match(checkSelection(pool, { ...curated, sourceUrls: [] }).problems.join(' '), /three to six/);
  const samePublisher = [row(5, { type: 'primary', publisher: 'Same' }), row(6, { publisher: 'Same' }), row(7, { publisher: 'same' })];
  assert.match(checkSelection(samePublisher, { leadUrl: samePublisher[0].url, sourceUrls: [samePublisher[1].url, samePublisher[2].url] }).problems.join(' '), /two different publishers/);
  assert.match(checkSelection(pool, { ...curated, format: 'opinion' }).problems.join(' '), /Unknown format/);
});

test('the pool is grouped by story, newest first, with lead-quality flagged', () => {
  const groups = sourceGroups([{ ...pool[3], published_at: '2026-11-24T08:00:00.000Z' }, ...pool.slice(0, 3)]);
  assert.deepEqual(groups.map(({ event, qualifies, sources }) => [event, qualifies, sources.length]), [['event-b', true, 1], ['event-a', false, 3]]);
  assert.deepEqual(Object.keys(groups[1].sources[0]).sort(),
    ['date', 'evergreen', 'excerpts', 'publisher', 'qualifies', 'rationale', 'scores', 'syndicated', 'title', 'type', 'url']);
});

test('curated briefs are stored and taken oldest first', () => {
  const store = new EditorialStore();
  assert.equal(store.nextQueuedBrief(), null);
  const first = store.addBrief({ leadUrl: 'a', sourceUrls: ['b', 'c'], notes: 'n', format: 'news' });
  const second = store.addBrief({ leadUrl: 'd', sourceUrls: ['e', 'f'] });
  store.addBrief({ leadUrl: 'g', sourceUrls: ['h', 'i'], status: 'generating' });
  assert.deepEqual(store.nextQueuedBrief(), { ...store.getBrief(first), source_urls: ['b', 'c'] });
  store.updateBrief(first, { status: 'drafted', runId: 7 });
  assert.equal(store.nextQueuedBrief().id, second);
  assert.equal(store.getBrief(first).run_id, 7);
  assert.equal(store.recentBriefs().length, 3);
});
