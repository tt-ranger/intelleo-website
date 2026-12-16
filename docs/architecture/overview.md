# Architecture overview

Intelleo is a static Astro site plus a publishing system that runs on one workstation. The site is built and
deployed by GitHub Actions; articles reach it only as pull requests that pass the quality gate.

```
feeds, papers, news ──► daily run (09:00 draft, 14:30 publish) ──► PR ──► content-quality check ──► main ──► Pages
                              │            ▲                                     (tests, gate, build)
                              ▼            │
                        .editorial/   editor's desk (optional review, edits, unpublish)
                      (SQLite, logs,
                       worktree)
```

## Parts

| Part                 | Where                                                          | Runs                                        |
| -------------------- | -------------------------------------------------------------- | ------------------------------------------- |
| Website              | `src/` (pages, components, layouts, styles, content)           | `astro build` in CI and on deploy           |
| Shared definitions   | `shared/`                                                      | Imported by the site and the scripts        |
| Publishing pipeline  | `scripts/daily-publish.mjs`, `scripts/publishing/`             | systemd timers via `scripts/daily-run.sh`   |
| Quality gate         | `scripts/quality-gate.mjs`, `scripts/lib/checks.mjs`           | CI, the pipeline, `npm run gate`            |
| Editor's desk        | `scripts/desk.mjs`, `scripts/desk/`, `scripts/desk-editor.js`  | systemd service `intelleo-editorial-desk`   |
| Editorial state      | `.editorial/` (gitignored)                                     | Written by the pipeline and the desk        |

### Shared definitions (`shared/`)

Plain ES modules with JSDoc types and no Astro, database or network imports, so both the Astro build and the Node
scripts can use them. They are the single source for:

- `site.mjs`: the site URL, site and author details, policy pages, clusters and their labels;
- `content-types.mjs`: article formats, templates (with their word ranges and boxes), legacy shapes, title styles,
  infobox types, experience kinds;
- `subjects.mjs`: reading `src/data/subjects.yaml` (subjects, caps, balance limits);
- `words.mjs`: word counts (`reading` mode for the site, `gate` mode, which also drops table rows, for the gate);
- `stats.mjs`: the content statistics behind `/review` and `npm run stats`.

`src/content/config.ts` builds the content schema's enums from these, so the schema, the CMS config, the gate and
the pipeline cannot disagree about which values exist. Arrays used in `z.enum` are typed as tuples with
`/** @type {const} */` casts.

### Website (`src/`)

- `src/pages/`: the routes, including the generated `rss.xml`, `llms.txt`, `blog-index.json` and
  `admin/config.yml`.
- `src/lib/`: data access and logic kept out of templates: `content.ts` (published articles, newest first),
  `experience.ts`, `schema.ts` (JSON-LD entity ids and helpers), `blog.ts` and `blog-filter.ts` (the blog's search,
  filters and pagination, tested from Node), `cms-config.mjs`, `stats.ts`.
- `src/styles/`: the site's stylesheets. The desk loads `tokens.css` and `article.css` by name for its editor, so
  renaming them means updating `scripts/desk/routes.mjs` in the same change.

Trust and entity pages: `/about`, `/editorial` (how the automated workflow works and who is accountable),
`/editorial-policy` (sourcing, AI use, corrections), `/corrections` (generated from articles with a `correction`
field) and `/experience`. The Organization schema links them as `publishingPrinciples`, `correctionsPolicy` and
`ethicsPolicy`. Public profiles go in `SITE.sameAs` and `AUTHOR.sameAs` (`shared/site.mjs`) as they go live.
`/llms.txt` lists the trust pages, topics, case studies and latest articles for language models. `/review` lists
published articles with filters, subject quota bars, cluster balance and rejected drafts; it is `noindex` but
reachable by anyone with the URL, so it shows only public articles.

### Publishing pipeline (`scripts/publishing/`)

Each large module is an orchestrator over a folder of stages; the orchestrator re-exports the stages' public names,
so importers did not change when the folders were introduced.

- `research.mjs` over `research/`: ranking candidate heroes, selecting and supporting sources, gap repair, the
  composing editor.
- `article.mjs` over `drafting/`: planning the brief and its narrative outline, evidence, prose, patches, the
  fact-check, repair routing (`repairs.mjs`: defects, issue classes, severity, revision ranking), visuals and
  serialising the article. Each model prompt and its output schema sit with their stage.
- `style-guide.mjs`: the one editorial direction every prompt quotes (reader, the five questions, number rules).
- `scripts/daily-publish.mjs` over `delivery/`: the publish slot, the checkout and lock, snapshots and change files,
  PRs, and waiting for the deploy. Its methods are attached to `DailyPublisher` from those modules.
- `local-store.mjs` over `store/`: the SQLite schema, migrations (idempotent, in a fixed order) and row helpers.
- Smaller modules: sources and feeds, stories, models (Anthropic and LiteLLM clients with the budget), review,
  figures, illustration and mascot, replay, evaluation (the evaluation set, blind comparisons, rollout monitoring),
  seed.

`scripts/__tests__/publishing-modules.test.mjs` pins the entry modules' export surfaces and the wiring above. The
replay test (`replay.test.mjs` with `fixtures/molmoweb-2-draft.json`) re-checks a stored draft without model calls.

### Quality gate

`scripts/lib/checks.mjs` holds the pure checks; `scripts/quality-gate.mjs` loads the articles, runs them with the
corpus and registry as context, adds the live citation, hero and figure checks, and reports. The rules and modes are
in [../operations/publishing.md](../operations/publishing.md#quality-gate).

### Editor's desk

A small Node HTTP server with no build step: server modules under `scripts/desk/`, two HTML pages rendered from
template strings, styles in `scripts/desk/styles/`, and the editor's browser modules under `scripts/desk/client/`.
`createDesk` builds one context object (store, options, shared state) and passes it to the draft and editing action
factories and the two HTTP handlers. See [../operations/desk.md](../operations/desk.md).

### Editorial state (`.editorial/`)

The SQLite database (sources and their full-text index, assessments, events, runs and drafting attempts, curated
briefs, model and search calls with the daily budget, feed cache, editor autosaves, article issues), the run lock, the
scheduled run's git worktree, held drafts with their built previews, and two weeks of logs. All of it can be rebuilt;
nothing in it is needed to build the site.

## Conventions

- JavaScript ES modules for scripts, TypeScript inside the Astro site; no framework beyond Astro.
- Tests use `node:test` and run with `npm test`. They may import `.ts` files directly (Node 22.18+ type stripping);
  runtime imports between `.ts` files therefore use the `.ts` extension.
- `npm run check`, `npm run lint` and `npm run format:check` must pass; CI runs all three.
- Design explorations and handoff files live in `docs/design/`; they are not part of the site build.
