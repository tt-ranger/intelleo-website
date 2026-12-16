# Intelleo repository refactor and cleanup

## 1. Objective

Refactor the repository in six independently verifiable stages while preserving the website, editorial workflow and automated publishing behavior.

The current baseline is healthy enough to refactor safely.

| Area | Current state |
|---|---|
| Automated tests | 283 passing |
| Production build | 28 pages generated |
| Full editorial audit | 2 existing stale-news failures |
| Publishing logic | 1,342 lines in `article.mjs` |
| Daily publisher | 638 lines |
| Editorial desk server | 589 lines |
| Untracked documentation | 46 files |

Preserve all existing uncommitted changes, including the removal of GitHub release collection and the revised feed list.

## 2. Repository structure

Organize the repository around the responsibilities of each subsystem.

```text
intelleo-digital/
├── assets/                  # Source artwork and character references
├── docs/
│   ├── architecture/        # System design and data flow
│   ├── operations/          # Publishing, deployment and recovery
│   ├── design/              # Tracked design archive
│   ├── archive/             # Historical implementation plans
│   └── local/               # Ignored editorial workbooks
├── public/                  # Production static assets
├── shared/                  # Shared content definitions and utilities
├── scripts/
│   ├── publishing/          # Editorial pipeline
│   │   ├── drafting/
│   │   ├── research/
│   │   └── delivery/
│   ├── desk/                # Editorial desk services
│   ├── lib/                 # Node-specific utilities and checks
│   ├── render/              # Artwork generation
│   └── __tests__/
├── src/                     # Astro website
└── .github/workflows/
```

Keep existing executable entry points stable so scheduled jobs, npm commands and systemd services continue working.

## 3. Implementation stages

### Stage 1 — Housekeeping and tooling

- Organize the 44 design files into blog handoff, blog preview, homepage explorations D and E, and final homepage references. Repair relative links and add an archive index.
- Move both spreadsheets into `docs/local/` and ignore that directory.
- Archive the historical implementation plan with a clear status note.
- Remove the unused Partytown dependency and verify remaining dependencies against static and dynamic imports.
- Install `@astrojs/check` and declare TypeScript explicitly as a development dependency.
- Pin the supported Node 22 environment and update the lockfile.
- Restore the missing `npm run stats` command using the shared statistics calculations introduced in Stage 2.
- Add ESLint and Prettier configurations for JavaScript, TypeScript and Astro. Apply formatting in a separate mechanical change, excluding generated files, archived designs and published content.

### Stage 2 — Consolidate shared content logic

Introduce dependency-light shared modules that both Astro and standalone Node scripts can import.

- Centralize site URL, author identity, cluster labels, article templates, legacy shapes, headline styles and infobox definitions.
- Consolidate subject registry parsing, default limits and subject-to-cluster mappings.
- Share statistics calculations between the review dashboard and CLI.
- Consolidate Markdown word counting with explicit reading-time and editorial-gate modes. Preserve the existing difference in how tables are counted.
- Replace tests that inspect source code using regular expressions with tests against exported definitions and generated CMS configuration.
- Retain TypeScript inference for Astro schemas and existing published frontmatter compatibility.

The shared layer must have no dependency on Astro runtime APIs, SQLite, model clients or network access.

### Stage 3 — Simplify the Astro website

- Centralize published experience queries, sorting and experience-type labels.
- Consolidate repeated metadata and structured-data construction where pages share identical behavior.
- Extract blog filtering and browser navigation logic from the Astro component into a testable TypeScript module.
- Separate review-dashboard styles from article styles and remove demonstrably unused CSS.
- Remove obsolete comments, unused imports and duplicated constants.

Preserve the current homepage design, satellite animation, article layout, responsive breakpoints, accessibility, SEO metadata, analytics and public URLs.

### Stage 4 — Decompose the publishing pipeline

Split the largest modules along existing functional boundaries.

| Current module | Extracted responsibilities |
|---|---|
| `article.mjs` | Candidate planning, evidence validation, prose checks, fact-checking, patching, visuals, serialization and draft orchestration |
| `research.mjs` | Hero ranking, selection, supporting research, gap resolution and composition |
| `daily-publish.mjs` | Scheduling, checkout management, artifact validation, PR delivery and deployment verification |
| `local-store.mjs` | Schema initialization, migration helpers and row mapping |

Keep orchestration in the original modules and preserve their exported interfaces through re-exports or delegating methods.

Move model prompts and structured-output schemas alongside their respective stages. Preserve prompt text, model selection, budgets, retry limits, rejection criteria, override handling and artifact integrity checks.

Keep the existing SQLite schema and migration behavior unchanged.

### Stage 5 — Refactor the editorial desk

- Separate HTTP routing, article catalog access, draft actions, source curation, editing and preview serving.
- Extract browser-side editor rendering, autosave, figure editing and source management into focused modules.
- Move embedded desk styles into dedicated stylesheets.
- Retain dependency injection for model calls, storage, Git operations and job execution.
- Preserve all existing endpoints, response formats, token checks, host restrictions, ports and LAN configuration.

Keep the existing desk and preview startup commands intact.

### Stage 6 — CI and documentation

Make local development checks consistent with pull request validation.

| Command | Purpose |
|---|---|
| `npm test` | Complete automated test suite |
| `npm run check` | Astro and TypeScript diagnostics |
| `npm run lint` | Static code quality checks |
| `npm run format:check` | Formatting verification |
| `npm run stats` | Published content and editorial capacity statistics |
| `npm run ci` | Offline checks for changed articles, tests, diagnostics and build |
| `npm run ci -- --online` | Same checks with live citation verification |
| `npm run gate:all` | Full offline archive audit |

Retain existing npm commands for compatibility.

- Local CI will compare against the merge base with `origin/main`, including staged, unstaged and untracked article changes. Preserve the existing GitHub Actions `--base` behavior.
- Keep the two known stale-news failures visible in the full archive audit. Do not modify published articles or relax freshness rules to make the audit pass.
- Add lint, formatting and type checks to pull request CI.
- Simplify the root README into setup, architecture overview and frequently used commands. Move detailed publishing, scheduling, editorial and deployment instructions into linked documentation.
- Correct outdated documentation about article length, source requirements, freshness limits and editorial overrides.

## 4. Verification and acceptance criteria

Run relevant tests after every stage, followed by the complete suite before completion.

**Automated verification**

- All 283 existing test cases remain covered and passing.
- Add tests for shared definitions, registry parsing, statistics, changed-article selection and extracted publishing modules.
- Verify draft replay produces equivalent results using the existing stored fixture.
- Exercise publishing and desk workflows with mocked model calls, temporary databases and simulated Git operations.
- Confirm type checking, linting, formatting, local CI and production build pass.

**Website verification**

- Compare the generated route inventory against the 28-page baseline using the same content.
- Verify canonical URLs, sitemap, RSS, `llms.txt`, CMS configuration and blog search index remain equivalent.
- Check homepage, blog, article, about and review pages at mobile and desktop widths.
- Verify blog search, pagination, empty states, browser navigation and draft exclusion.

**Operational verification**

- Confirm existing scheduled commands and systemd entry points resolve correctly.
- Verify publishing retries, held drafts, overrides, corrections, autosaves and PR recovery retain their behavior.
- Confirm archived design references and private workbooks are excluded from the deployed site.

## 5. Execution boundaries

- Work in independently reviewable stages, keeping mechanical formatting separate from behavioral refactoring.
- Preserve the existing JavaScript ESM and Astro TypeScript stack.
- Avoid framework migrations, major dependency upgrades and website redesigns.
- Leave the live editorial database, credentials, scheduled jobs and pending drafts untouched.
- Do not invoke paid model calls, publish articles, push branches or deploy during the refactor.

The intended result is a smaller maintenance burden, clearer module ownership, reliable local checks and a repository that is easier to navigate without disrupting daily publishing.
