/**
 * Checkout management: the run lock, shell commands, branch names, and the DailyPublisher methods that prepare,
 * stage, validate and discard changes in the editorial checkout.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { artifactPaths } from '../github.mjs';
import { MINUTE } from './schedule.mjs';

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

/** DailyPublisher methods for the editorial checkout (`this` is the publisher). */
export const checkoutMethods = {
  // Git ------------------------------------------------------------------

  git(...args) {
    return this.sh('git', args);
  },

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
  },

  discardChanges() {
    if (this.mode?.dryRun) return;
    try {
      this.git('checkout', '--quiet', '--force', this.origin ?? 'HEAD');
      this.git('clean', '--quiet', '-fd', '--', 'src/content/blog', 'public/images/editorial');
    } catch (error) {
      this.log(JSON.stringify({ cleanup: 'failed', reason: error.message }));
    }
  },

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
  },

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
  },
};
