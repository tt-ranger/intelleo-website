# Intelleo website

Static site for [www.intelleo.in](https://www.intelleo.in), built with Astro and
deployed to GitHub Pages. Articles are Markdown files in the content collection;
an autonomous writing agent adds them, and a CI quality gate decides what ships.

## Quick start

```bash
npm install
npm run dev        # http://localhost:4321
npm run build      # -> dist/
```

## How publishing works

Publishing runs from this workstation (`scripts/daily-publish.mjs`) in two
steps a day, with a review window between them:

- **09:00 IST `draft`**: steps 1–4 below. The validated draft is held, not
  committed, with a preview of the built page. The feeds are read (step 2)
  every day, even when the day's slot is already taken: feeds keep only their
  newest items, so a missed day would lose stories. A brief the desk drafts
  with **Generate now** uses the pool as it stands.
- **14:30 IST `publish`**: steps 5–7 for each held draft that nobody nixed or
  paused. Untouched drafts publish on schedule, so no one has to act.

The review window is optional. `npm run desk` opens the editor's desk at
http://127.0.0.1:4400 (or `npm run desk -- --host=<LAN IP>` to reach it from
another device on the network, with no login: anyone on that network can use
it), where you can preview, **nix**, **pause** (resume later;
expires after a week) or **edit** a draft. An edit re-runs the quality checks
and the fact-check; if the fact-check objects you can fix it or publish anyway
with a reason, and the override is recorded on the run and in the PR. Edited articles show
"Reviewed and edited by …" (`reviewedBy` in frontmatter). A desktop notice
(`notify-send`) says when a draft is ready. With systemd, `scripts/cron-install.sh`
also runs the desk as a service (`intelleo-editorial-desk`), so it stays up
across reboots, crashes and closed terminals; after pulling new desk code,
`systemctl --user restart intelleo-editorial-desk`.

The desk's **Articles** tab is one table (20, 50 or 100 a page, filterable) of
drafts and every article on `origin/main`. Published articles can be **edited**
(quality gate, plus the fact-check when the publishing run's evidence is on
file; `updatedDate` is set; an edit the fact-check still objects to ships anyway
and its objections become the article's open issues, a clean one clears them)
or **unpublished** (`draft: true`: the page leaves
the site, the file stays), and unpublished ones **resumed**. Each change is a
`change` run shipped by `publish:daily apply <id>` as its own PR with
auto-merge; an edit is refused if the article changed on main since it was
opened. Articles that went out with open issues show as **Published with
errors** (their own filter tab), with the issues listed in the editor's rail:
**Fix** opens the editor, and a save that checks clean clears the status.

**Edit** opens the article editor (`/edit?draft=<id>` or `/edit?article=<slug>`):
the article laid out as it will be published, with the site's own styles, and
every part in an editable box (kicker, title, description, answer, sections,
info boxes, figures with a live redraw; values and dates too, re-verified by the
fact-check). The side rail lists the sources: click one for the passages the
fact-check reads, ✕ to remove it (anything still citing it is flagged, with
one-click unlink), or add a link (fetched, filed and scored). **New image**
draws a header from your instructions, as people or as Intelleo, through the
same checks (about $0.01 a try); it is saved only with the article. Saving runs
the gate and the fact-check; a published article's edit, with any new images,
ships as a PR. A Markdown mode edits the whole text at once. Edits autosave
to the desk (`edit_autosaves` in the local store) a moment after each change,
with no checks or cost, and come back when the editor is reopened (flagged if
the article changed since); **Discard edits** drops them.

The desk's **Sources** tab separates choosing material from writing it. Browse
the scored source pool by story, paste a URL to add (fetched, filed under its
story and scored), choose a lead and two to five supporting sources, and add
editor's notes (angle, reader, emphasis; guidance only, never a source of
facts). **Queue** the brief for the next 09:00 draft, or **Generate now** to
draft it straight into the review window. A curated draft replaces an
automatic one waiting for the same slot, or else takes the next free day. The
planner still enforces the source rules (a primary source, two publishers, a
primary lead for news) and explains a refusal on the brief.

The steps:

1. resolves any article PR left open by an earlier run (merged and live, or closed);
2. collects publisher feeds (`src/data/feeds.yaml`, fetched with conditional
   requests), release notes, Hugging Face Daily Papers, Anthropic news (from its
   sitemap) and high-point AI stories on Hacker News (Algolia). There is no
   broad daily search: it brought in mostly noise. Search runs only once a hero
   is chosen, to find its support, and skips known junk sites
   (`BLOCKED_DOMAINS` in `scripts/publishing/sources.mjs`). An arXiv paper
   (from Hugging Face, Hacker News or search) is read in full from arXiv's
   HTML rendering, one request every 15 seconds as arXiv's robots.txt asks,
   and left out when it has no HTML (an abstract is too thin to write from);
   its ID, version and licence are kept (`scripts/publishing/arxiv.mjs`). The
   full text stays private: the writer quotes it briefly and a free check
   rejects 15 or more words copied without quotation marks. Files the new
   sources into stories with one model call
   (`clusterStories` in `scripts/publishing/stories.mjs`: a story is one event,
   and round-ups only *mention* it), then scores new sources. The planner starts
   from stories that more publishers cover; reposted press releases count once;
3. picks the day's hero, only from our own feeds and adapters, on explicit
   criteria (recency, popularity, source quality, novelty, interest, balance;
   `scripts/publishing/research.mjs`). It tries up to five heroes a run, best
   first; a story that cannot be turned into an article is skipped for seven
   days, and a hero on the organisation's own site counts as its primary source.
   For each hero it gathers material on its central
   question from our stored history (full-text search), Bing News and Claude web
   search; a composing editor (Opus) gives each source a role, keeps older
   material only as dated background and drops anything superseded. It then
   fixes its own gaps (what the article could not claim) where it can: from the
   whole hero, with quotes checked verbatim and handed to the writer, or by one
   targeted search and a recompose; the rest stay as limits the article respects,
   or as open gaps to fix later (the desk's Composer card lists all three). Then it
   plans one brief, with a template (`dispatch`, `teardown`,
   `scorecard`, `mythbuster`, `playbook`; see `scripts/publishing/templates.mjs`),
   a title style and a kicker style; the writer drafts the prose, the architect
   adds info boxes and figures, then it is fact-checked and reviewed together.
   Problems are fixed in place where they can be: lengths and uncited sections
   are patched, faulty box items, figures and evidence quotes are dropped in
   code (while enough remain), boxes and figures are redesigned, and
   fact-check blockers and editorial-review issues are patched paragraph by
   paragraph and rechecked (the recheck confirms the earlier issues and checks
   what changed). The prose is rewritten only when its problems run through it
   (at most two writes). A draft that passes every code check but not the fact-check or
   the editorial review is flagged in the desk ("N issues open", the review's
   objections listed with the fact-check's) and **publishes with errors** at its
   slot unless you fix, pause or nix it: the PR says so, readers see a normal
   page, and its issues (with the composer's open gaps) are recorded in the
   local store (`article_issues`) so it can be fixed and republished later. A
   draft that fails a code check is never published. Every attempt is stored, and
   `publish:daily replay <run-id>` re-checks them for free. The draft is
   illustrated once it passes: on every other day
   (`MASCOT_EVERY`, default 2; 0 turns it off) the header stars Intelleo the
   lion, edited from the approved references in `assets/character/intelleo/`,
   wearing a t-shirt from an invented band in `src/data/shirt-bands.yaml`; a
   vision check compares each image with the reference. Other days show a
   photorealistic scene of fictional people (checked for people, malformed
   anatomy and borders; text, logos and charts are allowed but logged; the
   alt text says it is AI-generated, and the credit is kept in the frontmatter
   but not shown), which is also the
   fallback, then a title card;
4. writes the files and runs the quality gate and the Astro build;
5. pushes `editorial/<day>-<slug>`, opens a PR and turns on auto-merge, so
   GitHub merges it once the required `content-quality` check passes;
6. waits for the deploy and checks that the article, image, blog listing and RSS
   entry are live;
7. with any budget left, checks recent articles for a verified correction and
   publishes it the same way.

A missed day (nothing qualified) is recorded, not forced: a gap is cheaper than
a weak article. A day the machine is off is also a missed day.

Claude Opus 5.5 plans the briefs and writes the articles. Claude Sonnet 5.5
checks: source coherence, boxes and figures, the fact-check, the editorial
review and corrections, so a check always runs on a different model from the
writer. Both are called through the Anthropic API (`ANTHROPIC_API_KEY`, the
official `@anthropic-ai/sdk`, structured outputs, server-side refusal fallback).
GPT-6 Luna, through LiteLLM, does only trivial high-volume work: source scoring,
story clustering and yes/no image checks. Spend is reserved before each request against a daily cap
(`DAILY_BUDGET_MICROS`, default $2).

State lives in `.editorial/` (gitignored): a SQLite database of sources,
assessments, spend and runs, the run lock, a separate git worktree the scheduled
run uses, and two weeks of logs. All of it can be rebuilt; deleting it costs at
most one day's budget cap. Rotation history (article shapes) is read from
published frontmatter, not the database.

Articles may claim first-hand experience only from entries in
`src/content/experience/` (case studies, benchmarks, field notes published at
`/experience`). Matching entries are attached to each brief as `intelleo`
sources; see `_template.md` there. They do not count toward the three external
citations.

| Command | Purpose |
|---|---|
| `npm run desk` | Open the editor's desk (drafts, published articles, sources) at http://127.0.0.1:4400 |
| `npm run publish:daily -- draft` | Draft the next article into the review window (the 09:00 timer) |
| `npm run publish:daily -- publish` | Publish due drafts (the 14:30 timer) |
| `npm run publish:daily` | One shot: draft and publish now, no review window (needs a clean `main`) |
| `npm run publish:daily -- --dry-run` | Draft and validate, leave the files uncommitted |
| `npm run publish:daily -- --no-push` | Commit to a local branch, no push or PR |
| `npm run publish:daily -- --force` | Run even if today's article is already open or live |
| `npm run publish:daily -- seed` | One-time: read the last 90 days of our feeds and adapters into the store as research history (`--days=N`, `--dry-run`; see `scripts/publishing/seed.mjs`). No model calls; seeded sources are never scored or picked as heroes, and a rerun adds only what is missing |
| `npm run publish:daily -- replay <run-id>` | Re-check a run's stored drafting attempts with today's checks, free (`--attempt <n>`; `--fact-check` also re-runs the paid fact-check) |
| `npm run publisher -- preflight` | Verify structured output from all three LiteLLM routes |
| `npm run review -- path/to/article.md` | Run the editorial rubric on an article |
| `npm run plan` | Generate local topic briefs (`--count 4`, `--json`, `--offline`) |
| `npm run gate` | Check articles (`--base <sha>`, `--offline`, `--json`) |
| `npm run test:gate` | Run the gate and publishing tests |
| `npm run build` | Build the static site |

### Set up the daily run

1. Put `LITELLM_URL`, `LITELLM_KEY`, `GPT_IMAGE_API_KEY` (header images,
   `MAI-Image-2.7-Flash` through the same gateway) in
   `.env` (see `.env.example`). Scope the LiteLLM key to
   `gpt-6-luna`, `gpt-6.1-terra` and `gpt-6.2-sol`. Run
   `npm run publisher -- preflight`.
2. Make sure `gh auth status` is logged in with `repo` scope and `git push` works
   without a prompt.
3. Once, in the repository settings: allow auto-merge, and protect `main` with
   required PRs (zero approvals) and the strict `content-quality` check.
4. Try it: `scripts/daily-run.sh --dry-run`, then read `.editorial/logs/`.
5. Schedule it: `scripts/cron-install.sh` (systemd user timers, or crontab where
   systemd is unavailable; `--draft-time=HH:MM` and `--publish-time=HH:MM` in IST,
   `--uninstall` to remove). With systemd it also installs the desk as a service
   that restarts whenever it stops (`--desk-host=<LAN IP>` to serve it on the
   network, `--no-desk` to leave it out; logs: `journalctl --user -u
   intelleo-editorial-desk`). For runs while logged out, enable lingering:
   `sudo loginctl enable-linger $USER`.

The scheduled run (`scripts/daily-run.sh`) uses its own worktree at
`.editorial/worktree`, reset to `origin/main` each time, so uncommitted work or
a feature branch in your checkout never blocks or leaks into an article PR.
Bing News needs no key: it is read through its public RSS search feed, and only
to find support for a chosen hero.

## Content model

Articles live in `src/content/blog/*.md`. Frontmatter is validated by
`src/content/config.ts` — an invalid article fails the build, not just the gate.

Three axes govern what gets written:

- **`cluster`** — the domain: `ai`, `ml`, `data`, `software-for-ai`, `geo`
- **`subject`** — must exist in `src/data/subjects.yaml`, capped at 4 articles in a rolling 90-day window
- **`newsHook`** — optional recent item, must be ≤30 days old

The planner targets a diverse mix of topics and recent news. The quality gate
limits the site to one article per IST day. The `/review` dashboard shows
subject capacity for the rolling 90-day window.

## Quality gate

Publishing is autonomous, so the gate is the only thing between the agent and a
[scaled-content](https://developers.google.com/search/docs/essentials/spam-policies)
problem. It rejects short drafts (under 500 words for news and under 1,200 for longer
formats), fewer than three dated sources,
**dead or fabricated citations** (every source URL is fetched and checked for
topical match; a site that refuses automated requests with 401/403/429 is only a
warning, since it exists and the draft was checked against the copy fetched earlier), missing answer-first summary, fewer than half question-phrased
H2s, missing pillar/sibling links, near-duplicate bodies or angles (title and
answer overlap within 90 days), subjects at cap, stale news hooks, and more than
one article per day.

Checks run on changed articles, so older news remains buildable. Automated
rejections stay in the private workflow. Local checks with `--quarantine` can
move rejected files into `drafts/` for display on `/review`.

## Trust and entity pages

`/about`, `/editorial` (how the automated workflow works and who is
accountable), `/editorial-policy` (sourcing, AI use, corrections),
`/corrections` (generated from articles with a `correction` field) and
`/experience`. The Organization schema links them as `publishingPrinciples`,
`correctionsPolicy` and `ethicsPolicy`. Add public profiles to `SITE.sameAs`
and `AUTHOR.sameAs` in `src/data/site.ts` as they go live. `/llms.txt` lists the
trust pages, topics, case studies and latest articles for language models.

**Case studies** (`/admin` → Experience) are the strongest credibility signal
on the site. Each published entry appears on the homepage, at `/experience`, and
becomes a source the writing pipeline may cite for first-hand claims. Articles
that cite one show a "From Intelleo's work" box.

### Off-site checklist

Answer engines weigh what other sites say about Intelleo more than what
intelleo.in says. Do these by hand, use the exact wording of `SITE.description`
everywhere, and add each URL to `sameAs`:

- [ ] Google Business Profile
- [ ] Clutch or GoodFirms listing, with at least two client reviews
- [ ] Crunchbase company profile
- [ ] GitHub organisation with one genuinely useful open-source repository
- [ ] LinkedIn company page and founder profile descriptions match the site
- [ ] One podcast, talk or guest article a quarter that links back to intelleo.in

## Content admin (`/admin`)

Sveltia CMS — a browser-based editor that reads and writes the Markdown files in
`src/content/blog` through the GitHub API. Rich text, media uploads, drafts.

**Saving opens a pull request, not a commit to `main`.** That routes anything
written here through the same quality gate as the writing agent, including live
citation verification. Merge the PR to publish.

The config at `/admin/config.yml` is *generated* from `src/data/subjects.yaml`
(see `src/pages/admin/config.yml.ts`), so the subject dropdown can never offer a
value the content schema would reject.

### One-time setup

GitHub Pages cannot hold an OAuth client secret, so token exchange needs a small
free proxy. Roughly 20 minutes.

**1. Create a GitHub OAuth app** — github.com/settings/developers → OAuth Apps →
New OAuth App:

| Field | Value |
|---|---|
| Application name | Intelleo CMS |
| Homepage URL | `https://www.intelleo.in` |
| Authorization callback URL | `https://<your-worker>.workers.dev/callback` |

Note the Client ID and generate a Client Secret.

**2. Deploy the auth worker** to the Cloudflare Workers free tier:

```bash
git clone https://github.com/sveltia/sveltia-cms-auth
cd sveltia-cms-auth && npm install && npx wrangler deploy
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler secret put ALLOWED_DOMAINS   # www.intelleo.in
```

Then set the callback URL from step 1 to the deployed worker's `/callback`.

**3. Point the CMS at the worker.** Add a repository variable
`PUBLIC_CMS_AUTH_URL` (Settings → Secrets and variables → Actions → Variables)
set to `https://<your-worker>.workers.dev`, then redeploy. Until this is set the
config ships a `REPLACE-ME` placeholder and login will fail.

**4. Open** `https://www.intelleo.in/admin` and sign in with GitHub.

`/admin` is `noindex`, robots-disallowed and excluded from the sitemap. Write
access is enforced by GitHub repo permissions, not by the page.

## Review dashboard

`/review` — published articles with filters (date, cluster, subject, news hook,
original data, stale), subject quota bars, cluster balance, and rejected drafts.

`noindex` and excluded from the sitemap, but **GitHub Pages cannot authenticate**,
so it is reachable by anyone with the URL. It lists only already-public articles.

## Analytics

GA4 with Consent Mode v2 (denied by default) plus a consent banner, enabled by
setting `PUBLIC_GA4_ID`. Unset, no analytics renders at all. The `mailto:` CTA
fires a `contact_email_click` conversion.

## Deployment

`.github/workflows/deploy.yml` builds and deploys on push to `main`.
Requires Pages **Source: GitHub Actions** (not "Deploy from a branch").
`public/CNAME` preserves the custom domain.
