import test from 'node:test';
import assert from 'node:assert/strict';
import {
  arxivId,
  fetchArxivPaper,
  licenseOf,
  mathText,
  paperExcerpts,
  parseAbstractPage,
  parsePaperHtml,
  requestQueue,
} from '../publishing/arxiv.mjs';

const now = Date.parse('2026-12-09T09:00:00Z');
const lorem = (topic, n = 1) =>
  Array.from(
    { length: n },
    (_, i) => `This synthetic sentence ${i + 1} describes the ${topic} of the example paper in enough words to count.`,
  ).join(' ');

// Synthetic pages in the shape arXiv serves (no real paper text).
const ABSTRACT_PAGE = `<html><head>
  <meta name="citation_title" content="A Synthetic Benchmark for Testing Paper Readers">
  <meta name="citation_date" content="2026/12/03">
  <meta name="citation_arxiv_id" content="2612.00001">
  <meta name="citation_abstract" content="${lorem('abstract', 2)}">
</head><body>
  <div class="abs-license"><a href="http://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a></div>
  <div class="submission-history"><b>[v1]</b> Wed, 3 Dec 2026 <b>[v2]</b> Mon, 8 Dec 2026</div>
</body></html>`;

const PAPER_HTML = `<html><body><nav>Skip to main content</nav><article class="ltx_document">
  <h1 class="ltx_title">A Synthetic Benchmark</h1>
  <div class="ltx_authors">Ada Example, Bo Sample</div>
  <div class="ltx_abstract"><h6>Abstract</h6><p class="ltx_p">${lorem('abstract copy')}</p></div>
  <section class="ltx_section"><h2>1 Introduction</h2><div class="ltx_para"><p class="ltx_p">${lorem('motivation', 2)}</p></div></section>
  <section class="ltx_section"><h2>4 Experiments</h2>
    <div class="ltx_para"><p class="ltx_p">${lorem('main result')} Accuracy rises to 81<math alttext="\\%"><mi>%</mi></math> with <math alttext="\\mathrm{k}=8"><mi>k</mi></math>.</p></div>
    <figure class="ltx_table"><figcaption>Table 1: Accuracy of each method on the synthetic benchmark.</figcaption>
      <table class="ltx_tabular"><tr><th>Method</th><th>Accuracy</th></tr><tr><td>Baseline</td><td>74.2</td></tr><tr><td>Ours</td><td>81.0</td></tr></table>
    </figure>
    <p class="ltx_p">Too short.</p>
  </section>
  <section class="ltx_bibliography"><h2>References</h2><p class="ltx_p">${lorem('reference list')}</p></section>
</article></body></html>`;

test('arXiv and Hugging Face paper URLs resolve to one arXiv ID; other URLs do not', () => {
  for (const url of [
    'https://arxiv.org/abs/2612.00001',
    'https://arxiv.org/abs/2612.00001v3',
    'https://arxiv.org/pdf/2612.00001.pdf',
    'https://www.arxiv.org/html/2612.00001v2/',
    'https://huggingface.co/papers/2612.00001',
    'https://export.arxiv.org/abs/2612.00001',
  ]) {
    assert.equal(arxivId(url), '2612.00001', url);
  }
  assert.equal(arxivId('https://arxiv.org/abs/cs/0112017v1'), 'cs/0112017');
  for (const url of [
    'https://arxiv.org/list/cs.AI/new',
    'https://huggingface.co/blog/qwen4',
    'https://example.org/abs/2612.00001',
    'not a url',
  ]) {
    assert.equal(arxivId(url), null, url);
  }
});

test('the abstract page gives the title, date, abstract, latest version and licence', () => {
  const meta = parseAbstractPage(ABSTRACT_PAGE, now);
  assert.deepEqual(
    { ...meta, abstract: meta.abstract.slice(0, 26) },
    {
      id: '2612.00001',
      title: 'A Synthetic Benchmark for Testing Paper Readers',
      abstract: 'This synthetic sentence 1 ',
      date: '2026-12-03T00:00:00.000Z',
      version: 2,
      license: 'cc-by-nc-sa',
      authors: [],
    },
  );
  assert.equal(licenseOf('http://arxiv.org/licenses/nonexclusive-distrib/1.0/'), 'arxiv');
  assert.equal(licenseOf('http://creativecommons.org/licenses/by/4.0/'), 'cc-by');
  assert.equal(licenseOf('http://creativecommons.org/publicdomain/zero/1.0/'), 'cc0');
  assert.equal(parseAbstractPage('<html><head><title>Not a paper</title></head></html>', now), null);
});

test('the paper text keeps sections, paragraphs, captions and table rows in order, without the bibliography', () => {
  const paper = parsePaperHtml(PAPER_HTML);
  const text = paper.passages.join('\n');
  assert.deepEqual(
    paper.passages.filter((line) => line.length < 70),
    [
      '1 Introduction',
      '4 Experiments',
      'Table 1: Accuracy of each method on the synthetic benchmark.',
      'Method | Accuracy',
      'Baseline | 74.2',
      'Ours | 81.0',
    ],
  );
  assert.match(text, /Accuracy rises to 81% with k=8\./, 'formulas read as their LaTeX, tidied');
  for (const gone of ['reference list', 'abstract copy', 'Ada Example', 'Skip to main', 'Too short'])
    assert.ok(!text.includes(gone), gone);
  assert.equal(paper.sections[paper.passages.indexOf('Ours | 81.0')], '4 Experiments');
  assert.equal(parsePaperHtml('<html><body><p>No paper here.</p></body></html>'), null);
  assert.equal(mathText('\\mathbf{x} \\leq 0.5 \\times n'), 'x ≤ 0.5 × n');
  assert.match(
    parsePaperHtml(PAPER_HTML.replace('alttext="\\%"', 'alttext="a<b"')).passages.join(' '),
    /81a<b with/,
    'a formula is text, never markup',
  );
});

test('the scorer sees the abstract, then the results, then the introduction', () => {
  const paper = parsePaperHtml(PAPER_HTML);
  const excerpts = paperExcerpts('The abstract of the paper, long enough to be kept as an excerpt.', paper);
  assert.match(excerpts[0], /^The abstract/);
  assert.match(excerpts[1], /main result/);
  assert.match(excerpts[2], /motivation/);
  assert.ok(excerpts.every((line) => line.length <= 380 && !line.includes(' | ')));
});

test('a paper is read in full through the arXiv queue, and left out when it has no HTML rendering', async () => {
  const requested = [];
  const page = (body, status = 200) => ({
    ok: status === 200,
    status,
    headers: new Map([['content-type', 'text/html; charset=utf-8']]),
    text: async () => body,
  });
  const get = async (url) => {
    requested.push(url);
    return url.includes('/abs/') ? page(ABSTRACT_PAGE) : page(PAPER_HTML);
  };
  const queued = [];
  const queue = (task) => {
    queued.push(true);
    return task();
  };
  const source = await fetchArxivPaper('2612.00001', { now, get, permitted: async () => true, queue, log: () => {} });
  assert.deepEqual(requested, ['https://arxiv.org/abs/2612.00001', 'https://arxiv.org/html/2612.00001']);
  assert.equal(queued.length, 2, 'both requests wait their turn');
  assert.deepEqual(
    [source.url, source.publisher, source.type, source.date],
    ['https://arxiv.org/abs/2612.00001', 'arXiv', 'primary', '2026-12-03T00:00:00.000Z'],
  );
  assert.deepEqual(source.paper, { id: '2612.00001', version: 2, license: 'cc-by-nc-sa', authors: [], figures: [] });
  assert.match(
    source.passages[0],
    /^This synthetic sentence 1 describes the abstract/,
    'the abstract leads the full text',
  );
  assert.ok(source.passages.includes('Ours | 81.0'));

  const missing = async (url) => (url.includes('/abs/') ? page(ABSTRACT_PAGE) : page('Not found', 404));
  const notes = [];
  assert.equal(
    await fetchArxivPaper('2612.00001', {
      now,
      get: missing,
      permitted: async () => true,
      queue,
      log: (line) => notes.push(line),
    }),
    null,
  );
  assert.match(notes[0], /no full text/);
  assert.equal(
    await fetchArxivPaper('2612.00001', { now, get, permitted: async () => false, queue, log: () => {} }),
    null,
    'robots.txt is respected',
  );
});

test('arXiv requests start at least the crawl delay apart, one at a time', async () => {
  let clock = 1_000;
  const waits = [];
  const queue = requestQueue(15_000, {
    clock: () => clock,
    sleep: async (ms) => {
      waits.push(ms);
      clock += ms;
    },
  });
  const starts = [];
  const task = (cost) => async () => {
    starts.push(clock);
    clock += cost;
  };
  await Promise.allSettled([
    queue(task(2_000)),
    queue(task(500)),
    queue(async () => {
      throw new Error('down');
    }),
    queue(task(0)),
  ]);
  assert.deepEqual(starts, [1_000, 16_000, 46_000]);
  assert.deepEqual(waits, [13_000, 14_500, 15_000]);
});
