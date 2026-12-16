/**
 * Some lists must be repeated because the Node scripts cannot import the
 * site's TypeScript. These tests fail as soon as a copy drifts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEGACY_SHAPE_NAMES, TEMPLATE_NAMES } from '../publishing/templates.mjs';
import { TITLE_STYLE_NAMES } from '../publishing/headers.mjs';
import { INFOBOX_TYPES } from '../publishing/infoboxes.mjs';
import { INFOBOX_LABELS } from '../../src/plugins/remark-infoboxes.mjs';

const read = (path) => readFileSync(path, 'utf8');
const quoted = (text) => [...text.matchAll(/'([a-z-]+)'/g)].map(([, value]) => value);

test('templates, shapes, title styles and box types match across the pipeline, content schema and CMS', () => {
  const config = read('src/content/config.ts');
  const cms = read('src/pages/admin/config.yml.ts');
  const list = (text, pattern) => quoted(text.match(pattern)[1]);
  assert.deepEqual(list(config, /shape: z\.enum\(\[([\s\S]*?)\]\)/), LEGACY_SHAPE_NAMES);
  assert.deepEqual(list(cms, /const ARTICLE_SHAPES = \[([^\]]*)\]/), LEGACY_SHAPE_NAMES);
  assert.deepEqual(list(config, /template: z\.enum\(\[([^\]]*)\]\)/), TEMPLATE_NAMES);
  assert.deepEqual(list(cms, /const ARTICLE_TEMPLATES = \[([^\]]*)\]/), TEMPLATE_NAMES);
  assert.deepEqual(list(config, /headerStyle: z\.enum\(\[([^\]]*)\]\)/), TITLE_STYLE_NAMES);
  assert.deepEqual(list(cms, /const TITLE_STYLES = \[([^\]]*)\]/), TITLE_STYLE_NAMES);
  const boxTypes = (text) =>
    [...text.match(/type: z\.enum\(\[([^\]]*)\]\)/)[1].matchAll(/'([A-Za-z]+)'/g)].map(([, v]) => v);
  assert.deepEqual(boxTypes(config), INFOBOX_TYPES);
  assert.deepEqual(
    [...cms.match(/const INFOBOX_TYPES = \[([^\]]*)\]/)[1].matchAll(/'([A-Za-z]+)'/g)].map(([, v]) => v),
    INFOBOX_TYPES,
  );
  assert.deepEqual(Object.keys(INFOBOX_LABELS), INFOBOX_TYPES);
});

test('the desk credits the same editor name as the site', async () => {
  const { EDITOR } = await import('../publishing/review.mjs');
  assert.equal(read('src/data/site.ts').match(/export const AUTHOR = \{\s+name: '([^']+)'/)[1], EDITOR);
});

test('cluster labels in the pipeline match the site', () => {
  const site = Object.fromEntries(
    [...read('src/data/site.ts').matchAll(/^\s+'?([a-z-]+)'?: \{\n\s+label: '([^']+)'/gm)].map(([, id, label]) => [
      id,
      label,
    ]),
  );
  const pipeline = Object.fromEntries(
    [
      ...read('scripts/publishing/article.mjs')
        .match(/const CLUSTER_LABELS = \{([\s\S]*?)\};/)[1]
        .matchAll(/'?([a-z-]+)'?: '([^']+)'/g),
    ].map(([, id, label]) => [id, label]),
  );
  assert.equal(Object.keys(site).length, 5);
  assert.deepEqual(pipeline, site);
});
