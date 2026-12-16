import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';

const ARTICLE = 'src/content/blog/molmoweb-2-is-a-recipe-you-can-test-not-a-swap-2bd72e85.md';
const gate = (...args) =>
  spawnSync(process.execPath, ['scripts/quality-gate.mjs', '--offline', '--json', ...args], { encoding: 'utf8' });
const codes = (result) => JSON.parse(result.stdout).report.flatMap(({ errors }) => errors.map(({ code }) => code));

test('--as-of judges news freshness on the given day, not today', () => {
  assert.ok(!codes(gate('--as-of=2026-12-04', ARTICLE)).includes('stale-news-hook'));
  assert.ok(codes(gate('--as-of', '2026-12-16', ARTICLE)).includes('stale-news-hook'));
});

test('--as-of rejects anything but a calendar date', () => {
  const result = gate('--as-of=yesterday', ARTICLE);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /--as-of must be a date/);
  assert.throws(() => execFileSync(process.execPath, ['scripts/quality-gate.mjs', '--as-of'], { stdio: 'pipe' }));
});
