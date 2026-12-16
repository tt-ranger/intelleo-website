import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorialStore } from '../publishing/local-store.mjs';
import {
  compose,
  gatherSupport,
  heroCandidates,
  HERO_WEIGHTS,
  historySearch,
  ownPage,
  pickHero,
  popularityOf,
} from '../publishing/research.mjs';
import { modelClient } from '../publishing/models.mjs';
import { loadRegistry } from '../lib/articles.mjs';

const now = Date.parse('2026-12-03T06:00:00Z');
const DAY = 86_400_000;
const row = (n, extra = {}) => ({
  url: `https://pub${n}.example/a`,
  title: `Item ${n} about retrieval for agents`,
  publisher: `Pub ${n}`,
  source_type: 'primary',
  published_at: new Date(now - DAY).toISOString(),
  fetched_at: new Date(now - DAY).toISOString(),
  event_id: `ev${n}`,
  content_hash: `h${n}`,
  role: 'coverage',
  origin: 'feed:Pub',
  signals: {},
  excerpts: [`Passage ${n} on agent retrieval and evaluation.`],
  passages: [],
  verdict: { qualifies: true, syndicated: false, scores: { evidence: 4, specificity: 4, authority: 4 } },
  ...extra,
});

test('only items from our own feeds and adapters can be heroes; recency, popularity and quality rank them', () => {
  const rows = [
    row(1),
    row(2, { origin: 'search:bing' }),
    row(3, { origin: 'research' }),
    row(4, { role: 'mention' }),
    row(5, { event_id: 'used' }),
    row(6, { fetched_at: new Date(now - 9 * DAY).toISOString() }),
    row(7, { origin: 'adapter:hacker-news', signals: { points: 900, comments: 300 } }),
    row(8, { published_at: new Date(now - 6 * DAY).toISOString() }),
  ];
  const candidates = heroCandidates(rows, { now, usedEvents: ['used'] });
  assert.deepEqual(
    candidates.map(({ row: r }) => r.url),
    ['https://pub7.example/a', 'https://pub1.example/a', 'https://pub8.example/a'],
  );
  assert.ok(Math.abs(candidates[1].criteria.recency - 0.5 ** 0.5) < 1e-9, 'half-life of two days');
  assert.ok(candidates[2].criteria.recency < 0.15);
  assert.equal(candidates[1].criteria.quality, 1);
  assert.ok(popularityOf({ signals: { points: 999 } }) > 0.99);
  assert.ok(popularityOf({ signals: { upvotes: 99 } }) > 0.99);
  assert.equal(popularityOf({ signals: {} }, 4), 1, 'four covering publishers');
  assert.equal(popularityOf({ signals: {} }), 0);
});

test('hero candidates that qualify as a lead rank above those that do not', () => {
  const weak = { qualifies: false, syndicated: false, scores: { evidence: 4, specificity: 4, authority: 4 } };
  const rows = [row(1, { signals: { points: 900 }, verdict: weak }), row(2)];
  assert.deepEqual(
    heroCandidates(rows, { now }).map(({ row: r }) => r.url),
    ['https://pub2.example/a', 'https://pub1.example/a'],
  );
});

const registry = loadRegistry();
const subject = registry.subjects[0];
const heroReply =
  (items) =>
  async ({ name, data }) => {
    assert.equal(name, 'pick_hero');
    assert.ok(Array.isArray(data.recentArticles));
    return { items };
  };

test('the hero pick combines novelty and interest with the code criteria, keeps three, and skips capped subjects', async () => {
  const candidates = heroCandidates(
    [row(1), row(2), row(3), row(4)].map((r) => ({ ...r, origin: 'feed:X' })),
    { now },
  );
  const item = (id, novelty, interest, subjectId = subject.id) => ({
    id,
    novelty,
    interest,
    reason: `why ${id}`,
    subject: subjectId,
    format: 'analysis',
    centralQuestion: `What does item ${id} change for teams building retrieval?`,
    searchQueries: [`item ${id}`, 'agent retrieval'],
    wanted: 'an independent benchmark',
  });
  const corpus = Array.from({ length: subject.cap }, (_, n) => ({
    data: { subject: 'other', cluster: 'x', title: `T${n}`, publishDate: new Date(now - DAY) },
  }));
  const options = await pickHero(
    heroReply([item(0, 1, 1), item(1, 4, 4), item(2, 2, 3), item(3, 4, 4, 'not-a-subject')]),
    candidates,
    { now, corpus, registry, formats: ['analysis'] },
  );
  assert.equal(options.length, 3);
  assert.equal(options[0].row.url, candidates[1].row.url);
  const expected = Object.entries(HERO_WEIGHTS).reduce(
    (sum, [key, weight]) => sum + weight * options[0].scores[key],
    0,
  );
  assert.ok(Math.abs(options[0].total - expected) < 0.002);
  assert.equal(options[0].scores.interest, 1);
  assert.deepEqual(options[0].searchQueries, ['item 1', 'agent retrieval']);
  const cappedCorpus = Array.from({ length: subject.cap }, (_, n) => ({
    data: { subject: subject.id, cluster: subject.cluster, title: `T${n}`, publishDate: new Date(now - 2 * DAY) },
  }));
  assert.deepEqual(
    await pickHero(heroReply([item(0, 4, 4)]), candidates.slice(0, 1), {
      now,
      corpus: cappedCorpus,
      registry,
      formats: ['analysis'],
    }),
    [],
    'a subject at its cap cannot lead',
  );
});

test('history search uses the full-text index over stored sources, without the hero', () => {
  const store = new EditorialStore();
  const save = (n, title, passage) =>
    store.saveSource(
      {
        url: `https://h${n}.example/a`,
        title,
        publisher: `H${n}`,
        date: '2026-11-20T00:00:00Z',
        type: 'independent',
        hash: `x${n}`,
        excerpts: [passage],
        passages: [passage],
        origin: 'feed:H',
      },
      { id: `e${n}`, title, keywords: [] },
      now,
    );
  save(1, 'MolmoWeb 2 released', 'Ai2 released MolmoWeb 2, an open visual web agent.');
  save(2, 'Database news', 'A new columnar storage engine.');
  save(3, 'Hero itself', 'MolmoWeb 2 announcement.');
  const option = {
    row: { url: 'https://h3.example/a', content_hash: 'x3' },
    searchQueries: ['MolmoWeb 2'],
    centralQuestion: 'What does MolmoWeb 2 change for web agents?',
  };
  assert.deepEqual(
    historySearch(store, option).map(({ url }) => url),
    ['https://h1.example/a'],
  );
});

test('web research keeps only URLs from its own search results and continues a paused turn', async () => {
  const sent = [];
  const replies = [
    {
      id: 'm1',
      stop_reason: 'pause_turn',
      usage: { input_tokens: 100, output_tokens: 10, server_tool_use: { web_search_requests: 1 } },
      content: [
        {
          type: 'web_search_tool_result',
          content: [{ type: 'web_search_result', url: 'https://allenai.org/blog/molmoweb2' }],
        },
      ],
    },
    {
      id: 'm2',
      stop_reason: 'end_turn',
      usage: { input_tokens: 200, output_tokens: 50, server_tool_use: { web_search_requests: 1 } },
      content: [
        {
          type: 'web_search_tool_result',
          content: { type: 'web_search_tool_result_error', error_code: 'unavailable' },
        },
        {
          type: 'text',
          text: JSON.stringify({
            results: [
              {
                url: 'https://allenai.org/blog/molmoweb2',
                why: 'the announcement',
                kind: 'primary',
                published: '2026-12-02',
              },
              { url: 'https://invented.example/x', why: 'made up', kind: 'independent', published: '' },
            ],
          }),
        },
      ],
    },
  ];
  const anthropic = {
    beta: {
      messages: {
        stream: (params) => {
          sent.push(structuredClone(params));
          const reply = replies.shift();
          return { finalMessage: async () => reply };
        },
      },
    },
  };
  const settled = [];
  const run = modelClient(null, {
    env: { LITELLM_URL: 'https://gateway.example.com/v1', LITELLM_KEY: 'k' },
    anthropic,
    reserve: async () => 'r',
    settle: async (_db, ...args) => settled.push(args),
  });
  const found = await run.webResearch({ instructions: 'Find.', data: { q: 1 }, maxUses: 2 });
  assert.deepEqual(found, [
    { url: 'https://allenai.org/blog/molmoweb2', why: 'the announcement', kind: 'primary', published: '2026-12-02' },
  ]);
  assert.equal(sent[0].tools[0].type, 'web_search_20260209');
  assert.equal(sent[1].messages.length, 2, 'the paused turn is sent back to continue');
  assert.equal(settled[0][1], 300 * 2 + 60 * 10 + 2 * 10000, 'tokens plus $0.01 per search');
});

const option = {
  row: row(0, { url: 'https://ai2.example/molmoweb2', title: 'Introducing MolmoWeb 2', publisher: 'Ai2' }),
  centralQuestion: 'What does MolmoWeb 2 change for teams building open web agents?',
  searchQueries: ['MolmoWeb 2', 'open web agents'],
  wanted: 'independent tests',
};

test('support comes from history, Bing and web search, is fetched and filed, and only coherent material is shortlisted', async () => {
  const store = new EditorialStore();
  store.saveSource(
    {
      url: 'https://old.example/molmoweb',
      title: 'MolmoWeb: an open web agent',
      publisher: 'The Decoder',
      date: '2026-09-01T00:00:00Z',
      type: 'independent',
      hash: 'old',
      excerpts: ['The first MolmoWeb navigated with screenshots.'],
      passages: [],
      origin: 'feed:Decoder',
    },
    { id: 'old', title: 'old', keywords: [] },
    now,
  );
  const page = (url, extra = {}) => ({
    url,
    title: `Page ${url}`,
    publisher: new URL(url).hostname,
    date: '2026-12-02T00:00:00Z',
    type: 'independent',
    hash: url,
    excerpts: [`${url} reports on MolmoWeb 2.`],
    passages: [`${url} reports on MolmoWeb 2.`],
    lang: 'en',
    ...extra,
  });
  const fetched = [];
  const hints = [];
  const fetchPage = async (hint) => {
    hints.push(hint);
    const { url } = hint;
    fetched.push(url);
    return url.includes('french') ? page(url, { lang: 'fr' }) : page(url);
  };
  const search = async (query, { maxAgeHours }) => {
    assert.equal(maxAgeHours, 720);
    return [
      { url: 'https://news.example/m2' },
      { url: 'https://site.example/it/m2' },
      { url: 'https://note.com/someone/n/m2' },
    ];
  };
  const webResearch = async ({ data }) => {
    assert.equal(data.hero.title, 'Introducing MolmoWeb 2');
    return [
      { url: 'https://arxiv.example/molmoweb2', why: 'the paper', kind: 'primary', published: '2026-12-02' },
      { url: 'https://french.example/a', why: 'x', kind: 'independent', published: '' },
    ];
  };
  const run = async ({ name, data }) => {
    if (name === 'source_quality')
      return {
        results: data.map((_item, id) => ({
          id,
          scores: { relevance: 3, authority: 3, evidence: 3, specificity: 3, freshness: 3, novelty: 3 },
          evergreen: false,
          syndicated: false,
          rationale: 'ok',
        })),
      };
    assert.equal(name, 'source_coherence');
    return {
      results: data.sources.map(({ id, publisher }) => ({
        sourceId: id,
        score: publisher === 'news.example' ? 1 : 3,
        reason: `about ${publisher}`,
      })),
    };
  };
  // robots.txt disallows the French site, so it is never fetched and does not use up one of the twelve fetches; a
  // blocked junk site (note.com) is never fetched either.
  const permitted = async (url) => !url.includes('french');
  const result = await gatherSupport(store, run, option, { now, search, webResearch, fetchPage, permitted });
  assert.deepEqual(fetched.sort(), ['https://arxiv.example/molmoweb2', 'https://news.example/m2']);
  assert.deepEqual(
    result.candidates.map(({ publisher, found }) => [publisher, found]),
    [
      ['arxiv.example', 'web search'],
      ['The Decoder', 'history'],
      ['news.example', 'bing'],
    ],
  );
  assert.deepEqual(
    result.shortlist.map(({ publisher }) => publisher),
    ['arxiv.example', 'The Decoder'],
  );
  assert.deepEqual(
    hints.find(({ url }) => url.includes('arxiv')),
    { url: 'https://arxiv.example/molmoweb2', date: '2026-12-02T00:00:00.000Z', primary: true },
    'web search says what is primary and dates pages that carry no date of their own',
  );
  assert.equal(
    store.sourcesByUrl(['https://arxiv.example/molmoweb2'])[0].origin,
    'research',
    'web finds are filed, never as our own feed items',
  );
});

test('the composer gives roles, drops what is superseded, and its verdict is checked in code', async () => {
  const hero = {
    id: 0,
    url: 'https://ai2.example/molmoweb2',
    title: 'Introducing MolmoWeb 2',
    publisher: 'Ai2',
    kind: 'primary',
    date: '2026-12-02T00:00:00Z',
    excerpts: ['x'],
    passages: [],
  };
  const source = (id, publisher, date, kind = 'independent') => ({
    id,
    url: `https://${publisher}.example/${id}`,
    title: publisher,
    publisher,
    kind,
    date,
    excerpts: ['y'],
    passages: [],
    found: 'web search',
    coherence: { score: 3, reason: 'on it' },
  });
  const shortlist = [
    source(1, 'paper', '2026-12-01T00:00:00Z', 'primary'),
    source(2, 'decoder', '2026-09-01T00:00:00Z'),
    source(3, 'blog', '2026-12-02T12:00:00Z'),
    source(4, 'rewrite', '2026-12-02T00:00:00Z'),
  ];
  let seen;
  const run = async ({ name, data, instructions }) => {
    if (name === 'resolve_gaps')
      return {
        gaps: [
          {
            index: 0,
            kind: 'limit',
            quotes: [],
            need: '',
            query: '',
            instruction: "Present the results as Ai2's own; no one has benchmarked it yet.",
          },
        ],
      };
    seen = { name, data, instructions };
    return {
      kept: [
        { sourceId: 1, role: 'primary', asOf: '2026-12-01', use: 'the method' },
        { sourceId: 2, role: 'context', asOf: '2026-09-01', use: 'the first version' },
        { sourceId: 3, role: 'context', asOf: '2026-12-02', use: 'x' },
        { sourceId: 9, role: 'primary', asOf: '', use: 'invented' },
      ],
      dropped: [{ sourceId: 4, reason: 'repeats the announcement' }],
      timeline: [
        { date: '2026-09-01', event: 'MolmoWeb', sourceId: 2 },
        { date: '2026-12-02', event: 'MolmoWeb 2', sourceId: 0 },
      ],
      notes: ['The first MolmoWeb is background only.'],
      gaps: ['No independent benchmark yet.'],
    };
  };
  const composed = await compose(run, { option, hero, shortlist, now });
  assert.equal(seen.name, 'compose_sources');
  assert.match(seen.instructions, /superseded/);
  assert.deepEqual(
    seen.data.sources.map(({ date }) => date.slice(0, 10)),
    ['2026-12-02', '2026-12-01', '2026-09-01', '2026-12-02', '2026-12-02'],
  );
  assert.deepEqual(
    composed.composition.sources.map(({ publisher, role }) => [publisher, role]),
    [
      ['Ai2', 'hero'],
      ['paper', 'primary'],
      ['decoder', 'context'],
    ],
  );
  assert.deepEqual(
    composed.composition.dropped.map(({ publisher, reason }) => [publisher, reason]),
    [
      ['rewrite', 'repeats the announcement'],
      ['blog', 'marked as background but newer than the hero'],
    ],
  );
  assert.deepEqual(composed.composition.gaps, ["Present the results as Ai2's own; no one has benchmarked it yet."]);
  assert.deepEqual(
    [composed.composition.limits.length, composed.composition.open, composed.composition.resolved, composed.gapNeeds],
    [1, [], [], []],
  );
  assert.equal(composed.composition.timeline[0].url, 'https://decoder.example/2');

  const thin = await compose(
    async () => ({
      kept: [{ sourceId: 2, role: 'context', asOf: '2026-09-01', use: 'x' }],
      dropped: [],
      timeline: [],
      notes: [],
      gaps: [],
    }),
    { option, hero, shortlist, now },
  );
  assert.match(thin.reason, /only 2 sources/);
  const editor = await compose(run, {
    option,
    hero,
    shortlist,
    now,
    mustInclude: [{ url: 'https://rewrite.example/4', publisher: 'rewrite' }],
  });
  assert.match(editor.reason, /left out the editor's sources \(rewrite: repeats the announcement\)/);
});

test('news is offered only for a primary hero published in the last 72 hours', async () => {
  const { newsEligible } = await import('../publishing/pipeline.mjs');
  const hours = (n) => new Date(now - n * 3_600_000).toISOString();
  assert.equal(newsEligible({ source_type: 'primary', published_at: hours(30) }, now), true);
  assert.equal(newsEligible({ source_type: 'independent', published_at: hours(30) }, now), false);
  assert.equal(newsEligible({ source_type: 'primary', published_at: hours(80) }, now), false);
  assert.equal(newsEligible({ source_type: 'primary', published_at: null }, now), false);
});

test('before writing, a source the gate would fail is dropped, and a brief that then breaks the source rules is skipped', async () => {
  const { refreshBriefSources, withoutSources } = await import('../publishing/pipeline.mjs');
  const source = (id, kind, publisher) => ({
    id,
    url: `https://${publisher}.example/${id}`,
    title: `MolmoWeb 2 ${id}`,
    publisher,
    kind,
    date: '2026-12-02T00:00:00Z',
    excerpts: [`Source ${id} text.`],
  });
  const sources = [
    source(0, 'primary', 'ai2'),
    source(1, 'independent', 'unite'),
    source(2, 'independent', 'decoder'),
    source(3, 'independent', 'mtp'),
  ];
  const brief = {
    format: 'analysis',
    subject: 'none',
    cluster: 'ai',
    lead: sources[0],
    sources,
    sourceIds: [0, 1, 2, 3],
    relevance: [{ sourceId: 3, quote: 'x' }],
    dossier: [{ label: 'a', value: '1', sourceId: 3, excerpt: 'x' }],
    composition: { sources: sources.map(({ url, publisher }) => ({ url, publisher })), gaps: [] },
  };
  const fetchPage = async () => {
    throw new Error('offline');
  };
  const checkLinks =
    (dead, blocked = []) =>
    async (links) =>
      links.map(({ url }) =>
        dead.includes(url)
          ? { url, ok: false, code: 'dead-citation', message: 'HTTP 404' }
          : blocked.includes(url)
            ? { url, ok: false, level: 'warn', code: 'citation-blocked', message: 'HTTP 403' }
            : { url, ok: true },
      );
  const logged = [];
  const current = await refreshBriefSources(brief, now, {
    fetchPage,
    checkLinks: checkLinks([sources[3].url], [sources[1].url]),
    log: (entry) => logged.push(entry),
  });
  assert.deepEqual(
    current.sources.filter(({ kind }) => kind !== 'intelleo').map(({ id }) => id),
    [0, 1, 2],
    'the dead link is dropped; the blocked site is kept',
  );
  assert.deepEqual(
    [current.sourceIds, current.relevance, current.dossier, current.composition.sources.length],
    [[0, 1, 2], [], [], 3],
  );
  assert.match(logged[0].dropped[0], /mtp\.example\/3: dead-citation/);
  assert.equal(
    await refreshBriefSources(brief, now, { fetchPage, checkLinks: checkLinks([sources[0].url]) }),
    null,
    'a dead lead drops the brief',
  );
  assert.equal(
    await refreshBriefSources(brief, now, { fetchPage, checkLinks: checkLinks([sources[1].url, sources[2].url]) }),
    null,
    'too few sources left',
  );
  assert.equal(withoutSources(brief, new Set()).sources.length, 4);
});

test("a hero on the organisation's own site is first-party; someone else's coverage is not", () => {
  assert.equal(ownPage('https://openeurollm.eu/blog/prelude', 'OpenEuroLLM'), true);
  assert.equal(ownPage('https://huggingface.co/blog/smol', 'Hugging Face'), true);
  assert.equal(ownPage('https://developers.google.com/news/tuning', 'Google'), true);
  assert.equal(ownPage('https://www.example-news.com/openeurollm-prelude', 'OpenEuroLLM'), false);
  assert.equal(ownPage('https://techblog.example.com/post', ''), false);
  assert.equal(ownPage('https://ai.example.com/post', 'AI'), false, 'a name too short to match safely');
  assert.equal(ownPage('not a url', 'OpenEuroLLM'), false);
});

test('a story the daily run failed is remembered, and skipped while the memory lasts', () => {
  const store = new EditorialStore(':memory:');
  const at = Date.parse('2026-12-06T09:00:00Z');
  store.saveSource(
    {
      url: 'https://openeurollm.eu/prelude',
      title: 'Prelude 9B',
      publisher: 'OpenEuroLLM',
      date: '2026-12-05T10:00:00Z',
      type: 'independent',
      hash: 'h',
      excerpts: ['A 9B model.'],
    },
    { id: 'prelude', title: 'Prelude', keywords: ['prelude'] },
    at,
  );
  assert.deepEqual(store.failedEvents(at - 7 * 86_400_000), []);
  store.failEvent('prelude', at);
  store.failEvent(null, at);
  assert.deepEqual(store.failedEvents(at - 7 * 86_400_000), ['prelude']);
  assert.deepEqual(store.failedEvents(at + 1), [], 'a failure older than the window is forgotten');
  store.setSourceType('https://openeurollm.eu/prelude', 'primary');
  assert.equal(
    store.db.prepare('select source_type from sources where url = ?').get('https://openeurollm.eu/prelude').source_type,
    'primary',
  );
});

test('the composer fixes its own gaps: from the whole hero, by one search, or as limits; the rest stays open', async () => {
  const { resolveGaps, MAX_GAP_NEEDS } = await import('../publishing/research.mjs');
  const { fillGapNeeds } = await import('../publishing/pipeline.mjs');
  const hero = {
    id: 0,
    url: 'https://arxiv.org/abs/1',
    title: 'A benchmark',
    publisher: 'arXiv',
    date: '2026-12-08T00:00:00Z',
    excerpts: [],
    passages: [
      'Intro text about the benchmark and its design.',
      'Section 5.4: every system lost between 8.1% and 20.4% of its score on hidden inputs.',
    ],
  };
  const gaps = [
    'Per-system hidden-input drops are not in the passages.',
    'The 5.8 results are missing.',
    'No independent replication.',
    'No plain definition of the idea.',
    'Nobody tested other domains.',
  ];
  const calls = [];
  const run = async ({ name, data }) => {
    calls.push(name);
    assert.ok(data.gaps[0].candidates.includes('8.1%'), 'candidates come from the whole hero');
    return {
      gaps: [
        {
          index: 0,
          kind: 'in-source',
          quotes: ['every system lost between 8.1% and 20.4% of its score on hidden inputs'],
          need: '',
          query: '',
          instruction: '',
        },
        {
          index: 1,
          kind: 'in-source',
          quotes: ['a sentence the paper never wrote'],
          need: '',
          query: '',
          instruction: '',
        },
        {
          index: 2,
          kind: 'outside',
          quotes: [],
          need: 'An independent replication',
          query: 'benchmark replication',
          instruction: '',
        },
        { index: 3, kind: 'outside', quotes: [], need: 'A plain definition', query: 'definition', instruction: '' },
        {
          index: 4,
          kind: 'outside',
          quotes: [],
          need: 'Tests in other domains',
          query: 'other domains',
          instruction: '',
        },
      ],
    };
  };
  const fixed = await resolveGaps(run, { hero, gaps, searched: [] });
  assert.deepEqual(fixed.resolved, [
    {
      gap: gaps[0],
      how: 'found in arXiv',
      quotes: ['every system lost between 8.1% and 20.4% of its score on hidden inputs'],
    },
  ]);
  assert.equal(fixed.needs.length, MAX_GAP_NEEDS);
  assert.deepEqual(fixed.open, [gaps[1], gaps[4]], 'an unverified quote, and a need past the cap, stay open');
  assert.deepEqual(
    await resolveGaps(
      async () => {
        throw new Error('no call');
      },
      { hero, gaps: [] },
    ),
    { resolved: [], limits: [], open: [], needs: [] },
  );

  // One search for the outside needs: what it finds and the recompose keeps is resolved; the rest stays open.
  const composed = {
    sources: [hero],
    gapNeeds: fixed.needs,
    composition: { resolved: fixed.resolved, limits: [], open: fixed.open, gaps: [] },
  };
  const option = { row: { title: 'A benchmark' } };
  const support = [{ id: 1, url: 'https://mit.example/1', coherence: { need: 0, score: 3 } }];
  const found = { id: 1, url: 'https://replication.example/1', found: 'web search', coherence: { need: 0, score: 3 } };
  let recomposed;
  const filled = await fillGapNeeds(null, null, option, composed, {
    hero,
    support,
    needs: [{ need: 'A plain explanation of RSI' }],
    searched: ['A plain explanation of RSI'],
    gather: async (_db, _run, _option, { needs }) => {
      assert.equal(needs.length, 2);
      return { shortlist: [found], filled: [0] };
    },
    recompose: async (_run, args) => {
      recomposed = args;
      return {
        sources: [hero, ...args.shortlist],
        gapNeeds: [{ gap: 'a third gap' }],
        composition: { resolved: [], limits: [], open: [], gaps: [] },
      };
    },
  });
  assert.deepEqual(
    recomposed.shortlist.map(({ id, url, coherence }) => [id, url, coherence.need]),
    [
      [1, 'https://mit.example/1', 0],
      [2, 'https://replication.example/1', 1],
    ],
  );
  assert.deepEqual(recomposed.searched, [
    'A plain explanation of RSI',
    'An independent replication',
    'A plain definition',
  ]);
  assert.deepEqual(filled.composition.resolved, [{ gap: gaps[2], how: 'searched and found new sources', quotes: [] }]);
  assert.deepEqual(
    filled.composition.open,
    [`${gaps[3]} (searched; none found)`, 'a third gap'],
    'never a second search',
  );
  assert.equal(filled.gapNeeds, undefined);

  // An editor's own picks are not re-searched: their gaps stay open.
  const editors = await fillGapNeeds(null, null, option, composed, {
    hero,
    support,
    needs: [],
    gather: async () => {
      throw new Error('no search');
    },
  });
  assert.deepEqual(editors.composition.open, [...fixed.open, gaps[2], gaps[3]]);
});
