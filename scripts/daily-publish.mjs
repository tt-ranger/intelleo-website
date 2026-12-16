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
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { editorialDay, listPublished, loadRegistry, parseArticleText } from './lib/articles.mjs';
import { artifactPaths, verifyLive } from './publishing/github.mjs';
import { BudgetExhausted, modelClient } from './publishing/models.mjs';
import { illustrationClient } from './publishing/illustration.mjs';
import { mascotClient } from './publishing/mascot.mjs';
import { draftArticle, refreshSources } from './publishing/pipeline.mjs';
import { redateArtifact } from './publishing/article.mjs';
import { replayRun } from './publishing/replay.mjs';
import { seedHistory } from './publishing/seed.mjs';
import { findCorrection } from './publishing/corrections.mjs';
import { editorialHome, openStore } from './publishing/store.mjs';
import { publishWithErrors, setFrontmatter } from './publishing/review.mjs';

const MINUTE = 60_000;
const DAY_MS = 86_400_000;
export const DESK_URL = 'http://127.0.0.1:4400';

/** The next publish slot (default 14:30 IST) at or after `now`. */
export function publishSlot(now = Date.now(), time = process.env.PUBLISH_TIME || '14:30') {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('PUBLISH_TIME must be HH:MM.');
  const today = Date.parse(`${editorialDay(now)}T${time}:00+05:30`);
  return now < today ? today : today + DAY_MS;
}

/** Keeps the built site of a draft for the desk's preview, until it is published or nixed. */
export function snapshotSite(id, home = editorialHome()) {
  const target = join(home, 'pending', String(id), 'site');
  rmSync(target, { recursive: true, force: true });
  mkdirSync(dirname(target), { recursive: true });
  cpSync('dist', target, { recursive: true });
  return target;
}
export const removeSnapshot = (id, home = editorialHome()) =>
  rmSync(join(home, 'pending', String(id)), { recursive: true, force: true });

export function shell(command, args, options = {}) {
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options }).trim();
}

/** A PID lock, so the timer and a manual run can never overlap. A lock left by a dead process is reclaimed. */
export function acquireLock(path) {
  mkdirSync(dirname(path), { recursive: true });
  if (existsSync(path)) {
    const pid = Number(readFileSync(path, 'utf8'));
    let alive;
    try {
      alive = Number.isInteger(pid) && pid > 0 && process.kill(pid, 0);
    } catch {
      alive = false;
    }
    if (alive) throw new Error(`Another editorial run is active (PID ${pid}).`);
    rmSync(path, { force: true });
  }
  writeFileSync(path, String(process.pid), { flag: 'wx' });
  return () => rmSync(path, { force: true });
}

export const branchName = (day, slug, kind = 'article') =>
  `editorial/${day}-${kind === 'article' ? '' : `${kind}-`}${slug}`.slice(0, 120);

export const contentHash = (text) => createHash('sha256').update(text).digest('hex');
/** Image files a change may write (base64) or delete (null): only this article's hero and figures. */
export function changeFiles(slug, files = []) {
  const allowed = new RegExp(`^public/images/editorial/${slug}(-figure-[1-9])?\\.webp$`);
  for (const [path] of files) if (!allowed.test(path)) throw new Error(`A change may not write ${path}.`);
  return files;
}

const CHANGE_LABELS = { edit: 'Edit', unpublish: 'Unpublish', republish: 'Republish' };

/**
 * The new text of a published article for a desk change. An edit must start from the text the editor opened
 * (`base`), so it never overwrites a newer change on main; unpublishing sets `draft: true`, which takes the page
 * off the site but keeps the file so it can be republished.
 */
export function changedArticle(current, { action, markdown, base }) {
  if (action === 'edit') {
    if (base !== contentHash(current))
      throw new Error('The article changed on main after you opened it; reopen it in the desk and edit again.');
    return markdown;
  }
  if (action === 'unpublish') return setFrontmatter(current, 'draft', 'true');
  if (action === 'republish') return setFrontmatter(current, 'draft', null);
  throw new Error(`Unknown change ${action}.`);
}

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
    const issues = artifact.facts?.pass ? [] : (artifact.facts?.blockers ?? []);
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

  // Git ------------------------------------------------------------------

  git(...args) {
    return this.sh('git', args);
  }

  /** The run needs a clean checkout of the latest main, so the PR contains only the article. */
  prepareCheckout() {
    if (this.git('status', '--porcelain'))
      throw new Error('The working tree has uncommitted changes; the editorial run needs a clean checkout.');
    const branch = this.git('rev-parse', '--abbrev-ref', 'HEAD');
    // A dry run never pushes, so it may test any branch.
    if (this.mode.dryRun) {
      this.origin = branch;
      return;
    }
    this.git('fetch', '--quiet', 'origin', 'main');
    if (branch === 'main') this.git('merge', '--quiet', '--ff-only', 'origin/main');
    else if (branch === 'HEAD') this.git('checkout', '--quiet', '--detach', 'origin/main');
    if (this.git('rev-parse', 'HEAD') !== this.git('rev-parse', 'origin/main')) {
      throw new Error(`Check out main (currently ${branch}) before running the editorial job.`);
    }
    this.origin = branch === 'HEAD' ? this.git('rev-parse', 'HEAD') : branch;
  }

  discardChanges() {
    if (this.mode?.dryRun) return;
    try {
      this.git('checkout', '--quiet', '--force', this.origin ?? 'HEAD');
      this.git('clean', '--quiet', '-fd', '--', 'src/content/blog', 'public/images/editorial');
    } catch (error) {
      this.log(JSON.stringify({ cleanup: 'failed', reason: error.message }));
    }
  }

  // Staging --------------------------------------------------------------

  /** Writes the article, then proves it passes the gate and builds. Reverts the files if not. */
  async stage(artifact, { verified = true } = {}) {
    const files = artifactPaths(artifact, { verified });
    if (!artifact.correction && files.some(([path]) => existsSync(path)))
      throw new Error('The article would overwrite existing content.');
    for (const [path, encoded] of files) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, Buffer.from(encoded, 'base64'));
    }
    this.validate(files.map(([path]) => path));
    this.files = files.map(([path]) => path);
  }

  /** Runs the gate on the article (the first path) and builds the site; restores the files if either fails. */
  validate(paths) {
    try {
      this.sh(process.execPath, ['scripts/quality-gate.mjs', paths[0]], { timeout: 3 * MINUTE });
      this.sh('npm', ['run', 'build'], { timeout: 5 * MINUTE });
    } catch (error) {
      for (const path of paths) {
        try {
          this.git('checkout', '--quiet', 'HEAD', '--', path);
        } catch {
          rmSync(path, { force: true });
        }
      }
      // The gate prints errors first after its FAIL line; a build failure ends with its cause.
      const lines = `${error.stdout ?? ''}${error.stderr ?? ''}`.split('\n').filter(Boolean);
      const failAt = lines.findIndex((line) => line.startsWith('FAIL '));
      const detail = (failAt >= 0 ? lines.slice(failAt, failAt + 8) : lines.slice(-8)).join(' | ');
      throw new Error(`The article failed the quality gate or build. ${detail}`.trim());
    }
  }

  // Publishing -----------------------------------------------------------

  async ship(id, kind, artifact) {
    const { title } = parseArticleText(artifact.markdown, `${artifact.slug}.md`).data;
    if (this.mode.dryRun) {
      this.store.updateRun(id, { status: 'dry-run' });
      this.log(JSON.stringify({ day: this.day, [kind]: 'dry-run', slug: artifact.slug, files: this.files }));
      return { status: 'dry-run', slug: artifact.slug };
    }
    const branch = branchName(this.day, artifact.slug, kind);
    let pushed = false;
    try {
      this.git('checkout', '--quiet', '-b', branch);
      this.git('add', '--', ...this.files);
      const verb =
        kind === 'change'
          ? `content: ${artifact.action}`
          : kind === 'correction'
            ? 'content: correct'
            : 'content: publish';
      this.git('commit', '--quiet', '-m', `${verb} ${artifact.slug}`);
      this.store.updateRun(id, { branch });
      if (this.mode.noPush) {
        this.git('checkout', '--quiet', this.origin);
        this.store.updateRun(id, { status: 'committed' });
        this.log(JSON.stringify({ day: this.day, [kind]: 'committed locally', branch }));
        return { status: 'committed', slug: artifact.slug, branch };
      }
      this.git('push', '--quiet', '-u', 'origin', branch);
      pushed = true;
      const url = this.sh('gh', [
        'pr',
        'create',
        '--base',
        'main',
        '--head',
        branch,
        '--title',
        `${kind === 'change' ? CHANGE_LABELS[artifact.action] : kind === 'correction' ? 'Correction' : 'Article'}: ${title}`,
        '--body',
        kind === 'change' ? this.changeBody(artifact) : this.prBody(artifact),
      ]);
      const pr = Number(url.match(/\/pull\/(\d+)/)?.[1]);
      if (!pr) throw new Error(`Could not read the PR number from: ${url}`);
      this.store.updateRun(id, { status: 'opened', pr });
      pushed = false;
      this.sh('gh', ['pr', 'merge', String(pr), '--auto', '--squash', '--delete-branch']);
      this.log(JSON.stringify({ day: this.day, [kind]: 'opened', slug: artifact.slug, pr, url }));
    } catch (error) {
      if (pushed) {
        try {
          this.git('push', '--quiet', 'origin', '--delete', branch);
        } catch {
          /* Best effort. */
        }
      }
      this.discardChanges();
      try {
        this.git('branch', '-D', branch);
      } catch {
        /* It may not exist yet. */
      }
      if (this.store.getRun(id).status !== 'opened')
        this.store.updateRun(id, { status: 'failed', reason: error.message });
      throw error;
    }
    this.git('checkout', '--quiet', this.origin);
    this.git('branch', '-D', branch);
    return this.awaitLive(this.store.getRun(id));
  }

  prBody(artifact) {
    const brief = artifact.evidence?.brief ?? {};
    return [
      'Prepared by the Intelleo daily editorial run.',
      '',
      `- Format: ${artifact.format}${brief.template ? `, template: ${brief.template}` : ''}${brief.titleStyle ? `, title style: ${brief.titleStyle}` : ''}`,
      `- Sources: ${brief.sources?.length ?? 0}, claims checked: ${artifact.evidence?.claims?.length ?? 0}`,
      artifact.override?.automatic
        ? `- Published with errors: ${artifact.facts?.blockers?.length ?? 0} open fact-check or editorial issues, recorded in the desk to fix and republish`
        : artifact.override
          ? `- Fact-check: published over its blockers by ${artifact.override.by}: ${artifact.override.reason}`
          : `- Fact-check and editorial review: passed${artifact.editorial?.reviewedBy ? `; reviewed and edited by ${artifact.editorial.reviewedBy}` : ''}`,
      ...(artifact.correction ? [`- ${artifact.correction}`] : []),
      '',
      'Auto-merge is on: GitHub merges this once `content-quality` passes.',
    ].join('\n');
  }

  changeBody(change) {
    return [
      `${CHANGE_LABELS[change.action]} requested by ${change.by ?? 'the editor'} in the editor's desk.`,
      '',
      ...(change.action === 'edit'
        ? [
            change.facts
              ? `- Fact-check of the edited text: ${change.facts.pass ? 'passed' : `objected; published anyway: ${change.note}`}`
              : '- No evidence on file for this article, so only the quality gate checked the edit.',
          ]
        : []),
      ...(change.files?.length
        ? [
            `- Images: ${change.files.map(([path, data]) => `${data === null ? 'removed' : 'updated'} \`${path}\``).join(', ')}`,
          ]
        : []),
      ...(change.action === 'unpublish'
        ? ['- Sets `draft: true`: the page leaves the site, the file stays so it can be republished.']
        : []),
      ...(change.note && change.action !== 'edit' ? [`- Note: ${change.note}`] : []),
      '',
      'Auto-merge is on: GitHub merges this once `content-quality` passes.',
    ].join('\n');
  }

  prState(pr) {
    return JSON.parse(this.sh('gh', ['pr', 'view', String(pr), '--json', 'state,mergedAt']));
  }

  /** Waits for GitHub to merge and deploy. If that takes too long, the next run picks it up. */
  async awaitLive(run) {
    const mergeDeadline = Date.now() + this.waits.merge;
    let state = this.prState(run.pr);
    while (state.state === 'OPEN' && Date.now() < mergeDeadline) {
      await this.sleep(this.waits.poll);
      state = this.prState(run.pr);
    }
    if (state.state !== 'MERGED') return this.settle(run, state);
    // A change is done once merged; the live check is written for new articles.
    if (run.kind === 'change') return this.settle(run, state, true);
    const liveDeadline = Date.now() + this.waits.live;
    while (!(await this.live(run.draft))) {
      if (Date.now() >= liveDeadline)
        return { status: 'opened', pr: run.pr, slug: run.slug, note: 'merged; not live yet' };
      await this.sleep(this.waits.poll);
    }
    return this.settle(run, state, true);
  }

  settle(run, state, live = false) {
    if (live) {
      const status = run.kind === 'change' ? 'applied' : 'published';
      this.store.updateRun(run.id, { status, reason: null });
      this.log(JSON.stringify({ day: run.editorial_day, [run.kind]: status, slug: run.slug, pr: run.pr }));
      return { status, pr: run.pr, slug: run.slug };
    }
    if (state.state === 'CLOSED') {
      this.store.updateRun(run.id, {
        status: 'failed',
        reason: 'The PR was closed without merging (check content-quality).',
      });
      this.log(
        JSON.stringify({
          day: run.editorial_day,
          [run.kind]: 'failed',
          slug: run.slug,
          pr: run.pr,
          reason: 'PR closed',
        }),
      );
      return { status: 'failed', pr: run.pr, slug: run.slug };
    }
    return { status: 'opened', pr: run.pr, slug: run.slug };
  }

  /** Resolves PRs left open by earlier runs: merged and live, closed, or still waiting. */
  async checkOpenRuns() {
    for (const run of this.store.openRuns()) {
      const state = this.prState(run.pr);
      if (state.state === 'MERGED') this.settle(run, state, run.kind === 'change' || (await this.live(run.draft)));
      else this.settle(run, state);
    }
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

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === 'replay') return replay(args.slice(1));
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
