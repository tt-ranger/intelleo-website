import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRegistry } from '../lib/articles.mjs';
import { planCandidates } from '../publishing/article.mjs';
import { EditorialStore } from '../publishing/local-store.mjs';
import { checkSelection, sourceGroups } from '../desk.mjs';

const now = Date.parse('2026-11-24T09:00:00Z');
const row = (n, { type = 'independent', publisher = `Publisher ${n}`, qualifies = false, event = 'event-a' } = {}) => ({
  url: `https://example${n}.org/article`,
  title: `Article ${n}`,
  publisher,
  source_type: type,
  event_id: event,
  published_at: '2026-11-23T10:00:00.000Z',
  content_hash: `hash-${n}`,
  fetched_at: '2026-11-24T00:00:00.000Z',
  excerpts: [`Excerpt from article ${n} with enough words to quote.`],
  verdict: { qualifies, scores: { relevance: 3, evidence: 3 }, evergreen: true, syndicated: false, rationale: 'ok' },
});
// The lead deliberately does not "qualify" by the scorer: the editor's choice overrides that.
const pool = [row(1, { type: 'primary' }), row(2), row(3), row(4, { event: 'event-b', qualifies: true })];
const curated = {
  leadUrl: pool[0].url,
  sourceUrls: [pool[1].url, pool[2].url],
  notes: 'Stress the cost angle for CTOs.',
  format: 'analysis',
};
const candidate = (overrides = {}) => ({
  candidates: [
    {
      title: 'Where the cost really goes',
      angle: 'Cost',
      reader: 'CTOs',
      subject: 'ai-roi-measurement',
      format: 'analysis',
      template: 'playbook',
      leadId: 0,
      sourceIds: [0, 1, 2],
      eventAt: '',
      dateEvidence: '',
      dossier: [],
      centralQuestion: 'Where does the cost of running these models really go?',
      relevance: [0, 1, 2].map((id) => ({ sourceId: id, quote: `Excerpt from article ${id + 1} with enough words` })),
      ...overrides,
    },
  ],
});

test('a curated plan sees only the chosen sources, lead first, with the editor notes, and keeps the lead', async () => {
  let seen;
  const briefs = await planCandidates(
    async ({ data, instructions }) => {
      seen = { data, instructions };
      return candidate();
    },
    { sources: pool, corpus: [], registry: loadRegistry(), formats: ['news', 'analysis', 'explainer'], now, curated },
  );
  assert.deepEqual(
    seen.data.sources.map(({ url }) => url),
    [pool[0].url, pool[1].url, pool[2].url],
  );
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
  // Every new brief is a story with a narrative outline; the planner no longer picks a template or headline style.
  assert.equal(briefs[0].template, 'story');
  assert.equal(briefs[0].titleStyle, undefined);
  assert.equal(seen.data.templates, undefined);
  assert.match(seen.instructions, /outline/);
  assert.deepEqual(
    briefs[0].outline.map(({ beat }) => beat),
    ['example', 'question', 'concept', 'method', 'finding', 'limits'],
    'a missing outline falls back to the default progression',
  );
  const outline = [
    { beat: 'example', heading: '', purpose: 'Open on the bill a CTO actually receives.' },
    { beat: 'concept', heading: 'Where does it go?', purpose: 'What drives the cost, in plain words.' },
    { beat: 'finding', heading: '', purpose: 'Where the money really goes.' },
  ];
  const [planned] = await planCandidates(async () => candidate({ outline }), {
    sources: pool,
    corpus: [],
    registry: loadRegistry(),
    formats: ['analysis'],
    now,
    curated,
  });
  assert.deepEqual(
    planned.outline,
    [outline[0], { ...outline[1] }, outline[2]].map(({ heading, ...beat }) => ({
      ...beat,
      ...(heading && { heading }),
    })),
  );
});

test('a full paper reaches the planner as its passages on the central question, about 12k characters, cited with its version', async () => {
  const filler = (n) =>
    `Section ${n} discusses unrelated architecture details at length without touching the topic of interest here.`;
  const passages = [
    ...Array.from({ length: 1500 }, (_, n) => filler(n)),
    'Serving cost per token falls by 40% when requests are batched, the paper reports.',
  ];
  const paper = {
    ...pool[0],
    url: 'https://arxiv.org/abs/2612.00001',
    publisher: 'arXiv',
    passages,
    paper: { id: '2612.00001', version: 2, license: 'arxiv' },
  };
  let seen;
  const [brief] = await planCandidates(
    async ({ data }) => {
      seen = data;
      return candidate();
    },
    {
      sources: [paper, pool[1], pool[2]],
      corpus: [],
      registry: loadRegistry(),
      formats: ['analysis'],
      now,
      curated: { ...curated, leadUrl: paper.url, question: 'What drives the serving cost per token?' },
    },
  );
  const sent = seen.sources[0];
  assert.ok(sent.passages.join('').length <= 12000, "capped near today's size");
  assert.ok(
    sent.passages.some((line) => /Serving cost per token/.test(line)),
    'the passage on the question is kept, though it is last',
  );
  assert.deepEqual([sent.paper.id, sent.paper.version], ['2612.00001', 2]);
  assert.match(sent.paper.license, /authors keep all rights/);
  assert.equal(
    brief.lead.passages.length,
    passages.length,
    'the brief keeps the whole paper for the writer and the fact-check',
  );
});

test('a curated plan explains why it cannot be used', async () => {
  const plan = (overrides, extra = {}) =>
    planCandidates(async () => candidate(overrides), {
      sources: pool,
      corpus: [],
      registry: loadRegistry(),
      formats: ['analysis'],
      now,
      curated,
      ...extra,
    });
  await assert.rejects(plan({ leadId: 1 }), /changed the chosen lead/);
  await assert.rejects(plan({ sourceIds: [0, 1] }), /three to six/);
  await assert.rejects(
    plan({}, { curated: { ...curated, sourceUrls: ['https://missing.example/x', pool[1].url] } }),
    /not in the scored pool/,
  );
  await assert.rejects(plan({}, { excludedEvents: ['event-a'] }), /already been drafted or published/);
  await assert.rejects(plan({}, { curated: { ...curated, sourceUrls: [pool[1].url] } }), /at least three sources/);
  await assert.rejects(
    plan({ relevance: [{ sourceId: 0, quote: 'Excerpt from article 1 with enough words' }] }),
    /no exact passage showing it addresses the central question/,
  );
  await assert.rejects(
    plan({ relevance: [0, 1, 2].map((id) => ({ sourceId: id, quote: 'A passage the source never contained' })) }),
    /no exact passage/,
  );
  await assert.rejects(plan({ centralQuestion: '' }), /states no central question/);
});

test('the desk accepts a hero alone, or with up to five required sources from the pool', () => {
  assert.deepEqual(checkSelection(pool, { leadUrl: pool[1].url }).problems, [], 'support is gathered automatically');
  assert.deepEqual(checkSelection(pool, curated).problems, []);
  assert.deepEqual(checkSelection(pool, curated).sourceUrls, [pool[1].url, pool[2].url]);
  assert.match(checkSelection(pool, { ...curated, leadUrl: '' }).problems.join(' '), /Choose a hero/);
  assert.match(
    checkSelection(pool, { ...curated, sourceUrls: ['https://gone.example/x'] }).problems.join(' '),
    /no longer in the scored pool/,
  );
  const many = Array.from({ length: 6 }, (_, n) => row(20 + n));
  assert.match(
    checkSelection([...pool, ...many], { leadUrl: pool[0].url, sourceUrls: many.map(({ url }) => url) }).problems.join(
      ' ',
    ),
    /at most five/,
  );
  assert.match(checkSelection(pool, { ...curated, format: 'opinion' }).problems.join(' '), /Unknown format/);
});

test('the pool is grouped by story, newest first, with lead-quality flagged', () => {
  const groups = sourceGroups([{ ...pool[3], published_at: '2026-11-24T08:00:00.000Z' }, ...pool.slice(0, 3)]);
  assert.deepEqual(
    groups.map(({ event, qualifies, sources }) => [event, qualifies, sources.length]),
    [
      ['event-b', true, 1],
      ['event-a', false, 3],
    ],
  );
  assert.deepEqual(Object.keys(groups[1].sources[0]).sort(), [
    'date',
    'evergreen',
    'excerpts',
    'hero',
    'origin',
    'publisher',
    'qualifies',
    'rationale',
    'scores',
    'syndicated',
    'title',
    'type',
    'url',
  ]);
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
