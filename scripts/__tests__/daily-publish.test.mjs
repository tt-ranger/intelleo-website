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
  slug: 'batch-or-streaming-start-with-the-deadline',
  eventId: 'event-1',
  format: 'analysis',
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

function fixture({
  drafts = [artifact],
  prStates = ['OPEN', 'MERGED'],
  live = [true],
  dirty = '',
  failOn = null,
} = {}) {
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
    refreshSources: async () => {
      calls.push('refreshSources');
    },
    draftArticle: async (_db, _run, { stage }) => {
      calls.push('draftArticle');
      const draft = pending.shift() ?? null;
      if (draft) await stage(draft);
      return draft;
    },
    findCorrection: async () => null,
  };
  const publisher = new TestPublisher({
    store,
    run: async () => assert.fail('No model call is expected.'),
    sh,
    now,
    log: () => {},
    sleep: async () => {},
    pipeline,
    live: async () => liveChecks.shift() ?? false,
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
  assert.ok(
    calls.some((line) =>
      line.startsWith(`gh pr create --base main --head ${branch} --title Article: Batch or streaming?`),
    ),
  );
  assert.ok(calls.includes('gh pr merge 42 --auto --squash --delete-branch'));
  assert.ok(store.succeededToday(day, 'article'));
  assert.deepEqual(
    store.publishedDrafts(30, Date.now()).map(({ slug }) => slug),
    [artifact.slug],
  );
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

test('a failed quality check alerts once and does not report publication until the article is live', async () => {
  const { store, publisher, calls } = windowFixture({ now: morning });
  const draft = { ...verifiedArtifact(), facts: { pass: false, blockers: ['Check this claim.'] } };
  publisher.pipeline.draftArticle = async () => ({ ...draft, digest: digestOf(draft) });
  await publisher.draftDaily();
  publisher.now = afternoon;
  publisher.sleep = async () => assert.fail('Do not keep polling a failed check.');
  publisher.prState = () => ({
    state: 'OPEN',
    statusCheckRollup: [{ name: 'content-quality', conclusion: 'FAILURE' }],
  });
  const result = await publisher.publishDue();
  assert.match(result.published[0].note, /failed content-quality/);
  await publisher.checkOpenRuns();
  const [open] = store.openRuns();
  assert.equal(open.reason, result.published[0].note);
  assert.equal(calls.filter((line) => line.includes('Publication blocked')).length, 1);
  assert.equal(store.openIssues().size, 0);
  publisher.prState = () => ({ state: 'MERGED' });
  await publisher.checkOpenRuns();
  assert.equal(store.getRun(open.id).status, 'published');
  assert.deepEqual(store.openIssues().get(draft.slug).issues, draft.facts.blockers);
});

test('a rejected Anthropic key alerts the editor without exposing the provider response', async () => {
  const { publisher, calls } = fixture();
  publisher.pipeline.draftArticle = async () => {
    throw new Error('pick_hero: 401 invalid x-api-key, private details');
  };
  await assert.rejects(publisher.draftDaily(), /401/);
  const alert = calls.find((line) => line.startsWith('notify-send'));
  assert.match(alert, /ANTHROPIC_API_KEY/);
  assert.doesNotMatch(alert, /private details/);
});

test('the run lock rejects a live holder and reclaims a stale one', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'editorial-lock-')), 'run.lock');
  const release = acquireLock(path);
  assert.throws(() => acquireLock(path), /Another editorial run is active/);
  release();
  writeFileSync(path, '999999999');
  acquireLock(path)();
});

// ---- Review window: draft at 09:00, publish at 14:30 unless nixed or paused ----
import { digestOf } from '../publishing/article.mjs';
import { overrideFactCheck } from '../publishing/review.mjs';

const morning = Date.parse('2026-11-24T03:30:00Z'); // 09:00 IST
const afternoon = Date.parse('2026-11-24T09:00:00Z'); // 14:30 IST
function verifiedArtifact(slug = 'batch-or-streaming-start-with-the-deadline') {
  const draft = {
    slug,
    eventId: `event-${slug}`,
    format: 'analysis',
    image: 'aW1n',
    figures: [],
    hero: { src: `/images/editorial/${slug}.webp` },
    markdown: `---\ntitle: Batch or streaming? Start with the deadline\npublishDate: 2026-11-24T03:30:00.000Z\n---\nBody.`,
    facts: { pass: true, blockers: [] },
    editorial: { pass: true },
    evidence: { brief: { template: 'scorecard', sources: [1, 2, 3] }, claims: [1] },
  };
  return { ...draft, digest: digestOf(draft) };
}

function windowFixture({ now, prStates = ['MERGED'], live = [true] } = {}) {
  const base = fixture({ drafts: [verifiedArtifact()], prStates, live });
  base.publisher.now = now;
  base.snapshots = [];
  base.publisher.snapshot = (id) => base.snapshots.push(['keep', id]);
  base.publisher.unsnapshot = (id) => base.snapshots.push(['drop', id]);
  return base;
}

test('the 09:00 run holds a validated draft for 14:30 without touching git, and notifies', async () => {
  const { store, calls, publisher, snapshots } = windowFixture({ now: morning });
  const outcome = await publisher.draftDaily();
  assert.equal(outcome.article.status, 'pending');
  assert.equal(outcome.article.publishAt, '2026-11-24T09:00:00.000Z');
  assert.ok(
    !calls.some(
      (line) => line.startsWith('git checkout --quiet -b') || line.startsWith('git push') || line.startsWith('gh pr'),
    ),
  );
  assert.ok(calls.some((line) => line.startsWith('notify-send') && line.includes('Draft ready: Batch or streaming?')));
  assert.deepEqual(snapshots, [['keep', 1]]);
  assert.deepEqual(
    store.pendingRuns().map(({ status, origin }) => [status, origin]),
    [['pending', 'automatic']],
  );
  // The day is taken: a second 09:00 run (e.g. after a reboot) drafts nothing, but still reads the feeds, which keep
  // only their newest items.
  await publisher.draftDaily();
  assert.equal(calls.filter((line) => line === 'draftArticle').length, 1);
  assert.equal(calls.filter((line) => line === 'refreshSources').length, 2);
});

test('a draft made after 14:30 waits for the next day', async () => {
  const { publisher } = windowFixture({ now: Date.parse('2026-11-24T10:00:00Z') });
  assert.equal((await publisher.draftDaily()).article.publishAt, '2026-11-25T09:00:00.000Z');
});

test('the 14:30 run publishes due drafts, redated, and never nixed or paused ones', async () => {
  const { store, calls, publisher, snapshots } = windowFixture({ now: morning });
  await publisher.draftDaily();
  const [held] = store.pendingRuns();
  publisher.now = held.publish_at && Date.parse(held.publish_at) - 60_000;
  assert.deepEqual((await publisher.publishDue()).published, [], 'not due yet');

  publisher.now = afternoon;
  const outcome = await publisher.publishDue();
  assert.deepEqual(outcome.published, [{ status: 'published', pr: 42, slug: held.slug }]);
  assert.ok(calls.some((line) => line.startsWith('gh pr merge 42 --auto --squash')));
  assert.match(store.getRun(held.id).draft.markdown, /publishDate: 2026-11-24T09:00:00.000Z/);
  assert.deepEqual(snapshots.at(-1), ['drop', held.id]);

  for (const status of ['nixed', 'paused']) {
    const other = windowFixture({ now: morning });
    await other.publisher.draftDaily();
    const [run] = other.store.pendingRuns();
    other.store.updateRun(run.id, { status });
    other.publisher.now = afternoon;
    assert.deepEqual((await other.publisher.publishDue()).published, []);
    assert.ok(!other.calls.some((line) => line.startsWith('git push')), `${status} drafts never publish`);
  }
});

test('nixing frees the day; paused drafts expire after a week', async () => {
  const { store, publisher } = windowFixture({ now: morning });
  await publisher.draftDaily();
  const [run] = store.pendingRuns();
  store.updateRun(run.id, { status: 'nixed' });
  assert.equal(store.succeededToday('2026-11-24', 'article'), false);
  assert.deepEqual(store.usedEvents(), [run.draft.eventId], 'a nixed story is not planned again');
  assert.deepEqual(store.usedEvents({ nixed: false }), [], "but the editor's own brief may draft it anew");

  const paused = windowFixture({ now: morning });
  await paused.publisher.draftDaily();
  const [held] = paused.store.pendingRuns();
  paused.store.updateRun(held.id, { status: 'paused' }, morning);
  assert.equal(paused.store.expirePaused(morning + 8 * 86_400_000), 1);
  assert.equal(paused.store.getRun(held.id).status, 'nixed');
});

test("an editor's override publishes over the blockers and records them to fix later; a broken draft still waits", async () => {
  const { store, calls, publisher } = windowFixture({ now: morning });
  await publisher.draftDaily();
  const [run] = store.pendingRuns();
  const blocked = { ...run.draft, facts: { pass: false, blockers: ['The latency figure is not in the source.'] } };
  // A draft whose hero image no longer matches its slug is not intact: it waits in the desk, whatever its verdicts.
  const broken = { ...blocked, hero: { src: '/images/editorial/another-slug.webp' } };
  store.updateRun(run.id, { draft: { ...broken, digest: digestOf(broken) } });
  publisher.now = afternoon;
  assert.deepEqual((await publisher.publishDue()).published, []);
  assert.match(store.getRun(run.id).reason, /not intact/);
  assert.ok(!calls.some((line) => line.startsWith('git push')));

  assert.throws(() => overrideFactCheck(blocked, { reason: 'no' }), /at least 10 characters/);
  const intact = { ...blocked, digest: digestOf(blocked) };
  store.updateRun(run.id, {
    draft: overrideFactCheck(intact, { reason: 'The figure is in the second source.', now: morning }),
  });
  const outcome = await publisher.publishDue();
  assert.equal(outcome.published[0].status, 'published');
  assert.ok(calls.some((line) => line.includes('published over its blockers by Sandeep Sudheendra')));
  assert.deepEqual(
    store.openIssues().get(blocked.slug)?.issues,
    ['The latency figure is not in the source.'],
    'publishing over the objections is a decision to publish, not proof they were wrong: they stay listed until fixed',
  );
});

test('preview rebuilds a pending draft without requiring a verdict, and leaves the checkout clean', async () => {
  const { store, calls, publisher, snapshots } = windowFixture({ now: morning });
  await publisher.draftDaily();
  const [run] = store.pendingRuns();
  const staged = [];
  publisher.stage = async (artifact, options) => {
    staged.push(options);
  };
  await publisher.previewRun(run.id);
  assert.deepEqual(staged, [{ verified: false }]);
  assert.deepEqual(snapshots.at(-1), ['keep', run.id]);
  assert.ok(calls.filter((line) => line === 'git checkout --quiet --force main').length >= 2);
  store.updateRun(run.id, { status: 'published' });
  await assert.rejects(publisher.previewRun(run.id), /not a draft in the review window/);
});

// ---- Curated briefs from the desk ----
test('the 09:00 draft uses a queued brief, still reads the feeds, and records the run on the brief', async () => {
  const { store, calls, publisher } = windowFixture({ now: morning });
  let passed;
  publisher.pipeline.draftArticle = async (_db, _run, options) => {
    passed = options.curated;
    const draft = { ...verifiedArtifact(), origin: 'curated' };
    await options.stage(draft);
    return draft;
  };
  const id = store.addBrief({
    leadUrl: 'https://a.example/1',
    sourceUrls: ['https://b.example/2', 'https://c.example/3'],
    notes: 'Lead with cost.',
    format: 'analysis',
  });
  const outcome = await publisher.draftDaily();
  assert.equal(outcome.brief, id);
  assert.deepEqual(passed, {
    leadUrl: 'https://a.example/1',
    sourceUrls: ['https://b.example/2', 'https://c.example/3'],
    notes: 'Lead with cost.',
    format: 'analysis',
  });
  assert.equal(calls.filter((line) => line === 'refreshSources').length, 1);
  assert.equal(store.getBrief(id).status, 'drafted');
  assert.equal(store.getBrief(id).run_id, outcome.article.run);
  assert.equal(store.getRun(outcome.article.run).origin, 'curated');
});

test('a curated draft replaces an automatic one waiting for the slot, and otherwise takes the next free day', async () => {
  const { store, calls, publisher, snapshots } = windowFixture({ now: morning });
  await publisher.draftDaily();
  const [automatic] = store.pendingRuns();
  const curatedDraft = async (_db, _run, options) => {
    const draft = { ...verifiedArtifact('curated-pick-for-the-day'), origin: 'curated' };
    await options.stage(draft);
    return draft;
  };
  publisher.pipeline.draftArticle = curatedDraft;
  const first = store.addBrief({ leadUrl: 'a', sourceUrls: ['b', 'c'], status: 'generating' });
  const replaced = await publisher.draftDaily({ briefId: first });
  assert.equal(replaced.day, '2026-11-24');
  assert.equal(store.getRun(automatic.id).status, 'nixed');
  assert.match(store.getRun(automatic.id).reason, /Replaced by the editor/);
  assert.deepEqual(snapshots.at(-1), ['drop', automatic.id]);

  // Today now holds a curated draft, so the next pick goes to tomorrow.
  const second = store.addBrief({ leadUrl: 'd', sourceUrls: ['e', 'f'], status: 'generating' });
  publisher.pipeline.draftArticle = async (_db, _run, options) => {
    const draft = { ...verifiedArtifact('second-curated-pick-here'), origin: 'curated' };
    await options.stage(draft);
    return draft;
  };
  const next = await publisher.draftDaily({ briefId: second });
  assert.equal(next.day, '2026-11-25');
  assert.equal(next.article.publishAt, '2026-11-25T09:00:00.000Z');
  await assert.rejects(publisher.draftDaily({ briefId: second }), /not waiting to be drafted/);
  // Only the scheduled run read the feeds; a brief drafted from the desk uses the pool as the editor saw it.
  assert.equal(calls.filter((line) => line === 'refreshSources').length, 1);
});

test('a curated brief that cannot be drafted is marked failed with the reason', async () => {
  const { store, publisher } = windowFixture({ now: morning });
  publisher.pipeline.draftArticle = async () => {
    throw new Error('The planner could not make a sound brief from this selection: no primary source was included.');
  };
  const id = store.addBrief({ leadUrl: 'a', sourceUrls: ['b', 'c'], status: 'generating' });
  await assert.rejects(publisher.draftDaily({ briefId: id }), /no primary source/);
  assert.equal(store.getBrief(id).status, 'failed');
  assert.match(store.getBrief(id).reason, /no primary source/);
  assert.equal(store.succeededToday('2026-11-24', 'article'), false, 'the day stays free for the automatic draft');
});

test('a draft with open issues says so, publishes with errors at its slot, and its issues are recorded', async () => {
  const { store, calls, publisher } = windowFixture({ now: morning });
  const base = verifiedArtifact();
  const blocked = {
    ...base,
    held: true,
    facts: { pass: false, blockers: ['Paragraph 4 overstates.', 'The answer generalises.'] },
    evidence: {
      ...base.evidence,
      brief: { ...base.evidence.brief, composition: { open: ['No per-system figures for the drop.'] } },
    },
  };
  publisher.pipeline.draftArticle = async (_db, _run, { stage }) => {
    await stage(blocked, { verified: false });
    return { ...blocked, digest: digestOf(blocked) };
  };
  const outcome = await publisher.draftDaily();
  assert.deepEqual([outcome.article.status, outcome.article.held], ['pending', 2]);
  const [run] = store.pendingRuns();
  assert.match(run.reason, /^2 issues open: publishes with errors at its slot/);
  assert.ok(
    calls.some((line) => line.startsWith('notify-send') && line.includes('Draft has 2 issues: Batch or streaming?')),
  );
  publisher.now = afternoon;
  const published = await publisher.publishDue();
  assert.equal(published.published[0].status, 'published');
  assert.ok(calls.some((line) => line.includes('Published with errors: 2 open fact-check or editorial issues')));
  const shipped = store.getRun(run.id).draft;
  assert.deepEqual([shipped.override.automatic, shipped.override.by], [true, 'Intelleo editorial run']);
  assert.deepEqual(store.openIssues().get(run.slug), {
    runId: run.id,
    issues: ['Paragraph 4 overstates.', 'The answer generalises.'],
    open: ['No per-system figures for the drop.'],
    recordedAt: new Date(afternoon).toISOString(),
  });
});

test('article issues: recording replaces the list, and an empty record clears it', () => {
  const { store } = windowFixture({ now: morning });
  store.recordIssues('some-article-slug', { runId: 1, issues: ['A'], open: [] }, morning);
  store.recordIssues('some-article-slug', { runId: 2, issues: ['B', 'C'], open: ['D'] }, afternoon);
  assert.deepEqual(store.openIssues().get('some-article-slug'), {
    runId: 2,
    issues: ['B', 'C'],
    open: ['D'],
    recordedAt: new Date(afternoon).toISOString(),
  });
  store.recordIssues('some-article-slug', { runId: 3 }, afternoon);
  assert.equal(store.openIssues().size, 0);
});
