/**
 * The general-reader pipeline (docs/refactoring/Article Writing Improvement PLAN.md): one style guide, the extended
 * reader brief, narrative outlines, the story template, the seven-dimension review, defect routing, issue classes and
 * the evaluation tooling. Model calls are mocked; nothing here spends or publishes.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listPublished, loadRegistry, parseArticleText } from '../lib/articles.mjs';
import { checkInternalLinks, checkSubstance, checkTemplateIntegrity } from '../lib/checks.mjs';
import {
  betterRevision,
  checkOutline,
  classifyIssue,
  DEFAULT_OUTLINE,
  draftFix,
  openIssues,
  prioritisedFix,
  produceDraft,
  readerIssues,
  revisionRank,
  routeIssue,
  syncLedger,
  verifyFactually,
} from '../publishing/article.mjs';
import { reviewEditorial } from '../publishing/editorial.mjs';
import { comparisonProblems, repairFigures, validateFigures } from '../publishing/figures.mjs';
import { headerProblems } from '../publishing/headers.mjs';
import { repairInfoboxes, validateInfoboxes } from '../publishing/infoboxes.mjs';
import { internalPaths, reviewEdit, reviewPublishedEdit } from '../publishing/review.mjs';
import { STYLE_GUIDE } from '../publishing/style-guide.mjs';
import { checkReaderBrief, numberContextProblems, supports } from '../publishing/sufficiency.mjs';
import { draftIssues, issueList, issueRecords } from '../desk/catalog.mjs';
import {
  blindPair,
  compareRun,
  currentBrief,
  EVALUATION_CASES,
  evaluationSet,
  monitorReport,
  reviewSheet,
} from '../publishing/evaluation.mjs';
import { templateWords, TEMPLATES } from '../../shared/content-types.mjs';

const now = Date.parse('2026-11-24T09:00:00Z');
const FINDING = 'The independent reviewer reproduced 38 of 40 published runs within one point of the original score.';
const sources = [
  {
    id: 0,
    url: 'https://lab.example.com/guide',
    title: 'Evaluation guide',
    publisher: 'Example Lab',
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
    excerpts: [
      FINDING,
      'The independent reviewer reproduced the public protocol and documented the required configuration.',
    ],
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
const readerBrief = {
  concept: { term: 'reproducibility', plain: 'Getting the same result twice.', definedInSource: false, quote: '' },
  testedPart: 'Whether the published runs can be repeated by someone else.',
  coreFinding: null,
  example: null,
  method: [],
  results: [],
  place: null,
  caveat: null,
  figures: [],
  readerQuestion: 'If someone else runs the same test, do they get the same answer?',
  whyItMatters: 'A score nobody can repeat says little.',
  openingExample: { text: 'A reviewer reran the guide on their own machines.', quote: sources[1].excerpts[1] },
  priorUnderstanding: '',
  newUnderstanding: 'Most published runs can be repeated when the configuration is recorded.',
  essentialEvidence: [
    {
      text: 'The reviewer reproduced 38 of 40 runs within one point.',
      quote: FINDING,
      unit: 'runs',
      denominator: '40 published runs',
      scope: 'the published runs',
      attribution: 'the independent reviewer',
    },
  ],
  limitations: [],
  originalInsight: 'Recording the configuration is what makes a score repeatable.',
  omit: [],
};
const brief = {
  title: 'Can a published evaluation be repeated?',
  format: 'news',
  cluster: 'ml',
  subject: 'model-evaluation',
  eventId: 'idevent12345678',
  lead: sources[0],
  sources,
  eventAt: '2026-11-24T07:00:00Z',
  dateEvidence: sources[0].excerpts[0],
  template: 'story',
  outline: DEFAULT_OUTLINE.map((beat) => ({ ...beat })),
  readerBrief,
  dossier: [],
};
const sentence =
  'A reviewer took the published guide and reran it on separate machines, recording every setting next to the output. ';
// The finding in the writer's own words (copying the source's sentence unquoted is rejected).
const REPORTED = 'In all, the reviewer repeated 38 of 40 published runs, each within a point of the original. ';
// The first section's text, with its citations.
const firstSection = (extra = '') =>
  `${sentence.repeat(10)}${extra}\n\nSee the [guide](${sources[0].url}) and the [reproduction](${sources[1].url}).`;
const body = (extra = '') =>
  `${sentence.repeat(4)}\n\n## Can someone else repeat the test?\n\n${firstSection(extra)}\n\n## What does it take?\n\n${sentence.repeat(10)}\n\nRead the [measurement notes](${sources[2].url}).`;
const claims = sources.map(({ id, excerpts }) => ({
  claim: excerpts.at(-1),
  consequential: false,
  evidence: [{ sourceId: id, excerpt: excerpts.at(-1) }],
}));
const copy = {
  body: body(),
  claims,
  answer:
    'An independent reviewer repeated the published evaluation and got the same scores, because every setting was written down next to the output.',
  description: 'An independent reviewer repeated a published evaluation and matched its scores almost exactly.',
  title: 'A published evaluation, repeated',
  kicker: '',
  tags: ['evaluation'],
  illustration: { concept: 'Two people at separate desks comparing printed results under warm afternoon light.' },
};
const goodEditorial = {
  centralFinding: 'Another team could repeat the evaluation because its settings were recorded.',
  missingBackground: [],
  repetition: [],
  scores: { opening: 4, accessibility: 4, depth: 4, narrative: 4, evidence: 5, insight: 4, concision: 4 },
  issues: [],
};
const passed = { pass: true, blockers: [] };

test('one style guide reaches every stage: planner, writer, architect, patcher and reviewer', async () => {
  const seen = {};
  const run = async ({ name, instructions }) => {
    seen[name] = instructions;
    if (name === 'write_article') return copy;
    if (name === 'patch_draft')
      return {
        fields: [],
        sections: [{ heading: 'Can someone else repeat the test?', text: firstSection(REPORTED) }],
        paragraphs: [],
        claims: [],
      };
    if (name === 'design_visuals') return { infoboxes: [], figures: [] };
    if (name === 'fact_check') return passed;
    return goodEditorial;
  };
  await produceDraft(run, brief, { corpus: [], registry: loadRegistry(), now });
  for (const name of ['write_article', 'patch_draft', 'design_visuals', 'editorial_review'])
    assert.ok(seen[name].includes(STYLE_GUIDE), name);
  assert.doesNotMatch(seen.write_article, /practitioner-focused|who should act/);
});

test('the reader brief keeps the new fields only when their quotes justify them', () => {
  const hero = { passages: [FINDING, sources[1].excerpts[1]] };
  const proposal = {
    concept: { term: 'reproducibility', plain: 'Getting the same result twice.', definedInSource: false, quote: '' },
    testedPart: 'Whether runs repeat.',
    coreFinding: { text: 'The reviewer reproduced 38 of 40 runs.', quote: FINDING },
    example: { text: 'A reviewer reran the guide on their own machines.', quote: sources[1].excerpts[1] },
    method: [{ text: 'The reviewer reran the published protocol.', quote: sources[1].excerpts[1] }],
    results: [
      { text: 'The reviewer reproduced 38 of 40 runs.', quote: FINDING },
      // In the source, but the number is not: the quote does not justify it.
      { text: 'The reviewer reproduced 39 of 40 runs.', quote: FINDING },
    ],
    place: null,
    caveat: null,
    figures: [],
    needs: [],
    readerQuestion: 'Do the runs repeat?',
    whyItMatters: 'Scores nobody can repeat say little.',
    openingExample: { text: 'A reviewer reran the guide on their own machines.', quote: sources[1].excerpts[1] },
    priorUnderstanding: '',
    newUnderstanding: 'Recorded settings make runs repeatable.',
    essentialEvidence: [
      { ...readerBrief.essentialEvidence[0] },
      // A number with no denominator, baseline, scope or attribution loses its meaning, so it is dropped.
      {
        text: 'The reviewer reproduced 38 runs.',
        quote: FINDING,
        unit: 'runs',
        denominator: '',
        baseline: '',
        scope: '',
        attribution: '',
      },
    ],
    limitations: [{ text: 'Only the published runs were tested by the reviewer.', quote: FINDING }],
    originalInsight: 'Recording settings is what makes a score repeatable.',
    omit: ['hardware details'],
  };
  const checked = checkReaderBrief(proposal, hero);
  assert.equal(checked.brief.results.length, 1);
  assert.match(checked.dropped.join('\n'), /39 of 40 runs.*does not justify/);
  assert.equal(checked.brief.essentialEvidence.length, 1);
  assert.equal(checked.brief.essentialEvidence[0].attribution, 'the independent reviewer');
  assert.match(checked.dropped.join('\n'), /reproduced 38 runs\. \(no scope, attribution\)/);
  assert.equal(checked.brief.openingExample.quote, sources[1].excerpts[1]);
  assert.deepEqual(checked.brief.omit, ['hardware details']);
  assert.ok(checked.quotes.includes(FINDING) && checked.quotes.includes(sources[1].excerpts[1]));
  assert.equal(new Set(checked.quotes).size, checked.quotes.length, 'each quote is kept once');
});

test('a quote supports a statement only with its numbers and a shared word', () => {
  assert.equal(supports(FINDING, 'Reviewers repeated 38 of 40 runs.'), true);
  assert.equal(supports(FINDING, 'About 95 percent of runs repeated.'), false, 'a number the quote does not give');
  assert.equal(supports(FINDING, 'Cats sleep often.'), false, 'nothing in common');
  assert.equal(supports('Accuracy rose to 37.6% on the test.', 'Accuracy reached about 38%.'), true, 'rounding');
  assert.deepEqual(numberContextProblems({ text: 'No numbers here.' }), []);
  assert.deepEqual(numberContextProblems({ text: 'Scores rose 12%.', unit: '%', scope: 'x', attribution: 'y' }), [
    'baseline or denominator',
  ]);
});

test('a narrative outline must open on the example and reach the finding, or the default progression is used', () => {
  const good = [
    { beat: 'example', purpose: 'The reviewer reruns the guide.' },
    { beat: 'concept', purpose: 'What repeating a test means.' },
    { beat: 'finding', purpose: 'Most runs repeat when settings are recorded.', heading: 'Did it repeat?' },
  ];
  assert.deepEqual(checkOutline(good), { outline: good, problems: [] });
  const backwards = checkOutline([good[2], good[1], good[0]]);
  assert.deepEqual(backwards.problems, ['it must open on the concrete example']);
  assert.deepEqual(
    backwards.outline.map(({ beat }) => beat),
    DEFAULT_OUTLINE.map(({ beat }) => beat),
  );
  assert.match(checkOutline([]).problems.join(), /three to seven/);
  assert.equal(checkOutline([{ beat: 'gossip', purpose: 'Not a beat at all.' }, ...good]).outline.length, 3);
});

test('essential evidence the draft drops is reported against the section where it belongs', () => {
  const issues = readerIssues(copy, brief);
  const missing = issues.find(({ message }) => /essential evidence 1/.test(message));
  assert.ok(missing, issues.map(({ message }) => message).join('\n'));
  assert.match(missing.message, /40 published runs/);
  assert.deepEqual(missing.parts, [{ section: 'Can someone else repeat the test?' }]);
  assert.deepEqual(
    readerIssues({ ...copy, body: body(REPORTED) }, brief).filter(({ message }) => /essential/.test(message)),
    [],
  );
  // Legacy templates keep their old checks: only "explained" and the current template are reader-first.
  assert.deepEqual(readerIssues(copy, { ...brief, template: 'dispatch' }), []);
});

test('end to end: a story keeps its essential evidence, has no tldr, no title style and an optional kicker', async () => {
  const calls = [];
  const repairs = [];
  let writerData;
  let reviewData;
  const run = async ({ name, data }) => {
    calls.push(name);
    if (name === 'write_article') {
      writerData = data;
      return copy;
    }
    if (name === 'patch_draft') {
      assert.match(data.fix[0].problem, /essential evidence 1/);
      assert.deepEqual(data.readerBrief.essentialEvidence, readerBrief.essentialEvidence);
      return {
        fields: [],
        sections: [{ heading: 'Can someone else repeat the test?', text: firstSection(REPORTED) }],
        paragraphs: [],
        claims: [],
      };
    }
    if (name === 'design_visuals') {
      return {
        infoboxes: [
          {
            type: 'tldr',
            title: '',
            placement: 0,
            items: [
              { label: '', text: 'Record every setting next to the output.', value: '', sourceId: -1, excerpt: '' },
              { label: '', text: 'Most runs repeated within a point.', value: '', sourceId: -1, excerpt: '' },
            ],
          },
        ],
        figures: [],
      };
    }
    if (name === 'fact_check') return passed;
    reviewData = data;
    return goodEditorial;
  };
  const artifact = await produceDraft(run, brief, {
    corpus: [],
    registry: loadRegistry(),
    now,
    onRepair: (entry) => repairs.push(entry),
  });
  assert.deepEqual(calls, ['write_article', 'patch_draft', 'design_visuals', 'fact_check', 'editorial_review']);
  assert.deepEqual(writerData.outline, brief.outline, 'the writer follows the outline');
  assert.equal(writerData.header.titleStyle, undefined, 'no headline-style rotation');
  const article = parseArticleText(artifact.markdown, `${artifact.slug}.md`);
  assert.equal(article.data.template, 'story');
  assert.equal(article.data.headerStyle, undefined);
  assert.equal(article.data.kicker, undefined, 'an empty kicker is left out');
  assert.equal(article.data.infoboxes, undefined, 'the tldr box is dropped: the answer is the summary');
  assert.match(article.body, /38 of 40 published runs/);
  assert.doesNotMatch(article.body, /\/topics\//, 'no compulsory pillar link');
  assert.ok(repairs.some(({ repairs: list = [] }) => list.some((entry) => /tldr box/.test(entry))));
  // The reviewer reads the assembled article in its reader context.
  assert.ok(Array.isArray(reviewData.infoboxes) && Array.isArray(reviewData.figures));
  assert.deepEqual(reviewData.context.outline, brief.outline);
  assert.equal(reviewData.context.readerBrief.originalInsight, readerBrief.originalInsight);
  assert.deepEqual(artifact.facts.issues, []);
});

test('the kicker is optional, but one that is given must fit', () => {
  assert.deepEqual(headerProblems('A fine article title', ''), []);
  assert.equal(headerProblems('A fine article title', '', { required: true }).length, 1);
  assert.equal(headerProblems('A fine article title', 'Short').length, 1);
});

test('a story carries at most two boxes and no tldr; legacy templates keep their rules', () => {
  const item = (text) => ({ label: '', text, value: '', sourceId: -1, excerpt: '' });
  const callout = { type: 'callout', title: '', placement: 1, items: [item('Settings decide whether a run repeats.')] };
  const steps = {
    type: 'steps',
    title: '',
    placement: 1,
    items: [item('Fix the reference set.'), item('Record the settings.')],
  };
  const tldr = {
    type: 'tldr',
    title: '',
    placement: 0,
    items: [item('One summary line here.'), item('Another summary line.')],
  };
  const extra = {
    ...callout,
    type: 'checklist',
    items: [item('Check one item.'), item('Check two items.'), item('Check three items.')],
  };
  const { boxes, repairs } = repairInfoboxes([tldr, callout, steps, extra], {
    template: 'story',
    sources,
    sections: 2,
  });
  assert.deepEqual(
    boxes.map(({ type }) => type),
    ['callout', 'steps'],
  );
  assert.equal(repairs.length, 2);
  assert.throws(
    () => validateInfoboxes([tldr], { template: 'story', sources, sections: 2 }),
    /does not use these info boxes: tldr/,
  );
  assert.equal(validateInfoboxes([], { template: 'story', sources, sections: 2 }).length, 0);
  assert.throws(
    () => validateInfoboxes([], { template: 'dispatch', sources, sections: 2 }),
    /requires these info boxes: tldr/,
  );
});

test('figures: a story may have none, and comparison columns must mean one thing and be sourced', () => {
  assert.doesNotThrow(() => validateFigures([], sources, { range: TEMPLATES.story.figureRange }));
  assert.throws(() => validateFigures([], sources), /one to three/);
  const table = (cells, extra = {}) => ({
    kind: 'comparison',
    columns: ['Repeated', 'Note'],
    items: [
      { label: 'Reviewer', cells: cells[0], ...extra },
      { label: 'Original', cells: cells[1], sourceId: -1, excerpt: '' },
    ],
  });
  assert.deepEqual(
    comparisonProblems(
      table([
        ['yes', 'on file'],
        ['yes', 'published'],
      ]),
      sources,
    ),
    [],
  );
  assert.match(
    comparisonProblems(
      table([
        ['38 runs', 'on file'],
        ['all', 'published'],
      ]),
      sources,
    ).join(),
    /mixes numbers and words/,
  );
  assert.match(
    comparisonProblems(
      table([
        ['38 runs', 'a'],
        ['40%', 'b'],
      ]),
      sources,
    ).join(),
    /mixes units/,
  );
  const sourced = table(
    [
      ['38 runs', 'a'],
      ['yes', 'b'],
    ],
    { sourceId: 1, excerpt: FINDING },
  );
  assert.match(comparisonProblems(sourced, sources).join(), /mixes numbers and words/);
  const quoted = {
    ...sourced,
    items: [sourced.items[0], { label: 'Total', cells: ['40 runs', 'b'], sourceId: 1, excerpt: FINDING }],
  };
  assert.deepEqual(comparisonProblems(quoted, sources), []);
  const unquoted = { ...quoted, items: [{ ...quoted.items[0], sourceId: -1, excerpt: '' }, quoted.items[1]] };
  assert.match(comparisonProblems(unquoted, sources).join(), /row "Reviewer" states numbers/);
  // A story drops a lone figure that fails; a legacy article keeps it for validation to report.
  const broken = { kind: 'flow', title: 'x', caption: 'too short', alt: 'no', items: [] };
  assert.deepEqual(repairFigures([broken], sources, { range: [0, 2] }).figures, []);
  assert.deepEqual(repairFigures([broken], sources).figures, [broken]);
});

test('the gate: a story needs no in-body links, uses its format word floor, and may not carry a tldr', () => {
  const article = (data, text = 'Plain text.') => ({ slug: 'a-story', body: text, data: { cluster: 'ml', ...data } });
  const published = ['one', 'two', 'three'].map((slug) => ({ slug, data: { cluster: 'ml' } }));
  const ctx = { publishedSlugs: published.map(({ slug }) => slug), published };
  assert.deepEqual(checkInternalLinks(article({ template: 'story' }), ctx), []);
  assert.deepEqual(
    checkInternalLinks(article({ template: 'dispatch' }), ctx).map(({ code }) => code),
    ['no-pillar-link', 'few-internal-links'],
  );
  assert.deepEqual(
    checkInternalLinks(article({ template: 'story' }, 'See [this](/blog/missing).'), ctx).map(({ code }) => code),
    ['broken-internal-link'],
    'a link that is included must still resolve',
  );
  assert.deepEqual(templateWords('story', 'news'), [450, 750]);
  assert.deepEqual(templateWords('story', 'explainer'), [700, 1200]);
  assert.deepEqual(templateWords('dispatch', 'news'), [450, 700]);
  assert.equal(templateWords(undefined, 'news'), null);
  assert.match(checkSubstance(article({ template: 'story', format: 'analysis' }))[0].message, /minimum is 700/);
  const boxed = article(
    {
      template: 'story',
      infoboxes: [{ type: 'tldr', items: [{ text: 'Short item.' }] }],
    },
    '{{box-1}}',
  );
  assert.deepEqual(
    checkTemplateIntegrity(boxed).map(({ code }) => code),
    ['infobox-excluded'],
  );
});

test('the review scores seven dimensions from 1 to 5 against their targets, and names each defect', async () => {
  const review = (result) => reviewEditorial(async () => ({ ...goodEditorial, ...result }), { body: 'x' });
  assert.equal((await review({})).pass, true);
  assert.equal((await review({ scores: { ...goodEditorial.scores, evidence: 4 } })).pass, false, 'evidence needs 5');
  await assert.rejects(review({ scores: { ...goodEditorial.scores, opening: 0 } }), /Invalid editorial score/);
  const failed = await review({ issues: [{ issue: 'Opens on a definition.', defect: 'opening', paragraphs: [1] }] });
  assert.equal(failed.pass, false);
  assert.deepEqual(failed.items, [
    { issue: 'Opens on a definition.', defect: 'opening', paragraphs: [1], class: 'clarity', severity: 'low' },
  ]);
  assert.equal(failed.centralFinding, goodEditorial.centralFinding);
});

test('each defect is routed to its repair', () => {
  const route = (defect, paragraphs = [3]) => routeIssue({ issue: 'Problem.', defect, paragraphs }, 10);
  assert.equal(route('figure').target, 'visuals');
  assert.equal(route('narrative').target, 'rewrite');
  assert.deepEqual(route('opening').paragraphs, [0, 1, 2, 3]);
  assert.deepEqual(route('insight', []).paragraphs, [9, 10]);
  assert.match(route('terminology').issue, /^Problem\. Fix: Explain the term/);
  assert.deepEqual(
    ['unsupported', 'missing-context', 'repetition', 'figure'].map((defect) => route(defect).class),
    ['factual', 'interpretive', 'clarity', 'presentation'],
  );
  assert.equal(route('made-up').defect, 'other');
  assert.equal(
    draftFix(
      passed,
      { pass: false, scores: goodEditorial.scores, items: [{ issue: 'x', defect: 'narrative', paragraphs: [2] }] },
      10,
    ).kind,
    'rewrite',
    'a narrative failure rebuilds the article',
  );
});

test('within the patch budget, factual repairs come first and clarity issues wait', () => {
  const at = (severity, ...paragraphs) => ({ issue: severity, target: 'prose', severity, paragraphs });
  const fix = prioritisedFix([at('low', 5, 6, 7), at('high', 1, 2), at('medium', 3)], 10);
  assert.equal(fix.kind, 'patch');
  assert.deepEqual(
    fix.prose.map(({ issue }) => issue),
    ['high', 'medium'],
  );
  assert.deepEqual(
    fix.deferred.map(({ issue }) => issue),
    ['low'],
  );
  assert.equal(prioritisedFix([at('high', 1, 2, 3, 4, 5)], 10).kind, 'rewrite', 'factual issues are never deferred');
});

test('the best revision is chosen by factual objections first, then comprehension, coherence and originality', () => {
  const revision = (factual, scores = goodEditorial.scores, pass = true) => ({
    facts: {
      pass: !factual,
      blockers: Array(factual).fill('x'),
      items: Array(factual).fill({ issue: 'x', class: 'factual' }),
    },
    editorial: { pass, scores, issues: pass ? [] : ['y'] },
  });
  const unclear = revision(0, { ...goodEditorial.scores, accessibility: 2 }, false);
  assert.ok(betterRevision(unclear, revision(1)), 'no factual error beats a clear draft with one');
  assert.ok(betterRevision(revision(0), unclear));
  const incoherent = revision(0, { ...goodEditorial.scores, narrative: 2 }, false);
  assert.ok(betterRevision(incoherent, unclear), 'comprehension before coherence');
  assert.deepEqual(revisionRank(revision(0)), [0, 0, 0, 0, 0, 0]);
});

test('a held draft carries its issues classified, most severe first', async () => {
  let checks = 0;
  const run = async ({ name }) => {
    if (name === 'write_article') return { ...copy, body: body(REPORTED) };
    if (name === 'design_visuals') return { infoboxes: [], figures: [] };
    if (name === 'fact_check') {
      checks += 1;
      // The first draft has a factual error; the rewrite has none but reads less clearly.
      return checks === 1
        ? {
            pass: false,
            blockers: [{ issue: 'The answer overstates.', target: 'prose', class: 'factual', paragraphs: [] }],
          }
        : passed;
    }
    return checks === 1
      ? goodEditorial
      : {
          ...goodEditorial,
          scores: { ...goodEditorial.scores, accessibility: 3 },
          issues: [{ issue: 'The method is hard to follow.', defect: 'terminology', paragraphs: [] }],
        };
  };
  const artifact = await produceDraft(run, brief, { corpus: [], registry: loadRegistry(), now });
  assert.equal(artifact.held, true);
  assert.deepEqual(artifact.facts.blockers, ['Editorial review: The method is hard to follow.'], 'the rewrite wins');
  assert.deepEqual(artifact.facts.issues, [
    { text: 'Editorial review: The method is hard to follow.', class: 'clarity', severity: 'low' },
  ]);
  assert.deepEqual(
    openIssues(
      { pass: false, blockers: ['Wrong date.'], issues: [{ text: 'Wrong date.', class: 'factual', severity: 'high' }] },
      { pass: false, scores: goodEditorial.scores, issues: ['Weak close.'], items: [{ class: 'interpretive' }] },
    ).map(({ severity }) => severity),
    ['high', 'medium'],
  );
});

test('the fact-check classes its blockers as factual or interpretive', async () => {
  const facts = await verifyFactually(
    async () => ({
      pass: false,
      blockers: [
        { issue: 'The date is wrong.', target: 'prose', class: 'factual', paragraphs: [1] },
        { issue: 'The caveat was dropped.', target: 'prose', class: 'interpretive', paragraphs: [2] },
      ],
      grounding: [],
      answerSupported: true,
    }),
    { body: 'One.\n\nTwo.' },
    { sources },
  );
  assert.deepEqual(
    facts.issues.map(({ class: kind, severity }) => [kind, severity]),
    [
      ['factual', 'high'],
      ['interpretive', 'medium'],
    ],
  );
});

test('the claim ledger follows the final text: claims whose numbers were edited out are dropped', () => {
  const claim = (text) => ({ claim: text, consequential: false, evidence: [] });
  const draft = {
    title: 'T',
    description: 'D',
    answer: 'A',
    body: 'The reviewer repeated 38 of 40 runs in [the study](https://x.example/2025).',
    claims: [
      claim('38 of 40 runs repeated.'),
      claim('12 runs failed outright.'),
      claim('No numbers here.'),
      claim('In 2025 the guide shipped.'),
    ],
  };
  const { draft: synced, dropped } = syncLedger(draft);
  assert.deepEqual(dropped, ['12 runs failed outright.']);
  assert.equal(synced.claims.length, 3);
  assert.deepEqual(syncLedger({ ...draft, claims: draft.claims.slice(0, 3) }).dropped, [], 'at least three stay');
});

test('desk re-checks treat links to Intelleo pages as navigation (the run 48 false objection)', async () => {
  const corpus = listPublished();
  const target = corpus.find(({ data }) => data.automated);
  const paths = internalPaths(corpus, target.slug);
  assert.ok(
    paths.includes('/topics/ml') && paths.includes(`/blog/${corpus.find(({ slug }) => slug !== target.slug).slug}`),
  );
  assert.ok(!paths.includes(`/blog/${target.slug}`));
  const seen = [];
  const factCheck = async (_run, _draft, _brief, options) => {
    seen.push(options?.allowedInternal);
    return passed;
  };
  const current = readFileSync(target.path, 'utf8');
  const markdown = current.replace(/\n\n([A-Z][^\n]{40,}?)\./, '\n\n$1, as edited.');
  await reviewPublishedEdit(
    null,
    { slug: target.slug, current, markdown, evidence: { brief: { id: 'b' }, claims: [] } },
    { corpus, registry: loadRegistry(), now: Date.parse('2026-12-02T05:00:00Z'), factCheck },
  );
  assert.deepEqual(seen[0], paths);
  const run = async ({ name }) =>
    name === 'write_article'
      ? { ...copy, body: body(REPORTED) }
      : name === 'design_visuals'
        ? { infoboxes: [], figures: [] }
        : name === 'fact_check'
          ? passed
          : goodEditorial;
  const artifact = await produceDraft(run, brief, { corpus: [], registry: loadRegistry(), now });
  await reviewEdit(null, artifact, artifact.markdown, { corpus: [], registry: loadRegistry(), now, factCheck });
  assert.ok(seen[1].includes('/topics/ml'));
});

test('the desk shows each issue with its class and severity, classifying issues stored as text', () => {
  assert.deepEqual(classifyIssue('Wrong date.'), { text: 'Wrong date.', class: 'factual', severity: 'high' });
  assert.equal(classifyIssue('Editorial review: Vague.').class, 'clarity');
  assert.deepEqual(classifyIssue({ text: 'Lost caveat.', class: 'interpretive' }).severity, 'medium');
  assert.deepEqual(draftIssues({ pass: true, blockers: [] }), []);
  assert.deepEqual(
    draftIssues({ pass: false, blockers: ['Editorial review: Vague.'] }).map(({ class: kind }) => kind),
    ['clarity'],
  );
  const record = {
    issues: ['Editorial review: Vague.', { text: 'Wrong number.', class: 'factual', severity: 'high' }],
    open: ['No independent replication.'],
  };
  assert.deepEqual(
    issueRecords(record).map(({ severity, class: kind }) => `${severity} ${kind}`),
    ['high factual', 'medium interpretive', 'low clarity'],
  );
  assert.deepEqual(issueList(record), [
    'Editorial review: Vague.',
    'Wrong number.',
    'Open gap: No independent replication.',
  ]);
});

const fakeStore = (runs, attempts = {}) => ({
  recentRuns: () => [...runs].sort((a, b) => b.id - a.id),
  attemptsFor: (id) => attempts[id] ?? [],
  getRun: (id) => runs.find((run) => run.id === id) ?? null,
});

test('the evaluation set lists every automated article with its run and marks the five comparison cases', () => {
  const corpus = [
    {
      slug: EVALUATION_CASES[4].slug,
      data: { automated: true, title: 'Unseen', template: 'explained', publishDate: '2026-12-11' },
      body: 'Some words here.',
    },
    { slug: 'hand-written', data: { automated: false, title: 'Mine', publishDate: '2026-12-01' }, body: 'x' },
    {
      slug: 'old-auto',
      data: { automated: true, title: 'Old', shape: 'playbook', publishDate: '2026-11-24' },
      body: 'x',
    },
  ];
  const store = fakeStore(
    [
      {
        id: 48,
        kind: 'article',
        status: 'published',
        slug: EVALUATION_CASES[4].slug,
        draft: { facts: { pass: false, blockers: ['a', 'b'] } },
      },
    ],
    { 48: [{ stage: 'held', brief: { readerBrief: {} } }] },
  );
  const set = evaluationSet(store, corpus);
  assert.deepEqual(
    set.map(({ slug, runId, attempts, objections }) => [slug, runId, attempts, objections]),
    [
      [EVALUATION_CASES[4].slug, 48, 1, 2],
      ['old-auto', null, 0, 0],
    ],
  );
  assert.equal(set[0].case.name, 'Unseen data');
  assert.equal(set[1].template, 'playbook');
  assert.equal(EVALUATION_CASES.length, 5);
});

test("a comparison redrafts the stored brief with today's pipeline and never publishes", async () => {
  const stored = { ...brief, template: 'explained', titleStyle: 'casual', kickerStyle: 'plain' };
  const record = { id: 48, kind: 'article', status: 'published', slug: 'unseen', draft: { markdown: 'stored' } };
  const store = fakeStore([record], {
    48: [{ stage: 'held', brief: stored, context: { now, publishAt: '2026-11-24T09:00:00Z' } }],
  });
  const drafted = [];
  const result = await compareRun(store, 48, {
    run: null,
    corpus: [
      { slug: 'unseen', path: 'x', data: { title: 'Unseen' } },
      { slug: 'other', data: {} },
    ],
    registry: null,
    readArticle: () => 'old markdown',
    draft: async (_run, given, options) => {
      drafted.push([given, options]);
      return { markdown: 'new markdown', facts: passed, editorial: goodEditorial };
    },
  });
  const [given, options] = drafted[0];
  assert.equal(given.template, 'story');
  assert.equal(given.titleStyle, undefined);
  assert.deepEqual(
    options.corpus.map(({ slug }) => slug),
    ['other'],
    'the article does not count as its own earlier article',
  );
  assert.equal(options.illustrate, undefined, 'no hero image is drawn for a comparison');
  assert.deepEqual([result.before, result.after], ['old markdown', 'new markdown']);
  assert.deepEqual(new Set([result.pair.A, result.pair.B]), new Set(['old markdown', 'new markdown']));
  assert.equal(
    result.pair[Object.keys(result.pair.key).find((side) => result.pair.key[side] === 'new')],
    'new markdown',
  );
  assert.match(reviewSheet(result), /what remains uncertain\?/);
  await assert.rejects(compareRun(fakeStore([]), 1, { corpus: [] }), /no stored brief/);
  assert.equal(currentBrief(stored).kickerStyle, undefined);
});

test('blind pairs are stable per run and put the new version on either side', () => {
  assert.deepEqual(blindPair(48, 'old', 'new'), blindPair(48, 'old', 'new'));
  const sides = new Set(Array.from({ length: 20 }, (_, n) => blindPair(n, 'old', 'new').key.A));
  assert.deepEqual(sides, new Set(['old', 'new']));
});

test('the monitor follows the first general-reader articles: scores, objections, repairs, overrides, cost, defects', () => {
  const story = (id, extra = {}) => ({
    id,
    kind: 'article',
    status: 'published',
    editorial_day: `2026-12-${10 + id}`,
    slug: `s${id}`,
    cost_micros: 1_500_000,
    draft: { markdown: '---\ntemplate: story\n---\n', editorial: goodEditorial, facts: passed, ...extra },
  });
  const legacy = { ...story(1), draft: { markdown: '---\ntemplate: explained\n---\n', facts: passed } };
  const held = story(3, {
    facts: { pass: false, blockers: ['x'], issues: [{ text: 'x', class: 'factual', severity: 'high' }] },
    override: { by: 'Intelleo editorial run', automatic: true },
  });
  const defect = (name) => ({ checks: { editorial: { items: [{ defect: name }] } } });
  const store = fakeStore([legacy, story(2), held], {
    2: [
      { stage: 'editorial review', passed: false, attempt: 1, ...defect('opening') },
      { stage: 'passed', passed: true, attempt: 1 },
    ],
    3: [
      { stage: 'fact-check', passed: false, attempt: 1, ...defect('opening') },
      { stage: 'held', passed: false, attempt: 2 },
    ],
  });
  const report = monitorReport(store);
  assert.deepEqual(
    report.runs.map(({ runId }) => runId),
    [2, 3],
    'from the first run written by the new pipeline',
  );
  assert.deepEqual(
    report.runs.map(({ repairs, rewrites, repaired }) => [repairs, rewrites, repaired]),
    [
      [1, 0, true],
      [1, 1, false],
    ],
  );
  assert.equal(report.totals.factualObjections, 1);
  assert.equal(report.totals.automaticOverrides, 1);
  assert.equal(report.totals.costUsd, 3);
  assert.deepEqual(report.totals.repeatedDefects, { opening: 2 });
  assert.deepEqual(report.totals.meanScores.evidence, { mean: 5, target: 5 });
  assert.equal(monitorReport(store, { since: '2026-12-11' }).runs.length, 3);
  assert.equal(monitorReport(store, { limit: 1 }).runs.length, 1);
});
