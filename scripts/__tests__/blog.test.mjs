import test from 'node:test';
import assert from 'node:assert/strict';
import { blogHref, blogPage, CLUSTER_TOPIC, PAGE_SIZE, thumbnail } from '../../src/lib/blog.ts';

test('listing groups preserve the publishing clusters', () => {
  assert.deepEqual(CLUSTER_TOPIC, {
    ai: 'ai',
    ml: 'ai',
    data: 'engineering',
    'software-for-ai': 'engineering',
    geo: 'tech',
  });
});

test('title cards and missing heroes get topic thumbnails without changing article heroes', () => {
  for (const topic of ['ai', 'engineering', 'tech']) {
    const hero = { alt: 'An original illustration', src: '/images/editorial/example.webp', credit: 'Author' };
    assert.equal(thumbnail(topic, hero), hero.src);
    assert.equal(thumbnail(topic), `/images/blog/${topic}.webp`);
    assert.equal(thumbnail(topic, { ...hero, alt: 'Title card: Example' }), `/images/blog/${topic}.webp`);
    assert.equal(
      thumbnail(topic, { ...hero, credit: 'Title card by Intelleo Editorial.' }),
      `/images/blog/${topic}.webp`,
    );
  }
});

// Place matching posts on both sides of two unfiltered page boundaries.
const archive = Array.from({ length: 51 }, (_, i) => ({
  title: `Article ${i}`,
  topic: i % 2 ? 'tech' : 'engineering',
  keywords: i === 50 ? 'Testing the whole archive\ninference-optimization\nedge devices' : 'Other keywords',
}));

test('search combines the active topic with case-insensitive title, category and keyword matches', () => {
  assert.equal(blogPage(archive, 'all', ' ENGINEERING ').total, 26);
  assert.equal(blogPage(archive, 'tech', 'engineering').total, 0);
  for (const term of ['ARTicle 50', 'whole archive', 'inference-optimization', 'EDGE devices']) {
    assert.deepEqual(blogPage(archive, 'engineering', term).cards, [archive[50]]);
    assert.equal(blogPage(archive, 'tech', term).total, 0);
  }
});

test('pagination follows filtering, keeps newest-first order and clamps stale page numbers', () => {
  assert.equal(PAGE_SIZE, 24);
  assert.deepEqual(blogPage(archive, 'all', '').cards, archive.slice(0, 24));
  assert.deepEqual(blogPage(archive, 'all', '', 2).cards, archive.slice(24, 48));
  assert.deepEqual(blogPage(archive, 'engineering', 'article', 2), {
    cards: [archive[48], archive[50]],
    total: 26,
    page: 2,
    last: 2,
  });
  assert.equal(blogPage(archive, 'tech', '', 99).page, 2);
  assert.deepEqual(blogPage(archive, 'all', 'missing', 2), { cards: [], page: 1, total: 0, last: 1 });
});

test('archive links preserve static paths, filtered page numbers and encoded search text', () => {
  assert.equal(blogHref(1), '/blog');
  assert.equal(blogHref(2), '/blog/page/2');
  assert.equal(blogHref(1, 'ai'), '/blog?topic=ai');
  assert.equal(blogHref(2, 'all', 'R&D + AI'), '/blog?q=R%26D+%2B+AI&page=2');
  assert.equal(blogHref(2, 'tech', 'ML'), '/blog?topic=tech&q=ML&page=2');
});

test('filter state is read from the URL, with unknown topics falling back to all posts', async () => {
  const { readFilterState, isFiltered } = await import('../../src/lib/blog-filter.ts');
  assert.deepEqual(readFilterState('?topic=ai&q=rag&page=2'), { topic: 'ai', query: 'rag', page: 2 });
  assert.deepEqual(readFilterState(''), { topic: 'all', query: '', page: 1 });
  assert.equal(readFilterState('?topic=toString').topic, 'all');
  assert.equal(readFilterState('?topic=nope').topic, 'all');
  assert.ok(Number.isNaN(readFilterState('?page=x').page));
  assert.equal(isFiltered({ topic: 'all', query: '' }), false);
  assert.equal(isFiltered({ topic: 'tech', query: '' }), true);
  assert.equal(isFiltered({ topic: 'all', query: 'x' }), true);
});

test('the status line and pager links match the filtered page', async () => {
  const { countText, pagerLinks } = await import('../../src/lib/blog-filter.ts');
  assert.equal(countText(1, false), '1 post');
  assert.equal(countText(12, false), '12 posts');
  assert.equal(countText(1, true), '1 post found');
  assert.equal(countText(0, true), '0 posts found');
  assert.deepEqual(pagerLinks(1, 1, 'all', ''), { prev: null, next: null });
  assert.deepEqual(pagerLinks(1, 3, 'ai', 'rag'), { prev: null, next: '/blog?topic=ai&q=rag&page=2' });
  assert.deepEqual(pagerLinks(2, 3, 'all', ''), { prev: '/blog', next: '/blog/page/3' });
  assert.deepEqual(pagerLinks(3, 3, 'tech', ''), { prev: '/blog?topic=tech&page=2', next: null });
});
