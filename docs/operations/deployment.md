# Deployment and CI

## Deploy

`.github/workflows/deploy.yml` builds and deploys to GitHub Pages on every push to `main`. It needs Pages
**Source: GitHub Actions** (not "Deploy from a branch"). `public/CNAME` preserves the custom domain.

## Pull request checks

`.github/workflows/quality-gate.yml` runs the `content-quality` check on pull requests to `main` and on pushes to
other branches. Protect `main` with this check required (strict), so article PRs auto-merge only when it passes.

1. `npm ci`
2. `npm test`: the unit tests in `scripts/__tests__/`
3. `npm run check`: Astro and TypeScript diagnostics
4. `npm run lint`: ESLint
5. `npm run format:check`: Prettier
6. `npm run gate -- --base <sha>`: the articles the change adds or modifies, with live citation checks
7. `npm run build`

`npm run ci` (`scripts/ci-local.sh`) runs the same steps locally. Its gate step uses `--worktree`, so uncommitted and
untracked articles are checked too, and it is offline unless you pass `--online`. It refuses to run while an
`astro dev` server is up, because its `npm ci` would break that server's `node_modules`.

## Tooling notes

- **Node** 22.18 or later on the 22 line (`engines`, `.nvmrc`): the tests import TypeScript files directly.
- **`@astrojs/language-server` is pinned to 2.16.16** (`overrides` in `package.json`). Later 2.x versions load a
  WebAssembly build of the Astro compiler that crashes `astro check` ("convertToTsx is not a function"). Remove the
  override once a release fixes it, and confirm `npm run check` still runs.
- **Prettier skips `*.astro` and `*.css`** (`.prettierignore`). `prettier-plugin-astro` changed whitespace inside
  inline elements, which changes the rendered page, and dropped comments in frontmatter; CSS formatting would have
  rewritten every stylesheet for no gain. Markdown, YAML, content, `docs/` and `public/` are skipped too.
- **The mechanical formatting commit is in `.git-blame-ignore-revs`.** Run
  `git config blame.ignoreRevsFile .git-blame-ignore-revs` once so `git blame` looks past it.

## Content admin (`/admin`)

Sveltia CMS, a browser-based editor that reads and writes the Markdown files in `src/content/blog` through the
GitHub API. Rich text, media uploads, drafts.

**Saving opens a pull request, not a commit to `main`.** That routes anything written here through the same
quality gate as the writing agent, including live citation verification. Merge the PR to publish.

The config at `/admin/config.yml` is _generated_ from `src/data/subjects.yaml` (`src/lib/cms-config.mjs`, served by
`src/pages/admin/config.yml.ts`), so the subject dropdown can never offer a value the content schema would reject.

### One-time setup

GitHub Pages cannot hold an OAuth client secret, so token exchange needs a small free proxy. Roughly 20 minutes.

**1. Create a GitHub OAuth app**: github.com/settings/developers → OAuth Apps → New OAuth App:

| Field                      | Value                                        |
| -------------------------- | -------------------------------------------- |
| Application name           | Intelleo CMS                                 |
| Homepage URL               | `https://www.intelleo.in`                    |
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

**3. Point the CMS at the worker.** Add a repository variable `PUBLIC_CMS_AUTH_URL` (Settings → Secrets and
variables → Actions → Variables) set to `https://<your-worker>.workers.dev`, then redeploy. Until this is set the
config ships a `REPLACE-ME` placeholder and login will fail.

**4. Open** `https://www.intelleo.in/admin` and sign in with GitHub.

`/admin` is `noindex`, robots-disallowed and excluded from the sitemap. Write access is enforced by GitHub repo
permissions, not by the page.

## Analytics

GA4 with Consent Mode v2 (denied by default) plus a consent banner, enabled by setting `PUBLIC_GA4_ID`. Unset, no
analytics renders at all. The `mailto:` CTA fires a `contact_email_click` conversion.
