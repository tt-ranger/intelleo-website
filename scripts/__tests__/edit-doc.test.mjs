import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArticleText } from '../lib/articles.mjs';
import { fixture, slug } from './fixtures/edit-article.mjs';
import { citations, fromDoc, toDoc, unlink } from '../publishing/edit-doc.mjs';

test('an untouched document writes back the same article and keeps the figure images', async () => {
  const base = await fixture();
  const doc = toDoc(base);
  assert.deepEqual(
    doc.blocks.map(({ type }) => type),
    ['para', 'box', 'heading', 'para', 'figure', 'heading', 'para', 'figure', 'para'],
  );
  assert.equal(doc.sources[0].excerpts[0], 'Managed ingestion is in Public Preview.');
  const out = await fromDoc(structuredClone(doc), base);
  const norm = (m) => m.replace(/\n{3,}/g, '\n\n');
  assert.equal(norm(out.markdown), norm(base.markdown));
  assert.deepEqual(out.figures, base.figures);
  assert.deepEqual(out.removedFigures, []);
});

test('edits change only their part; a removed figure renumbers the rest and frees its image', async () => {
  const base = await fixture();
  const doc = toDoc(base);
  doc.front.title = 'Build retrieval for the files agents use';
  doc.infoboxes[0].items[0].text = 'Test retrieval before anything else.';
  doc.blocks.splice(4, 1); // figure 1
  doc.figures[1].items[0].label = 'Assemble the pilot';
  const out = await fromDoc(doc, base);
  const { data, body } = parseArticleText(out.markdown, `${slug}.md`);
  assert.equal(data.title, 'Build retrieval for the files agents use');
  assert.equal(data.infoboxes[0].items[0].text, 'Test retrieval before anything else.');
  assert.equal(data.kicker, 'Naturally, in the notes');
  assert.match(body, /figure-1\.webp\)\n\n\*Figure 1: Run the pilot in this order/);
  assert.doesNotMatch(body, /figure-2/);
  assert.equal(out.figures.length, 1);
  assert.notEqual(out.figures[0].image, base.figures[1].image, 'the edited figure is redrawn');
  assert.deepEqual(out.removedFigures, [`/images/editorial/${slug}-figure-2.webp`]);
  assert.equal(out.evidence.figures[0].items[0].label, 'Assemble the pilot');
});

test('a removed source is found where cited, unlinked, and dropped from the evidence', async () => {
  const base = await fixture();
  const doc = toDoc(base);
  const tracker = doc.sources[2];
  assert.deepEqual(
    citations(doc, tracker.url).map(({ where }) => where),
    ['box', 'paragraph'],
  );
  doc.sources.splice(2, 1);
  assert.equal(citations(doc, tracker.url, tracker).length, 2, 'still found after removal when given the source');
  unlink(doc, tracker.url, null, tracker);
  assert.deepEqual(citations(doc, tracker.url, tracker), []);
  assert.match(doc.blocks[3].text, /and the tracker lists a model/);
  const out = await fromDoc(doc, base);
  const { data } = parseArticleText(out.markdown, `${slug}.md`);
  assert.deepEqual(
    data.sources.map(({ publisher }) => publisher),
    ['Primary', 'News'],
  );
  assert.equal(data.infoboxes[0].items[0].source, undefined);
  assert.deepEqual(
    out.evidence.brief.sources.map(({ id }) => id),
    [12, 2],
  );
  assert.deepEqual(
    out.evidence.claims.map(({ claim }) => claim),
    ['d'],
    'a claim quoting only the removed source is dropped',
  );
});

test('an invalid figure is refused with a readable reason, and a new hero image and mascot are written', async () => {
  const base = await fixture();
  const doc = toDoc(base);
  doc.figures[0].caption = 'Too short';
  await assert.rejects(fromDoc(doc, base), /Figure 1: caption must be 20–220 characters/);
  const fresh = toDoc(base);
  fresh.hero.alt = 'Illustration of Intelleo, our lion mascot, at a shelf.';
  const out = await fromDoc(fresh, base, { image: 'bmV3', mascot: { pose: 'cross-legged-floor', shirtBand: 'x' } });
  const { data } = parseArticleText(out.markdown, `${slug}.md`);
  assert.equal(out.image, 'bmV3');
  assert.deepEqual(data.mascot, { pose: 'cross-legged-floor', shirtBand: 'x' });
  assert.equal(data.hero.alt, 'Illustration of Intelleo, our lion mascot, at a shelf.');
  const people = await fromDoc(
    toDoc({ ...base, markdown: out.markdown }),
    { ...base, markdown: out.markdown },
    { image: 'cGVvcGxl', mascot: null },
  );
  assert.equal(
    parseArticleText(people.markdown, 'x.md').data.mascot,
    undefined,
    'a people image drops the mascot rotation',
  );
});

test('a hand-written article with no evidence gets stored passages from the pool and keeps its images as they are', () => {
  const markdown = `---\ntitle: How AI search engines choose citations\nsources:\n  - url: https://a.example/x\n    title: A\n    publisher: A\n---\n\nBody with ![a chart](/images/editorial/how-ai-search-figure-1.webp)\n`;
  const doc = toDoc({
    slug: 'how-ai-search',
    markdown,
    pool: (urls) => urls.map((url) => ({ url, source_type: 'independent', excerpts: ['Stored passage.'] })),
  });
  assert.deepEqual(doc.sources[0].excerpts, ['Stored passage.']);
  assert.equal(doc.figuresEditable, false);
  assert.deepEqual(
    doc.blocks.map(({ type }) => type),
    ['para'],
  );
});
