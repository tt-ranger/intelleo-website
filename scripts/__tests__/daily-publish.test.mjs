import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DailyPublisher, acquireLock, branchName } from '../daily-publish.mjs';
import { EditorialStore } from '../publishing/local-store.mjs';

const now = Date.parse('2026-11-24T09:00:00Z');
const day = '2026-11-24';
const artifact = {
  slug: 'batch-or-streaming-start-with-the-deadline', eventId: 'event-1', format: 'analysis',
  markdown: '---\ntitle: Batch or streaming? Start with the deadline\n---\nBody.',
  evidence: { brief: { shape: 'comparison', sources: [1, 2, 3] }, claims: [1, 2] },
};

/** Stages without touching the repository: the gate and build are covered by the gate's own tests. */
class TestPublisher extends DailyPublisher {
  async stage(draft) {
    this.staged.push(draft.slug);
    this.files = [`src/content/blog/${draft.slug}.md`];
  }
}

function fixture({ drafts = [artifact], prStates = ['OPEN', 'MERGED'], live = [true], dirty = '', failOn = null } = {}) {
  const store = new EditorialStore();
  const calls = [];
  const states = [...prStates];
  const liveChecks = [...live];
  const sh = (command, args) => {
    const line = `${command} ${args.join(' ')}`;
    calls.push(line);
    if (failOn && line.startsWith(failOn)) throw new Error(`${failOn} failed`);
    if (line === 'git status --porcelain') return dirty;
    if (line === 'git rev-parse --abbrev-ref HEAD') return 'main';
    if (line.startsWith('git rev-parse')) return 'abc123';
    if (line.startsWith('gh pr create')) return 'https://github.com/tt-ranger/intelleo-website/pull/42';
    if (line.startsWith('gh pr view')) return JSON.stringify({ state: states.length > 1 ? states.shift() : states[0] });
    return '';
  };
  const pending = [...drafts];
  const pipeline = {
    refreshSources: async () => { calls.push('refreshSources'); },
    draftArticle: async (_db, _run, { stage }) => {
      calls.push('draftArticle');
      const draft = pending.shift() ?? null;
      if (draft) await stage(draft);
      return draft;
    },
    findCorrection: async () => null,
  };
  const publisher = new TestPublisher({
    store, run: async () => assert.fail('No model call is expected.'), sh, now, log: () => {},
    sleep: async () => {}, pipeline, live: async () => liveChecks.shift() ?? false,
    waits: { merge: 1000, live: 1000, poll: 0 },
  });
  publisher.staged = [];
  return { store, calls, publisher };
}

test('a qualifying draft is opened with auto-merge, then recorded once it is live', async () => {
  const { store, calls, publisher } = fixture();
  const outcome = await publisher.publishDaily();
  assert.deepEqual(outcome.article, { status: 'published', pr: 42, slug: artifact.slug });
  const branch = `editorial/${day}-${artifact.slug}`;
  assert.ok(calls.includes(`git checkout --quiet -b ${branch}`));
  assert.ok(calls.includes(`git add -- src/content/blog/${artifact.slug}.md`));
  assert.ok(calls.includes(`git push --quiet -u origin ${branch}`));
  assert.ok(calls.some((line) => line.startsWith(`gh pr create --base main --head ${branch} --title Article: Batch or streaming?`)));
  assert.ok(calls.includes('gh pr merge 42 --auto --squash --delete-branch'));
  assert.ok(store.succeededToday(day, 'article'));
  assert.deepEqual(store.publishedDrafts(30, Date.now()).map(({ slug }) => slug), [artifact.slug]);
});

test('a second run on the same day is idempotent unless forced', async () => {
  const { calls, publisher } = fixture({ drafts: [artifact, { ...artifact, slug: 'another-article-for-the-day' }] });
  await publisher.publishDaily();
  const drafted = () => calls.filter((line) => line === 'draftArticle').length;
  await publisher.publishDaily();
  assert.equal(drafted(), 1);
  await publisher.publishDaily({ force: true });
  assert.equal(drafted(), 2);
});

test('a day with no qualifying draft is skipped without touching git, and may be retried', async () => {
  const { store, calls, publisher } = fixture({ drafts: [] });
  const outcome = await publisher.publishDaily();
  assert.equal(outcome.article.status, 'skipped');
  assert.ok(!calls.some((line) => line.startsWith('git checkout --quiet -b') || line.startsWith('git push')));
  assert.equal(store.succeededToday(day, 'article'), false);
});

test('a failure after pushing removes the remote branch, restores the checkout and records the error', async () => {
  const { store, calls, publisher } = fixture({ failOn: 'gh pr create' });
  await assert.rejects(publisher.publishDaily(), /gh pr create failed/);
  const branch = branchName(day, artifact.slug);
  assert.ok(calls.includes(`git push --quiet origin --delete ${branch}`));
  assert.ok(calls.includes('git checkout --quiet --force main'));
  assert.ok(calls.includes(`git branch -D ${branch}`));
  assert.equal(store.succeededToday(day, 'article'), false);
  const [run] = store.db.prepare('select status, reason from runs').all();
  assert.equal(run.status, 'failed');
  assert.match(run.reason, /gh pr create failed/);
});

test('uncommitted changes stop the run before any drafting', async () => {
  const { calls, publisher } = fixture({ dirty: ' M README.md' });
  await assert.rejects(publisher.publishDaily(), /uncommitted changes/);
  assert.ok(!calls.includes('draftArticle'));
});

test('dry-run and no-push never push', async () => {
  for (const option of ['dryRun', 'noPush']) {
    const { store, calls, publisher } = fixture();
    const outcome = await publisher.publishDaily({ [option]: true });
    assert.equal(outcome.article.status, option === 'dryRun' ? 'dry-run' : 'committed');
    assert.ok(!calls.some((line) => line.startsWith('git push') || line.startsWith('gh pr')));
    assert.equal(store.succeededToday(day, 'article'), false);
  }
});

test('a PR left open by an earlier run is resolved on the next run', async () => {
  const { store, publisher } = fixture({ drafts: [], prStates: ['MERGED'], live: [true] });
  const merged = store.startRun('2026-11-23', 'article', now);
  store.updateRun(merged, { status: 'opened', pr: 40, slug: 'older-article-slug', draft: artifact });
  await publisher.publishDaily();
  assert.equal(store.getRun(merged).status, 'published');

  const closed = fixture({ drafts: [], prStates: ['CLOSED'] });
  const id = closed.store.startRun('2026-11-23', 'article', now);
  closed.store.updateRun(id, { status: 'opened', pr: 41, draft: artifact });
  await closed.publisher.publishDaily();
  assert.equal(closed.store.getRun(id).status, 'failed');
});

test('a merged PR that is not live yet stays open for the next run', async () => {
  const { store, publisher } = fixture({ live: [false, false, false, false] });
  publisher.waits.live = 0;
  const outcome = await publisher.publishDaily();
  assert.equal(outcome.article.status, 'opened');
  assert.equal(store.openRuns().length, 1);
});

test('the run lock rejects a live holder and reclaims a stale one', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'editorial-lock-')), 'run.lock');
  const release = acquireLock(path);
  assert.throws(() => acquireLock(path), /Another editorial run is active/);
  release();
  writeFileSync(path, '999999999');
  acquireLock(path)();
});
