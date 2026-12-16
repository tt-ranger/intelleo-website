import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import sharp from 'sharp';
import { checkReaderBrief, needsMet, assessHero } from '../publishing/sufficiency.mjs';
import { singleComposition, supportPlan } from '../publishing/pipeline.mjs';
import {
  expandPaperFigures,
  figureCredits,
  placeFigures,
  readerIssues,
  validateMarkdown,
} from '../publishing/article.mjs';
import {
  authorsShort,
  figureCredit,
  preparePaperFigures,
  reusable,
  toArticleWebp,
} from '../publishing/paper-figures.mjs';
import { digestPassages, sourceProblems } from '../publishing/coherence.mjs';
import { parsePaperHtml } from '../publishing/arxiv.mjs';
import { checkSources } from '../lib/checks.mjs';

const RESULT =
  'Every agent scored lower on the hidden tasks than on the visible ones, dropping between 8.1% and 20.4% in score.';
const METHOD =
  'Each agent was given twelve hours to improve a working solution to a research problem in one of several fields.';
const CORE =
  'Agents improved what they could measure but their gains often failed to carry over to data they had not seen.';
const EXAMPLE = 'Gemini 4 Argon raised its visible score from 41 to 55 while its hidden score fell from 40 to 37.';
const PLACE =
  'Unlike earlier benchmarks that test a single domain, RSI-Exam spans tasks across many scientific domains.';
const CAVEAT =
  'The benchmark measures improvement of a given method, not an AI system rewriting its own code or weights.';
const hero = {
  id: 0,
  title: 'RSI-Exam',
  publisher: 'arXiv',
  kind: 'primary',
  date: '2026-12-01T00:00:00.000Z',
  url: 'https://arxiv.org/abs/2612.12838',
  excerpts: [],
  passages: [
    CORE,
    METHOD,
    RESULT,
    EXAMPLE,
    PLACE,
    CAVEAT,
    'A second result: the strongest agent closed 30% of the gap to the expert solution on hidden data.',
  ],
  paper: {
    id: '2612.12838',
    version: 1,
    license: 'cc-by',
    authors: ['Mei Lee', 'Tom Park', 'Ana Ruiz'],
    figures: [
      {
        number: 2,
        caption: 'Leaderboard of agents on hidden tasks.',
        src: 'https://arxiv.org/html/2612.12838v1/leaderboard.png',
        panels: 1,
      },
    ],
  },
};
const point = (text, quote = text) => ({ text, quote });
const proposal = (overrides = {}) => ({
  concept: {
    term: 'recursive self-improvement',
    plain: 'An AI that improves itself.',
    definedInSource: false,
    quote: '',
  },
  testedPart: 'Whether an agent can improve a working method so the gain holds on unseen data.',
  coreFinding: point('Agents improved what they could measure, not what mattered.', CORE),
  example: point('One agent rose on visible tasks and fell on hidden ones.', EXAMPLE),
  method: [point('Twelve hours to improve a working solution.', METHOD)],
  results: [
    point('Every agent did worse on hidden tasks, by 8.1% to 20.4%.', RESULT),
    point('The best agent closed 30% of the gap.', hero.passages[6]),
  ],
  place: point('It spans many domains.', PLACE),
  caveat: point('It tests one step of self-improvement.', CAVEAT),
  figures: [
    { number: 2, why: 'The leaderboard.' },
    { number: 9, why: 'Not in the paper.' },
  ],
  needs: [],
  ...overrides,
});

test('the reader brief keeps only verified quotes, known figures, and turns an undefined concept into a need', () => {
  const checked = checkReaderBrief(
    proposal({ caveat: point('Made up caveat here.', 'a sentence the paper never contained at all') }),
    hero,
  );
  assert.equal(checked.brief.caveat, null, 'an unverified point is emptied');
  assert.match(checked.dropped.join(), /caveat/);
  assert.deepEqual(
    checked.brief.figures.map(({ number }) => number),
    [2],
    'a figure the paper does not have is dropped',
  );
  assert.equal(checked.brief.needs.length, 1);
  assert.match(checked.brief.needs[0].need, /plain-language definition of recursive self-improvement/);
  assert.equal(checked.brief.needs[0].essential, false);
  assert.equal(checked.verdict, 'needs-support');
  assert.ok(checked.quotes.includes(RESULT), 'verified quotes are returned for keeping in front of the writer');
});

test('the verdict: sufficient with substance and nothing missing, insufficient without two results', () => {
  const defined = {
    term: 'recursive self-improvement',
    plain: 'An AI that improves itself.',
    definedInSource: true,
    quote: CAVEAT,
  };
  assert.equal(checkReaderBrief(proposal({ concept: defined }), hero).verdict, 'sufficient');
  assert.equal(
    checkReaderBrief(proposal({ concept: defined, results: [proposal().results[0]] }), hero).verdict,
    'insufficient',
  );
  assert.equal(
    checkReaderBrief(
      proposal({ concept: defined, coreFinding: point('Unverified.', 'not in the paper at all, anywhere') }),
      hero,
    ).verdict,
    'insufficient',
  );
});

test('support must fill every essential need, and save an insufficient hero', () => {
  const needs = [
    { need: 'A definition', essential: false },
    { need: 'The original paper', essential: true },
  ];
  assert.deepEqual(needsMet({ verdict: 'needs-support', brief: { needs } }, [1]).ok, true);
  assert.deepEqual(needsMet({ verdict: 'needs-support', brief: { needs } }, [0]).ok, false);
  assert.deepEqual(needsMet({ verdict: 'insufficient', brief: { needs: [needs[0]] } }, []).ok, false);
  assert.deepEqual(
    needsMet({ verdict: 'needs-support', brief: { needs: [needs[0]] } }, []).ok,
    true,
    'a missing nice-to-have does not block',
  );
});

test('routing: a sufficient primary hero goes alone; a secondary hero must find its original', () => {
  const sufficient = { verdict: 'sufficient', brief: { needs: [] } };
  assert.deepEqual(supportPlan(sufficient, hero), {
    verdict: 'sufficient',
    needs: [],
    route: 'single',
    standAlone: true,
  });
  assert.equal(
    supportPlan(sufficient, hero, { mustInclude: [{ url: 'x' }] }).route,
    'search',
    "an editor's sources are composed in",
  );
  const secondary = supportPlan(sufficient, {
    ...hero,
    kind: 'independent',
    title: 'A blog post about RSI-Exam results',
  });
  assert.equal(secondary.route, 'search');
  assert.equal(secondary.needs[0].essential, true);
  assert.equal(secondary.standAlone, false);
  const optional = supportPlan(
    { verdict: 'needs-support', brief: { needs: [{ need: 'A definition', essential: false }] } },
    hero,
  );
  assert.deepEqual(
    [optional.route, optional.standAlone],
    ['search', true],
    'with only optional needs, the hero may still go alone',
  );
  const single = singleComposition(hero);
  assert.deepEqual(single.sources, [hero]);
  assert.deepEqual(sourceProblems(single.sources, { basis: 'single' }), []);
  assert.match(
    sourceProblems(single.sources).join(),
    /three are needed/,
    'without a basis, three sources are still needed',
  );
});

test('the reader brief is written from the digest, results before related work', async () => {
  let seen;
  const run = async ({ data, name }) => {
    seen = { data, name };
    return proposal();
  };
  const result = await assessHero(run, hero, {
    centralQuestion: 'Can agents improve research methods?',
    concept: 'RSI',
  });
  assert.equal(seen.name, 'reader_brief');
  assert.deepEqual(seen.data.figures, [{ number: 2, caption: 'Leaderboard of agents on hidden tasks.' }]);
  assert.equal(result.verdict, 'needs-support');
  const lines = [
    'Abstract text that is long enough to be a passage of the paper here.',
    '1 Introduction',
    'Intro text.',
    '2 Related Work',
    'Related work text that is very long.'.repeat(10),
    '4 Results',
    'Results text with the key finding.',
  ];
  const digest = digestPassages({ passages: lines, paper: {} }, { budget: 160 });
  assert.ok(digest.includes('Results text with the key finding.'));
  assert.ok(!digest.includes(lines[4]), 'related work is read last');
});

test("reader checks: no machinery words, few numbers, and the brief's results in the text", () => {
  const brief = { template: 'explained', readerBrief: checkReaderBrief(proposal(), hero).brief };
  const body = (text) => ({
    body: `## What is it?\n\n${text}\n\n## What did they find?\n\nA finding.\n\n## How?\n\nA test.\n\n## Results?\n\nResults.`,
    description: 'x',
    answer: 'y',
  });
  const meta = readerIssues(body('The supplied sources show agents falter by 8.1% and 30% of the gap.'), brief);
  assert.match(meta.map(({ message }) => message).join(), /supplied sources/);
  const crowded = readerIssues(
    body('Scores of 8.1, 20.4, 30, 41, 55, 40, 37, 12, 19, 77, 64 and 91 were seen on GPT-5 and Qwen3 in 2026.'),
    brief,
  );
  assert.match(
    crowded.map(({ message }) => message).join(),
    /uses 9 numbers beyond the key results.*Keep the key results' numbers \(8\.1, 20\.4, 30\)/,
  );
  const kept = readerIssues(
    body('Agents fell 8.1% to 20.4%, closing 30% of the gap; others scored 41, 55, 40, 37, 12, 19, 77 and 64.'),
    brief,
  );
  assert.ok(
    !kept.some(({ message }) => /numbers beyond/.test(message)),
    "the key results' numbers do not count against the budget",
  );
  const missing = readerIssues(body('Agents did worse on hidden tasks.'), brief);
  assert.ok(
    missing.some(({ message, parts }) => /result 1/.test(message) && parts[0].section === 'Results?'),
    'a missing result is patched in its section',
  );
  assert.equal(readerIssues(body('Agents fell 8.1% to 20.4%, and the best closed 30% of the gap.'), brief).length, 0);
  assert.equal(
    readerIssues(body('Many numbers: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10.'), {
      readerBrief: brief.readerBrief,
      template: 'playbook',
    }).length,
    0,
    'only an explained article is held to the reader rules',
  );
});

test('an article on one or two sources cites each of them; otherwise three', () => {
  const one = [{ url: 'https://arxiv.org/abs/1', kind: 'primary' }];
  assert.doesNotThrow(() => validateMarkdown('See [the paper](https://arxiv.org/abs/1).', one, []));
  assert.throws(() => validateMarkdown('No links.', one, []), /all its source/);
  const three = [...one, { url: 'https://b.org', kind: 'independent' }, { url: 'https://c.org', kind: 'independent' }];
  assert.throws(
    () => validateMarkdown('See [the paper](https://arxiv.org/abs/1) and [b](https://b.org).', three, []),
    /three inline citations/,
  );
});

test("a paper's figures: reused with file and credit, redrawn as their spec, and credited in the caption and frontmatter", () => {
  const prepared = [
    {
      ref: 2,
      mode: 'reused',
      caption: 'Leaderboard.',
      file: '.editorial/paper-figures/2612.12838v1-figure-2.webp',
      credit: figureCredit(hero, 2, 'reused'),
      license: 'cc-by',
      alt: 'Bar chart of agent scores.',
    },
    {
      ref: 3,
      mode: 'redrawn',
      caption: 'Scores.',
      credit: figureCredit(hero, 3, 'redrawn'),
      license: 'arxiv',
      spec: {
        kind: 'paired',
        title: 'Visible vs hidden',
        caption: 'Drawn caption long enough.',
        alt: 'Paired bars of scores.',
        units: 'points',
        columns: ['Visible', 'Hidden'],
        items: [],
      },
    },
  ];
  const [reused, redrawn, plain] = expandPaperFigures(
    [
      {
        kind: 'paper',
        ref: 2,
        title: 'Who came out on top',
        caption: 'The leaderboard on hidden tasks.',
        alt: '',
        placement: 4,
      },
      { kind: 'paper', ref: 3, title: '', caption: 'Every agent fell on hidden tasks.', alt: '', placement: 2 },
      {
        kind: 'flow',
        ref: 0,
        title: 'Steps',
        caption: 'How the test ran, step by step.',
        alt: 'Two steps of the test.',
        placement: 3,
      },
    ],
    prepared,
  );
  assert.deepEqual(
    [reused.kind, reused.file, reused.alt, reused.placement],
    ['paper', prepared[0].file, 'Bar chart of agent scores.', 4],
  );
  assert.deepEqual(
    [redrawn.kind, redrawn.title, redrawn.caption, redrawn.placement],
    ['paired', 'Visible vs hidden', 'Every agent fell on hidden tasks.', 2],
  );
  assert.equal(redrawn.credit, 'Redrawn from Figure 3 of Lee et al., “RSI-Exam” (arXiv:2612.12838v1).');
  assert.equal('ref' in plain, false);
  assert.equal(reused.credit, 'Figure 2 from Lee et al., “RSI-Exam” (arXiv:2612.12838v1), CC BY 4.0.');
  const credits = figureCredits([reused, redrawn, plain], 'rsi-exam');
  assert.deepEqual(
    credits.map(({ src, mode }) => [src, mode]),
    [
      ['/images/editorial/rsi-exam-figure-1.webp', 'reused'],
      ['/images/editorial/rsi-exam-figure-2.webp', 'redrawn'],
    ],
  );
  const body = placeFigures(
    '## One\n\nText.\n\n{{figure-1}}\n\n## Two\n\n{{figure-2}}\n\n{{figure-3}}',
    [reused, redrawn, plain],
    'rsi-exam',
  );
  assert.match(body, /\*Figure 1: The leaderboard on hidden tasks\. Figure 2 from Lee et al\./);
  const article = {
    data: {
      basis: 'single',
      sources: [{ url: hero.url, publisher: 'arXiv', date: hero.date }],
      figureCredits: credits,
    },
    body,
  };
  assert.deepEqual(checkSources(article), []);
  assert.match(
    checkSources({ ...article, data: { ...article.data, basis: undefined } })
      .map(({ message }) => message)
      .join(),
    /minimum is 3/,
  );
  const uncredited = body.replace('Figure 2 from Lee', 'Figure 2 by someone');
  assert.match(
    checkSources({ ...article, body: uncredited })
      .map(({ code }) => code)
      .join(),
    /figure-credit/,
  );
});

test('licences, author lines and the image limits', async () => {
  assert.deepEqual(['cc-by', 'cc-by-sa', 'cc-by-nd', 'cc0', 'cc-by-nc-sa', 'arxiv'].map(reusable), [
    true,
    true,
    true,
    true,
    false,
    false,
  ]);
  assert.deepEqual(
    [authorsShort([]), authorsShort(['Mei Lee']), authorsShort(['Mei Lee', 'Tom Park'])],
    ['the authors', 'Lee', 'Lee and Park'],
  );
  const wide = await sharp({
    create: { width: 2400, height: 1000, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .png()
    .toBuffer();
  const ready = await toArticleWebp(wide);
  const meta = await sharp(ready.webp).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height, meta.hasAlpha], ['webp', 1200, 500, false]);
  const tall = await sharp({ create: { width: 600, height: 1200, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();
  assert.equal(await toArticleWebp(tall), null, 'a figure taller than 1400px at article width is not reused');
});

test("an openly licensed paper's figure is reused after a legibility check; otherwise redrawn from values the text states", async () => {
  const image = await sharp({ create: { width: 1600, height: 800, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();
  const calls = [];
  const dir = '.editorial/paper-figures';
  const file = `${dir}/2612.12838v1-figure-2.webp`;
  const existed = existsSync(file);
  const run = async ({ name, images }) => {
    calls.push({ name, images: images.length });
    if (name === 'figure_legible')
      return {
        legible: true,
        matchesCaption: true,
        alt: 'Bar chart of agent scores on hidden tasks.',
        reason: 'clear',
      };
    if (name === 'figure_faithful') return { faithful: true, reason: 'same message' };
    return {
      usable: true,
      kind: 'chart',
      title: 'Hidden scores',
      caption: 'Every agent scored lower on tasks it had not seen.',
      alt: 'Bar chart of two scores.',
      units: 'points',
      columns: [],
      reference: { label: '', value: 0, excerpt: '' },
      items: [
        { label: 'Visible score', detail: '', cells: [], value: 55, value2: 0, excerpt: EXAMPLE },
        { label: 'Hidden score', detail: '', cells: [], value: 37, value2: 0, excerpt: EXAMPLE },
        {
          label: 'Read off the image',
          detail: '',
          cells: [],
          value: 61,
          value2: 0,
          excerpt: 'a value only the picture shows, not the text',
        },
      ],
    };
  };
  const fetchImage = async () => image;
  const chosen = [{ number: 2, why: 'The leaderboard.' }];
  try {
    const reusedRun = await preparePaperFigures(run, hero, chosen, { fetchImage });
    assert.deepEqual(
      reusedRun.figures.map(({ mode, file: path }) => [mode, path]),
      [['reused', file]],
    );
    assert.ok(existsSync(file));
    assert.deepEqual(
      calls.map(({ name }) => name),
      ['figure_legible'],
    );

    calls.length = 0;
    const closed = { ...hero, paper: { ...hero.paper, license: 'arxiv' } };
    const redrawn = await preparePaperFigures(run, closed, chosen, { fetchImage });
    assert.deepEqual(
      calls.map(({ name, images }) => [name, images]),
      [
        ['figure_redraw', 1],
        ['figure_faithful', 2],
      ],
    );
    const [figure] = redrawn.figures;
    assert.equal(figure.mode, 'redrawn');
    assert.deepEqual(
      figure.spec.items.map(({ value }) => value),
      [55, 37],
      'a value the text does not state is dropped',
    );
    assert.match(figure.credit, /^Redrawn from Figure 2 of Lee et al\./);
    assert.deepEqual(redrawn.quotes, [EXAMPLE, EXAMPLE]);

    const none = await preparePaperFigures(run, hero, chosen, { fetchImage: async () => null });
    assert.deepEqual([none.figures.length, none.notes.length], [0, 1]);
  } finally {
    if (!existed) rmSync(file, { force: true });
  }
});

test("the paper's HTML gives its numbered figures with absolute image URLs", () => {
  const html = `<html><body><article class="ltx_document"><section class="ltx_section"><h2>4 Results</h2>
    <div class="ltx_para"><p class="ltx_p">${'Results are described here in enough words to be kept as a passage. '.repeat(3)}</p></div>
    <figure class="ltx_figure"><img src="2612.12838v1/leaderboard.png"><figcaption>Figure 2: Leaderboard of agents on hidden tasks.</figcaption></figure>
  </section></article></body></html>`;
  const paper = parsePaperHtml(html, { base: 'https://arxiv.org/html/2612.12838' });
  assert.deepEqual(
    paper.figures.map(({ number, src }) => [number, src]),
    [[2, 'https://arxiv.org/html/2612.12838v1/leaderboard.png']],
  );
});
