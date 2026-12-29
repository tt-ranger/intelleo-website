/** Deployment verification: an open PR is followed until GitHub merges it and the article is live on the site. */

const qualityFailed = (state) =>
  state.statusCheckRollup?.some(
    (check) =>
      check.name === 'content-quality' && ['FAILURE', 'TIMED_OUT', 'ACTION_REQUIRED'].includes(check.conclusion),
  );

/** DailyPublisher methods that follow a pull request to merge and confirm the article is live (`this` is the publisher). */
export const deployMethods = {
  /** Waits for GitHub to merge and deploy. If that takes too long, the next run picks it up. */
  async awaitLive(run) {
    const mergeDeadline = Date.now() + this.waits.merge;
    let state = this.prState(run.pr);
    while (state.state === 'OPEN' && !qualityFailed(state) && Date.now() < mergeDeadline) {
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
  },

  settle(run, state, live = false) {
    if (live) {
      const status = run.kind === 'change' ? 'applied' : 'published';
      if (run.kind === 'article') this.recordIssues(run.id, run.draft);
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
    if (state.state === 'OPEN' && qualityFailed(state)) {
      // Leave the PR open for a fix or rerun. The next scheduled job will check it again.
      const reason = `PR #${run.pr} failed content-quality. Check GitHub Actions.`;
      if (run.reason !== reason) {
        this.store.updateRun(run.id, { reason });
        this.notify('Publication blocked', reason);
      }
      this.log(JSON.stringify({ day: run.editorial_day, [run.kind]: 'blocked', pr: run.pr, reason }));
      return { status: 'opened', pr: run.pr, slug: run.slug, note: reason };
    }
    return { status: 'opened', pr: run.pr, slug: run.slug };
  },

  /** Resolves PRs left open by earlier runs: merged and live, closed, or still waiting. */
  async checkOpenRuns() {
    for (const run of this.store.openRuns()) {
      const state = this.prState(run.pr);
      if (state.state === 'MERGED') this.settle(run, state, run.kind === 'change' || (await this.live(run.draft)));
      else this.settle(run, state);
    }
  },
};
