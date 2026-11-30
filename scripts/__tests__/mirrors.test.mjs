/**
 * Some lists must be repeated because the Node scripts cannot import the
 * site's TypeScript. These tests fail as soon as a copy drifts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SHAPE_NAMES } from '../publishing/shapes.mjs';

const read = (path) => readFileSync(path, 'utf8');
const quoted = (text) => [...text.matchAll(/'([a-z-]+)'/g)].map(([, value]) => value);

test('article shapes match across the pipeline, content schema and CMS', () => {
  const schema = read('src/content/config.ts').match(/shape: z\.enum\(\[([\s\S]*?)\]\)/)[1];
  const cms = read('src/pages/admin/config.yml.ts').match(/const ARTICLE_SHAPES = \[([^\]]*)\]/)[1];
  assert.deepEqual(quoted(schema), SHAPE_NAMES);
  assert.deepEqual(quoted(cms), SHAPE_NAMES);
});

test('cluster labels in the pipeline match the site', () => {
  const site = Object.fromEntries([...read('src/data/site.ts').matchAll(/^\s+'?([a-z-]+)'?: \{\n\s+label: '([^']+)'/gm)]
    .map(([, id, label]) => [id, label]));
  const pipeline = Object.fromEntries([...read('scripts/publishing/article.mjs')
    .match(/const CLUSTER_LABELS = \{([\s\S]*?)\};/)[1].matchAll(/'?([a-z-]+)'?: '([^']+)'/g)].map(([, id, label]) => [id, label]));
  assert.equal(Object.keys(site).length, 5);
  assert.deepEqual(pipeline, site);
});
