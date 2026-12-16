import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { loadRegistry, parseArticleText } from '../lib/articles.mjs';
import { checkNewsFreshness, checkSubstance } from '../lib/checks.mjs';
import { blockedSource, canonicalUrl, extractPublisher, groupEvent, parseFeed } from '../publishing/sources.mjs';
import { bingNewsUrls } from '../publishing/bing-news.mjs';
import { qualifiesAsLead, reviewEditorial } from '../publishing/editorial.mjs';
import { MODELS, modelClient, object, boolean, BudgetExhausted } from '../publishing/models.mjs';
import {
  DRAFT_ATTEMPTS,
  MAX_QUOTE_WORDS,
  PATCH_ROUNDS,
  VISUAL_TRIES,
  bodyParagraphs,
  editorialBlockers,
  proseIssues,
  verbatimIssues,
  draftFix,
  factFix,
  factIssues,
  fieldProblems,
  produceDraft,
  validateMarkdown,
  verifyEvidence,
  validEvent,
  redateArtifact,
} from '../publishing/article.mjs';
import { artifactPaths, verifyLive } from '../publishing/github.mjs';

const now = Date.parse('2026-11-24T09:00:00Z');
const env = { LITELLM_URL: 'https://gateway.example.com/v1', LITELLM_KEY: 'fixture-key' };
const result = (id, model, data) => ({
  id,
  model,
  status: 'completed',
  usage: { input_tokens: 500, output_tokens: 200 },
  output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(data) }] }],
});

test('Bing News search reads publisher URLs from its RSS links and keeps the last 72 hours', async () => {
  const item = (link, date) => `<item><title>T</title><link>${link}</link><pubDate>${date}</pubDate></item>`;
  const click = (url) =>
    `http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;tid=x&amp;url=${encodeURIComponent(url)}&amp;c=1`;
  const xml = `<rss><channel>${[
    item(click('https://example.org/fresh'), 'Tue, 24 Nov 2026 06:00:00 GMT'),
    item(click('https://example.org/old'), 'Thu, 19 Nov 2026 06:00:00 GMT'),
    item('https://publisher.example.net/direct', 'Mon, 23 Nov 2026 12:00:00 GMT'),
    item('http://www.bing.com/news/apiclick.aspx?ref=FexRss', 'Tue, 24 Nov 2026 06:00:00 GMT'),
    item(click('javascript:alert(1)'), 'Tue, 24 Nov 2026 06:00:00 GMT'),
  ].join('')}</channel></rss>`;
  assert.deepEqual(bingNewsUrls(xml, now), [
    { url: 'https://example.org/fresh', date: '2026-11-24T06:00:00.000Z' },
    { url: 'https://publisher.example.net/direct', date: '2026-11-23T12:00:00.000Z' },
  ]);
});

test('publisher extraction uses primary metadata and discards tracking and restricted pages', () => {
  assert.equal(canonicalUrl('https://news.example.org/a?utm_source=search&p=2#top'), 'https://news.example.org/a?p=2');
  // A paper is one source whatever page names it: its unversioned abstract page.
  for (const url of [
    'https://arxiv.org/pdf/2512.01234v2',
    'https://arxiv.org/html/2512.01234v3',
    'https://huggingface.co/papers/2512.01234',
    'https://arxiv.org/abs/2512.01234',
  ]) {
    assert.equal(canonicalUrl(url), 'https://arxiv.org/abs/2512.01234');
  }
  assert.equal(canonicalUrl('https://arxiv.org/pdf/2512.01234.pdf'), 'https://arxiv.org/abs/2512.01234');
  for (const url of [
    'file:///tmp/a',
    'http://127.0.0.1/',
    'http://2130706433/',
    'https://user:hunter@public.com',
    'https://safe.org:123/a',
  ]) {
    assert.throws(() => canonicalUrl(url));
  }
  const markup = `<html><head>
      <link rel="canonical" href="/updates/test">
      <meta property="og:title" content="Team publishes a reproducible evaluation">
      <meta property="article:published_time" content="2026-11-23T12:00:00Z">
    </head><body><article><p>On November 23 the team published the first version of its evaluation guide and included the complete protocol.</p></article></body></html>`;
  const source = extractPublisher(markup, 'https://openai.com/updates/test?utm_campaign=x', {}, now);
  assert.equal(source.url, 'https://openai.com/updates/test');
  assert.equal(source.type, 'primary');
  assert.equal(source.date, '2026-11-23T12:00:00.000Z');
  assert.equal(source.excerpts.length, 1);
  assert.equal(
    extractPublisher(
      markup.replace('</head>', '<meta name="robots" content="noai"></head>'),
      'https://openai.com/x',
      {},
      now,
    ),
    null,
  );
  assert.equal(
    extractPublisher(markup.replace('2026-11-23', '2026-12-01'), 'https://openai.com/x', {}, now).date,
    null,
  );
  // React streaming puts the article in a hidden <div id="S:0"> that a script swaps in: it is read; other hidden text is not.
  const streamed = markup
    .replace('<body><article>', '<body><div hidden id="S:0"><article>')
    .replace('</article>', '</article></div>')
    .replace(
      '</body>',
      '<div hidden><p>A hidden cookie notice that is long enough to pass the passage length threshold here.</p></div></body>',
    );
  assert.deepEqual(extractPublisher(streamed, 'https://openai.com/x', {}, now).excerpts, source.excerpts);
  assert.equal(
    extractPublisher(
      markup.replace('<body><article>', '<body><div hidden><article>').replace('</article>', '</article></div>'),
      'https://openai.com/x',
      {},
      now,
    ),
    null,
  );
  // A company's own newsroom is primary even when search, not a feed, found it; a news site is not.
  assert.equal(extractPublisher(markup, 'https://www.aboutamazon.com/amazon-ergo', {}, now).type, 'primary');
  assert.equal(extractPublisher(markup, 'https://news.example.org/amazon-ergo', {}, now).type, 'independent');
  // arXiv keeps the abstract in metadata, outside the page's paragraphs: it leads the excerpts instead of the footer.
  const abstract =
    'We introduce a benchmark for web agents and report that open models trail closed ones on long tasks.';
  const paper = extractPublisher(
    markup.replace('</head>', `<meta name="citation_abstract" content="${abstract}"></head>`),
    'https://arxiv.org/abs/2612.00001',
    {},
    now,
  );
  assert.deepEqual([paper.type, paper.excerpts[0]], ['primary', abstract]);
  // Content farms and stock-ticker sites are never sources; a subdomain is blocked too, a look-alike name is not.
  assert.deepEqual(
    ['https://note.com/someone/n/abc', 'https://finance.biggo.com/news/x', 'https://notenote.com/a', 'not a url'].map(
      blockedSource,
    ),
    [true, true, false, false],
  );

  const xml =
    '<feed><entry><link rel="alternate" href="https://openai.com/article"/><published>2026-11-23</published><updated>2026-11-24</updated></entry></feed>';
  assert.deepEqual(parseFeed(xml, { primary: true }), [
    { url: 'https://openai.com/article', date: '2026-11-23', primary: true },
  ]);
  const event = groupEvent(source, []);
  assert.equal(groupEvent({ ...source, url: 'https://news.example.org/test' }, [event]).id, event.id);
});

test('Luna rejects weak evidence and treats evergreen freshness independently', () => {
  const row = {
    scores: { relevance: 4, authority: 3, evidence: 3, specificity: 4, freshness: 0, novelty: 3 },
    evergreen: false,
    syndicated: false,
  };
  assert.equal(qualifiesAsLead(row), false);
  assert.equal(qualifiesAsLead({ ...row, evergreen: true }), true);
  assert.equal(qualifiesAsLead({ ...row, evergreen: true, scores: { ...row.scores, evidence: 2 } }), false);
});

test('the LiteLLM client spends through its reservation and rejects a substituted model', async () => {
  const settlements = [];
  const fixture = (returnedModel) =>
    modelClient(null, {
      env,
      reserve: async (_db, model, micros) => {
        assert.equal(model, MODELS.luna);
        assert.ok(micros > 50);
        return 'reservation';
      },
      settle: async (_db, ...args) => settlements.push(args),
      fetchImpl: async (url, request) => {
        assert.equal(url.href, 'https://gateway.example.com/v1/responses');
        assert.equal(request.headers.authorization, 'Bearer fixture-key');
        assert.equal(JSON.parse(request.body).store, false);
        return new Response(JSON.stringify(result('gateway-request', returnedModel, { ready: true })), {
          headers: { 'x-litellm-response-cost': '0.00017' },
        });
      },
    });
  const params = {
    model: MODELS.luna,
    name: 'test',
    schema: object({ ready: boolean }),
    instructions: 'Respond.',
    data: null,
    maxOutput: 512,
  };
  assert.deepEqual(await fixture(MODELS.luna)(params), { ready: true });
  assert.deepEqual(settlements[0], [
    'reservation',
    170,
    'gateway-request',
    { name: 'test', inputTokens: 500, outputTokens: 200 },
  ]);
  await assert.rejects(fixture('gpt-6.2-sol')(params), /unexpected model/);
  const capped = modelClient(null, {
    env,
    reserve: async () => null,
    fetchImpl: async () => assert.fail('network call without budget'),
  });
  await assert.rejects(capped(params), BudgetExhausted);
});

test('Claude calls stream structured output, reserve the budget, settle from usage, and stop on refusals', async () => {
  const sent = [];
  const settlements = [];
  const replies = [
    {
      id: 'msg_1',
      model: MODELS.sonnet,
      stop_reason: 'end_turn',
      usage: { input_tokens: 1000, output_tokens: 200 },
      content: [
        { type: 'thinking', thinking: '' },
        { type: 'text', text: '{"ready":true}' },
      ],
    },
    {
      id: 'msg_2',
      model: MODELS.sonnet,
      stop_reason: 'refusal',
      stop_details: { category: 'cyber' },
      usage: { input_tokens: 10, output_tokens: 0 },
      content: [],
    },
    {
      id: 'msg_3',
      model: MODELS.sonnet,
      stop_reason: 'end_turn',
      usage: { input_tokens: 10, output_tokens: 5 },
      content: [{ type: 'text', text: '{"ready":"yes"}' }],
    },
  ];
  const anthropic = {
    beta: {
      messages: {
        stream: (params) => {
          sent.push(params);
          const reply = replies.shift();
          return { finalMessage: async () => reply };
        },
      },
    },
  };
  const run = modelClient(null, {
    env,
    anthropic,
    reserve: async (_db, model, micros) => {
      assert.equal(model, MODELS.sonnet);
      assert.ok(micros > 100000, 'thinking is reserved too');
      return 'r';
    },
    settle: async (_db, ...args) => settlements.push(args),
    fetchImpl: async () => assert.fail('Claude calls never go through the gateway'),
  });
  const params = {
    model: MODELS.sonnet,
    name: 'check',
    schema: object({ ready: boolean }),
    instructions: 'Respond.',
    data: { a: 1 },
    maxOutput: 512,
    effort: 'high',
  };
  assert.deepEqual(await run(params), { ready: true });
  assert.deepEqual(settlements[0], [
    'r',
    1000 * 2 + 200 * 10,
    'msg_1',
    { name: 'check', inputTokens: 1000, outputTokens: 200 },
  ]);
  assert.equal(sent[0].model, MODELS.sonnet);
  assert.equal(sent[0].system, 'Respond.');
  assert.deepEqual(sent[0].output_config, { effort: 'high', format: { type: 'json_schema', schema: params.schema } });
  assert.deepEqual([sent[0].fallbacks, sent[0].betas], ['default', ['server-side-fallback-2026-07-01']]);
  assert.equal(sent[0].messages[0].content.at(-1).text, '{"a":1}');
  await assert.rejects(run(params), /declined \(cyber\)/);
  await assert.rejects(run(params), /invalid structured response/);
  const broke = modelClient(null, { env, anthropic, reserve: async () => null });
  await assert.rejects(broke(params), BudgetExhausted);
  await assert.rejects(
    modelClient(null, { env: { ...env, ANTHROPIC_API_KEY: '' }, reserve: async () => 'r' })(params),
    /ANTHROPIC_API_KEY is required/,
  );
});

const sources = [
  {
    id: 0,
    url: 'https://labs.example.org/evaluation',
    title: 'Evaluation guide published',
    publisher: 'Test Labs',
    kind: 'primary',
    date: '2026-11-24T07:00:00.000Z',
    excerpts: ['On November 24 the team published the evaluation guide and included the complete protocol.'],
  },
  {
    id: 1,
    url: 'https://review.example.org/reproduction',
    title: 'Independent protocol reproduction',
    publisher: 'Reviewer',
    kind: 'independent',
    date: '2026-11-24T08:00:00.000Z',
    excerpts: ['The independent reviewer reproduced the public protocol and documented the required configuration.'],
  },
  {
    id: 2,
    url: 'https://notes.example.org/measurement',
    title: 'Measurement setup details',
    publisher: 'Measurement Notes',
    kind: 'independent',
    date: '2026-11-24T08:15:00.000Z',
    excerpts: [
      'Compare outputs against the same reference examples and keep the complete measurement configuration fixed.',
    ],
  },
];
const lead = sources[0];
const brief = {
  title: 'How does the new test guide work?',
  format: 'news',
  reader: 'ML practitioners',
  cluster: 'ml',
  subject: 'model-evaluation',
  eventId: 'idevent12345678',
  lead,
  sources,
  eventAt: '2026-11-24T07:00:00Z',
  dateEvidence: lead.excerpts[0],
  angle: 'Explain the reproduction protocol.',
  template: 'dispatch',
  titleStyle: 'casual',
  kickerStyle: 'plain',
  dossier: [],
};
const claims = sources.map(({ id, excerpts }) => ({
  claim: excerpts[0],
  consequential: false,
  evidence: [{ sourceId: id, excerpt: excerpts[0] }],
}));
const paragraphs =
  'Set up an evaluation workspace with a controlled test corpus, then record configuration details near the experiment. ';
const copy = {
  title: 'How does the new test guide work?',
  kicker: 'For teams that rerun evaluations',
  description:
    'The new guide outlines a reproducible approach for scoring model responses and documenting evaluation inputs.',
  answer:
    'Start with the same reference examples and keep the measurement configuration fixed. Record the settings alongside the output so a second reviewer can reproduce the run.',
  body: `## What changed in the guide?\n\n${paragraphs.repeat(23)}\n\nSee the [guide](${sources[0].url}) and [reproduction](${sources[1].url}).\n\n## How should teams reproduce results?\n\n${paragraphs.repeat(23)}\n\nRead the [measurement notes](${sources[2].url}) and our [ML topic hub](/topics/ml).`,
  tags: ['evaluation'],
  claims,
  illustration: { concept: 'Two parallel beams of light aligned against a fixed reference grid.' },
};
const unsourced = { value: '', sourceId: -1, excerpt: '' };
const visuals = {
  infoboxes: [
    {
      type: 'tldr',
      title: '',
      placement: 0,
      items: [
        { label: '', text: 'Fix the reference examples before comparing runs.', ...unsourced },
        { label: '', text: 'Record the configuration next to every output.', ...unsourced },
      ],
    },
  ],
  figures: [
    {
      kind: 'flow',
      title: 'Evaluation workflow',
      units: '',
      columns: [],
      axes: { x: '', y: '' },
      placement: 1,
      caption: 'Fix the reference examples first, then record the configuration with every run.',
      alt: 'Two steps for setting up and documenting an evaluation workflow.',
      items: ['Set up the reference', 'Record configuration'].map((label) => ({
        label,
        detail: '',
        cells: [],
        value: 0,
        sourceId: -1,
        excerpt: '',
      })),
    },
  ],
};
const passed = { pass: true, blockers: [] };
const blocked = (issue, target) => ({ pass: false, blockers: [{ issue, target }] });
const goodEditorial = {
  centralFinding: 'Fixing the reference grader changes which model looks best.',
  missingBackground: [],
  repetition: [],
  scores: { opening: 4, accessibility: 4, depth: 4, narrative: 4, evidence: 5, insight: 4, concision: 4 },
  issues: [],
};

test('news freshness uses the event and enforces format-specific length', () => {
  const draft = { data: { format: 'news', newsHook: { date: brief.eventAt } }, body: copy.body };
  assert.deepEqual(checkNewsFreshness(draft, { asOf: now }), []);
  assert.equal(checkNewsFreshness(draft, { asOf: '2026-11-28' })[0].code, 'stale-news-hook');
  assert.equal(checkNewsFreshness(draft, { asOf: '2026-11-23' })[0].code, 'future-news-hook');
  assert.deepEqual(checkSubstance(draft), []);
  assert.equal(checkSubstance({ ...draft, data: { format: 'analysis' } })[0].code, 'thin-content');
  assert.equal(validEvent(brief, lead, now), true);
  assert.equal(validEvent({ ...brief, dateEvidence: 'An entirely fabricated passage about dates.' }, lead, now), false);
  // The date may sit lower on the page than the excerpts reach.
  const deep = 'Released on 24 November 2026, deep in the page.';
  assert.equal(validEvent({ ...brief, dateEvidence: deep }, { ...lead, passages: [deep] }, now), true);
});

test('verified inline evidence is required and drafts cannot add hidden HTML', () => {
  assert.doesNotThrow(() => validateMarkdown(copy.body, sources, ['/topics/ml']));
  assert.throws(() => validateMarkdown(copy.body + '\n\n<script>alert(0)</script>', sources, ['/topics/ml']), /HTML/);
  assert.throws(
    () =>
      validateMarkdown(copy.body.replace(sources[0].url, 'https://unverified.example.org'), sources, ['/topics/ml']),
    /unverified/,
  );
  assert.doesNotThrow(() => verifyEvidence(copy, sources));
  const unsupported = [{ ...claims[0], consequential: true }, ...claims.slice(1)];
  assert.deepEqual(
    verifyEvidence({ ...copy, claims: unsupported }, sources),
    [claims[0].claim.replace(/\s+/g, ' ').trim()],
    'listed for the fact-check to judge the prose',
  );
});

test('Opus writes; Sonnet designs boxes and figures, fact-checks and reviews; a blocker that names no paragraph forces a new draft', async () => {
  const calls = [];
  let checked = 0;
  const run = async ({ model, name }) => {
    calls.push([model, name]);
    if (name === 'write_article') return copy;
    if (name === 'design_visuals') return visuals;
    if (name === 'fact_check') return ++checked === 1 ? blocked('Verify the chronology.', 'prose') : passed;
    assert.equal(name, 'editorial_review');
    return goodEditorial;
  };
  const artifact = await produceDraft(run, brief, { corpus: [], registry: loadRegistry(), now });
  // The fact-check and the editorial review run together on each draft.
  assert.deepEqual(calls, [
    [MODELS.opus, 'write_article'],
    [MODELS.sonnet, 'design_visuals'],
    [MODELS.sonnet, 'fact_check'],
    [MODELS.sonnet, 'editorial_review'],
    [MODELS.opus, 'write_article'],
    [MODELS.sonnet, 'design_visuals'],
    [MODELS.sonnet, 'fact_check'],
    [MODELS.sonnet, 'editorial_review'],
  ]);
  const checkedArticle = parseArticleText(artifact.markdown, artifact.slug);
  assert.equal(checkedArticle.data.author, 'Intelleo Editorial');
  assert.equal(artifactPaths(artifact).length, 3);
  assert.equal(checkedArticle.data.template, 'dispatch');
  assert.equal(checkedArticle.data.headerStyle, 'casual');
  assert.equal(checkedArticle.data.kicker, 'For teams that rerun evaluations');
  assert.deepEqual(
    checkedArticle.data.infoboxes.map(({ type }) => type),
    ['tldr'],
  );
  // The lead box sits before the first section; the figure follows the first section's opening paragraph.
  assert.ok(checkedArticle.body.indexOf('{{box-1}}') < checkedArticle.body.indexOf('## What changed'));
  assert.ok(checkedArticle.body.indexOf('## What changed') < checkedArticle.body.indexOf('figure-1.webp'));
  assert.match(
    checkedArticle.body,
    /!\[Two steps[^\]]*\]\(\/images\/editorial\/[a-z0-9-]+-figure-1\.webp\)\n\n\*Figure 1: Fix the reference/,
  );
  assert.equal(checkedArticle.data.hero.credit, 'Title card by Intelleo Editorial.');
  assert.throws(
    () => artifactPaths({ ...artifact, figures: [{ ...artifact.figures[0], image: 'dGFtcGVy' }] }),
    /intact/,
  );
  assert.throws(() => artifactPaths({ ...artifact, markdown: artifact.markdown + 'tamper' }), /intact/);
  const image = await sharp(Buffer.from(artifact.image, 'base64')).metadata();
  assert.deepEqual([image.format, image.width, image.height], ['webp', 1200, 630]);
  assert.notEqual(redateArtifact(artifact, now + 3600000).digest, artifact.digest);
  assert.equal(
    (
      await reviewEditorial(
        async () => ({ ...goodEditorial, issues: [{ issue: 'Generic filler', paragraphs: [] }] }),
        copy,
      )
    ).pass,
    false,
  );

  const url = `https://www.intelleo.in/blog/${artifact.slug}`;
  const served = new Map([
    [
      url,
      new Response(
        `<link rel="canonical" href="${url}"><h1>${copy.title}</h1><figure class="article-hero"><img src="${artifact.hero.src}"></figure>`,
      ),
    ],
    [
      `https://www.intelleo.in${artifact.hero.src}`,
      new Response(Buffer.from(artifact.image, 'base64'), { headers: { 'content-type': 'image/webp' } }),
    ],
    ['https://www.intelleo.in/blog', new Response(`<a href="/blog/${artifact.slug}">Article</a>`)],
    ['https://www.intelleo.in/rss.xml', new Response(`<rss><channel><item><link>${url}</link></item></channel></rss>`)],
  ]);
  assert.equal(await verifyLive(artifact, { fetchImpl: async (path) => served.get(path).clone() }), true);
  served.delete('https://www.intelleo.in/rss.xml');
  assert.equal(
    await verifyLive(artifact, {
      fetchImpl: async (path) => served.get(path)?.clone() ?? new Response('', { status: 404 }),
    }),
    false,
  );
});

test('wording copied from a source must be quoted and short; numbers alone and link text are not copying', () => {
  const source = {
    id: 3,
    excerpts: [
      'The authors trained the model on four million synthetic browsing trajectories collected over six weeks of crawling.',
    ],
  };
  const copied =
    'Ai2 says the authors trained the model on four million synthetic browsing trajectories collected over six weeks.';
  const [issue] = verbatimIssues(`## Training\n\n${copied}`, [source]);
  assert.match(
    issue.message,
    /^Paragraph 1 copies "the authors trained .*" word for word from source 3 without quotation marks/,
  );
  assert.deepEqual(issue.parts, [{ paragraph: 1 }], 'patched in place, paragraph by paragraph');
  // Quoted (curly or straight quotes), or in our own words: fine.
  assert.deepEqual(
    verbatimIssues(
      'Ai2 says “the authors trained the model on four million synthetic browsing trajectories” in six weeks.',
      [source],
    ),
    [],
  );
  assert.deepEqual(
    verbatimIssues(
      'Ai2 built its training set from about four million synthetic browsing runs gathered in six weeks.',
      [source],
    ),
    [],
  );
  // A quotation longer than the limit is flagged even when it is quoted.
  const long = Array.from({ length: MAX_QUOTE_WORDS + 1 }, (_, n) => `word${n}`).join(' ');
  assert.match(verbatimIssues(`The paper says "${long}".`, [source])[0].message, /quotes 31 words/);
  // Numbers are facts, not wording; a page title in link text is a citation.
  const table = {
    id: 4,
    excerpts: ['Accuracy 74.2 75.1 76.3 77.0 78.4 79.9 80.2 81.0 82.5 83.3 84.1 85.6 for runs one to twelve.'],
  };
  assert.deepEqual(
    verbatimIssues('Scores: 74.2 75.1 76.3 77.0 78.4 79.9 80.2 81.0 82.5 83.3 84.1 85.6 across the twelve runs.', [
      table,
    ]),
    [],
  );
  const titled = {
    id: 5,
    excerpts: ['Introducing the open web agent recipe that teams can reproduce on their own hardware today.'],
  };
  assert.deepEqual(
    verbatimIssues(
      'See [the open web agent recipe that teams can reproduce on their own hardware today](https://x.example/a).',
      [titled],
    ),
    [],
  );
});

test('a paper is cited in the source list with its arXiv ID and the version we read', async () => {
  const paper = { ...sources[2], paper: { id: '2612.00001', version: 2, license: 'cc-by' } };
  const run = async ({ name }) =>
    name === 'write_article'
      ? copy
      : name === 'design_visuals'
        ? visuals
        : name === 'fact_check'
          ? passed
          : goodEditorial;
  const artifact = await produceDraft(
    run,
    { ...brief, sources: [sources[0], sources[1], paper] },
    { corpus: [], registry: loadRegistry(), now },
  );
  const listed = parseArticleText(artifact.markdown, artifact.slug).data.sources;
  assert.deepEqual(
    listed.map(({ publisher }) => publisher),
    ['Test Labs', 'Reviewer', 'arXiv · 2612.00001v2'],
  );
  assert.equal(listed[2].url, sources[2].url, 'the link stays the page we cite');
});

test('the hero illustration is generated once, only after a draft passes every check', async () => {
  let checked = 0;
  const illustrated = [];
  const run = async ({ name }) =>
    name === 'write_article'
      ? copy
      : name === 'design_visuals'
        ? visuals
        : name === 'fact_check'
          ? ++checked === 1
            ? blocked('Fix the date.', 'prose')
            : passed
          : goodEditorial;
  const image = await sharp({ create: { width: 1200, height: 630, channels: 3, background: '#123456' } })
    .webp()
    .toBuffer();
  const illustrate = async (concept) => {
    illustrated.push(concept);
    return { image, model: 'recraft/recraft-v4.1-flash' };
  };
  const artifact = await produceDraft(run, brief, { corpus: [], registry: loadRegistry(), now, illustrate });
  assert.deepEqual(illustrated, [copy.illustration.concept]);
  const article = parseArticleText(artifact.markdown, artifact.slug);
  assert.equal(
    article.data.hero.credit,
    'Photorealistic image generated with AI (recraft/recraft-v4.1-flash) for Intelleo Editorial. The people shown are fictional.',
  );
  assert.match(article.data.hero.alt, /^AI-generated photo: Two parallel beams/);
  assert.equal(artifact.image, image.toString('base64'));
  assert.doesNotThrow(() => artifactPaths(artifact));

  const fallback = await produceDraft(
    async ({ name }) =>
      name === 'write_article'
        ? copy
        : name === 'design_visuals'
          ? visuals
          : name === 'fact_check'
            ? passed
            : goodEditorial,
    brief,
    { corpus: [], registry: loadRegistry(), now, illustrate: async () => null },
  );
  assert.equal(
    parseArticleText(fallback.markdown, fallback.slug).data.hero.credit,
    'Title card by Intelleo Editorial.',
  );
});

test('a blocker only in the boxes or figures re-runs the architect, not the writer', async () => {
  const calls = [];
  let checked = 0;
  const run = async ({ name, data }) => {
    calls.push(name);
    if (name === 'write_article') return copy;
    if (name === 'design_visuals') {
      if (calls.filter((call) => call === 'design_visuals').length === 2)
        assert.deepEqual(data.feedback, ['The tldr overstates the guide.']);
      return visuals;
    }
    if (name === 'fact_check') return ++checked === 1 ? blocked('The tldr overstates the guide.', 'visuals') : passed;
    return goodEditorial;
  };
  const attempts = [];
  assert.ok(
    await produceDraft(run, brief, {
      corpus: [],
      registry: loadRegistry(),
      now,
      onAttempt: (entry) => attempts.push(entry),
    }),
  );
  assert.deepEqual(calls, [
    'write_article',
    'design_visuals',
    'fact_check',
    'editorial_review',
    'design_visuals',
    'fact_check',
  ]);
  // Each attempt is recorded with its draft, visuals and the paid checks' verdicts, for replay.
  assert.deepEqual(
    attempts.map(({ attempt, stage, passed }) => [attempt, stage, passed]),
    [
      [1, 'fact-check', false],
      [1, 'passed', true],
    ],
  );
  assert.equal(attempts[0].draft.title, copy.title);
  assert.equal(attempts[0].visuals.infoboxes.length, visuals.infoboxes.length);
  assert.equal(attempts[0].checks.facts.pass, false);
  assert.ok(attempts[1].checks.editorial.pass);
});

test('invalid boxes go back to the architect with the reason, three times an attempt, and four failed attempts give no article', async () => {
  const feedback = [];
  const run = async ({ name, data }) => {
    if (name === 'write_article') return copy;
    if (name === 'design_visuals') {
      feedback.push(data.feedback);
      return { ...visuals, infoboxes: [] };
    }
    assert.fail(`No ${name} call is expected for invalid boxes.`);
  };
  const attempts = [];
  assert.equal(
    await produceDraft(run, brief, {
      corpus: [],
      registry: loadRegistry(),
      now,
      onAttempt: (entry) => attempts.push(entry),
    }),
    null,
  );
  assert.equal(feedback.length, DRAFT_ATTEMPTS * VISUAL_TRIES);
  assert.deepEqual(attempts[0].visuals.infoboxes, [], 'the rejected proposal is recorded');
  assert.match(feedback[1][0], /requires these info boxes: tldr/);
});

test('title, description and answer lengths are reported with their counts', () => {
  const draft = { title: 'A fine headline here', description: 'Too short.', answer: 'x'.repeat(401) };
  assert.deepEqual(fieldProblems(draft), [
    'The description is 10 characters; use 50–155.',
    'The answer is 401 characters; use 120–400.',
  ]);
  assert.deepEqual(fieldProblems({ ...draft, description: 'd'.repeat(80), answer: 'a'.repeat(200) }), []);
});

test('a title or kicker outside the limits is patched in place, and goes back to the writer only if patching fails', async () => {
  const names = [];
  const asked = [];
  const run = async ({ name, data }) => {
    names.push(name);
    if (name === 'write_article') return { ...copy, kicker: 'Short' };
    if (name === 'patch_draft') {
      asked.push(data.fix);
      // Still too short, and a title change nobody asked for (ignored).
      return {
        fields: [
          { field: 'kicker', text: 'Tiny' },
          { field: 'title', text: 'Not asked for' },
        ],
        sections: [],
        paragraphs: [],
        claims: [],
      };
    }
    return assert.fail(`No ${name} call is expected.`);
  };
  assert.equal(await produceDraft(run, brief, { corpus: [], registry: loadRegistry(), now }), null);
  assert.deepEqual(
    names,
    Array(DRAFT_ATTEMPTS)
      .fill(['write_article', ...Array(PATCH_ROUNDS).fill('patch_draft')])
      .flat(),
  );
  assert.deepEqual(asked[0], [
    { problem: 'The kicker must be 8–60 characters, or left empty.', parts: [{ field: 'kicker' }] },
  ]);

  const fixed = [];
  const patching = async ({ name }) => {
    fixed.push(name);
    if (name === 'write_article') return { ...copy, kicker: 'Short' };
    if (name === 'patch_draft')
      return {
        fields: [{ field: 'kicker', text: 'For teams weighing agents' }],
        sections: [],
        paragraphs: [],
        claims: [],
      };
    if (name === 'design_visuals') return visuals;
    if (name === 'fact_check') return passed;
    return goodEditorial;
  };
  const repairs = [];
  const artifact = await produceDraft(patching, brief, {
    corpus: [],
    registry: loadRegistry(),
    now,
    onRepair: (entry) => repairs.push(entry),
  });
  assert.match(artifact.markdown, /^kicker: For teams weighing agents$/m);
  assert.deepEqual(fixed, ['write_article', 'patch_draft', 'design_visuals', 'fact_check', 'editorial_review']);
  assert.equal(repairs[0].stage, 'patch');
});

test('every other header stars the mascot, recorded for rotation, with a people scene as the fallback', async () => {
  const { mascotDay } = await import('../publishing/mascot.mjs');
  const DAY = 86_400_000;
  const mascotNow = [0, 1, 2].map((offset) => now + offset * DAY).find((value) => mascotDay(value));
  const otherNow = mascotNow + DAY;
  const run = async ({ name }) =>
    name === 'write_article'
      ? copy
      : name === 'design_visuals'
        ? visuals
        : name === 'fact_check'
          ? passed
          : goodEditorial;
  const image = await sharp({ create: { width: 1200, height: 630, channels: 3, background: '#654321' } })
    .webp()
    .toBuffer();
  const drawn = [];
  const drawMascot = async ({ concept, pose, band }) => {
    drawn.push([concept, pose.id, band.id]);
    return { image, model: 'MAI-Image-2.7-Flash' };
  };
  const illustrate = async () => ({ image, model: 'MAI-Image-2.7-Flash' });
  const context = { corpus: [], registry: loadRegistry(), illustrate, drawMascot };
  const freshBrief = { ...brief, eventAt: new Date(mascotNow - 3600000).toISOString() };

  const starring = parseArticleText(
    (await produceDraft(run, freshBrief, { ...context, now: mascotNow })).markdown,
    's',
  );
  assert.equal(drawn.length, 1);
  assert.deepEqual(starring.data.mascot, { pose: drawn[0][1], shirtBand: drawn[0][2] });
  assert.match(starring.data.hero.credit, /fictional brand character.*band on his shirt is invented/);
  assert.match(starring.data.hero.alt, /^Illustration of Intelleo, our lion mascot/);

  const fallback = parseArticleText(
    (await produceDraft(run, freshBrief, { ...context, now: mascotNow, drawMascot: async () => null })).markdown,
    's',
  );
  assert.equal(fallback.data.mascot, undefined);
  assert.match(fallback.data.hero.alt, /^AI-generated photo: /);

  const otherDay = parseArticleText(
    (
      await produceDraft(
        run,
        { ...brief, eventAt: new Date(otherNow - 3600000).toISOString(), dateEvidence: brief.dateEvidence },
        { ...context, now: otherNow },
      )
    ).markdown,
    's',
  );
  assert.equal(drawn.length, 1, 'the mascot is not drawn on other days');
  assert.equal(otherDay.data.mascot, undefined);
});

test('a desk edit is re-checked: structure must pass, the fact-check re-runs, and an override is recorded', async () => {
  const { reviewEdit, markReviewed, overrideFactCheck } = await import('../publishing/review.mjs');
  const run = async ({ name }) =>
    name === 'write_article'
      ? copy
      : name === 'design_visuals'
        ? visuals
        : name === 'fact_check'
          ? passed
          : goodEditorial;
  const artifact = await produceDraft(run, brief, { corpus: [], registry: loadRegistry(), now });
  const context = { corpus: [], registry: loadRegistry(), now };

  assert.match(
    markReviewed('---\ntitle: A\nreviewedBy: Someone\n---\nBody'),
    /^---\ntitle: A\nreviewedBy: Sandeep Sudheendra\n---\nBody$/,
  );
  assert.throws(() => markReviewed('No frontmatter'), /frontmatter/);

  const edited = artifact.markdown
    .replace(/^title: .*$/m, 'title: What the new test guide changes')
    .replace(/\n/g, '\r\n');
  let checked;
  const review = await reviewEdit(null, artifact, edited, {
    ...context,
    factCheck: async (_run, draft) => {
      checked = draft;
      return { pass: true, blockers: [], proseBlockers: [] };
    },
  });
  assert.equal(checked.title, 'What the new test guide changes');
  assert.equal(checked.figures.length, 1, 'figures from the original draft are fact-checked with the edit');
  const page = parseArticleText(review.artifact.markdown, 'x.md');
  assert.equal(page.data.reviewedBy, 'Sandeep Sudheendra');
  assert.notEqual(review.artifact.digest, artifact.digest);
  assert.doesNotThrow(() => artifactPaths(review.artifact));

  const objection = await reviewEdit(null, artifact, edited, {
    ...context,
    factCheck: async () => ({ pass: false, blockers: ['Unsupported.'], proseBlockers: ['Unsupported.'] }),
  });
  assert.throws(() => artifactPaths(objection.artifact), /intact/);
  assert.doesNotThrow(
    () => artifactPaths(objection.artifact, { verified: false }),
    'a held draft can still be previewed',
  );
  assert.doesNotThrow(() =>
    artifactPaths(overrideFactCheck(objection.artifact, { reason: 'The claim is in the cited guide.' })),
  );

  await assert.rejects(
    reviewEdit(null, artifact, artifact.markdown.replace(artifact.hero.src, '/images/editorial/other.webp'), context),
    /hero image/,
  );
  await assert.rejects(reviewEdit(null, artifact, artifact.markdown.replace(/^## .*$/gm, 'Plain line'), context), /H2/);
});

test('a draft for a later publish slot is dated for that slot, so the one-a-day rule counts the right day', async () => {
  const run = async ({ name }) =>
    name === 'write_article'
      ? copy
      : name === 'design_visuals'
        ? visuals
        : name === 'fact_check'
          ? passed
          : goodEditorial;
  // 2026-11-24 was launch day, with a limit of 3 (subjects.yaml dayLimits), so fill all three.
  const live = (n) => ({
    slug: `already-live-today-${n}`,
    body: 'x',
    data: {
      title: `Already live today ${n}`,
      answer: '',
      publishDate: new Date(now - 3600000 * n),
      cluster: 'ai',
      subject: 'use-case-discovery',
      sources: [],
      tags: [],
    },
  });
  const today = [live(1), live(2), live(3)];
  const blocked = await produceDraft(run, brief, { corpus: today, registry: loadRegistry(), now });
  assert.equal(blocked, null, 'dated today, it collides with the article already live');
  const slot = now + 86_400_000 - 3600000;
  const held = await produceDraft(run, brief, { corpus: today, registry: loadRegistry(), now, publishAt: slot });
  assert.ok(held);
  assert.equal(
    new Date(parseArticleText(held.markdown, 'x.md').data.publishDate).toISOString(),
    new Date(slot).toISOString(),
  );
});

test('a fact-check blocker that names its paragraph is patched there and rechecked, without a new draft', async () => {
  const paragraphs = bodyParagraphs(copy.body);
  const calls = [];
  const factData = [];
  let editorialData;
  const run = async ({ name, data }) => {
    calls.push(name);
    if (name === 'write_article') return copy;
    if (name === 'design_visuals') return visuals;
    if (name === 'editorial_review') {
      editorialData = data;
      return goodEditorial;
    }
    if (name === 'patch_draft') {
      assert.deepEqual(data.fix, [{ problem: 'Paragraph 2 overstates the gain.', parts: [{ paragraph: 2 }] }]);
      return {
        fields: [],
        sections: [],
        paragraphs: [
          { paragraph: 2, text: `${paragraphs[1]} Ai2 reports this.` },
          { paragraph: 1, text: 'Not asked for.' },
        ],
        claims: [],
      };
    }
    assert.equal(name, 'fact_check');
    factData.push(data);
    return factData.length === 1
      ? {
          pass: false,
          blockers: [{ issue: 'Paragraph 2 overstates the gain.', target: 'prose', paragraphs: [2] }],
          grounding: [],
          answerSupported: true,
        }
      : passed;
  };
  const artifact = await produceDraft(run, brief, { corpus: [], registry: loadRegistry(), now });
  assert.deepEqual(calls, [
    'write_article',
    'design_visuals',
    'fact_check',
    'editorial_review',
    'patch_draft',
    'fact_check',
    // A substantive revision is re-reviewed for coherence, even though the review passed before it.
    'editorial_review',
  ]);
  assert.match(artifact.markdown, /Ai2 reports this\./);
  assert.ok(artifact.markdown.includes(paragraphs[0]), 'paragraphs not asked for are kept');
  assert.deepEqual(factData[1].previousBlockers, ['Paragraph 2 overstates the gain.']);
  assert.deepEqual(factData[1].changedParagraphs, [2]);
  assert.equal(factData[0].previousBlockers, undefined);
  assert.deepEqual(editorialData.changedParagraphs, [2]);
  // The editorial review judges the draft against the question, the gaps and the sources' roles.
  assert.equal(editorialData.context.centralQuestion, brief.centralQuestion);
  assert.ok(Array.isArray(editorialData.context.sources));
});

test('fact-check blockers are patched while located and narrow, and rewritten when they run through the draft', () => {
  const at = (...paragraphs) => ({ issue: 'x', target: 'prose', paragraphs });
  assert.equal(factFix({ items: [at(2), at(0)] }, 10).kind, 'patch');
  assert.equal(factFix({ items: [at(1, 2, 3, 4, 5)] }, 10).kind, 'rewrite', 'half the paragraphs');
  assert.equal(factFix({ items: [at()] }, 10).kind, 'rewrite', 'a blocker about the whole article');
  assert.equal(factFix({ items: [at(42)] }, 10).kind, 'rewrite', 'a paragraph that does not exist');
  assert.equal(factFix({ items: [{ issue: 'box', target: 'visuals', paragraphs: [] }] }, 10).kind, 'visuals');
  assert.equal(factFix({ items: [] }, 10).kind, 'rewrite');
  assert.deepEqual(factIssues([at(0, 3)])[0].parts, [
    { field: 'title' },
    { field: 'kicker' },
    { field: 'description' },
    { field: 'answer' },
    { paragraph: 3 },
  ]);
});

test('when the fact-check never passes, the version with the fewest blockers is returned held, never approved', async () => {
  let checks = 0;
  const attempts = [];
  const run = async ({ name }) => {
    if (name === 'write_article') return copy;
    if (name === 'design_visuals') return visuals;
    if (name === 'editorial_review') return goodEditorial;
    assert.equal(name, 'fact_check');
    checks += 1;
    // Blockers about the whole article cannot be patched, so each attempt is a rewrite; the second has fewer.
    const issues = checks === 1 ? ['The framing overstates.', 'The answer generalises.'] : ['The framing overstates.'];
    return {
      pass: false,
      blockers: issues.map((issue) => ({ issue, target: 'prose', paragraphs: [] })),
      grounding: [],
      answerSupported: true,
    };
  };
  const artifact = await produceDraft(run, brief, {
    corpus: [],
    registry: loadRegistry(),
    now,
    onAttempt: (entry) => attempts.push(entry),
  });
  assert.equal(checks, DRAFT_ATTEMPTS);
  assert.deepEqual(
    [artifact.held, artifact.facts.pass, artifact.facts.blockers],
    [true, false, ['The framing overstates.']],
  );
  assert.throws(() => artifactPaths(artifact), /intact fact-check/, 'a held draft can never stage as verified');
  assert.equal(artifactPaths(artifact, { verified: false }).length, 3);
  assert.deepEqual(attempts.at(-1).stage, 'held');

  const failing = async ({ name }) =>
    name === 'write_article'
      ? copy
      : name === 'design_visuals'
        ? visuals
        : name === 'editorial_review'
          ? { ...goodEditorial, issues: [{ issue: 'Generic filler throughout.', paragraphs: [] }] }
          : passed;
  // A draft the editorial review never passes is held too, its objections listed as blockers for the desk.
  const near = await produceDraft(failing, brief, { corpus: [], registry: loadRegistry(), now });
  assert.deepEqual(
    [near.held, near.facts.pass, near.facts.blockers],
    [true, false, ['Editorial review: Generic filler throughout.']],
  );
  assert.throws(
    () => artifactPaths(near),
    /intact fact-check/,
    'an editorially failed draft can never stage as verified',
  );
});

test("the editorial review's objections become a held draft's blockers", () => {
  assert.deepEqual(editorialBlockers({ ...goodEditorial, pass: true }), []);
  assert.deepEqual(editorialBlockers({ pass: false, issues: ['Too vague.'], scores: goodEditorial.scores }), [
    'Editorial review: Too vague.',
  ]);
  // A review that names no issue failed on its scores: the low ones are named.
  assert.deepEqual(
    editorialBlockers({ pass: false, issues: [], scores: { ...goodEditorial.scores, depth: 2, insight: 1 } }),
    ['Editorial review: The review scored depth, insight below target.'],
  );
});

test('too few inline citations names every section, so a patch can add links instead of ending the attempt', () => {
  const body = copy.body.replace(/\[([^\]]+)\]\(https?:[^)]+\)/g, '$1');
  const issues = proseIssues({ ...copy, body }, brief, {
    publishDate: new Date(now).toISOString(),
    allowedInternal: ['/topics/ml'],
  });
  const issue = issues.find(({ message }) => /inline citations/.test(message));
  assert.deepEqual(issue.parts, [
    { section: 'What changed in the guide?' },
    { section: 'How should teams reproduce results?' },
  ]);
});

test('an editorial issue that names its paragraph is patched there and re-reviewed, without a new draft', async () => {
  const paragraphs = bodyParagraphs(copy.body);
  const calls = [];
  const reviews = [];
  const factData = [];
  const run = async ({ name, data }) => {
    calls.push(name);
    if (name === 'write_article') return copy;
    if (name === 'design_visuals') return visuals;
    if (name === 'fact_check') {
      factData.push(data);
      return passed;
    }
    if (name === 'patch_draft') {
      assert.deepEqual(data.fix, [
        { problem: 'Paragraph 3 leaves two cost figures unreconciled.', parts: [{ paragraph: 3 }] },
      ]);
      return {
        fields: [],
        sections: [],
        paragraphs: [{ paragraph: 3, text: `${paragraphs[2]} The figures measure different things.` }],
        claims: [],
      };
    }
    assert.equal(name, 'editorial_review');
    reviews.push(data);
    return reviews.length === 1
      ? { ...goodEditorial, issues: [{ issue: 'Paragraph 3 leaves two cost figures unreconciled.', paragraphs: [3] }] }
      : goodEditorial;
  };
  const artifact = await produceDraft(run, brief, { corpus: [], registry: loadRegistry(), now });
  assert.deepEqual(calls, [
    'write_article',
    'design_visuals',
    'fact_check',
    'editorial_review',
    'patch_draft',
    'fact_check',
    'editorial_review',
  ]);
  assert.match(artifact.markdown, /The figures measure different things\./);
  // The reviewer sees numbered paragraphs, and the re-review is told what it found and what changed.
  assert.deepEqual(reviews[0].paragraphs[0], { n: 1, text: paragraphs[0] });
  assert.deepEqual(
    [reviews[1].previousIssues, reviews[1].changedParagraphs],
    [['Paragraph 3 leaves two cost figures unreconciled.'], [3]],
  );
  // The patch is fact-checked too, even though the facts passed before it.
  assert.deepEqual([factData[1].previousBlockers, factData[1].changedParagraphs], [[], [3]]);
});

test('editorial issues are patched with the fact-check blockers, and rewritten when they concern the whole draft', () => {
  const failedFacts = { pass: false, items: [{ issue: 'f', target: 'prose', paragraphs: [2] }] };
  const passedFacts = { pass: true, items: [] };
  const review = (paragraphs, scores = goodEditorial.scores) => ({
    pass: false,
    scores,
    items: [{ issue: 'e', paragraphs }],
  });
  const fix = draftFix(failedFacts, review([0]), 10);
  assert.equal(fix.kind, 'patch');
  assert.deepEqual(
    fix.prose.map(({ issue }) => issue),
    ['f', 'e'],
  );
  assert.equal(draftFix(passedFacts, review([]), 10).kind, 'rewrite', 'an issue about the whole article');
  assert.equal(
    draftFix(passedFacts, review([3], { ...goodEditorial.scores, narrative: 2 }), 10).kind,
    'rewrite',
    'a dimension scored 2 or below',
  );
  assert.equal(
    draftFix(passedFacts, { pass: false, scores: { ...goodEditorial.scores, accessibility: 3 }, items: [] }, 10).kind,
    'rewrite',
    'low scores, no issue named',
  );
  assert.equal(draftFix(failedFacts, { ...goodEditorial, pass: true, items: [] }, 10).kind, 'patch');
});
