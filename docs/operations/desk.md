# The editor's desk

An optional review window between the 09:00 draft and the 14:30 publish, and the place to edit or unpublish
articles. Doing nothing is fine: an untouched draft publishes on schedule.

## Running it

`npm run desk` opens the desk at http://127.0.0.1:4400, with previews on port 4401. `npm run desk -- --host=<LAN IP>`
also serves it on that address, to reach it from another device on the network. There is no login: anyone on that
network can use it. Every change needs the token embedded in the page, so other sites cannot post to it, and only
the expected host names are answered.

With systemd, `scripts/cron-install.sh` runs the desk as a service (`intelleo-editorial-desk`), so it stays up across
reboots, crashes and closed terminals. The service reads the desk's styles and browser scripts from disk on each
request, but its server code only at start. After pulling new desk code:

```bash
systemctl --user restart intelleo-editorial-desk
```

A desktop notice (`notify-send`) says when a draft is ready.

## Articles

One table (20, 50 or 100 a page, filterable) of drafts and every article on `origin/main`.

- **Drafts** can be previewed, **nixed**, **paused** (resume later; expires after a week) or **edited**. An edit
  re-runs the quality checks and the fact-check; if the fact-check objects you can fix it or publish anyway with a
  reason, and the override is recorded on the run and in the PR. Edited articles show "Reviewed and edited by …"
  (`reviewedBy` in frontmatter).
- **Published articles** can be **edited** or **unpublished** (`draft: true`: the page leaves the site, the file
  stays), and unpublished ones **resumed**. An edit runs the quality gate, plus the fact-check when the publishing
  run's evidence is on file, and sets `updatedDate`. An edit the fact-check still objects to ships anyway and its
  objections become the article's open issues; a clean one clears them. Each change is a `change` run shipped by
  `publish:daily apply <id>` as its own PR with auto-merge. An edit is refused if the article changed on main since
  it was opened.
- **Published with errors** (its own filter tab): articles that went out with open issues, listed in the editor's
  rail. **Fix** opens the editor, and a save that checks clean clears the status.
- **Issue classes.** Each open issue, on a draft or a published article, is shown with its severity and class:
  **high · factual** (unsupported or wrong), **medium · interpretive** (the facts hold but the reading of them goes
  too far, or an open gap), **low · clarity** or **low · presentation** (the editorial review's objections, a weak
  box or figure). Most severe first; the list's tooltip carries them too. Issues recorded before classes existed are
  classified from their text. Re-checks of an edit pass Intelleo's own pages (topic hubs, published articles) to the
  fact-check as navigation, so a link to an earlier article is not an objection.

## The article editor

**Edit** opens `/edit?draft=<id>` or `/edit?article=<slug>`: the article laid out as it will be published, with the
site's own styles, and every part in an editable box (kicker, title, description, answer, sections, info boxes,
figures with a live redraw; values and dates too, re-verified by the fact-check).

- The side rail lists the sources: click one for the passages the fact-check reads, ✕ to remove it (anything still
  citing it is flagged, with one-click unlink), or add a link (fetched, filed and scored).
- **New image** draws a header from your instructions, as people or as Intelleo, through the same checks (about
  $0.01 a try). It is saved only with the article.
- **Save and check** runs the gate and the fact-check; a published article's edit, with any new images, ships as a
  PR. A Markdown mode edits the whole text at once.
- Edits autosave to the desk (`edit_autosaves` in the local store) a moment after each change, with no checks or
  cost, and come back when the editor is reopened (flagged if the article changed since). **Discard edits** drops
  them.

## Sources

Separates choosing material from writing it. Browse the scored source pool by story, paste a URL to add (fetched,
filed under its story and scored), choose a lead and two to five supporting sources, and add editor's notes (angle,
reader, emphasis; guidance only, never a source of facts). **Queue** the brief for the next 09:00 draft, or
**Generate now** to draft it straight into the review window. A curated draft replaces an automatic one waiting for
the same slot, or else takes the next free day. The planner still enforces the source rules (a primary source, two
publishers, a primary lead for news) and explains a refusal on the brief.

## Code

| Path                               | What it holds                                                                             |
| ---------------------------------- | ----------------------------------------------------------------------------------------- |
| `scripts/desk.mjs`                 | Entry point (`npm run desk`, the service): ports, options, `createDesk`                   |
| `scripts/desk/routes.mjs`          | The HTTP handler: pages, scripts, styles and the JSON API                                 |
| `scripts/desk/catalog.mjs`         | The articles on `origin/main`, draft rows, rejection advice                               |
| `scripts/desk/drafts.mjs`          | Draft actions (nix, pause, resume, edit, override, preview) and the jobs they start      |
| `scripts/desk/editing.mjs`         | Edits to drafts and published articles, autosave, the editor document                     |
| `scripts/desk/sources.mjs`         | The source pool, selections and added URLs                                                |
| `scripts/desk/preview.mjs`         | The preview server (port 4401)                                                            |
| `scripts/desk-page.mjs`            | The desk page; its styles are `scripts/desk/styles/desk.css`                              |
| `scripts/desk-editor.mjs`          | The editor page; its styles are `scripts/desk/styles/editor.css`                          |
| `scripts/desk-editor.js`           | The editor's browser entry, served as `/js/editor.js`                                     |
| `scripts/desk/client/*.js`         | The editor's browser modules, served as `/js/desk/client/<name>`                          |

A new browser module must be added to `CLIENT_MODULES` in `scripts/desk.mjs`: the desk serves only listed files.
`scripts/__tests__/desk-client.test.mjs` fails if the editor imports one that is not served.

To try desk changes without touching the live database, start a desk from your checkout with
`EDITORIAL_HOME=<empty folder>` and spare ports (`createDesk({ deskPort, previewPort, ... })`).
