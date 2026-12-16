/**
 * The shared layer (shared/) defines the taxonomy, entity data, registry parsing, word counts and statistics once
 * for the site and the scripts. These tests check the definitions themselves and that every consumer uses them.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AUTHOR, CLUSTERS, CLUSTER_IDS, CLUSTER_LABELS, SITE, SITE_URL } from '../../shared/site.mjs';
import {
  ARTICLE_FORMATS,
  EXPERIENCE_KINDS,
  INFOBOX_LABELS,
  INFOBOX_TYPES,
  LEGACY_SHAPE_NAMES,
  LEGACY_SHAPES,
  TEMPLATE_NAMES,
  TEMPLATES,
  TITLE_STYLE_NAMES,
  TITLE_STYLES,
} from '../../shared/content-types.mjs';
import { DEFAULT_BALANCE, loadRegistry, parseRegistry } from '../../shared/subjects.mjs';
import { readingTime, wordCount } from '../../shared/words.mjs';
import { computeStats } from '../../shared/stats.mjs';
import { cmsConfig, experienceOutline } from '../../src/lib/cms-config.mjs';
import * as templates from '../publishing/templates.mjs';
import * as headers from '../publishing/headers.mjs';
import * as infoboxes from '../publishing/infoboxes.mjs';
import { EDITOR } from '../publishing/review.mjs';
import { INFOBOX_LABELS as PLUGIN_LABELS } from '../../src/plugins/remark-infoboxes.mjs';
import * as articles from '../lib/articles.mjs';

test('pipeline modules re-export the shared definitions rather than copies', () => {
  assert.equal(templates.TEMPLATES, TEMPLATES);
  assert.equal(templates.TEMPLATE_NAMES, TEMPLATE_NAMES);
  assert.equal(templates.LEGACY_SHAPES, LEGACY_SHAPES);
  assert.equal(templates.LEGACY_SHAPE_NAMES, LEGACY_SHAPE_NAMES);
  assert.equal(headers.TITLE_STYLES, TITLE_STYLES);
  assert.equal(headers.TITLE_STYLE_NAMES, TITLE_STYLE_NAMES);
  assert.equal(infoboxes.INFOBOX_TYPES, INFOBOX_TYPES);
  assert.equal(PLUGIN_LABELS, INFOBOX_LABELS);
  assert.equal(EDITOR, AUTHOR.name);
});

test('the taxonomy is internally consistent', () => {
  assert.deepEqual(TEMPLATE_NAMES, [
    'story',
    'dispatch',
    'teardown',
    'scorecard',
    'mythbuster',
    'explained',
    'playbook',
  ]);
  // New briefs are all written to the current template; the rest stay valid for published articles and stored drafts.
  assert.deepEqual(
    TEMPLATE_NAMES.filter((name) => TEMPLATES[name].current),
    ['story'],
  );
  for (const template of Object.values(LEGACY_SHAPES)) assert.ok(TEMPLATE_NAMES.includes(template), template);
  for (const [name, t] of Object.entries(TEMPLATES)) {
    for (const style of t.titleStyles) assert.ok(TITLE_STYLE_NAMES.includes(style), `${name}: ${style}`);
    for (const type of [...t.boxes.required, ...t.boxes.optional])
      assert.ok(INFOBOX_TYPES.includes(type), `${name}: ${type}`);
    for (const format of t.formats) assert.ok(ARTICLE_FORMATS.includes(format), `${name}: ${format}`);
    assert.ok(t.words[0] < t.words[1], name);
  }
  assert.deepEqual(Object.keys(INFOBOX_LABELS), [...INFOBOX_TYPES]);
});

test('clusters match the subject registry and carry their labels', () => {
  const registry = loadRegistry();
  assert.equal(CLUSTER_IDS.length, 5);
  assert.deepEqual([...CLUSTER_IDS], registry.clusters);
  assert.deepEqual(CLUSTER_LABELS, Object.fromEntries(Object.entries(CLUSTERS).map(([id, { label }]) => [id, label])));
  assert.equal(SITE.url, SITE_URL);
  assert.ok(!SITE_URL.endsWith('/'));
});

test('the CMS offers exactly the values the content schema accepts', () => {
  const registry = loadRegistry();
  const config = cmsConfig({ registry, experienceBody: 'outline', authUrl: undefined });
  const [blog, experience] = config.collections;
  const field = (collection, name) => collection.fields.find((f) => f.name === name);
  const values = (f) => f.options.map((option) => (typeof option === 'string' ? option : option.value));

  assert.deepEqual(values(field(blog, 'cluster')), [...CLUSTER_IDS]);
  assert.deepEqual(values(field(blog, 'subject')), registry.allSubjects);
  assert.deepEqual(values(field(blog, 'format')), [...ARTICLE_FORMATS]);
  assert.deepEqual(values(field(blog, 'template')), TEMPLATE_NAMES);
  assert.deepEqual(values(field(blog, 'shape')), LEGACY_SHAPE_NAMES);
  assert.deepEqual(values(field(blog, 'headerStyle')), TITLE_STYLE_NAMES);
  assert.deepEqual(values(field(field(blog, 'infoboxes'), 'type')), [...INFOBOX_TYPES]);
  assert.deepEqual(values(field(experience, 'kind')), [...EXPERIENCE_KINDS]);
  assert.deepEqual(values(field(experience, 'cluster')), [...CLUSTER_IDS]);
  assert.equal(field(blog, 'author').default, AUTHOR.name);
  assert.equal(field(experience, 'body').default, 'outline');
  assert.equal(config.site_url, SITE_URL);
  assert.match(config.backend.base_url, /^https:\/\//);
  assert.equal(
    cmsConfig({ registry, experienceBody: '', authUrl: 'https://auth.example' }).backend.base_url,
    'https://auth.example',
  );
  assert.equal(experienceOutline('---\ntitle: x\n---\n\n## Context\n'), '## Context\n');
});

test('parseRegistry applies caps and balance defaults and maps subjects to clusters', () => {
  const registry = parseRegistry(`
defaults: { cap: 6 }
balance: { maxPerDay: 2 }
clusters:
  ai:
    subjects: [{ id: agents }, { id: evals, cap: 3 }]
  data:
    subjects: [{ id: pipelines }]
`);
  assert.deepEqual(registry.subjects, [
    { id: 'agents', cluster: 'ai', cap: 6 },
    { id: 'evals', cluster: 'ai', cap: 3 },
    { id: 'pipelines', cluster: 'data', cap: 6 },
  ]);
  assert.deepEqual(registry.balance, { ...DEFAULT_BALANCE, maxPerDay: 2 });
  assert.deepEqual(registry.clusters, ['ai', 'data']);
  assert.deepEqual(registry.subjectsByCluster, { ai: ['agents', 'evals'], data: ['pipelines'] });
  assert.deepEqual(registry.allSubjects, ['agents', 'evals', 'pipelines']);
  assert.equal(registry.byId.evals.cluster, 'ai');
  assert.equal(parseRegistry('clusters: { ai: { subjects: [{ id: a }] } }').defaults.cap, 10);
  assert.deepEqual(articles.loadRegistry(), loadRegistry());
});

test('word counts: the gate drops tables, reading time keeps them, neither counts code', () => {
  const body = 'Two words.\n\n| a | b |\n|---|---|\n| c | d |\n\n```js\nconst ignored = true;\n```\n## A [link](/x)';
  assert.equal(wordCount(body, { mode: 'gate' }), 5);
  assert.equal(wordCount(body, { mode: 'reading' }), 16);
  assert.equal(articles.wordCount(body), wordCount(body, { mode: 'gate' }));
  assert.throws(() => wordCount(body, {}), /mode/);
  assert.equal(readingTime('word'), 1);
  assert.equal(readingTime('word '.repeat(225 * 3)), 3);
});

test('computeStats gives the same result for Astro entries and Markdown records', () => {
  const now = Date.parse('2026-12-16T00:00:00Z');
  const registry = {
    subjects: [
      { id: 'agents', cluster: 'ai', cap: 2 },
      { id: 'evals', cluster: 'ai', cap: 5 },
      { id: 'pipelines', cluster: 'data', cap: 1 },
    ],
    balance: { subjectWindowDays: 90, maxClusterShare: 0.35, minNewsHookShare: 0.4 },
  };
  const record = (slug, date, subject, cluster, extra = {}) => ({
    slug,
    body: 'Some words here [x](/blog/a/)',
    data: { title: slug, cluster, subject, publishDate: date, sources: [{}, {}, {}], ...extra },
  });
  const strings = [
    record('old', '2026-01-01T00:00:00Z', 'agents', 'ai'),
    record('a', '2026-12-10T00:00:00Z', 'agents', 'ai', { newsHook: { url: 'x' } }),
    record('b', '2026-12-12T00:00:00Z', 'agents', 'ai', { originalData: true }),
    record('c', '2026-11-01T00:00:00Z', 'pipelines', 'data', { updatedDate: '2026-12-01T00:00:00Z' }),
  ];
  const dates = strings.map((p) => ({
    ...p,
    data: {
      ...p.data,
      publishDate: new Date(p.data.publishDate),
      ...(p.data.updatedDate && { updatedDate: new Date(p.data.updatedDate) }),
    },
  }));
  const stats = computeStats({ posts: strings, registry, now });
  assert.deepEqual(computeStats({ posts: dates, registry, now }), stats);

  assert.deepEqual(
    stats.rows.map((r) => r.slug),
    ['b', 'a', 'c', 'old'],
  );
  assert.deepEqual(
    stats.subjects.map(({ id, count, state }) => [id, count, state]),
    [
      ['agents', 2, 'full'],
      ['pipelines', 1, 'full'],
      ['evals', 0, 'ok'],
    ],
  );
  assert.equal(stats.total, 4);
  assert.equal(stats.last30, 2);
  assert.equal(stats.headroom, 5);
  assert.equal(stats.staleCount, 1);
  assert.equal(stats.newsHookShare, 0.25);
  assert.equal(stats.originalDataCount, 1);
  assert.equal(stats.rows[2].updatedDate, '2026-12-01');
  assert.equal(stats.rows[0].internalLinks, 1);
  assert.equal(stats.avgWords, 5);
});

test('no published article relies on a value outside the shared taxonomy', () => {
  const registry = loadRegistry();
  for (const { slug, data } of articles.listPublished()) {
    assert.ok(CLUSTER_IDS.includes(data.cluster), slug);
    assert.ok(registry.subjectsByCluster[data.cluster].includes(data.subject), slug);
    if (data.template) assert.ok(TEMPLATE_NAMES.includes(data.template), slug);
    if (data.shape) assert.ok(LEGACY_SHAPE_NAMES.includes(data.shape), slug);
    if (data.headerStyle) assert.ok(TITLE_STYLE_NAMES.includes(data.headerStyle), slug);
    if (data.format) assert.ok(ARTICLE_FORMATS.includes(data.format), slug);
    for (const box of data.infoboxes ?? []) assert.ok(INFOBOX_TYPES.includes(box.type), slug);
  }
  assert.ok(readFileSync('src/data/subjects.yaml', 'utf8').length > 0);
});
