// What a local checkout changes, for the quality gate's --worktree mode.
import { execFileSync } from 'node:child_process';

const git = (cwd, ...args) =>
  execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** The commit this checkout forked from `upstream` (default origin/main). */
export function mergeBase({ cwd = process.cwd(), upstream = 'origin/main' } = {}) {
  try {
    return git(cwd, 'merge-base', 'HEAD', upstream).trim();
  } catch {
    throw new Error(`--worktree needs ${upstream}: run git fetch first.`);
  }
}

/**
 * Markdown files under `dir` (relative to the repository root) that were added or modified since `from`: commits
 * after it, staged and unstaged edits, and untracked files that are not ignored. Deleted files are left out.
 * Paths come back relative to the repository root, sorted.
 */
export function worktreeChanges({ from, dir, cwd = process.cwd() }) {
  const root = git(cwd, 'rev-parse', '--show-toplevel').trim();
  const list = (...args) => git(root, ...args).split('\0');
  const paths = new Set([
    ...list('diff', '--name-only', '--no-renames', '--diff-filter=AM', '-z', from, '--', dir),
    ...list('ls-files', '--others', '--exclude-standard', '-z', '--', dir),
  ]);
  return [...paths].filter((path) => path.endsWith('.md')).sort();
}
