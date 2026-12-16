/** Draft actions: nix, pause, resume and rerun drafts in the review window, and the editorial-run jobs they start. */
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { overrideFactCheck } from '../publishing/review.mjs';

/** Runs a job through the launcher, so it shares the run lock and worktree with the timers. */
export function launcherJob(args, { repo = process.cwd() } = {}) {
  const child = spawn('bash', [join(repo, 'scripts/daily-run.sh'), ...args], {
    cwd: repo,
    stdio: 'ignore',
    detached: true,
  });
  child.unref();
  return new Promise((done) => child.on('exit', (code) => done(code)));
}

/** Draft jobs and the desk's draft actions, bound to one desk's context. */
export function draftActions(ctx) {
  const { context, home, job, previewPort, review, run, state, store } = ctx;
  function startJob(name, args) {
    const entry = { name, startedAt: new Date().toISOString(), status: 'running' };
    state.jobs.set(name, entry);
    Promise.resolve(job(args)).then((code) => {
      entry.status = code === 0 ? 'done' : `exited ${code}`;
      entry.finishedAt = new Date().toISOString();
    });
    return entry;
  }

  function draftRun(id) {
    const found = store.getRun(id);
    if (!found || !['pending', 'paused'].includes(found.status))
      throw Object.assign(new Error('That draft is no longer in the review window.'), { status: 409 });
    return found;
  }

  const actions = {
    nix(found) {
      store.updateRun(found.id, { status: 'nixed', reason: 'Nixed in the desk.' });
      rmSync(join(home, 'pending', String(found.id)), { recursive: true, force: true });
    },
    pause(found) {
      if (found.status !== 'pending')
        throw Object.assign(new Error('Only a pending draft can be paused.'), { status: 409 });
      store.updateRun(found.id, { status: 'paused', reason: 'Paused in the desk.' });
    },
    resume(found) {
      if (found.status !== 'paused')
        throw Object.assign(new Error('Only a paused draft can be resumed.'), { status: 409 });
      store.updateRun(found.id, { status: 'pending', reason: null });
    },
    async edit(found, body) {
      if (typeof body.markdown !== 'string' || body.markdown.length < 200)
        throw Object.assign(new Error('Send the full article Markdown.'), { status: 400 });
      const result = await review(run, found.draft, body.markdown, context());
      store.updateRun(found.id, {
        draft: result.artifact,
        edited_by: result.artifact.editorial.reviewedBy,
        reason: null,
      });
      startJob(`preview-${found.id}`, ['preview', String(found.id)]);
      return { facts: result.facts };
    },
    override(found, body) {
      store.updateRun(found.id, {
        draft: overrideFactCheck(found.draft, { reason: body.reason }),
        edit_note: `Published over fact-check: ${body.reason}`,
      });
    },
    preview(found) {
      state.preview = found.id;
      return { path: `/blog/${found.slug}/`, port: previewPort };
    },
  };
  return { startJob, draftRun, actions };
}
