> **Status: archived (historical).** This was the phased plan for E-E-A-T foundations, local publishing,
> templates and the mascot, introduced in b8cc47a. Its PRs have shipped; the code and `docs/operations/` are now the
> source of truth. Kept for the reasoning behind decisions, not as current instructions.

# Intelleo editorial: E-E-A-T, local publishing, templates and mascot (phased)

## Context
Goal: get Intelleo recognised as a credible AI company by Google and answer engines. The live pipeline
(`scripts/publishing/*`) produces checked, figured, illustrated articles, but it runs only by hand and still depends
on Supabase plus an undeployed Cloudflare Worker. `docs/implementation-plan.md` proposed a large redesign. The user
accepted every point of the critique. This plan replaces that document with four PRs, each of which ships on its own,
E-E-A-T first.

Decisions so far:
- No human in the loop in the pipeline.
- The user writes case studies themselves; the plan supplies tooling, not content.
- The founder and Intelleo LinkedIn pages exist and will be linked.
- Mascot shirts use fictional bands only; the mascot appears on about 1 in 3 headers.
- Titles stay at 60 characters or fewer; the playful styles (`satirical-aside`, `pop-style`) appear only in the kicker, never the title.
- Prose floors of 700 words for non-news templates.

Environment checked:
- `MAI-Image-2.7-Flash` is on the LiteLLM gateway (`GPT_IMAGE_API_KEY`).
- Node 22.23 runs `node:sqlite` without a flag.
- `gh` is logged in as `tt-ranger`, with `repo` and `workflow` scopes.

---

## PR 1: E-E-A-T foundations (small, ships first)
**Why first:** cheap, highest leverage on "recognised as credible", and independent of the rest.

1. **Entity links:** fill `SITE.sameAs` (Intelleo LinkedIn) and `AUTHOR.sameAs` (founder LinkedIn) in
   `src/data/site.ts`. The schema output in `src/components/Seo.astro` already emits them. Ask the user for the two
   URLs at the start of implementation.
2. **Founder bio on `/about`** (`src/pages/about.astro`): a "Who we are" section with real background
   (years, domains, roles), taken from user-supplied facts. Nothing invented; ask at implementation time.
   - Person schema: add `knowsAbout` (practice areas), `alumniOf` and `hasOccupation` only if the user provides them.
   - Anchor `#sandeep`, so the article schema's `editor` points somewhere concrete.
3. **Case-study authoring in the browser:** add an `experience` collection to the Sveltia config
   (`src/pages/admin/config.yml.ts`), with fields matching `src/content/config.ts` (`title`, `description`, `kind`,
   `cluster`, `subjects` dropdown from `subjects.yaml`, `publishDate`, `draft`) and a body hint drawn from
   `src/content/experience/_template.md`. Saving opens a PR, as articles already do.
4. **Experience on the homepage:** a "From our work" strip on `src/pages/index.astro` listing the 3 latest
   `/experience` entries. It renders nothing when the collection is empty.
5. **Experience in articles:** when an article cites a `kind: intelleo` source, show a "From Intelleo's work" callout
   linking to the entry, in `src/pages/blog/[...slug].astro`. The pipeline already attaches these
   (`scripts/publishing/experience.mjs`); this makes the first-hand signal visible.
6. **`/llms.txt`:** a tiny static route (`src/pages/llms.txt.ts`) listing the site summary, trust pages, topic hubs
   and the latest articles. Costs nothing, and some engines read it.
7. **Off-site checklist** (manual, in the README's "Trust and entity" section): Google Business Profile, Clutch or
   GoodFirms, Crunchbase, a GitHub org with one useful open-source repo, and keeping the LinkedIn descriptions identical
   to `SITE.description`. Add each URL to `sameAs` as it goes live.
8. **Retire the empty-collection warning:** the build already handles an empty `experience` collection; leave it.

**Tests:** unit-test the `config.yml.ts` output (the experience collection is present and the subjects list matches
the registry); build the site and check the `/about` schema and `/llms.txt` output.

---

## PR 2: Local daily runner (retire Supabase and the Worker)
**Why:** makes daily publishing actually happen, without an App, a Worker or a hosted database.

1. **`scripts/publishing/local-store.mjs`** (`node:sqlite` `DatabaseSync`, at `.editorial/editorial.db`, gitignored)
   - Holds only data that can be rebuilt: `sources`, `events`, `assessments`, `budgets`, `model_calls`,
     `search_calls`, `runs` (day, status, slug, branch, PR, error, cost).
   - Exposes the same functions `store.mjs` exports today (`reserveModel`, `settleModel`, `reserveSearch`,
     `saveSource`, `expireSources`, `hash`, `transaction`, `withLease`), with a synchronous core wrapped in async
     functions so callers don't change.
   - `store.mjs` re-exports from it. The daily budget comes from `DAILY_BUDGET_MICROS` (default 2,000,000).
2. **Rotation history comes from published frontmatter, not SQLite** (template, header style, pose, shirt), following
   the `recentShapes` pattern in `scripts/publishing/shapes.mjs`. A lost `.editorial/` loses nothing that matters.
3. **`scripts/daily-publish.mjs`** (`npm run publish:daily`; flags `--dry-run`, `--no-push`, `--force`)
   1. Takes a PID-checked lock at `.editorial/run.lock`.
   2. Exits if today's run already succeeded, unless `--force`.
   3. Requires a clean tree on `main`, then runs `git pull --ff-only`.
   4. Refreshes sources by reusing `ingestSources` and `scoreSources`.
   5. Drafts by reusing `planCandidates`, `produceDraft` and `illustrationClient`. This logic moves out of
      `pipeline.mjs`'s `prepare`.
   6. Writes the files with `artifactPaths`, then runs `quality-gate.mjs <file>` and `npm run build`.
   7. Creates branch `editorial/YYYY-MM-DD-<slug>`, commits, pushes, then runs `gh pr create` and
      `gh pr merge --auto --squash`.
   8. Switches back to `main`. Later runs confirm the article is live with `verifyLive` from
      `scripts/publishing/github.mjs`, and record the outcome in `runs`.
   9. On failure, cleans up the files, records the error and exits non-zero.
4. **Repo settings, once:** enable "Allow auto-merge" with `gh api -X PATCH repos/tt-ranger/intelleo-website -f allow_auto_merge=true`.
   Protect `main`: PRs required, 0 approvals, `content-quality` required and strict. No workflow-permission changes.
5. **`scripts/cron-install.sh`:** installs a systemd user timer (`Persistent=true`, 14:30 IST), falling back to a
   crontab entry. It resolves the absolute `node` path (nvm), writes logs to `.editorial/logs/` with 14-day rotation, and
   supports `--uninstall` and `--time=`.
   - Document the caveat: a day the machine is off is a missed day.
6. **Delete** `infra/publishing-clock/`, `.github/workflows/editorial.yml`, `supabase/migrations/*`,
   `infra/certificates/`, `github-auth.mjs` and the GitHub App code paths in `github.mjs` (keep `verifyLive` and
   `artifactPaths`). Also delete the dependency `pg` and the variables `PUBLISH_DB_*`, `PUBLISH_GITHUB_*`,
   `PUBLISH_MODE` and `OPEN_ROUTER_API_KEY` (images move to the gateway in PR 4; until then OpenRouter keeps working
   locally from `.env`).
7. **`.github/workflows/quality-gate.yml`:** drop the Postgres service. Keep running on `pull_request` and on pushes to
   non-main branches.
8. **Docs:** update the README "How publishing works" section, `/editorial` ("runs daily from Intelleo's workstation,
   verified again in CI before merge") and `.env.example`.

**Tests**
- `publishing-db.test.mjs` becomes local-store tests (in-memory: caps, settle, leases, idempotent runs).
- `daily-publish` gets a test with injected git, `gh` and pipeline stubs, covering lock, idempotency, failure cleanup and branch naming.
- Then one real `--dry-run --no-push`, and one real `--force` run: PR opened, auto-merged, deployed, live check passes.

---

## PR 3: Templates, header styles and info boxes
**Why:** variety and scannability. Prototype one template before building the rest.

1. **`scripts/publishing/templates.mjs`** supersedes `shapes.mjs`, keeping its `recentShapes` and `availableShapes`
   logic and accepting legacy `shape` values. Five templates:

   | Template | Purpose | Prose words |
   |---|---|---|
   | `dispatch` | News | 450–700 |
   | `teardown` | How it works | 800–1,200 |
   | `scorecard` | Comparisons and benchmarks | 700–1,100 |
   | `mythbuster` | Hype vs evidence | 700–1,100 |
   | `playbook` | Practical guide | 700–1,100 |

   - Each declares its required info boxes and preferred figure kinds.
   - Data quotas are checked in the planner. For example, `scorecard` needs at least 3 quoted metrics across options,
     or the planner switches template.
2. **`scripts/publishing/headers.mjs`**
   - Title styles: `casual`, `contrarian`, `versus`, `equation`, `question`.
   - Kicker-only styles: `satirical-aside`, `pop-style`.
   - Rotation avoids the last 3 used, read from frontmatter.
   - Titles are 10–60 characters; kickers 60 or fewer.
3. **Stages, with explicit retry ownership**
   - **Planner** (Terra, the current `planCandidates` plus template, header style and a dossier of quoted numbers and dates).
   - **Writer** (Sol): prose, claims and title; the voice rules go into the `WRITER` prompt.
   - **Architect** (Terra): `infoboxes[]` and `figures[]` from the dossier and the frozen prose.
   - **Fact-check and editorial review**, as today.
   - **Feedback routing:**
     - Failing claims or prose go back to the writer, and the architect re-runs after it.
     - Failing info-box or figure values go back to the architect only; the prose stays fixed.
   - At most 3 rounds in total. Enrichment searches are capped at 2 per run.
4. **Info boxes:** `scripts/publishing/infoboxes.mjs`
   - Types: `tldr`, `metrics`, `steps`, `mythPairs`, `verdict`, `checklist`, `callout`.
   - Items are 3–8 words.
   - `metrics` and `mythPairs` evidence must be quoted, reusing the quote checks in `figures.mjs`
     (`checkQuote`/`numbersIn`); extract them into a shared helper.
   - Stored in frontmatter. Schema added to `src/content/config.ts` with `template`, `headerStyle` and `kicker`,
     all optional for backward compatibility.
5. **Astro:** `src/components/templates/InfoBox.astro` plus one layout component per template, routed from
   `src/pages/blog/[...slug].astro`. Articles without a `template` keep the current layout; the four live ones are unchanged.
   - Info-box palette: prototype warm paper against dark cards on the `playbook` template with real content, screenshot
     desktop and mobile, and get the user's choice before building the other four.
6. **Gate:** `checkSubstance` reads `TEMPLATES[template].words`, keeping the legacy 500/1200 when there's no template.
   - `checkQuestionHeadings` becomes a warning for templated articles; at least 2 H2s are still required.
   - New `checkTemplateIntegrity`: the required info boxes are present, and items are within length limits.
7. **E-E-A-T inside templates:** when an experience source is attached, every template gets a "From Intelleo's work"
   info box (`callout` type, quoted from the entry).

**Tests**
- Template rotation and quotas, header rotation and title limits.
- Info-box quote validation (an unquoted metric is rejected).
- Retry routing (an architect failure doesn't re-run the writer).
- The gate checks; one generated article per template, rendered and screenshotted.

---

## PR 4: Intelleo mascot (fictional bands, 1 in 3 headers)
1. **Probe first:** one `MAI-Image-2.7-Flash` call on `/v1/images/edits` with a reference image, to confirm reference
   support, the 1344×768 output and the cost per image. If edits aren't supported, stop and re-plan.
2. **`assets/character/intelleo/`:** `character-bible.json` (the anchors from the docs plan) and 2–3 anchor PNGs made
   by `scripts/character-init.mjs`, then reviewed and committed by the user once.
3. **`src/data/shirt-bands.yaml`:** at least 60 fictional bands, each with `name`, `genre` and `shirtVisual`.
   - A loader test fails on any entry matching a denylist of real artist names.
   - Rotation excludes the last 30 used, read from frontmatter `shirtBand`.
4. **`illustration.mjs`:** add a `character` mode next to the abstract mode. It reuses the provider abstraction, budget
   reservation and `toHero`, plus:
   - `edits` requests carrying the anchors, paced at 12 per minute;
   - a pose library of 12 with no repeats in the last 4;
   - `inspectCharacterHero` sending both the anchor and the candidate to Luna: `hasLion`, `hasSpectacles`,
     `onePencil`, `shirtIsFictional`, `noText`, `matchesTopic`, `score`; pass requires 4 or more with all true;
   - 3 attempts, then the abstract illustration, then the title card.
5. **Mix:** the mascot appears on about 1 in 3 headers, chosen deterministically from the publish date's day count;
   the others get the abstract illustration.
6. **Disclosure:** `/editorial-policy` and `/editorial` say that Intelleo the lion is a fictional brand character,
   AI-generated, and that band names on his shirts are invented.

**Tests**
- Mocked provider: pass, reject and fallback paths; pacing; denylist; pose and shirt rotation.
- Then a batch of about 20 real heroes: record the pass rate and cost per accepted image, and review a contact sheet
  with the user before turning it on.

---

## Verification (every PR)
- `npm run test:gate`, `npm run gate -- --offline` and `npm run build`. CI `content-quality` must pass before merge.
- Live check after deploy: pages, images, RSS and sitemap return 200 (as done for PRs #64 and #65).
- No `npm run check` step unless `@astrojs/check` is added, which would be a new dependency to ask about.

## Inputs needed from the user during implementation
- PR 1: the two LinkedIn URLs, and founder bio facts (background, domains, any credentials to cite).
- PR 3: choice of info-box palette after the screenshot.
- PR 4: approval of the anchor character images and the batch contact sheet.
- Ongoing: case studies, written in `/admin`. Each one makes first-hand claims available to the writer.

`docs/implementation-plan.md` will be replaced with this plan at the start of PR 1.
