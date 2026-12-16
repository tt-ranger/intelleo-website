import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCoherence, focusSources, quotedIn, relevantPassages, sourceProblems } from '../publishing/coherence.mjs';
import { bodyParagraphs, groundingBlockers, verifyEvidence, verifyFactually } from '../publishing/article.mjs';
import { checkSectionCitations } from '../lib/checks.mjs';
import { toDoc } from '../publishing/edit-doc.mjs';
import { cappedPassages } from '../publishing/sources.mjs';

const QUESTION = 'Should teams use managed ingestion for agent retrieval over PDFs and videos?';
const source = (id, publisher, kind, passages, extra = {}) => ({
  id,
  url: `https://${publisher.toLowerCase().replace(/\s+/g, '')}.example/${id}`,
  title: `${publisher} article`,
  publisher,
  kind,
  date: '2026-12-01T00:00:00.000Z',
  lead: false,
  event: 'ev',
  excerpts: passages.slice(0, 2),
  passages,
  ...extra,
});
const google = source(
  12,
  'Google',
  'primary',
  [
    'A guide to the new managed ingestion features in Agent Retrieval.',
    'Before an agent can answer a question about your PDFs, someone has to build the pipeline.',
    'Managed ingestion takes supported files from Cloud Storage and handles parsing, segmentation and embedding.',
    'SearchDocuments returns page ranges or video timestamps for agent retrieval over PDFs and videos.',
  ],
  { lead: true },
);
const elastic = source(2, 'SiliconANGLE', 'independent', [
  'Elasticsearch moves to the center of the AI agent stack.',
  'Enterprise data sits scattered across databases.',
]);
const tracker = source(36, 'No Code MBA', 'independent', [
  'Mistral released Multimodal Embed, an open-weight model.',
  'For builders, try text-to-image retrieval.',
]);
const brief = {
  title: 'Managed ingestion for agents',
  centralQuestion: QUESTION,
  eventId: 'ev',
  lead: google,
  sources: [google, elastic, tracker],
  sourceIds: [12, 2, 36],
  relevance: [{ sourceId: 12, quote: 'SearchDocuments returns page ranges or video timestamps' }],
};

test('relevant passages bear on the central question and always keep the relevance quote', () => {
  const picked = relevantPassages(google, QUESTION, { keep: ['Before an agent can answer a question'], k: 3 });
  assert.ok(picked.includes(google.passages[1]), 'the quote is kept');
  assert.ok(picked.includes(google.passages[3]), 'the passage most about the question is chosen');
  assert.deepEqual(
    picked,
    google.passages.filter((line) => picked.includes(line)),
    'document order',
  );
  assert.ok(quotedIn(google, 'handles parsing, segmentation and embedding'), 'quotes are found in the fuller text too');
  assert.equal(quotedIn(google, 'not in the source at all here'), false);
  const curly = { excerpts: ['Ai2\u2019s agent \u2014 the \u201Copen\u201D one \u2026 works.'], passages: [] };
  assert.ok(quotedIn(curly, 'Ai2\'s agent - the "open" one ... works'), 'typography differences still match');
  assert.equal(quotedIn(curly, 'Ai2\'s agent - the "closed" one'), false, 'words must still match');
  assert.deepEqual(cappedPassages(['a'.repeat(700), 'b'.repeat(10)], { total: 605 }), ['a'.repeat(600)]);
});

test('coherence scores outside the scale are ignored, and source rules match the planner', async () => {
  const scores = await checkCoherence(
    async () => ({
      results: [
        { sourceId: 12, score: 7, reason: 'x' },
        { sourceId: 2, score: 2, reason: 'ok' },
      ],
    }),
    brief,
  );
  assert.equal(scores.has(12), false);
  assert.deepEqual(scores.get(2), { score: 2, reason: 'ok' });
  assert.deepEqual(sourceProblems([google, elastic]), [
    'only 2 sources address the central question (three are needed)',
  ]);
  assert.match(sourceProblems([elastic, tracker, { ...elastic, publisher: 'X' }]).join(), /no primary source/);
});

test('the writer gets the passages that answer the question, not just the opening ones, and no full text', () => {
  const focused = focusSources(brief);
  const g = focused.sources.find(({ id }) => id === 12);
  assert.ok(
    g.excerpts.includes(
      'SearchDocuments returns page ranges or video timestamps for agent retrieval over PDFs and videos.',
    ),
  );
  assert.equal(g.passages, undefined);
  assert.equal(focused.lead, g);
});

test('grounding: unsupported paragraphs, too little sourced text, or an unsupported answer block the draft', () => {
  const body =
    'Opening.\n\n## A section\n\n{{box-1}}\n\nSecond paragraph.\n\n![a](/images/editorial/x-figure-1.webp)\n\n*Figure 1: caption*\n\n- a list\n- item';
  assert.deepEqual(bodyParagraphs(body), ['Opening.', 'Second paragraph.', '- a list\n- item']);
  const paragraphs = ['One sourced.', 'Two invented.', 'Three analysis.'];
  const blockers = groundingBlockers(
    [
      { paragraph: 1, kind: 'sourced' },
      { paragraph: 2, kind: 'unsupported' },
      { paragraph: 3, kind: 'analysis' },
    ],
    paragraphs,
    false,
  );
  assert.match(blockers[0], /Paragraph 2 \("Two invented\.…"\) is not supported/);
  assert.match(blockers[1], /Only 1 of 3 paragraphs are built on the sources/);
  assert.match(blockers[2], /opening answer is not supported/);
  assert.deepEqual(
    groundingBlockers(
      [1, 2].map((paragraph) => ({ paragraph, kind: 'sourced' })),
      ['a', 'b'],
      true,
    ),
    [],
  );
  // Two of five paragraphs sourced (40%), the rest analysis: enough, since none is unsupported.
  const mixed = [1, 2, 3, 4, 5].map((paragraph) => ({ paragraph, kind: paragraph <= 2 ? 'sourced' : 'analysis' }));
  assert.deepEqual(groundingBlockers(mixed, ['a', 'b', 'c', 'd', 'e'], true), []);
});

test('the fact-check reports grounding, and enforces it only for briefs with a central question', async () => {
  const run = async ({ data }) => {
    assert.deepEqual(data.paragraphs, [
      { n: 1, text: 'Sourced paragraph.' },
      { n: 2, text: 'Invented paragraph.' },
    ]);
    return {
      pass: true,
      blockers: [],
      grounding: [
        { paragraph: 1, kind: 'sourced', sourceIds: [12] },
        { paragraph: 2, kind: 'unsupported', sourceIds: [] },
      ],
      answerSupported: true,
    };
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
  const article = (body, publishDate = '2026-12-05T09:00:00Z', automated = true) => ({
    data: { automated, publishDate },
    body,
  });
  assert.match(
    checkSectionCitations(article('## Cited\n\nSee [x](https://a.example).\n\n## Bare\n\nNo link.'))[0].message,
    /"Bare"/,
  );
  assert.deepEqual(checkSectionCitations(article('## Cited\n\nSee [x](https://a.example).')), []);
  assert.deepEqual(
    checkSectionCitations(article('## Bare\n\nNo link.', '2026-11-24T09:00:00Z')),
    [],
    'earlier articles are exempt',
  );
  assert.deepEqual(
    checkSectionCitations(article('## Bare\n\nNo link.', '2026-12-05T09:00:00Z', false)),
    [],
    'hand-written articles are exempt',
  );
});

test('the editor document carries the central question, coherence with quotes, and paragraph grounding', () => {
  const markdown = `---\ntitle: Managed ingestion for agents\nsources:\n  - url: ${google.url}\n    title: G\n    publisher: Google\n---\n\nSourced paragraph.\n`;
  const doc = toDoc({
    slug: 'x',
    markdown,
    evidence: {
      brief: {
        ...brief,
        coherence: [{ id: 12, url: google.url, publisher: 'Google', score: 3, reason: 'the story itself' }],
      },
      grounding: [{ paragraph: 1, kind: 'sourced', sourceIds: [12], text: 'Sourced paragraph.' }],
    },
  });
  assert.equal(doc.check.centralQuestion, QUESTION);
  assert.deepEqual(doc.check.coherence[google.url], {
    score: 3,
    reason: 'the story itself',
    added: false,
    quote: 'SearchDocuments returns page ranges or video timestamps',
  });
  assert.deepEqual(doc.check.grounding, [
    { paragraph: 1, kind: 'sourced', text: 'Sourced paragraph.', sources: ['Google'] },
  ]);
  assert.equal(toDoc({ slug: 'x', markdown }).check, null);
});

test('the evidence check reports every quote problem at once, credits misattributed quotes, and lists single-source claims', () => {
  const sources = [google, elastic];
  const claim = (text, sourceId, excerpt, consequential = false) => ({
    claim: text,
    consequential,
    evidence: [{ sourceId, excerpt }],
  });
  const draft = {
    claims: [
      claim('Google wrote a guide to managed ingestion.', 12, 'A guide to the new managed ingestion features'),
      claim(
        'Agents need a pipeline before answering about PDFs.',
        12,
        'Before an agent can answer a question about your PDFs',
        true,
      ),
      claim('Elastic sits at the center of the agent stack.', 2, 'a sentence the source never said'),
      claim('Data is scattered.', 7, 'something else nobody said'),
    ],
  };
  assert.throws(
    () => verifyEvidence(draft, sources),
    (error) => {
      assert.match(
        error.message,
        /^Fix all of these: \(1\) The evidence quote "a sentence the source never said" for the claim "Elastic sits/,
      );
      assert.match(
        error.message,
        /\(2\) The evidence quote "something else nobody said" .* is not in source 7 \(no such source\)/,
      );
      return true;
    },
  );
  const misattributed = claim(
    'Elastic moves to the center of the stack.',
    12,
    'Elasticsearch moves to the center of the AI agent stack',
  );
  const singleSource = verifyEvidence({ claims: [...draft.claims.slice(0, 2), misattributed] }, sources);
  assert.equal(misattributed.evidence[0].sourceId, 2, 'the quote is credited to the source that contains it');
  assert.deepEqual(
    singleSource,
    ['Agents need a pipeline before answering about PDFs.'],
    'left to the fact-check, which reads the prose',
  );
});

test('the fact-check is told which consequential claims rest on one publisher', async () => {
  const run = async ({ data, instructions }) => {
    assert.deepEqual(data.singleSourceClaims, ['Agents need a pipeline.']);
    assert.deepEqual(data.allowedInternal, ['/topics/ml']);
    assert.match(instructions, /attributes it to its source/);
    assert.match(instructions, /navigation, not claims/);
    return {
      pass: true,
      blockers: [],
      grounding: [{ paragraph: 1, kind: 'sourced', sourceIds: [12] }],
      answerSupported: true,
    };
  };
  assert.equal(
    (
      await verifyFactually(run, { body: 'Sourced paragraph.', singleSource: ['Agents need a pipeline.'] }, brief, {
        allowedInternal: ['/topics/ml'],
      })
    ).pass,
    true,
  );
});
