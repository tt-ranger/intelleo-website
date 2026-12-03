import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCoherence, ensureCoherent, focusSources, quotedIn, relevantPassages, sourceProblems } from '../publishing/coherence.mjs';
import { bodyParagraphs, groundingBlockers, verifyFactually } from '../publishing/article.mjs';
import { checkSectionCitations } from '../lib/checks.mjs';
import { toDoc } from '../publishing/edit-doc.mjs';
import { cappedPassages } from '../publishing/sources.mjs';

const QUESTION = 'Should teams use managed ingestion for agent retrieval over PDFs and videos?';
const source = (id, publisher, kind, passages, extra = {}) => ({
  id, url: `https://${publisher.toLowerCase().replace(/\s+/g, '')}.example/${id}`, title: `${publisher} article`, publisher, kind,
  date: '2026-12-01T00:00:00.000Z', lead: false, event: 'ev', excerpts: passages.slice(0, 2), passages, ...extra,
});
const google = source(12, 'Google', 'primary', [
  'A guide to the new managed ingestion features in Agent Retrieval.',
  'Before an agent can answer a question about your PDFs, someone has to build the pipeline.',
  'Managed ingestion takes supported files from Cloud Storage and handles parsing, segmentation and embedding.',
  'SearchDocuments returns page ranges or video timestamps for agent retrieval over PDFs and videos.',
], { lead: true });
const elastic = source(2, 'SiliconANGLE', 'independent', ['Elasticsearch moves to the center of the AI agent stack.', 'Enterprise data sits scattered across databases.']);
const tracker = source(36, 'No Code MBA', 'independent', ['Mistral released Multimodal Embed, an open-weight model.', 'For builders, try text-to-image retrieval.']);
const brief = { title: 'Managed ingestion for agents', centralQuestion: QUESTION, eventId: 'ev', lead: google, sources: [google, elastic, tracker],
  sourceIds: [12, 2, 36], relevance: [{ sourceId: 12, quote: 'SearchDocuments returns page ranges or video timestamps' }] };

test('relevant passages bear on the central question and always keep the relevance quote', () => {
  const picked = relevantPassages(google, QUESTION, { keep: ['Before an agent can answer a question'], k: 3 });
  assert.ok(picked.includes(google.passages[1]), 'the quote is kept');
  assert.ok(picked.includes(google.passages[3]), 'the passage most about the question is chosen');
  assert.deepEqual(picked, google.passages.filter((line) => picked.includes(line)), 'document order');
  assert.ok(quotedIn(google, 'handles parsing, segmentation and embedding'), 'quotes are found in the fuller text too');
  assert.equal(quotedIn(google, 'not in the source at all here'), false);
  assert.deepEqual(cappedPassages(['a'.repeat(700), 'b'.repeat(10)], { total: 605 }), ['a'.repeat(600)]);
});

const scoring = (scores) => async ({ name, data }) => {
  assert.equal(name, 'source_coherence');
  return { results: data.sources.map(({ id }) => ({ sourceId: id, score: scores[id] ?? 0, reason: `about ${id}` })) };
};

test('off-topic sources are dropped; a brief left short is filled from the same story, or rejected', async () => {
  const run = scoring({ 12: 3, 2: 1, 36: 1, 90: 3, 91: 2, 92: 0 });
  const added = [source(90, 'The Register', 'independent', ['Google adds managed ingestion to Agent Retrieval.']), source(91, 'InfoQ', 'independent', ['Agent retrieval over PDFs with managed ingestion.']), source(92, 'Other', 'independent', ['Unrelated news.'])];
  let asked;
  const fill = async (_db, _run, shortBrief) => { asked = shortBrief.sources.map(({ id }) => id); return added; };
  const result = await ensureCoherent(null, run, brief, { fill });
  assert.deepEqual(asked, [12], 'only the coherent source goes on to the search');
  assert.deepEqual(result.brief.sourceIds, [12, 90, 91]);
  assert.deepEqual(result.dropped.map(({ publisher }) => publisher), ['SiliconANGLE', 'No Code MBA']);
  assert.deepEqual(result.brief.coherence.map(({ publisher, score, added: extra }) => [publisher, score, Boolean(extra)]),
    [['Google', 3, false], ['The Register', 3, true], ['InfoQ', 2, true]]);

  const rejected = await ensureCoherent(null, run, brief, { fill: async () => [] });
  assert.equal(rejected.brief, null);
  assert.match(rejected.reason, /only 1 sources address the central question.*Dropped: SiliconANGLE \(about 2\)/);
  assert.match((await ensureCoherent(null, scoring({ 12: 2 }), brief, { fill: async () => [] })).reason, /lead does not report/);
  assert.match((await ensureCoherent(null, run, { ...brief, centralQuestion: '' })).reason, /no central question/);
});

test('fill looks first in the pool for same-story sources filed elsewhere', async () => {
  const { poolCandidates } = await import('../publishing/coherence.mjs');
  const row = (url, title, extra = {}) => ({ url, title, publisher: 'P', source_type: 'independent', published_at: '2026-12-01T00:00:00Z', event_id: 'other', excerpts: ['x'], ...extra });
  const rows = [row('https://a/1', 'Google managed ingestion Agent Retrieval guide'), row('https://b/1', 'Unrelated database news'),
    row('https://c/1', 'Same event, other title', { event_id: 'ev' }), row('https://d/1', 'Managed ingestion Agent Retrieval round-up', { role: 'mention' })];
  assert.deepEqual(poolCandidates(rows, { ...brief, lead: { ...google, title: 'Managed ingestion in Agent Retrieval' } }).map(({ url }) => url), ['https://c/1', 'https://a/1']);
});

test('fill searches a short subject query, falls back to the headline, and keeps English pages only', async () => {
  const { fillFromStory } = await import('../publishing/coherence.mjs');
  const queries = [];
  const search = async (query) => { queries.push(query); return query === 'Managed ingestion' ? [] : [
    { url: 'https://en.example/a', date: '2026-12-01T00:00:00Z' }, { url: 'https://site.example/it/a', date: '2026-12-01T00:00:00Z' },
    { url: 'https://fr.example/b', date: '2026-12-01T00:00:00Z' }]; };
  const fetchPage = async ({ url }) => ({ url, title: 'T', publisher: url, date: '2026-12-01T00:00:00Z', type: 'independent', excerpts: ['e'], passages: ['e'], hash: url, lang: url.includes('fr.') ? 'fr-FR' : 'en-US' });
  const db = { saveSource: () => {}, sourcesByUrl: () => [], isAssessed: () => true };
  const found = await fillFromStory(db, null, { ...brief, searchQuery: 'Managed ingestion' }, { search, fetchPage });
  assert.deepEqual(queries, ['Managed ingestion', 'Google article']);
  assert.deepEqual(found.map(({ url }) => url), ['https://en.example/a']);
});

test('a curated brief is never changed: off-topic picks are reported to the editor', async () => {
  await assert.rejects(ensureCoherent(null, scoring({ 12: 3, 2: 1, 36: 2 }), brief, { curated: true }),
    /do not address the central question "Should teams use managed ingestion.*SiliconANGLE \(about 2\)/);
});

test('coherence scores outside the scale are ignored, and source rules match the planner', async () => {
  const scores = await checkCoherence(async () => ({ results: [{ sourceId: 12, score: 7, reason: 'x' }, { sourceId: 2, score: 2, reason: 'ok' }] }), brief);
  assert.equal(scores.has(12), false);
  assert.deepEqual(scores.get(2), { score: 2, reason: 'ok' });
  assert.deepEqual(sourceProblems([google, elastic]), ['only 2 sources address the central question (three are needed)']);
  assert.match(sourceProblems([elastic, tracker, { ...elastic, publisher: 'X' }]).join(), /no primary source/);
});

test('the writer gets the passages that answer the question, not just the opening ones, and no full text', () => {
  const focused = focusSources(brief);
  const g = focused.sources.find(({ id }) => id === 12);
  assert.ok(g.excerpts.includes('SearchDocuments returns page ranges or video timestamps for agent retrieval over PDFs and videos.'));
  assert.equal(g.passages, undefined);
  assert.equal(focused.lead, g);
});

test('grounding: unsupported paragraphs, too little sourced text, or an unsupported answer block the draft', () => {
  const body = 'Opening.\n\n## A section\n\n{{box-1}}\n\nSecond paragraph.\n\n![a](/images/editorial/x-figure-1.webp)\n\n*Figure 1: caption*\n\n- a list\n- item';
  assert.deepEqual(bodyParagraphs(body), ['Opening.', 'Second paragraph.', '- a list\n- item']);
  const paragraphs = ['One sourced.', 'Two invented.', 'Three analysis.'];
  const blockers = groundingBlockers([{ paragraph: 1, kind: 'sourced' }, { paragraph: 2, kind: 'unsupported' }, { paragraph: 3, kind: 'analysis' }], paragraphs, false);
  assert.match(blockers[0], /Paragraph 2 \("Two invented\.…"\) is not supported/);
  assert.match(blockers[1], /Only 1 of 3 paragraphs are built on the sources/);
  assert.match(blockers[2], /opening answer is not supported/);
  assert.deepEqual(groundingBlockers([1, 2].map((paragraph) => ({ paragraph, kind: 'sourced' })), ['a', 'b'], true), []);
});

test('the fact-check reports grounding, and enforces it only for briefs with a central question', async () => {
  const run = async ({ data }) => {
    assert.deepEqual(data.paragraphs, [{ n: 1, text: 'Sourced paragraph.' }, { n: 2, text: 'Invented paragraph.' }]);
    return { pass: true, blockers: [], grounding: [{ paragraph: 1, kind: 'sourced', sourceIds: [12] }, { paragraph: 2, kind: 'unsupported', sourceIds: [] }], answerSupported: true };
  };
  const draft = { body: 'Sourced paragraph.\n\nInvented paragraph.' };
  const strict = await verifyFactually(run, draft, brief);
  assert.equal(strict.pass, false);
  assert.match(strict.proseBlockers.join(), /Paragraph 2/);
  assert.deepEqual(strict.grounding[0], { paragraph: 1, kind: 'sourced', sourceIds: [12], text: 'Sourced paragraph.' });
  const legacy = await verifyFactually(run, draft, { ...brief, centralQuestion: undefined });
  assert.equal(legacy.pass, true, 'older drafts only report grounding');
});

test('grounded automated articles must cite a source in every section', () => {
  const article = (body, publishDate = '2026-12-05T09:00:00Z', automated = true) => ({ data: { automated, publishDate }, body });
  assert.match(checkSectionCitations(article('## Cited\n\nSee [x](https://a.example).\n\n## Bare\n\nNo link.'))[0].message, /"Bare"/);
  assert.deepEqual(checkSectionCitations(article('## Cited\n\nSee [x](https://a.example).')), []);
  assert.deepEqual(checkSectionCitations(article('## Bare\n\nNo link.', '2026-11-24T09:00:00Z')), [], 'earlier articles are exempt');
  assert.deepEqual(checkSectionCitations(article('## Bare\n\nNo link.', '2026-12-05T09:00:00Z', false)), [], 'hand-written articles are exempt');
});

test('the editor document carries the central question, coherence with quotes, and paragraph grounding', () => {
  const markdown = `---\ntitle: Managed ingestion for agents\nsources:\n  - url: ${google.url}\n    title: G\n    publisher: Google\n---\n\nSourced paragraph.\n`;
  const doc = toDoc({ slug: 'x', markdown, evidence: {
    brief: { ...brief, coherence: [{ id: 12, url: google.url, publisher: 'Google', score: 3, reason: 'the story itself' }] },
    grounding: [{ paragraph: 1, kind: 'sourced', sourceIds: [12], text: 'Sourced paragraph.' }],
  } });
  assert.equal(doc.check.centralQuestion, QUESTION);
  assert.deepEqual(doc.check.coherence[google.url], { score: 3, reason: 'the story itself', added: false, quote: 'SearchDocuments returns page ranges or video timestamps' });
  assert.deepEqual(doc.check.grounding, [{ paragraph: 1, kind: 'sourced', text: 'Sourced paragraph.', sources: ['Google'] }]);
  assert.equal(toDoc({ slug: 'x', markdown }).check, null);
});
