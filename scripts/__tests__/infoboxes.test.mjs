import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXPERIENCE_TITLE,
  placeMarkers,
  repairInfoboxes,
  sectionCount,
  validateInfoboxes,
  withoutUnbackedExperience,
} from '../publishing/infoboxes.mjs';
import { valueInQuote } from '../publishing/quotes.mjs';
import { checkTemplateIntegrity } from '../lib/checks.mjs';
import remarkInfoboxes, { renderInfobox } from '../../src/plugins/remark-infoboxes.mjs';

const quote = 'Median latency fell from 840 ms to 310 ms, and cost per query dropped 37% after the change.';
const sources = [
  { id: 0, url: 'https://example.org/bench', publisher: 'Bench', kind: 'primary', excerpts: [quote] },
  {
    id: 1,
    url: 'https://www.intelleo.in/experience/rag-rollout',
    publisher: 'Intelleo',
    kind: 'intelleo',
    excerpts: ['We moved retrieval to a nightly index and cut stale answers by half.'],
  },
];
const external = sources.slice(0, 1);
const none = { value: '', sourceId: -1, excerpt: '' };
const metric = (value, text) => ({ label: '', text, value, sourceId: 0, excerpt: quote });
const scorecard = [
  {
    type: 'metrics',
    title: '',
    placement: 1,
    items: [metric('310 ms', 'Median latency after the change'), metric('37%', 'Lower cost per query')],
  },
  {
    type: 'verdict',
    title: '',
    placement: 2,
    items: [
      { label: 'Latency-bound chat', text: 'Take the new index.', ...none },
      { label: 'Batch analytics jobs', text: 'Keep the current setup.', ...none },
    ],
  },
];

test('a metric must be quoted, and its value must appear in the quote', () => {
  const [metrics] = validateInfoboxes(scorecard, { template: 'scorecard', sources: external, sections: 2 });
  assert.deepEqual(metrics.box.items[0], {
    text: 'Median latency after the change',
    value: '310 ms',
    source: 'https://example.org/bench',
  });
  const unquoted = structuredClone(scorecard);
  unquoted[0].items[0] = { ...unquoted[0].items[0], sourceId: -1, excerpt: '' };
  assert.throws(
    () => validateInfoboxes(unquoted, { template: 'scorecard', sources: external, sections: 2 }),
    /exact quote/,
  );
  const invented = structuredClone(scorecard);
  invented[0].items[1].value = '42%';
  assert.throws(
    () => validateInfoboxes(invented, { template: 'scorecard', sources: external, sections: 2 }),
    /must appear in its quoted passage/,
  );
  const twoBad = structuredClone(scorecard);
  twoBad[0].items[0] = { ...twoBad[0].items[0], excerpt: 'words the source never wrote' };
  twoBad[0].items[1] = { ...twoBad[0].items[1], sourceId: 99, excerpt: 'a passage that no source contains' };
  assert.throws(
    () => validateInfoboxes(twoBad, { template: 'scorecard', sources: external, sections: 2 }),
    (error) => {
      assert.match(
        error.message,
        /^Fix all of these: \(1\) Info box 1: item "Median latency after the change": the quote "words the source never wrote" is not in source/,
      );
      assert.match(error.message, /\(2\) Info box 1: item "[^"]+": source ID 99 is not one of the brief's sources/);
      return true;
    },
  );
  const twoSources = [
    ...external,
    {
      id: 5,
      url: 'https://other.example/x',
      publisher: 'Other',
      kind: 'independent',
      excerpts: ['Unrelated text about something else.'],
    },
  ];
  const wrongId = structuredClone(scorecard);
  wrongId[0].items[0].sourceId = 5;
  assert.equal(
    validateInfoboxes(wrongId, { template: 'scorecard', sources: twoSources, sections: 2 })[0].box.items[0].source,
    'https://example.org/bench',
    'a quote cited to the wrong source is credited to the one that has it',
  );
  assert.equal(valueInQuote('1,200 tokens', 'about 1200 tokens'), true);
  assert.equal(valueInQuote('fast', quote), false);
});

test('templates require their boxes; items stay short; placements stay in range', () => {
  assert.throws(
    () => validateInfoboxes(scorecard.slice(0, 1), { template: 'scorecard', sources: external, sections: 2 }),
    /requires these info boxes: verdict/,
  );
  // Beyond the required boxes, any type may be added.
  const tldr = {
    type: 'tldr',
    title: '',
    placement: 0,
    items: [
      { label: '', text: 'The new index is faster.', ...none },
      { label: '', text: 'Batch jobs can wait.', ...none },
    ],
  };
  assert.equal(
    validateInfoboxes([tldr, ...scorecard], { template: 'scorecard', sources: external, sections: 2 }).length,
    3,
  );
  const wordy = structuredClone(scorecard);
  wordy[1].items[0].text =
    'Take the new index because it is faster and cheaper for nearly every interactive workload we tried.';
  assert.throws(
    () => validateInfoboxes(wordy, { template: 'scorecard', sources: external, sections: 2 }),
    /2–14 words/,
  );
  assert.throws(
    () => validateInfoboxes(scorecard, { template: 'scorecard', sources: external, sections: 1 }),
    /placement must be 0 to 1/,
  );
});

test("when Intelleo's own experience is a source, a quoted callout is required", () => {
  assert.throws(
    () => validateInfoboxes(scorecard, { template: 'scorecard', sources, sections: 2 }),
    new RegExp(EXPERIENCE_TITLE),
  );
  const callout = {
    type: 'callout',
    title: EXPERIENCE_TITLE,
    placement: 1,
    items: [
      {
        label: '',
        text: 'A nightly index halved stale answers.',
        value: '',
        sourceId: 1,
        excerpt: 'cut stale answers by half',
      },
    ],
  };
  const boxes = validateInfoboxes([...scorecard, callout], { template: 'scorecard', sources, sections: 2 });
  assert.equal(boxes[2].box.items[0].source, 'https://www.intelleo.in/experience/rag-rollout');
});

test('markers go before the first section or after the opening paragraph of a section', () => {
  const body = 'Intro.\n\n## One?\n\nFirst.\n\nSecond.\n\n## Two?\n\nThird.';
  assert.equal(sectionCount(body), 2);
  assert.equal(
    placeMarkers(body, [
      { marker: '{{box-1}}', placement: 0 },
      { marker: '{{box-2}}', placement: 1 },
      { marker: '{{figure-1}}', placement: 2 },
    ]),
    'Intro.\n\n{{box-1}}\n\n## One?\n\nFirst.\n\n{{box-2}}\n\nSecond.\n\n## Two?\n\nThird.\n\n{{figure-1}}',
  );
  assert.equal(
    placeMarkers('## Only?\n\nText.', [{ marker: '{{box-1}}', placement: 0 }]),
    '{{box-1}}\n\n## Only?\n\nText.',
  );
  assert.throws(() => placeMarkers(body, [{ marker: '{{box-1}}', placement: 3 }]), /no section 3/);
});

test('boxes render escaped HTML from frontmatter, and unknown markers render nothing', () => {
  const html = renderInfobox({
    type: 'tldr',
    items: [{ text: '<script>alert(1)</script> & more', source: 'https://example.org/a?b=1&c=2' }],
  });
  assert.ok(!html.includes('<script>'));
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; more/);
  assert.match(html, /href="https:\/\/example\.org\/a\?b=1&amp;c=2"/);
  assert.match(
    renderInfobox({ type: 'steps', items: [{ text: 'Do it' }] }),
    /^<aside class="infobox ib-steps" aria-label="The steps"><span class="ib-k">The steps<\/span><ol>/,
  );
  const tree = {
    children: [
      { type: 'paragraph', children: [{ type: 'text', value: '{{box-1}}' }] },
      { type: 'paragraph', children: [{ type: 'text', value: '{{box-9}}' }] },
      { type: 'paragraph', children: [{ type: 'text', value: 'Regular text' }] },
    ],
  };
  remarkInfoboxes()(tree, {
    data: { astro: { frontmatter: { infoboxes: [{ type: 'callout', items: [{ text: 'Hello there' }] }] } } },
  });
  assert.deepEqual(
    tree.children.map(({ type }) => type),
    ['html', 'html', 'paragraph'],
  );
  assert.match(tree.children[0].value, /ib-callout/);
  assert.equal(tree.children[1].value, '');
});

test('the gate requires each box to be placed once and the template boxes to be present', () => {
  const article = (data, body) => ({ data: { template: 'playbook', ...data }, body });
  const boxes = [
    { type: 'steps', items: [{ text: 'Do the first thing' }, { text: 'Do the second thing' }] },
    { type: 'checklist', items: [{ text: 'Checked one' }, { text: 'Checked two' }, { text: 'Checked three' }] },
  ];
  assert.deepEqual(checkTemplateIntegrity(article({ infoboxes: boxes }, '{{box-1}}\n\nText.\n\n{{box-2}}')), []);
  assert.equal(checkTemplateIntegrity(article({ infoboxes: boxes }, '{{box-1}}\n\nText.'))[0].code, 'infobox-markers');
  assert.equal(
    checkTemplateIntegrity(article({ infoboxes: boxes.slice(0, 1) }, '{{box-1}}'))[0].code,
    'infobox-missing',
  );
  assert.equal(
    checkTemplateIntegrity(
      article(
        { infoboxes: [{ type: 'metrics', items: [{ text: 'No value here' }] }], template: undefined },
        '{{box-1}}',
      ),
    )[0].code,
    'infobox-unsourced',
  );
  // Legacy articles have no template and no boxes.
  assert.deepEqual(checkTemplateIntegrity({ data: {}, body: 'Text.' }), []);
});

test('the "From Intelleo\'s work" title is cleared when no Intelleo source backs it, and kept when one does', () => {
  const boxes = [
    { type: 'callout', title: EXPERIENCE_TITLE, placement: 1, items: [] },
    { type: 'tldr', title: '', placement: 0, items: [] },
  ];
  const external = [{ id: 1, kind: 'primary' }];
  assert.deepEqual(
    withoutUnbackedExperience(boxes, external).map(({ title }) => title),
    ['', ''],
  );
  assert.equal(boxes[0].title, EXPERIENCE_TITLE, 'the proposed boxes are not changed in place');
  assert.equal(withoutUnbackedExperience(boxes, [...external, { id: 2, kind: 'intelleo' }]), boxes);
});

test('every box problem is reported at once, so one revision can fix them all', () => {
  const broken = structuredClone(scorecard);
  broken[0].items[0].text = 'one';
  broken[0].placement = 9;
  assert.throws(
    () => validateInfoboxes(broken, { template: 'scorecard', sources: external, sections: 2 }),
    (error) => {
      assert.match(error.message, /^Fix all of these:/);
      assert.match(error.message, /placement must be 0 to 2/);
      assert.match(error.message, /item "one" must be 2–14 words \(it has 1\)/);
      return true;
    },
  );
});

test('repair drops a failing optional box, and leaves a required box it cannot save for validation to report', () => {
  const optional = {
    type: 'tldr',
    title: '',
    placement: 0,
    items: [
      { label: '', text: 'one', ...none },
      { label: '', text: 'Latency fell after the change', ...none },
    ],
  };
  const { boxes, repairs } = repairInfoboxes([...scorecard, optional], {
    template: 'scorecard',
    sources: external,
    sections: 2,
  });
  assert.deepEqual(
    boxes.map(({ type }) => type),
    ['metrics', 'verdict'],
  );
  assert.match(repairs[0], /Dropped the optional tldr box: .*fewer than 2 usable items/);
  const broken = structuredClone(scorecard);
  broken[0].items[1] = { ...broken[0].items[1], excerpt: 'words the source never wrote' };
  const kept = repairInfoboxes(broken, { template: 'scorecard', sources: external, sections: 2 });
  assert.deepEqual(kept.repairs, [], 'a required box with too few good items is not repaired');
  assert.throws(
    () => validateInfoboxes(kept.boxes, { template: 'scorecard', sources: external, sections: 2 }),
    /not in source/,
  );
  assert.deepEqual(repairInfoboxes(scorecard, { template: 'scorecard', sources: external, sections: 2 }), {
    boxes: scorecard,
    repairs: [],
  });
});
