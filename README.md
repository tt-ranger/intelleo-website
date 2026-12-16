# Intelleo website

Static site for [www.intelleo.in](https://www.intelleo.in), built with Astro and deployed to GitHub Pages. Articles
are Markdown files in the content collection; an autonomous writing agent adds them as pull requests, and a CI
quality gate decides what ships. An optional editor's desk sits between the daily draft and its publication.

## Quick start

Needs Node 22.18 or later on the 22 line (`.nvmrc`).

```bash
npm install
npm run dev        # http://localhost:4321
npm run build      # -> dist/
npm run ci         # tests, type check, lint, format, gate, build: what CI runs
```

## How it works

- **09:00 IST** the daily run collects sources, picks a story, researches it, drafts an article and checks it. The
  draft is held, with a preview.
- **Until 14:30** anyone may review it in the editor's desk (`npm run desk`): preview, edit, pause or nix. Doing
  nothing is fine.
- **14:30 IST** held drafts are pushed as PRs with auto-merge; GitHub merges each once the `content-quality` check
  passes, and the deploy publishes it.

Merge code changes to `main` after the 14:30 publish: the next run executes whatever `origin/main` holds.

## Repository layout

| Path                  | What it holds                                                                       |
| --------------------- | ----------------------------------------------------------------------------------- |
| `src/`                | The Astro site: pages, components, styles, `content/` (articles and experience)     |
| `shared/`             | Definitions the site and the scripts share: site, clusters, templates, subjects     |
| `scripts/publishing/` | The publishing pipeline: sources, research, drafting, delivery, the local store     |
| `scripts/desk/`       | The editor's desk: server modules, browser modules, styles                          |
| `scripts/lib/`        | Article loading and the quality gate's checks                                       |
| `scripts/__tests__/`  | Unit tests (`npm test`)                                                             |
| `docs/`               | Architecture, operations, design explorations                                       |
| `.editorial/`         | Local editorial state (gitignored): database, logs, the scheduled run's worktree    |

## Commands

| Command                            | Purpose                                                                      |
| ---------------------------------- | ---------------------------------------------------------------------------- |
| `npm run dev` / `build` / `preview` | Develop, build and preview the site                                         |
| `npm test`                         | Unit tests (`npm run test:gate` is an alias)                                 |
| `npm run check`                    | Astro and TypeScript diagnostics                                             |
| `npm run lint`                     | ESLint                                                                       |
| `npm run format` / `format:check`  | Prettier, write or check                                                     |
| `npm run ci`                       | Everything CI runs, locally (`--online` to verify citation URLs)             |
| `npm run gate`                     | Check articles: `--base <sha>`, `--worktree`, or paths; `--offline`, `--json` |
| `npm run gate:all`                 | Audit every article offline (`--as-of=YYYY-MM-DD` to fix the date)           |
| `npm run stats`                    | Published output, cluster shares and subject capacity (`--json`)             |
| `npm run desk`                     | The editor's desk at http://127.0.0.1:4400 (`-- --host=<LAN IP>`)            |
| `npm run publish:daily -- draft`   | Draft the next article into the review window (the 09:00 timer)              |
| `npm run publish:daily -- publish` | Publish due drafts (the 14:30 timer)                                         |
| `npm run plan`                     | Generate local topic briefs                                                  |

The full list of publishing commands is in [docs/operations/publishing.md](docs/operations/publishing.md#commands).

## Documentation

- [Architecture overview](docs/architecture/overview.md): the parts, how they connect, conventions.
- [Publishing](docs/operations/publishing.md): the daily steps, models and spend, the content model, the quality
  gate's rules.
- [Scheduling](docs/operations/scheduling.md): setting up the daily run, the timers, when to merge.
- [The editor's desk](docs/operations/desk.md): reviewing, editing and unpublishing; running the service.
- [Deployment and CI](docs/operations/deployment.md): Pages, the PR checks, tooling notes, the CMS, analytics.
- [Off-site checklist](docs/operations/off-site-checklist.md): profiles and listings to keep up by hand.
- [Design explorations](docs/design/README.md): homepage and blog design rounds and the handoff.
