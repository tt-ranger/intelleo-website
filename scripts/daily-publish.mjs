#!/usr/bin/env node
/**
 * Daily editorial run, from this workstation.
 *
 *   npm run publish:daily -- draft [--brief <id>] [--force]   09:00: draft the next article into the review window
 *   npm run publish:daily -- publish           14:30: publish due drafts nobody nixed or paused
 *   npm run publish:daily -- preview <run-id>  rebuild a draft's preview after an edit in the desk
 *   npm run publish:daily -- apply <run-id>    ship a desk change to a published article (edit, unpublish, republish)
 *   npm run publish:daily -- seed [--days=90] [--dry-run]   one-time: read the last months of our feeds into the store
 *   npm run publish:daily [-- --dry-run | --no-push | --force]   one shot: draft and publish now
 *
 * A draft waits in the review window (see scripts/desk.mjs) until its publish
 * time. Publishing opens a PR with auto-merge so GitHub merges it once the
 * required `content-quality` check passes. A missed day (nothing qualified)
 * is recorded, not forced.
 *
 *   --dry-run  write and validate the article, leave it uncommitted
 *   --no-push  commit to a local branch, but do not push or open a PR
 *   --force    run even if today's article is already open or live
 *
 * This module runs the day's flows (draft, publish, preview, apply). Scheduling, checkout management, artifacts,
 * pull-request delivery and deployment verification live in scripts/publishing/delivery/.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { editorialDay, listPublished, loadRegistry, parseArticleText } from './lib/articles.mjs';
import { redateArtifact } from './publishing/article.mjs';
import { findCorrection } from './publishing/corrections.mjs';
import { changedArticle, changeFiles, removeSnapshot, snapshotSite } from './publishing/delivery/artifacts.mjs';
import { acquireLock, checkoutMethods, shell } from './publishing/delivery/checkout.mjs';
import { deployMethods } from './publishing/delivery/deploy-verify.mjs';
import { prMethods } from './publishing/delivery/pr.mjs';
import { DAY_MS, MINUTE, publishSlot } from './publishing/delivery/schedule.mjs';
import { artifactPaths, verifyLive } from './publishing/github.mjs';
import { illustrationClient } from './publishing/illustration.mjs';
import { mascotClient } from './publishing/mascot.mjs';
import { BudgetExhausted, modelClient } from './publishing/models.mjs';
import { draftArticle, refreshSources } from './publishing/pipeline.mjs';
import { replayRun } from './publishing/replay.mjs';
import { compareRun, evaluationSet, monitorReport, reviewSheet } from './publishing/evaluation.mjs';
import { publishWithErrors } from './publishing/review.mjs';
import { seedHistory } from './publishing/seed.mjs';
import { editorialHome, openStore } from './publishing/store.mjs';

export { publishSlot } from './publishing/delivery/schedule.mjs';
export {
  changedArticle,
  changeFiles,
  contentHash,
  removeSnapshot,
  snapshotSite,
} from './publishing/delivery/artifacts.mjs';
export { acquireLock, branchName, shell } from './publishing/delivery/checkout.mjs';

export const DESK_URL = 'http://127.0.0.1:4400';

export class DailyPublisher {
  constructor({
    store,
    run,
    illustrate = null,
    drawMascot = null,
    sh = shell,
    now = Date.now(),
    log = console.log,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    pipeline = { refreshSources, draftArticle, findCorrection },
    live = verifyLive,
    waits = { merge: 25 * MINUTE, live: 10 * MINUTE, poll: 30_000 },
    snapshot = snapshotSite,
    unsnapshot = removeSnapshot,
  }) {
    Object.assign(this, {
      store,
      run,
      illustrate,
      drawMascot,
      sh,
      now,
      log,
      sleep,
      pipeline,
      live,
      waits,
      snapshot,
      unsnapshot,
    });
    this.day = editorialDay(now);
  }

  /**
   * The publish slot for a new draft. An automatic draft takes the next slot only if it is free. A curated draft
   * (the editor's pick) may replace an automatic draft still waiting there, or else takes the next free day.
   */
  chooseSlot(curated) {
    const first = publishSlot(this.now);
    for (let offset = 0; offset < (curated ? 7 : 1); offset++) {
      const publishAt = first + offset * DAY_MS;
      const holders = this.store.dayHolders(editorialDay(publishAt));
      if (!holders.length) return { publishAt, replace: [] };
      const replaceable = holders.every(
        (run) => ['pending', 'paused'].includes(run.status) && run.origin !== 'curated',
      );
      if (curated && replaceable) return { publishAt, replace: holders };
    }
    return null;
  }

  /** 09:00 (or the desk's "Generate now"): drafts the next article and holds it in the review window. */
  async draftDaily({ force = false, briefId = null } = {}) {
    this.mode = { dryRun: false, noPush: false };
    await this.checkOpenRuns();
    this.store.expirePaused(this.now);
    const brief = briefId ? this.store.getBrief(briefId) : this.store.nextQueuedBrief();
    if (briefId && (!brief || !['queued', 'generating'].includes(brief.status)))
      throw new Error(`Brief ${briefId} is not waiting to be drafted.`);
    const slot = force ? { publishAt: publishSlot(this.now), replace: [] } : this.chooseSlot(Boolean(brief));
    const outcome = { day: slot ? editorialDay(slot.publishAt) : null, ...(brief && { brief: brief.id }) };
    // The scheduled run (no brief named by the desk) reads the feeds every day, whether or not it drafts: feeds keep
    // only their newest items, so a day without a refresh loses stories for good.
    const scheduled = !briefId;
    if (!slot) {
      this.log(JSON.stringify({ article: 'already drafted or published', day: editorialDay(publishSlot(this.now)) }));
      if (brief)
        this.store.updateBrief(brief.id, {
          status: 'queued',
          reason: 'No free slot in the next 7 days; still queued.',
        });
      if (scheduled) await this.pipeline.refreshSources(this.store, this.run, { now: this.now, log: this.log });
      return outcome;
    }
    const curated = brief && {
      leadUrl: brief.lead_url,
      sourceUrls: brief.source_urls,
      notes: brief.notes,
      format: brief.format,
    };
    this.prepareCheckout();
    try {
      outcome.article = await this.attempt(
        'article',
        async (runId) => {
          // A brief the desk drafts now was chosen from the pool, so refreshing it would only cost time.
          if (scheduled) await this.pipeline.refreshSources(this.store, this.run, { now: this.now, log: this.log });
          return this.pipeline.draftArticle(this.store, this.run, {
            now: this.now,
            publishAt: slot.publishAt,
            illustrate: this.illustrate,
            drawMascot: this.drawMascot,
            log: this.log,
            curated,
            stage: (artifact, options) => this.stage(artifact, options),
            record: (entry) => this.store.saveAttempt(runId, entry),
          });
        },
        { day: outcome.day, finish: (id, _kind, artifact) => this.hold(id, artifact, slot.publishAt) },
      );
    } catch (error) {
      if (brief) this.store.updateBrief(brief.id, { status: 'failed', reason: error.message });
      throw error;
    }
    if (brief) {
      const drafted = outcome.article.status === 'pending';
      this.store.updateBrief(
        brief.id,
        drafted
          ? { status: 'drafted', runId: outcome.article.run }
          : { status: 'failed', reason: outcome.article.reason },
      );
      if (drafted) {
        for (const run of slot.replace) {
          this.store.updateRun(run.id, { status: 'nixed', reason: "Replaced by the editor's curated draft." });
          this.unsnapshot(run.id);
        }
      }
    }
    outcome.spentUsd = (this.store.spentMicros(this.day) / 1e6).toFixed(4);
    this.log(JSON.stringify({ summary: outcome }));
    return outcome;
  }

  /** Keeps a validated draft for review: a preview snapshot, the publish time, and a desktop notice. */
  hold(id, artifact, publishAt) {
    this.snapshot(id);
    this.discardChanges();
    // A draft with fact-check or editorial objections left publishes at its slot anyway ("Published with errors"),
    // with the issues recorded for fixing later, unless the editor fixes, pauses or nixes it first.
    const blockers = artifact.facts?.pass === false ? artifact.facts.blockers.length : 0;
    const issues = `${blockers} issue${blockers === 1 ? '' : 's'}`;
    this.store.updateRun(id, {
      status: 'pending',
      publish_at: new Date(publishAt).toISOString(),
      origin: artifact.origin ?? 'automatic',
      ...(blockers && { reason: `${issues} open: publishes with errors at its slot unless you fix, pause or nix it.` }),
    });
    const { title } = parseArticleText(artifact.markdown, `${artifact.slug}.md`).data;
    const at = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(publishAt);
    if (blockers)
      this.notify(
        `Draft has ${issues}: ${title}`,
        `Publishes with errors at ${at} IST unless you fix, pause or nix it. ${DESK_URL}`,
      );
    else this.notify(`Draft ready: ${title}`, `Publishes ${at} IST unless you nix, pause or edit it. ${DESK_URL}`);
    this.log(
      JSON.stringify({
        day: editorialDay(publishAt),
        article: blockers ? 'held' : 'pending',
        slug: artifact.slug,
        run: id,
        publishAt: new Date(publishAt).toISOString(),
        ...(blockers && { blockers }),
      }),
    );
    return {
      status: 'pending',
      slug: artifact.slug,
      run: id,
      publishAt: new Date(publishAt).toISOString(),
      ...(blockers && { held: blockers }),
    };
  }

  /**
   * What an article went live with that still needs fixing: the objections it was published over automatically, and
   * the gaps the composer could not close. An editor's own override dismissed the objections, so only gaps remain.
   */
  /**
   * Records what an article went live with: the objections it was published over, by the run or by an editor's
   * override (the override is the decision to publish, not proof the objections were wrong), and the composer's
   * open gaps. They clear when a later edit checks clean.
   */
  recordIssues(runId, artifact) {
    // Recorded with their class and severity when the verdict carries them, so the desk can show how serious each is.
    const issues = artifact.facts?.pass
      ? []
      : artifact.facts?.issues?.length
        ? artifact.facts.issues
        : (artifact.facts?.blockers ?? []);
    const open = artifact.evidence?.brief?.composition?.open ?? [];
    this.store.recordIssues(artifact.slug, { runId, issues, open }, this.now);
    if (issues.length || open.length)
      this.log(
        JSON.stringify({
          article: 'published with errors',
          run: runId,
          slug: artifact.slug,
          issues: issues.length,
          open: open.length,
        }),
      );
  }

  notify(summary, body) {
    try {
      this.sh('notify-send', ['--app-name=Intelleo editorial', summary, body]);
    } catch {
      /* No desktop session: the log is enough. */
    }
  }

  /** 14:30: publishes every due draft that was not nixed or paused, then checks for corrections. */
  async publishDue() {
    this.mode = { dryRun: false, noPush: false };
    await this.checkOpenRuns();
    this.store.expirePaused(this.now);
    const outcome = { day: this.day, published: [] };
    for (const run of this.store.dueRuns(this.now)) {
      // Dated at publication, not at drafting, so the article shows when it went live. A draft still carrying
      // objections publishes with errors: they are recorded below, to be fixed and republished from the desk.
      let artifact = redateArtifact(run.draft, this.now);
      const approved = (artifact.facts?.pass && artifact.editorial?.pass) || artifact.override;
      if (!approved) artifact = publishWithErrors(artifact, { now: this.now });
      try {
        artifactPaths(artifact);
      } catch {
        this.store.updateRun(run.id, {
          reason:
            'Waiting in the desk: the draft is not intact (its text, images or verdicts changed). Open it in the desk and save it again.',
        });
        this.log(JSON.stringify({ article: 'held', run: run.id, slug: run.slug, reason: 'draft not intact' }));
        continue;
      }
      this.store.updateRun(run.id, { draft: artifact });
      this.prepareCheckout();
      try {
        await this.stage(artifact);
      } catch (error) {
        this.store.updateRun(run.id, { status: 'failed', reason: error.message });
        this.log(JSON.stringify({ article: 'failed', run: run.id, slug: run.slug, reason: error.message }));
        continue;
      }
      outcome.published.push(await this.ship(run.id, 'article', artifact));
      this.recordIssues(run.id, artifact);
      this.unsnapshot(run.id);
    }
    if (!this.store.succeededToday(this.day, 'correction')) {
      this.prepareCheckout();
      outcome.correction = await this.attempt(
        'correction',
        async () => {
          const artifact = await this.pipeline.findCorrection(this.store, this.run, {
            corpus: listPublished(),
            registry: loadRegistry(),
            now: this.now,
          });
          if (artifact) await this.stage(artifact);
          return artifact;
        },
        { quietSkip: true },
      );
    }
    outcome.spentUsd = (this.store.spentMicros(this.day) / 1e6).toFixed(4);
    this.log(JSON.stringify({ summary: outcome }));
    return outcome;
  }

  /** Rebuilds the preview of a pending draft, e.g. after an edit. The draft need not have passed review yet. */
  async previewRun(id) {
    this.mode = { dryRun: false, noPush: false };
    const run = this.store.getRun(id);
    if (!run?.draft || !['pending', 'paused'].includes(run.status))
      throw new Error(`Run ${id} is not a draft in the review window.`);
    this.prepareCheckout();
    try {
      await this.stage(run.draft, { verified: false });
      this.snapshot(id);
    } finally {
      this.discardChanges();
    }
    this.log(JSON.stringify({ preview: 'rebuilt', run: id }));
  }

  /** Ships a change the editor made to a published article in the desk, as its own PR with auto-merge. */
  async applyChange(id) {
    this.mode = { dryRun: false, noPush: false };
    const run = this.store.getRun(id);
    if (run?.kind !== 'change' || run.status !== 'queued') throw new Error(`Run ${id} is not a queued change.`);
    this.store.updateRun(id, { status: 'running' });
    let markdown;
    try {
      this.prepareCheckout();
      const path = `src/content/blog/${run.slug}.md`;
      if (!existsSync(path)) throw new Error(`There is no article ${run.slug} on main.`);
      const current = readFileSync(path, 'utf8');
      markdown = changedArticle(current, run.draft);
      const files = changeFiles(run.slug, run.draft.files);
      if (markdown === current && !files.length)
        throw new Error('Nothing to change: the article on main already reads this way.');
      writeFileSync(path, markdown);
      for (const [file, encoded] of files) {
        if (encoded === null) rmSync(file, { force: true });
        else writeFileSync(file, Buffer.from(encoded, 'base64'));
      }
      this.validate([path, ...files.map(([file]) => file)]);
      this.files = [path, ...files.map(([file]) => file)];
    } catch (error) {
      this.discardChanges();
      this.store.updateRun(id, { status: 'failed', reason: error.message });
      throw error;
    }
    const outcome = await this.ship(id, 'change', { ...run.draft, markdown });
    this.log(JSON.stringify({ change: run.draft.action, slug: run.slug, ...outcome }));
    return outcome;
  }

  async publishDaily({ dryRun = false, noPush = false, force = false } = {}) {
    this.mode = { dryRun, noPush };
    const outcome = { day: this.day };
    await this.checkOpenRuns();
    if (!force && this.store.succeededToday(this.day, 'article')) {
      this.log(JSON.stringify({ day: this.day, article: 'already published today' }));
    } else {
      this.prepareCheckout();
      outcome.article = await this.attempt('article', async () => {
        await this.pipeline.refreshSources(this.store, this.run, { now: this.now, log: this.log });
        return this.pipeline.draftArticle(this.store, this.run, {
          now: this.now,
          illustrate: this.illustrate,
          drawMascot: this.drawMascot,
          log: this.log,
          stage: (artifact) => this.stage(artifact),
        });
      });
    }
    // Corrections reuse what is left of the day's budget, after the article.
    if (!dryRun && !noPush && !this.store.succeededToday(this.day, 'correction')) {
      this.prepareCheckout();
      outcome.correction = await this.attempt(
        'correction',
        async () => {
          const artifact = await this.pipeline.findCorrection(this.store, this.run, {
            corpus: listPublished(),
            registry: loadRegistry(),
            now: this.now,
          });
          if (artifact) await this.stage(artifact);
          return artifact;
        },
        { quietSkip: true },
      );
    }
    outcome.spentUsd = (this.store.spentMicros(this.day) / 1e6).toFixed(4);
    this.log(JSON.stringify({ summary: outcome }));
    return outcome;
  }

  /** Runs one kind of work end to end and records it. Failures are recorded and rethrown after cleanup. */
  async attempt(kind, produce, { quietSkip = false, day = this.day, finish = (...args) => this.ship(...args) } = {}) {
    const id = this.store.startRun(day, kind, this.now);
    let artifact;
    try {
      artifact = await produce(id);
    } catch (error) {
      this.discardChanges();
      if (error instanceof BudgetExhausted) {
        this.store.updateRun(id, { status: 'skipped', reason: error.message });
        return { status: 'skipped', reason: error.message };
      }
      this.store.updateRun(id, { status: 'failed', reason: error.message });
      throw error;
    }
    if (!artifact) {
      const reason = kind === 'article' ? 'No draft cleared every check.' : 'No correction needed.';
      this.store.updateRun(id, { status: 'skipped', reason });
      if (!quietSkip) this.log(JSON.stringify({ day: this.day, [kind]: 'skipped', reason }));
      return { status: 'skipped', reason };
    }
    this.store.updateRun(id, { slug: artifact.slug, draft: artifact });
    return finish(id, kind, artifact);
  }
}

// Checkout, pull-request delivery and deploy verification live in scripts/publishing/delivery/; they are methods of
// DailyPublisher, defined like class methods (non-enumerable) so instances and tests use them unchanged.
for (const methods of [checkoutMethods, prMethods, deployMethods]) {
  for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(methods))) {
    Object.defineProperty(DailyPublisher.prototype, name, { ...descriptor, enumerable: false });
  }
}

/** `replay <run-id> [--attempt n] [--fact-check]`: re-checks a run's stored attempts; free unless --fact-check. */
async function replay(args) {
  const runId = Number(args.shift());
  const attemptAt = args.indexOf('--attempt');
  const attempt = attemptAt >= 0 ? Number(args.splice(attemptAt, 2)[1]) : null;
  const factCheck = args.includes('--fact-check');
  const unknown = args.filter((arg) => arg !== '--fact-check');
  if (!Number.isInteger(runId) || (attemptAt >= 0 && !Number.isInteger(attempt)) || unknown.length) {
    throw new Error('Usage: publish:daily replay <run-id> [--attempt <n>] [--fact-check]');
  }
  // The paid check spends the budget, so it takes the run lock like any other paid work.
  const release = factCheck ? acquireLock(join(editorialHome(), 'run.lock')) : () => {};
  const store = openStore();
  try {
    const results = await replayRun(store, runId, {
      attempt,
      factCheck,
      run: factCheck ? modelClient(store) : null,
      corpus: listPublished(),
      registry: loadRegistry(),
    });
    for (const result of results) console.log(JSON.stringify(result));
  } finally {
    store.close();
    release();
  }
}

/**
 * Evaluation (scripts/publishing/evaluation.mjs), written under .editorial/eval/:
 * `evalset`: every automated article with its stored run, brief and verdicts (free);
 * `compare <run-id> [--reassess]`: redraft that run's brief with today's pipeline, never publishing, as a blind pair
 * for a human reviewer (paid, within the daily budget);
 * `monitor [--since=YYYY-MM-DD] [--limit=N]`: how the first articles of the general-reader pipeline fared (free).
 */
async function evaluate(command, args) {
  const out = join(editorialHome(), 'eval');
  mkdirSync(out, { recursive: true });
  const value = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
  const store = openStore();
  let release = () => {};
  try {
    if (command === 'evalset') {
      const set = evaluationSet(store, listPublished());
      writeFileSync(join(out, 'evalset.json'), `${JSON.stringify(set, null, 2)}\n`);
      for (const entry of set)
        console.log(
          `${entry.slug}  run ${entry.runId ?? '-'}  ${entry.attempts} attempt(s)${entry.case ? `  [case: ${entry.case.name}]` : ''}`,
        );
      console.log(`${set.length} articles -> ${join(out, 'evalset.json')}`);
    } else if (command === 'compare') {
      const runId = Number(args[0]);
      if (!Number.isInteger(runId) || args.slice(1).some((arg) => arg !== '--reassess'))
        throw new Error('Usage: publish:daily compare <run-id> [--reassess]');
      // Drafting spends the budget, so it takes the run lock like any other paid work.
      release = acquireLock(join(editorialHome(), 'run.lock'));
      const result = await compareRun(store, runId, {
        run: modelClient(store),
        corpus: listPublished(),
        registry: loadRegistry(),
        reassess: args.includes('--reassess'),
      });
      const dir = join(out, String(runId));
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'A.md'), result.pair.A);
      writeFileSync(join(dir, 'B.md'), result.pair.B);
      writeFileSync(join(dir, 'key.json'), `${JSON.stringify(result.pair.key)}\n`);
      writeFileSync(join(dir, 'review.md'), reviewSheet(result));
      writeFileSync(join(dir, 'verdicts.json'), `${JSON.stringify(result.verdicts, null, 2)}\n`);
      console.log(`Blind pair for ${result.slug} -> ${dir} (A.md, B.md, review.md; key.json holds which is which)`);
    } else {
      const since = value('since');
      const limit = Number(value('limit') ?? 14);
      if ((since && !/^\d{4}-\d{2}-\d{2}$/.test(since)) || !Number.isInteger(limit) || limit < 1)
        throw new Error('Usage: publish:daily monitor [--since=YYYY-MM-DD] [--limit=N]');
      const report = monitorReport(store, { since, limit });
      writeFileSync(join(out, 'monitor.json'), `${JSON.stringify(report, null, 2)}\n`);
      console.log(JSON.stringify(report.totals, null, 2));
    }
  } finally {
    store.close();
    release();
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === 'replay') return replay(args.slice(1));
  if (['evalset', 'compare', 'monitor'].includes(args[0])) return evaluate(args[0], args.slice(1));
  const command = ['draft', 'publish', 'preview', 'apply', 'seed'].includes(args[0]) ? args.shift() : 'once';
  const daysAt = args.findIndex((arg) => arg.startsWith('--days='));
  const days = daysAt >= 0 ? Number(args.splice(daysAt, 1)[0].slice('--days='.length)) : 90;
  if (daysAt >= 0 && command !== 'seed') throw new Error('--days is only for seed.');
  const id = ['preview', 'apply'].includes(command) ? Number(args.shift()) : null;
  if (['preview', 'apply'].includes(command) && !Number.isInteger(id))
    throw new Error(`Usage: publish:daily ${command} <run-id>`);
  const briefAt = args.indexOf('--brief');
  const briefId = briefAt >= 0 ? Number(args.splice(briefAt, 2)[1]) : null;
  if (briefAt >= 0 && (command !== 'draft' || !Number.isInteger(briefId)))
    throw new Error('Usage: publish:daily draft --brief <id>');
  const flags = new Set(args);
  const allowed = {
    once: ['--dry-run', '--no-push', '--force'],
    draft: ['--force'],
    publish: [],
    preview: [],
    apply: [],
    seed: ['--dry-run'],
  }[command];
  const unknown = [...flags].filter((flag) => !allowed.includes(flag));
  if (unknown.length) throw new Error(`Unknown option ${unknown.join(', ')} for ${command}.`);
  if (command === 'seed') {
    // The seed only adds sources, as the daily refresh does, so it runs beside the other runs without their lock.
    const store = openStore();
    try {
      await seedHistory(store, { days, dryRun: flags.has('--dry-run') });
    } finally {
      store.close();
    }
    return;
  }
  const release = acquireLock(join(editorialHome(), 'run.lock'));
  const store = openStore();
  try {
    const run = modelClient(store);
    const publisher = new DailyPublisher({
      store,
      run,
      illustrate: illustrationClient(store, run),
      drawMascot: mascotClient(store, run),
    });
    if (command === 'draft') await publisher.draftDaily({ force: flags.has('--force'), briefId });
    else if (command === 'publish') await publisher.publishDue();
    else if (command === 'preview') await publisher.previewRun(id);
    else if (command === 'apply') await publisher.applyChange(id);
    else
      await publisher.publishDaily({
        dryRun: flags.has('--dry-run'),
        noPush: flags.has('--no-push'),
        force: flags.has('--force'),
      });
  } finally {
    store.close();
    release();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(JSON.stringify({ error: error.message }));
    process.exitCode = 1;
  });
}
