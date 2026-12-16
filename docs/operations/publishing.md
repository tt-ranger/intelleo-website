# Publishing

How an article goes from feeds to the live site, and the rules it has to pass. For when the steps run, see
[scheduling.md](scheduling.md); for the optional human review, see [desk.md](desk.md).

## Two steps a day

Publishing runs from this workstation (`scripts/daily-publish.mjs`) in two steps a day, with a review window
between them:

- **09:00 IST `draft`**: steps 1–4 below. The validated draft is held, not committed, with a preview of the built
  page. The feeds are read (step 2) every day, even when the day's slot is already taken: feeds keep only their
  newest items, so a missed day would lose stories. A brief the desk drafts with **Generate now** uses the pool as
  it stands.
- **14:30 IST `publish`**: steps 5–7 for each held draft that nobody nixed or paused. Untouched drafts publish on
  schedule, so no one has to act.

## The steps

1. Resolves any article PR left open by an earlier run (merged and live, or closed).
2. Collects publisher feeds (`src/data/feeds.yaml`, fetched with conditional requests), Hugging Face Daily Papers,
   Anthropic news (from its sitemap) and high-point AI stories on Hacker News (Algolia). There is no broad daily
   search: it brought in mostly noise. Search runs only once a hero is chosen, to find its support, and skips known
   junk sites (`BLOCKED_DOMAINS` in `scripts/publishing/sources.mjs`).
   - An arXiv paper (from Hugging Face, Hacker News or search) is read in full from arXiv's HTML rendering, one
     request every 15 seconds as arXiv's robots.txt asks, and left out when it has no HTML (an abstract is too thin
     to write from). Its ID, version and licence are kept (`scripts/publishing/arxiv.mjs`). The full text stays
     private: the writer quotes it briefly and a free check rejects 15 or more words copied without quotation marks.
   - New sources are filed into stories with one model call (`clusterStories` in `scripts/publishing/stories.mjs`:
     a story is one event, and round-ups only _mention_ it), then scored. The planner starts from stories that more
     publishers cover; reposted press releases count once.
3. Picks the day's hero, only from our own feeds and adapters, on explicit criteria (recency, popularity, source
   quality, novelty, interest, significance, balance; `scripts/publishing/research.mjs`). Interest is explanatory
   potential for a curious general reader (a surprising finding, a relatable example), not engineering applicability. It tries up to five heroes a run, best
   first; a story that cannot be turned into an article is skipped for seven days, and a hero on the
   organisation's own site counts as its primary source.
   - **Research.** For each hero it gathers material on its central question from our stored history (full-text
     search), Bing News and Claude web search. A composing editor (Opus) gives each source a role, keeps older
     material only as dated background and drops anything superseded. It then fixes its own gaps (what the article
     could not claim) where it can: from the whole hero, with quotes checked verbatim and handed to the writer, or
     by one targeted search and a recompose. The rest stay as limits the article respects, or as open gaps to fix
     later (the desk's Composer card lists all three).
   - **One editorial direction.** Every stage (hero choice, reader brief, planner, writer, architect, patcher and
     reviewer) quotes the same style guide (`scripts/publishing/style-guide.mjs`): explain an interesting development
     to an intelligent reader with no specialist background, so they know what happened, why it is interesting, how
     it works, how we know, and what remains uncertain.
   - **Reader brief.** The hero is read in full and a reader brief is written (`sufficiency.mjs`): the concept, the
     core finding and results, plus the reader's question, why it matters, the opening example, what the reader
     believes before and should understand after, the essential evidence that must survive simplification, the
     limitations, Intelleo's original insight, and what to omit. Each item quotes the hero verbatim, and the quote
     must justify the statement (its numbers, and the same subject); an essential number must keep its unit,
     denominator or baseline, scope and attribution, or it is dropped.
   - **Drafting.** The planner writes one brief with a narrative outline (by default: example, question, concept,
     method, finding, limits; beats may merge, drop or reorder; an outline that does not open on the example or reach
     the finding falls back to the default). New briefs all use the `story` template (`shared/content-types.mjs`):
     no required boxes and no TLDR (the opening answer, "In short", is the summary), at most two boxes and zero to
     two figures, 450–750 words for news, 700–1,000 for analysis, 700–1,200 for explainers. The writer drafts the
     body first and the headline last, from the strongest supported finding; the kicker is optional and no title
     style rotates. The other templates are legacy: published articles and stored drafts keep them and their rules.
   - **Review.** The fact-check and the editorial review read the assembled article together: the answer, body,
     boxes, figures and captions. The review scores seven dimensions from 1 to 5 against targets (opening,
     accessibility, depth, narrative 4; evidence 5; insight, concision 4), states the central finding in plain
     words, and lists missing background and repetition. Each objection names its defect.
   - **Repairs.** Problems are fixed in place where they can be: lengths and uncited sections are patched; faulty
     box items, figures and evidence quotes are dropped in code (while enough remain); essential evidence the draft
     left out is patched into the section closest to it; boxes and figures are redesigned. Each editorial defect has
     its repair (`drafting/repairs.mjs`): an unsupported claim is removed, qualified or substantiated; missing
     context restores the essential evidence; confusing terminology is explained; a weak opening is rewritten around
     the opening example; repetition is consolidated; a weak figure is redesigned or removed; a weak insight revisits
     the interpretation; a narrative that does not hold together is a rewrite with a rebuilt outline. When a patch
     would touch too much of the article, the least severe issues wait so the factual ones are fixed first. After
     every substantive patch both the fact-check and the review run again on what changed, and the claim ledger
     drops claims the text no longer makes. The prose is rewritten only when its problems run through it (at most
     two writes); the best version is chosen by factual objections first, then accessibility, narrative and
     insight.
   - **Publishing with errors.** A draft that passes every code check but not the fact-check or the editorial
     review is flagged in the desk ("N issues open", each marked factual, interpretive, clarity or presentation, with
     its severity) and **publishes with errors** at its slot unless someone fixes,
     pauses or nixes it. The PR says so, readers see a normal page, and its issues (with the composer's open gaps)
     are recorded in the local store (`article_issues`) so it can be fixed and republished later. A draft that fails
     a code check is never published. Every attempt is stored, and `publish:daily replay <run-id>` re-checks them
     for free.
   - **Illustration**, once the draft passes. On every other day (`MASCOT_EVERY`, default 2; 0 turns it off) the
     header stars Intelleo the lion, edited from the approved references in `assets/character/intelleo/`, wearing a
     t-shirt from an invented band in `src/data/shirt-bands.yaml`; a vision check compares each image with the
     reference. Other days show a photorealistic scene of fictional people (checked for people, malformed anatomy and
     borders; text, logos and charts are allowed but logged; the alt text says it is AI-generated, and the credit is
     kept in the frontmatter but not shown). That scene is also the fallback, then a title card.
4. Writes the files and runs the quality gate and the Astro build.
5. Pushes `editorial/<day>-<slug>`, opens a PR and turns on auto-merge, so GitHub merges it once the required
   `content-quality` check passes.
6. Waits for the deploy and checks that the article, image, blog listing and RSS entry are live.
7. With any budget left, checks recent articles for a verified correction and publishes it the same way.

A missed day (nothing qualified) is recorded, not forced: a gap is cheaper than a weak article. A day the machine is
off is also a missed day.

## Models and spend

Claude Opus 5.5 plans the briefs and writes the articles. Claude Sonnet 5.5 checks: source coherence, boxes and
figures, the fact-check, the editorial review and corrections, so a check always runs on a different model from the
writer. Both are called through the Anthropic API (`ANTHROPIC_API_KEY`, the official `@anthropic-ai/sdk`,
structured outputs, server-side refusal fallback). GPT-6 Luna, through LiteLLM, does only trivial high-volume work:
source scoring, story clustering and yes/no image checks. Spend is reserved before each request against a daily cap
(`DAILY_BUDGET_MICROS`, default $2).

## State

State lives in `.editorial/` (gitignored): a SQLite database of sources, assessments, spend and runs, the run lock,
a separate git worktree the scheduled run uses, and two weeks of logs. All of it can be rebuilt; deleting it costs at
most one day's budget cap. Rotation history (article shapes) is read from published frontmatter, not the database.

## First-hand experience

Articles may claim first-hand experience only from entries in `src/content/experience/` (case studies, benchmarks,
field notes published at `/experience`). Matching entries are attached to each brief as `intelleo` sources; see
`_template.md` there. They do not count toward the external citations.

## Content model

Articles live in `src/content/blog/*.md`. Frontmatter is validated by `src/content/config.ts`, so an invalid article
fails the build, not just the gate. The shared definitions behind it (clusters, formats, templates, subjects) are
in `shared/`.

- **`cluster`**: the domain: `ai`, `ml`, `data`, `software-for-ai`, `geo`.
- **`subject`**: must exist in `src/data/subjects.yaml`; capped per subject (`defaults.cap`, currently 4) in a
  rolling window (`balance.subjectWindowDays`, currently 90 days).
- **`format`**: `news`, `analysis` or `explainer`. Automated articles need one. A news article needs a `newsHook`.
- **`newsHook`**: the recent event an article hangs on. See freshness below.

The `/review` dashboard shows subject capacity for the rolling window.

## Quality gate

Publishing is autonomous, so the gate is the only thing between the agent and a
[scaled-content](https://developers.google.com/search/docs/essentials/spam-policies) problem. The rules live in
`scripts/lib/checks.mjs`, with limits from `src/data/subjects.yaml` (`balance`) and the templates in
`shared/content-types.mjs`. It rejects:

- **Thin content.** The floor is the template's lower word bound for the article's format when it has a template
  (`story`: 450 for news, 700 otherwise; 450 for `dispatch`, 800 for `teardown`, 700 for the other legacy
  templates), otherwise 500 words for news and 1,200 for other formats.
  Words are counted without tables or code.
- **Too few sources.** Three dated sources with a publisher and a distinct URL, unless the article declares its
  basis: `single` needs one, `supported` two.
- **Dead or fabricated citations.** Every source URL is fetched and checked for topical match. A site that refuses
  automated requests with 401/403/429 is only a warning, since it exists and the draft was checked against the copy
  fetched earlier. Skipped with `--offline`.
- **Stale news hooks.** A news article's event may be at most **3 days** old. Other formats may hang on an event up
  to `balance.newsHookMaxAgeDays` old (currently **30 days**). Future and invalid dates fail too.
- **Missing structure.** No answer-first summary (`answer`), fewer than two H2 sections, fewer than half of the H2s
  phrased as questions (advisory for templated articles), missing template boxes, wordy or unsourced info boxes.
- **Missing links.** A link that does not resolve. Legacy templates also need a link to the cluster pillar and two
  links to existing articles; a `story` navigates by its breadcrumb and related reading, so it has no link quota.
- **Boxes a story does not use.** A `tldr` box or more than two boxes in a `story`.
- **Duplicates.** Bodies more than 50% similar, title and answer overlapping more than 50% within 90 days, the
  same event, or the same title as a published article.
- **Balance.** A subject at its cap, an unknown subject, or more than `balance.maxPerDay` articles on one IST day
  (currently 1; `balance.dayLimits` holds dated exceptions).

Checks run on changed articles, so older news stays buildable: CI passes `--base <sha>` and checks only the articles
a PR adds or changes. Automated rejections stay in the private workflow. Local checks with `--quarantine` can move
rejected files into `drafts/` for display on `/review`.

| Command                                          | What it checks                                                       |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| `npm run gate -- --base <sha>`                   | Articles changed between that commit and `HEAD` (CI)                 |
| `npm run gate -- --worktree [--offline]`         | Articles this checkout changes against `origin/main`, uncommitted too |
| `npm run gate -- path/to/article.md`             | The articles named                                                   |
| `npm run gate:all`                               | Every article, offline: an audit, expected to list stale news hooks  |
| `npm run gate:all -- --as-of=YYYY-MM-DD`         | The same audit with freshness judged on that day, for comparisons    |

`--json` prints the report as JSON.

## Commands

| Command                                     | Purpose                                                                                                                                                                                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run publish:daily -- draft`            | Draft the next article into the review window (the 09:00 timer)                                                                                                                                                                                   |
| `npm run publish:daily -- publish`          | Publish due drafts (the 14:30 timer)                                                                                                                                                                                                              |
| `npm run publish:daily`                     | One shot: draft and publish now, no review window (needs a clean `main`)                                                                                                                                                                          |
| `npm run publish:daily -- --dry-run`        | Draft and validate, leave the files uncommitted                                                                                                                                                                                                   |
| `npm run publish:daily -- --no-push`        | Commit to a local branch, no push or PR                                                                                                                                                                                                           |
| `npm run publish:daily -- --force`          | Run even if today's article is already open or live                                                                                                                                                                                               |
| `npm run publish:daily -- seed`             | One-time: read the last 90 days of our feeds and adapters into the store as research history (`--days=N`, `--dry-run`; see `scripts/publishing/seed.mjs`). No model calls; seeded sources are never scored or picked as heroes, and a rerun adds only what is missing |
| `npm run publish:daily -- replay <run-id>`  | Re-check a run's stored drafting attempts with today's checks, free (`--attempt <n>`; `--fact-check` also re-runs the paid fact-check)                                                                                                            |
| `npm run publish:daily -- evalset`          | Write the evaluation set: every automated article with its run, stored brief, attempts and verdicts, the five comparison cases marked (`.editorial/eval/evalset.json`); free                                                                       |
| `npm run publish:daily -- compare <run-id>` | Redraft a published run's stored brief with today's pipeline, never publishing, as a blind pair for human review (`.editorial/eval/<run-id>/`: `A.md`, `B.md`, `review.md`, `key.json`); paid, within the daily budget (`--reassess` also rewrites the reader brief) |
| `npm run publish:daily -- monitor`          | How the first 14 articles of the general-reader pipeline fared: scores against targets, objections by class, repairs, automatic overrides, cost, repeated defects (`--since=YYYY-MM-DD`, `--limit=N`); free                                       |
| `npm run publisher -- preflight`            | Verify structured output from all three LiteLLM routes                                                                                                                                                                                            |
| `npm run review -- path/to/article.md`      | Run the editorial rubric on an article                                                                                                                                                                                                            |
| `npm run plan`                              | Generate local topic briefs (`--count 4`, `--json`, `--offline`)                                                                                                                                                                                  |
| `npm run stats`                             | Published output, news-hook share, cluster shares and subject capacity, from the articles on disk (`--json`)                                                                                                                                                             |
