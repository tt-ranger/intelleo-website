# Scheduling

The daily run, how it is installed, and what that means for merging to `main`. What each step does is in
[publishing.md](publishing.md).

## Set up the daily run

1. Put `LITELLM_URL`, `LITELLM_KEY` and `GPT_IMAGE_API_KEY` (header images, `MAI-Image-2.7-Flash` through the same
   gateway) in `.env` (see `.env.example`). Scope the LiteLLM key to `gpt-6-luna`, `gpt-6.1-terra` and
   `gpt-6.2-sol`. Run `npm run publisher -- preflight`.
2. Make sure `gh auth status` is logged in with `repo` scope and `git push` works without a prompt.
3. Once, in the repository settings: allow auto-merge, and protect `main` with required PRs (zero approvals) and the
   strict `content-quality` check.
4. Try it: `scripts/daily-run.sh --dry-run`, then read `.editorial/logs/`.
5. Schedule it: `scripts/cron-install.sh`. It installs systemd user timers, or a crontab where systemd is
   unavailable. Options: `--draft-time=HH:MM` and `--publish-time=HH:MM` in IST (defaults 09:00 and 14:30),
   `--uninstall` to remove.
   - With systemd it also installs the desk as a service, `intelleo-editorial-desk`, that restarts whenever it stops
     (`--desk-host=<LAN IP>` to serve it on the network, `--no-desk` to leave it out). Logs:
     `journalctl --user -u intelleo-editorial-desk`.
   - For runs while logged out, enable lingering: `sudo loginctl enable-linger $USER`.

The timers run on the workstation's system Node (`/usr/bin/node`), not nvm's, so it must satisfy `engines.node` in
`package.json` (22.18 or later on the 22 line: the tests import TypeScript files directly).

## What a run does

`scripts/daily-run.sh` is the launcher the timers (and the desk's jobs) call:

- It takes a lock (`.editorial/launcher.lock`), waiting up to 40 minutes for another run to finish.
- It uses its own worktree at `.editorial/worktree`, reset to `origin/main` each time, so uncommitted work or a
  feature branch in your checkout never blocks or leaks into an article PR.
- It runs `npm ci` there only when `package-lock.json` changes.
- It keeps two weeks of logs in `.editorial/logs/`.

Bing News needs no key: it is read through its public RSS search feed, and only to find support for a chosen hero.

## Merging to main

Whatever is on `origin/main` is what the next run executes, dependencies included. Merge code changes **after the
14:30 publish**, never between the 09:00 draft and the publish, so a held draft is published by the code that drafted
it. After merging a change to the desk, pull in the checkout the service runs from and restart it (see
[desk.md](desk.md)).
