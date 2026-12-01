#!/usr/bin/env bash
# Launcher for the scheduled daily editorial run (installed by scripts/cron-install.sh).
#
# The run never touches your working copy: it uses a separate git worktree at
# .editorial/worktree, reset to origin/main each time, so uncommitted work or a
# feature branch here cannot block or leak into an article PR.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HOME_DIR="$REPO/.editorial"
WORKTREE="$HOME_DIR/worktree"
LOGS="$HOME_DIR/logs"
mkdir -p "$LOGS"
LOG="$LOGS/$(date +%F).log"
# Keep two weeks of logs.
find "$LOGS" -name '*.log' -mtime +14 -delete

exec 9>"$HOME_DIR/launcher.lock"
if ! flock -n 9; then
  echo "$(date -Is) another editorial run is active" >>"$LOG"
  exit 0
fi

{
  echo "=== $(date -Is) editorial run $*"
  git -C "$REPO" fetch --quiet origin main
  if [ ! -e "$WORKTREE/.git" ]; then
    git -C "$REPO" worktree prune
    git -C "$REPO" worktree add --quiet --detach "$WORKTREE" origin/main
  fi
  git -C "$WORKTREE" checkout --quiet --force --detach origin/main
  git -C "$WORKTREE" clean --quiet -fd
  # Install dependencies only when the lockfile changes.
  stamp="$WORKTREE/node_modules/.lock-hash"
  hash="$(sha256sum "$WORKTREE/package-lock.json" | cut -d' ' -f1)"
  if [ ! -f "$stamp" ] || [ "$(cat "$stamp")" != "$hash" ]; then
    (cd "$WORKTREE" && npm ci --no-audit --no-fund --loglevel=error)
    echo "$hash" >"$stamp"
  fi
  cd "$WORKTREE"
  status=0
  EDITORIAL_HOME="$HOME_DIR" node --disable-warning=ExperimentalWarning --env-file-if-exists="$REPO/.env" scripts/daily-publish.mjs "$@" || status=$?
  echo "=== $(date -Is) finished with status $status"
  exit "$status"
} >>"$LOG" 2>&1
