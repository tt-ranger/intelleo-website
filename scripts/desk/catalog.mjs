/** Article catalog: published articles read from Git, joined with their runs and open issues for the desk's lists. */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { SITE_URL } from '../../shared/site.mjs';
import { parseArticleText } from '../lib/articles.mjs';
import { classifyIssue } from '../publishing/drafting/repairs.mjs';

/**
 * A draft's open objections, classified (`{ text, class, severity }`): the classes recorded with the verdict, or, for
 * drafts stored before issues carried a class, classified from their text.
 */
export const draftIssues = (facts) =>
  facts && !facts.pass ? (facts.issues?.length ? facts.issues : facts.blockers).map(classifyIssue) : [];

export function summary(run, home) {
  const article = run.draft?.markdown ? parseArticleText(run.draft.markdown, `${run.slug}.md`) : null;
  return {
    id: run.id,
    status: run.status,
    kind: run.kind,
    slug: run.slug,
    day: run.editorial_day,
    pr: run.pr,
    origin: run.origin ?? 'automatic',
    publishAt: run.publish_at,
    reason: run.reason,
    updatedAt: run.updated_at,
    title: article?.data.title,
    kicker: article?.data.kicker,
    template: article?.data.template ?? article?.data.shape,
    blockers: run.draft?.facts && !run.draft.facts.pass ? run.draft.facts.blockers : [],
    issues: draftIssues(run.draft?.facts),
    override: run.draft?.override ?? null,
    reviewedBy: article?.data.reviewedBy ?? null,
    hasPreview: existsSync(join(home, 'pending', String(run.id), 'site', 'index.html')),
  };
}

const SLUG = /^[a-z0-9][a-z0-9-]{2,100}$/;

/**
 * The articles on origin/main, read with git so the list matches the live site even when this checkout is behind.
 * Fetches at most once a minute, in the background; parsing is cached per tree.
 */
export function gitCatalog({ repo = process.cwd(), ref = 'origin/main', dir = 'src/content/blog' } = {}) {
  const git = (...args) =>
    execFileSync('git', ['-C', repo, ...args], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  let cache = { tree: null, articles: [] };
  let fetchedAt = 0;
  return {
    list() {
      if (Date.now() - fetchedAt > 60_000) {
        fetchedAt = Date.now();
        spawn('git', ['-C', repo, 'fetch', '--quiet', 'origin', 'main'], { stdio: 'ignore' }).on('error', () => {});
      }
      const tree = git('rev-parse', `${ref}:${dir}`).trim();
      if (tree !== cache.tree) {
        const names = git('ls-tree', '--name-only', tree)
          .split('\n')
          .filter((name) => name.endsWith('.md'));
        cache = { tree, articles: names.map((name) => parseArticleText(git('show', `${tree}:${name}`), name)) };
      }
      return cache.articles;
    },
    /** A file on main as base64, or null (e.g. an image the article does not have). */
    file(path) {
      try {
        return execFileSync('git', ['-C', repo, 'show', `${ref}:${path}`], {
          maxBuffer: 64 * 1024 * 1024,
          stdio: ['ignore', 'pipe', 'ignore'],
        }).toString('base64');
      } catch {
        return null;
      }
    },
    markdown(slug) {
      if (!SLUG.test(slug)) throw Object.assign(new Error('Unknown article.'), { status: 404 });
      try {
        return git('show', `${ref}:${dir}/${slug}.md`);
      } catch {
        throw Object.assign(new Error('That article is not on main.'), { status: 404 });
      }
    },
  };
}

const REJECTION_HINTS = {
  text: 'lettering crept in: avoid signs, labels, lists, screens, notes or anything with writing',
  charts: 'it drew a chart or diagram: describe people and objects, not data',
  logos: 'a logo or brand mark appeared: avoid named products and branded items',
  malformed: 'hands or faces came out malformed: try a simpler pose or fewer people',
  people: 'no person was in the scene: say who is there and what they are doing',
  border: 'it drew a frame or border: describe a full-bleed scene',
  likeness: 'Intelleo did not look like himself: keep his pose simple',
  hasSpectacles: 'Intelleo lost his glasses',
  onePencil: 'Intelleo had the wrong number of pencils',
  shirtHasNoText: "text appeared on Intelleo's shirt",
  noStrayText: 'lettering crept in: avoid signs, labels, lists or screens',
  matchesTopic: 'the scene did not match the instructions: be more concrete',
};

/** Why the editor's "New image" came back empty, in words that suggest a fix. */
export function rejectionAdvice(rejections) {
  if (!rejections.length) return "No image was made: the image service failed or today's budget is spent.";
  const counts = rejections.reduce((map, name) => map.set(name, (map.get(name) ?? 0) + 1), new Map());
  const reasons = [...counts.keys()]
    .sort((a, b) => counts.get(b) - counts.get(a))
    .map((name) => REJECTION_HINTS[name] ?? name);
  return `No image passed the checks: ${[...new Set(reasons)].join('; ')}. Change the instructions and try again.`;
}

const iso = (value) => (value ? new Date(value).toISOString() : null);

/**
 * Every row of the desk's table: drafts in the review window first (soonest first), then articles on main and
 * closed drafts, newest first. A change waiting to merge is attached to its article.
 */
/** An article's recorded issues as one list: the objections it went live with, then the composer's open gaps. */
/** A published article's recorded issues and open gaps, classified, most severe first. */
export const issueRecords = (record) =>
  record
    ? [...record.issues, ...record.open.map((gap) => `Open gap: ${gap}`)]
        .map(classifyIssue)
        .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
    : [];
const SEVERITY_ORDER = { high: 0, medium: 1, low: 2 };

/** The same, as text (issues are recorded as text, or with their class since issues were classified). */
export const issueList = (record) =>
  record
    ? [
        ...record.issues.map((issue) => (typeof issue === 'string' ? issue : issue.text)),
        ...record.open.map((gap) => `Open gap: ${gap}`),
      ]
    : [];

export function deskRows({ store, catalog, home }) {
  const changes = new Map();
  for (const run of store.recentRuns(400))
    if (run.kind === 'change' && !changes.has(run.slug)) changes.set(run.slug, run);
  // The latest change to an article, while it is on its way or if it failed; a merged change needs no mention.
  const lastChange = (slug) => {
    const run = changes.get(slug);
    if (!run || run.status === 'applied') return null;
    return {
      id: run.id,
      action: run.draft?.action,
      status: run.status,
      pr: run.pr,
      reason: run.status === 'failed' ? run.reason : null,
    };
  };
  const drafts = store.pendingRuns().map((run) => ({ type: 'draft', ...summary(run, home), date: run.publish_at }));
  const issues = store.openIssues();
  const articles = catalog.list().map(({ slug, data }) => ({
    type: 'article',
    slug,
    status: data.draft ? 'unpublished' : issues.has(slug) ? 'published-errors' : 'published',
    title: data.title,
    kicker: data.kicker ?? null,
    template: data.template ?? data.shape ?? data.format ?? null,
    origin: data.automated ? 'automated' : 'hand-written',
    date: iso(data.publishDate),
    updated: iso(data.updatedDate),
    reviewedBy: data.reviewedBy ?? null,
    url: `${SITE_URL}/blog/${slug}`,
    change: lastChange(slug),
    blockers: issueList(issues.get(slug)),
    issues: issueRecords(issues.get(slug)),
  }));
  const onMain = new Set(articles.map(({ slug }) => slug));
  const closed = store
    .recentRuns(200)
    .filter(
      ({ kind, status, slug }) =>
        kind === 'article' && ['nixed', 'failed', 'opened'].includes(status) && slug && !onMain.has(slug),
    )
    .map((run) => ({ type: 'draft', ...summary(run, home), date: run.publish_at ?? run.updated_at }));
  const newest = (a, b) => String(b.date).localeCompare(String(a.date));
  return [...drafts, ...[...articles, ...closed].sort(newest)];
}
