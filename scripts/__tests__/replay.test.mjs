import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listPublished, loadRegistry } from '../lib/articles.mjs';
import {
  applyPatch,
  bodyParagraphs,
  checkVisuals,
  preflight,
  proseIssues,
  repairClaims,
  replaceParagraphs,
  replaceSection,
} from '../publishing/article.mjs';
import { EditorialStore } from '../publishing/local-store.mjs';
import { replayAttempt, replayContext, replayRun } from '../publishing/replay.mjs';

const golden = JSON.parse(readFileSync(new URL('./fixtures/molmoweb-2-draft.json', import.meta.url), 'utf8'));
const SLUG = 'molmoweb-2-is-a-recipe-you-can-test-not-a-swap-2bd72e85';
const corpus = listPublished().filter(({ slug }) => slug !== SLUG);
const registry = loadRegistry();
const contextFor = (entry) => replayContext(entry, { corpus, registry });

test('later articles cannot displace earlier links or become valid destinations during replay', async () => {
  const later = Array.from({ length: 13 }, (_, i) => ({
    slug: `later-${i}`,
    data: { cluster: golden.brief.cluster, publishDate: new Date(golden.context.now + 1).toISOString() },
  }));
  const options = { corpus: [...later, ...corpus], registry };
  assert.deepEqual((await replayAttempt(golden, options)).now, { prose: [], visuals: [], article: [] });
  const edited = structuredClone(golden);
  edited.draft.body += '\n\n[Later post](/blog/later-0)';
  assert.ok((await replayAttempt(edited, options)).now.prose.includes('Draft links to an unverified destination.'));
});

test('golden: the published MolmoWeb 2 draft passes every free check', () => {
  const found = preflight(structuredClone(golden.draft), golden.visuals, golden.brief, contextFor(golden));
  assert.deepEqual(found, { prose: [], visuals: [], article: [] });
});

test('preflight reports every prose problem at once, and checks visuals only on prose that passes', () => {
  const draft = {
    ...structuredClone(golden.draft),
    description: 'Too short.',
    body: golden.draft.body.replace(/\]\(https:\/\/[^)]+\)/g, ']()'),
  };
  const found = preflight(draft, golden.visuals, golden.brief, contextFor(golden));
  assert.ok(
    found.prose.some((problem) => /description is 10 characters/.test(problem)),
    found.prose.join('\n'),
  );
  assert.ok(found.prose.length >= 2, 'the length and the citation problems are both listed');
  assert.deepEqual([found.visuals, found.article], [[], []]);
  // A required box that no repair can save (placed past the last section) goes back to the architect.
  const boxes = structuredClone(golden.visuals);
  boxes.infoboxes[0].placement = 99;
  const visual = preflight(structuredClone(golden.draft), boxes, golden.brief, contextFor(golden));
  assert.deepEqual(visual.prose, []);
  assert.match(visual.visuals[0], /Info box 1: placement must be 0 to/);
});

test('a box item with a bad quote is dropped in code when its box keeps enough items', () => {
  const boxes = structuredClone(golden.visuals);
  const metrics = boxes.infoboxes.findIndex(({ type }) => type === 'metrics');
  boxes.infoboxes[metrics].items.push({
    ...boxes.infoboxes[metrics].items[0],
    label: 'Invented',
    excerpt: 'A passage that appears in no source at all.',
  });
  const visuals = checkVisuals(boxes, structuredClone(golden.draft), golden.brief, golden.brief.template);
  assert.equal(visuals.raw.infoboxes[metrics].items.length, golden.visuals.infoboxes[metrics].items.length);
  assert.match(visuals.repairs[0], /dropped 1 item\(s\): item .* is not in source/);
});

test('a claim-ledger quote that is not in its source is dropped in code while three claims remain', () => {
  const draft = structuredClone(golden.draft);
  draft.claims[0].evidence = [
    { ...draft.claims[0].evidence[0], excerpt: 'words joined from two passages that no source has' },
  ];
  const { draft: repaired, dropped } = repairClaims(draft, golden.brief.sources);
  assert.equal(repaired.claims.length, golden.draft.claims.length - 1);
  assert.deepEqual(dropped, [draft.claims[0].claim.replace(/\s+/g, ' ').trim().slice(0, 100)]);
  assert.deepEqual(preflight(draft, golden.visuals, golden.brief, contextFor(golden)), {
    prose: [],
    visuals: [],
    article: [],
  });
  // Too few claims would be left: the ledger is kept as it is, and the check reports the quote.
  const few = { ...draft, claims: draft.claims.slice(0, 3) };
  assert.equal(repairClaims(few, golden.brief.sources).draft, few);
  assert.ok(
    proseIssues(structuredClone(few), golden.brief, contextFor(golden)).some(({ message }) =>
      /is not in source/.test(message),
    ),
  );
});

test('a figure that fails its checks is dropped when another figure passes, and reported when none does', () => {
  const broken = {
    kind: 'comparison',
    title: 'Download size',
    caption: 'A comparison with only one column heading in it.',
    alt: 'A table of download sizes.',
    placement: 1,
    columns: ['Download size'],
    items: [
      { label: 'Model', cells: ['20 GB'] },
      { label: 'Other', cells: ['9 GB'] },
    ],
  };
  const proposal = {
    ...structuredClone(golden.visuals),
    figures: [...structuredClone(golden.visuals.figures), broken],
  };
  const visuals = checkVisuals(proposal, structuredClone(golden.draft), golden.brief, golden.brief.template);
  // The stored draft's own comparison table shows Ai2's percentages without quoting them: comparison rows that state
  // numbers now need a source quote, so it is dropped with the broken one, and the stat figure stays.
  assert.deepEqual(
    visuals.figures.map(({ kind }) => kind),
    golden.visuals.figures.map(({ kind }) => kind).filter((kind) => kind !== 'comparison'),
  );
  assert.ok(
    visuals.repairs.some((repair) => /\(comparison\): .*states numbers/.test(repair)),
    visuals.repairs.join('\n'),
  );
  assert.ok(
    visuals.repairs.some((repair) => /^Dropped figure \d \(comparison\): .*column headings/.test(repair)),
    visuals.repairs.join('\n'),
  );
  const only = { ...structuredClone(golden.visuals), figures: [broken] };
  assert.throws(
    () => checkVisuals(only, structuredClone(golden.draft), golden.brief, golden.brief.template),
    /column headings/,
  );
});

test('replay re-checks stored attempts and reports what changed since', async () => {
  const store = new EditorialStore();
  const runId = store.startRun('2026-12-03', 'article', golden.context.now);
  const base = {
    brief: golden.brief,
    context: golden.context,
    startedAt: golden.context.now,
    finishedAt: golden.context.now + 1000,
  };
  store.saveAttempt(runId, {
    ...base,
    attempt: 1,
    stage: 'fact-check',
    passed: false,
    feedback: ['Paragraph 3 overstates.'],
    draft: golden.draft,
    visuals: golden.visuals,
  });
  store.saveAttempt(runId, {
    ...base,
    attempt: 2,
    stage: 'passed',
    passed: true,
    draft: golden.draft,
    visuals: golden.visuals,
  });
  store.saveAttempt(runId, {
    ...base,
    attempt: 3,
    stage: 'draft checks',
    passed: false,
    feedback: ['x'],
    draft: { ...golden.draft, title: 'Short' },
  });
  const stored = store.attemptsFor(runId);
  assert.equal(stored.length, 3);
  assert.equal(new Set(stored.map(({ brief_hash: hash }) => hash)).size, 1, 'the brief is stored once');
  const results = await replayRun(store, runId, { corpus, registry });
  assert.deepEqual(
    results.map(({ attempt }) => attempt),
    [1, 2, 3],
  );
  assert.match(results[0].summary, /then failed at fact-check; now 0 prose, 0 visual and 0 article problem/);
  assert.ok(results[2].now.prose.some((problem) => /title/i.test(problem)));
  assert.deepEqual(
    (await replayRun(store, runId, { attempt: 2, corpus, registry })).map(({ attempt }) => attempt),
    [2],
  );
  await assert.rejects(replayRun(store, runId + 1, { corpus, registry }), /no stored attempts/);
});

test('an uncited section is named as the part to patch, and a patch changes only the parts asked for', () => {
  const heading = 'Who should act now, and who can wait?';
  const draft = structuredClone(golden.draft);
  draft.body = replaceSection(draft.body, heading, 'Teams with a pilot budget should try it now.');
  const issues = proseIssues(draft, golden.brief, contextFor(golden));
  assert.deepEqual(
    issues.map(({ parts }) => parts),
    [[{ section: heading }]],
  );
  const original = golden.draft.body.split(`## ${heading}`)[1].split('\n## ')[0].trim();
  const patched = applyPatch(
    draft,
    {
      fields: [{ field: 'title', text: 'A title nobody asked to change' }],
      sections: [
        { heading, text: original },
        { heading: 'What should you watch?', text: 'Not asked for.' },
      ],
      paragraphs: [],
      claims: [],
    },
    issues[0].parts,
  );
  assert.equal(patched.title, golden.draft.title);
  assert.equal(patched.body, golden.draft.body);
  assert.deepEqual(proseIssues(patched, golden.brief, contextFor(golden)), []);
});

test('paragraphs are replaced by their number, leaving headings in place', () => {
  const body = 'First.\n\n## A heading\n\nSecond.\n\nThird.';
  assert.equal(
    replaceParagraphs(body, [{ paragraph: 2, text: 'Changed.' }]),
    'First.\n\n## A heading\n\nChanged.\n\nThird.',
  );
  assert.deepEqual(bodyParagraphs(replaceParagraphs(body, [])), ['First.', 'Second.', 'Third.']);
  assert.equal(replaceSection(body, 'Missing heading', 'x'), body);
  assert.equal(
    replaceSection('Intro.\n\n## One\n\nOld.\n\n## Two\n\nKeep.', 'One', 'New.'),
    'Intro.\n\n## One\n\nNew.\n\n## Two\n\nKeep.',
  );
});
