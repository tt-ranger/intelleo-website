import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mergeBase, worktreeChanges } from '../lib/changes.mjs';

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'changes-'));
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: 'pipe' });
  const write = (path, text) => {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  git('config', 'commit.gpgsign', 'false');
  return { dir, git, write };
}

test('--worktree sees commits since the merge base, staged, unstaged and untracked articles', (t) => {
  const { dir, git, write } = repo();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  write('blog/published.md', 'old');
  write('blog/edited.md', 'old');
  write('blog/staged.md', 'old');
  write('blog/gone.md', 'old');
  write('.gitignore', 'blog/ignored.md\n');
  git('add', '.');
  git('commit', '-q', '-m', 'main');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const base = git('rev-parse', 'HEAD').trim();

  git('checkout', '-q', '-b', 'work');
  write('blog/committed.md', 'new');
  git('add', '.');
  git('commit', '-q', '-m', 'work');
  write('blog/staged.md', 'staged edit');
  git('add', 'blog/staged.md');
  write('blog/edited.md', 'unstaged edit');
  write('blog/untracked.md', 'new');
  write('blog/ignored.md', 'ignored');
  write('blog/notes.txt', 'not an article');
  write('other/elsewhere.md', 'outside the blog');
  git('rm', '-q', 'blog/gone.md');

  assert.equal(mergeBase({ cwd: dir }), base);
  assert.deepEqual(worktreeChanges({ from: base, dir: 'blog', cwd: dir }), [
    'blog/committed.md',
    'blog/edited.md',
    'blog/staged.md',
    'blog/untracked.md',
  ]);
});

test('--worktree explains a missing origin/main', (t) => {
  const { dir, git, write } = repo();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  write('a.md', 'a');
  git('add', '.');
  git('commit', '-q', '-m', 'one');
  assert.throws(() => mergeBase({ cwd: dir }), /--worktree needs origin\/main: run git fetch first/);
});
