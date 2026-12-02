#!/usr/bin/env node
/**
 * The editor's desk: a local page for the review window.
 *
 *   npm run desk     then open http://127.0.0.1:4400
 *
 * Articles: one paginated table of drafts waiting to publish (09:00 draft,
 * 14:30 publish) and every article on main. Drafts can be previewed, nixed,
 * paused, resumed or edited; doing nothing is fine, an untouched draft
 * publishes on schedule. Published articles can be edited or unpublished, and
 * unpublished ones resumed: each change ships as its own PR with auto-merge.
 * Sources: browse the scored source pool, add a URL, choose a lead and
 * supporting sources, write notes, then queue the brief for 09:00 or
 * generate the draft now. Curation is optional; uncurated days run as before. Listens on 127.0.0.1 only; every
 * change needs the token embedded in the page, so other sites cannot post to it.
 */
import { createServer } from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { editorialDay, listPublished, loadRegistry, parseArticleText } from './lib/articles.mjs';
import { editorialHome, openStore } from './publishing/store.mjs';
import { modelClient } from './publishing/models.mjs';
import { EDITOR, reviewEdit, reviewPublishedEdit, overrideFactCheck } from './publishing/review.mjs';
import { contentHash } from './daily-publish.mjs';
import { scoredSources, scoreSources } from './publishing/editorial.mjs';
import { fetchPublisher, groupEvent } from './publishing/sources.mjs';
import { deskPage } from './desk-page.mjs';

export const DESK_PORT = 4400;
export const PREVIEW_PORT = 4401;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};

function summary(run, home) {
  const article = run.draft?.markdown ? parseArticleText(run.draft.markdown, `${run.slug}.md`) : null;
  return {
    id: run.id, status: run.status, kind: run.kind, slug: run.slug, day: run.editorial_day, pr: run.pr,
    origin: run.origin ?? 'automatic', publishAt: run.publish_at, reason: run.reason, updatedAt: run.updated_at,
    title: article?.data.title, kicker: article?.data.kicker, template: article?.data.template ?? article?.data.shape,
    blockers: run.draft?.facts && !run.draft.facts.pass ? run.draft.facts.blockers : [],
    override: run.draft?.override ?? null, reviewedBy: article?.data.reviewedBy ?? null,
    hasPreview: existsSync(join(home, 'pending', String(run.id), 'site', 'index.html')),
  };
}

const FORMATS = [null, 'news', 'analysis', 'explainer'];
const SITE_URL = 'https://www.intelleo.in';
const SLUG = /^[a-z0-9][a-z0-9-]{2,100}$/;

/**
 * The articles on origin/main, read with git so the list matches the live site even when this checkout is behind.
 * Fetches at most once a minute, in the background; parsing is cached per tree.
 */
export function gitCatalog({ repo = process.cwd(), ref = 'origin/main', dir = 'src/content/blog' } = {}) {
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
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
        const names = git('ls-tree', '--name-only', tree).split('\n').filter((name) => name.endsWith('.md'));
        cache = { tree, articles: names.map((name) => parseArticleText(git('show', `${tree}:${name}`), name)) };
      }
      return cache.articles;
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

const iso = (value) => (value ? new Date(value).toISOString() : null);

/**
 * Every row of the desk's table: drafts in the review window first (soonest first), then articles on main and
 * closed drafts, newest first. A change waiting to merge is attached to its article.
 */
export function deskRows({ store, catalog, home }) {
  const changes = new Map();
  for (const run of store.recentRuns(400)) if (run.kind === 'change' && !changes.has(run.slug)) changes.set(run.slug, run);
  // The latest change to an article, while it is on its way or if it failed; a merged change needs no mention.
  const lastChange = (slug) => {
    const run = changes.get(slug);
    if (!run || run.status === 'applied') return null;
    return { id: run.id, action: run.draft?.action, status: run.status, pr: run.pr, reason: run.status === 'failed' ? run.reason : null };
  };
  const drafts = store.pendingRuns().map((run) => ({ type: 'draft', ...summary(run, home), date: run.publish_at }));
  const articles = catalog.list().map(({ slug, data }) => ({
    type: 'article', slug, status: data.draft ? 'unpublished' : 'published', title: data.title, kicker: data.kicker ?? null,
    template: data.template ?? data.shape ?? data.format ?? null, origin: data.automated ? 'automated' : 'hand-written',
    date: iso(data.publishDate), updated: iso(data.updatedDate), reviewedBy: data.reviewedBy ?? null,
    url: `${SITE_URL}/blog/${slug}`, change: lastChange(slug), blockers: [],
  }));
  const onMain = new Set(articles.map(({ slug }) => slug));
  const closed = store.recentRuns(200)
    .filter(({ kind, status, slug }) => kind === 'article' && ['nixed', 'failed', 'opened'].includes(status) && slug && !onMain.has(slug))
    .map((run) => ({ type: 'draft', ...summary(run, home), date: run.publish_at ?? run.updated_at }));
  const newest = (a, b) => String(b.date).localeCompare(String(a.date));
  return [...drafts, ...[...articles, ...closed].sort(newest)];
}

/** The scored pool grouped by story (event), newest first, as the Sources page shows it. */
export function sourceGroups(rows) {
  const groups = new Map();
  for (const row of rows) {
    const group = groups.get(row.event_id) ?? { event: row.event_id, sources: [] };
    group.sources.push({
      url: row.url, title: row.title, publisher: row.publisher, date: row.published_at, type: row.source_type,
      qualifies: Boolean(row.verdict?.qualifies), scores: row.verdict?.scores ?? {}, evergreen: Boolean(row.verdict?.evergreen),
      syndicated: Boolean(row.verdict?.syndicated), rationale: row.verdict?.rationale ?? '', excerpts: row.excerpts.slice(0, 4),
    });
    groups.set(row.event_id, group);
  }
  return [...groups.values()]
    .map((group) => ({ ...group, latest: group.sources.map(({ date }) => date).sort().at(-1), qualifies: group.sources.some(({ qualifies }) => qualifies) }))
    .sort((a, b) => String(b.latest).localeCompare(String(a.latest)));
}

/** The same rules the planner enforces, checked before a brief is saved so the editor gets an answer at once. */
export function checkSelection(rows, { leadUrl, sourceUrls = [], notes = '', format = null }) {
  const problems = [];
  const urls = [...new Set([leadUrl, ...sourceUrls].filter(Boolean))];
  const chosen = urls.map((url) => rows.find((row) => row.url === url));
  if (!leadUrl) problems.push('Choose a lead source.');
  if (chosen.some((row) => !row)) problems.push('A chosen source is no longer in the scored pool; reload.');
  if (urls.length < 3 || urls.length > 6) problems.push(`Choose three to six sources (now ${urls.length}).`);
  const found = chosen.filter(Boolean);
  if (found.length && !found.some(({ source_type: type }) => type === 'primary')) problems.push('Include at least one primary source.');
  if (new Set(found.map(({ publisher }) => publisher.toLowerCase())).size < 2) problems.push('Use at least two different publishers.');
  if (format === 'news' && rows.find((row) => row.url === leadUrl)?.source_type !== 'primary') problems.push('News needs a primary source as the lead.');
  if (!FORMATS.includes(format)) problems.push('Unknown format.');
  if (notes.length > 2000) problems.push('Keep the notes under 2,000 characters.');
  return { problems, sourceUrls: urls.filter((url) => url !== leadUrl) };
}

/** Fetches a URL the editor pasted, files it under its story, and scores it. */
export async function addSourceUrl(store, run, { url, primary = false }, now = Date.now()) {
  const source = await fetchPublisher({ url, primary }, now);
  if (!source) throw Object.assign(new Error('That page could not be fetched as an article (blocked by robots.txt, not HTML, or unreachable).'), { status: 422 });
  const events = store.recentEvents(now);
  const previous = store.sourceEventId(source.url);
  const event = events.find(({ id }) => id === previous) ?? groupEvent(source, events);
  store.saveSource(source, event, now);
  await scoreSources(store, run, { urls: [source.url] });
  const row = scoredSources(store).find((candidate) => candidate.url === source.url);
  if (!row) throw Object.assign(new Error('The page was saved but has no usable date or text, so it cannot be used as a source.'), { status: 422 });
  return row;
}

/** Serves `root` as a static site, refusing paths that leave it. */
function serveStatic(root, request, response) {
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  let file = normalize(join(root, path));
  if (file !== root && !file.startsWith(root + sep)) return send(response, 403, 'Forbidden');
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) return send(response, 404, 'Not found');
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  response.end(readFileSync(file));
}

function send(response, status, body, type = 'text/plain; charset=utf-8') {
  response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  response.end(typeof body === 'string' ? body : JSON.stringify(body));
}
const json = (response, status, body) => send(response, status, body, 'application/json');

async function readJson(request) {
  let raw = '';
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 2_000_000) throw new Error('Request too large.');
  }
  return raw ? JSON.parse(raw) : {};
}

/** Runs a job through the launcher, so it shares the run lock and worktree with the timers. */
export function launcherJob(args, { repo = process.cwd() } = {}) {
  const child = spawn('bash', [join(repo, 'scripts/daily-run.sh'), ...args], { cwd: repo, stdio: 'ignore', detached: true });
  child.unref();
  return new Promise((done) => child.on('exit', (code) => done(code)));
}

export function createDesk({
  store, home = editorialHome(), token = randomBytes(16).toString('hex'), run = null,
  review = reviewEdit, reviewPublished = reviewPublishedEdit, job = launcherJob, catalog = gitCatalog(), context = () => ({ corpus: listPublished(), registry: loadRegistry(), now: Date.now() }),
  pool = () => scoredSources(store), addSource = (body) => addSourceUrl(store, run, body),
  deskPort = DESK_PORT, previewPort = PREVIEW_PORT,
  // Network mode: also answer on this address (e.g. the LAN IP), but only with the access key.
  networkHost = null, accessKey = null,
}) {
  const state = { preview: null, jobs: new Map() };
  const allowedHosts = new Set([`127.0.0.1:${deskPort}`, `localhost:${deskPort}`, ...(networkHost ? [`${networkHost}:${deskPort}`] : [])]);
  const previewHosts = new Set([`127.0.0.1:${previewPort}`, `localhost:${previewPort}`, ...(networkHost ? [`${networkHost}:${previewPort}`] : [])]);
  if (networkHost && (!accessKey || accessKey.length < 16)) throw new Error('Network mode needs an access key of at least 16 characters.');

  /**
   * In network mode every request needs the key: once in the URL (?key=…), which sets a cookie, then the cookie.
   * Cookies are shared across ports on a host, so the preview server accepts the same cookie.
   */
  function admitted(request, response) {
    if (!accessKey) return true;
    const url = new URL(request.url, 'http://x');
    const cookie = (request.headers.cookie ?? '').split(';').map((part) => part.trim()).find((part) => part.startsWith('desk_key='));
    if (cookie?.slice(9) === accessKey) return true;
    if (url.searchParams.get('key') === accessKey) {
      url.searchParams.delete('key');
      response.writeHead(303, { location: url.pathname + url.search, 'set-cookie': `desk_key=${accessKey}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400` });
      response.end();
      return false;
    }
    send(response, 401, 'Open the desk with the link printed when it started (it carries the access key).');
    return false;
  }

  function startJob(name, args) {
    const entry = { name, startedAt: new Date().toISOString(), status: 'running' };
    state.jobs.set(name, entry);
    Promise.resolve(job(args)).then((code) => {
      entry.status = code === 0 ? 'done' : `exited ${code}`;
      entry.finishedAt = new Date().toISOString();
    });
    return entry;
  }

  function draftRun(id) {
    const found = store.getRun(id);
    if (!found || !['pending', 'paused'].includes(found.status)) throw Object.assign(new Error('That draft is no longer in the review window.'), { status: 409 });
    return found;
  }

  const actions = {
    nix(found) {
      store.updateRun(found.id, { status: 'nixed', reason: 'Nixed in the desk.' });
      rmSync(join(home, 'pending', String(found.id)), { recursive: true, force: true });
    },
    pause(found) {
      if (found.status !== 'pending') throw Object.assign(new Error('Only a pending draft can be paused.'), { status: 409 });
      store.updateRun(found.id, { status: 'paused', reason: 'Paused in the desk.' });
    },
    resume(found) {
      if (found.status !== 'paused') throw Object.assign(new Error('Only a paused draft can be resumed.'), { status: 409 });
      store.updateRun(found.id, { status: 'pending', reason: null });
    },
    async edit(found, body) {
      if (typeof body.markdown !== 'string' || body.markdown.length < 200) throw Object.assign(new Error('Send the full article Markdown.'), { status: 400 });
      const result = await review(run, found.draft, body.markdown, context());
      store.updateRun(found.id, { draft: result.artifact, edited_by: result.artifact.editorial.reviewedBy, reason: null });
      startJob(`preview-${found.id}`, ['preview', String(found.id)]);
      return { facts: result.facts };
    },
    override(found, body) {
      store.updateRun(found.id, { draft: overrideFactCheck(found.draft, { reason: body.reason }), edit_note: `Published over fact-check: ${body.reason}` });
    },
    preview(found) {
      state.preview = found.id;
      return { path: `/blog/${found.slug}/`, port: previewPort };
    },
  };

  /** Queues a change to a published article and starts the launcher job that ships it. */
  function queueChange(slug, change) {
    if (store.activeChanges().some((run) => run.slug === slug)) {
      throw Object.assign(new Error('A change to this article is already on its way; wait for it to merge.'), { status: 409 });
    }
    const id = store.startRun(editorialDay(Date.now()), 'change');
    store.updateRun(id, {
      status: 'queued', slug, draft: { ...change, slug, by: EDITOR },
      ...(change.action === 'edit' && { edited_by: EDITOR }), ...(change.note && { edit_note: change.note }),
    });
    startJob(`change-${id}`, ['apply', String(id)]);
    return { id };
  }

  const articleActions = {
    async edit(slug, body) {
      if (typeof body.markdown !== 'string' || body.markdown.length < 200) throw Object.assign(new Error('Send the full article Markdown.'), { status: 400 });
      const current = catalog.markdown(slug);
      const evidence = store.articleRun(slug)?.draft?.evidence ?? null;
      const { markdown, facts } = await reviewPublished(run, { slug, current, markdown: body.markdown, evidence }, context());
      const reason = String(body.override ?? '').trim();
      if (facts && !facts.pass && reason.length < 10) {
        return { status: 409, body: { error: 'The fact-check objects to the edit. Fix it, or publish anyway with a reason.', blockers: facts.blockers } };
      }
      const note = facts && !facts.pass ? `Published over fact-check: ${reason}` : null;
      return queueChange(slug, { action: 'edit', markdown, base: contentHash(current), facts, note });
    },
    unpublish(slug, body) {
      if (catalog.list().find((article) => article.slug === slug)?.data.draft) throw Object.assign(new Error('That article is already unpublished.'), { status: 409 });
      catalog.markdown(slug);
      return queueChange(slug, { action: 'unpublish', note: String(body.reason ?? '').trim().slice(0, 300) || null });
    },
    republish(slug) {
      if (!catalog.list().find((article) => article.slug === slug)?.data.draft) throw Object.assign(new Error('That article is already live.'), { status: 409 });
      return queueChange(slug, { action: 'republish' });
    },
  };

  const desk = createServer(async (request, response) => {
    try {
      if (!allowedHosts.has(request.headers.host)) return send(response, 421, 'Use http://127.0.0.1:4400');
      if (!admitted(request, response)) return undefined;
      const url = new URL(request.url, `http://${request.headers.host}`);
      if (request.method === 'GET' && url.pathname === '/') return send(response, 200, deskPage(token), 'text/html; charset=utf-8');
      if (request.method === 'GET' && url.pathname === '/api/drafts') {
        const waiting = store.pendingRuns();
        const recent = store.recentRuns(12).filter(({ status, kind }) => kind === 'article' && !['pending', 'paused'].includes(status));
        return json(response, 200, { drafts: waiting.map((r) => summary(r, home)), recent: recent.map((r) => summary(r, home)), jobs: Object.fromEntries(state.jobs) });
      }
      if (request.method === 'GET' && url.pathname === '/api/articles') {
        return json(response, 200, { rows: deskRows({ store, catalog, home }), jobs: Object.fromEntries(state.jobs) });
      }
      const articleText = url.pathname.match(/^\/api\/articles\/([a-z0-9-]+)\/markdown$/);
      if (request.method === 'GET' && articleText) return send(response, 200, catalog.markdown(articleText[1]));
      const articleAction = url.pathname.match(/^\/api\/articles\/([a-z0-9-]+)\/(edit|unpublish|republish)$/);
      if (request.method === 'POST' && articleAction) {
        if (request.headers['x-desk-token'] !== token) return json(response, 403, { error: 'Missing or wrong desk token; reload the page.' });
        const result = await articleActions[articleAction[2]](articleAction[1], await readJson(request));
        return result.status ? json(response, result.status, result.body) : json(response, 200, { ok: true, ...result });
      }
      if (request.method === 'GET' && url.pathname === '/api/sources') {
        return json(response, 200, { groups: sourceGroups(pool()), briefs: store.recentBriefs(10), jobs: Object.fromEntries(state.jobs) });
      }
      if (request.method === 'POST' && (['/api/sources', '/api/briefs'].includes(url.pathname) || /^\/api\/briefs\/\d+\/discard$/.test(url.pathname))) {
        if (request.headers['x-desk-token'] !== token) return json(response, 403, { error: 'Missing or wrong desk token; reload the page.' });
        const body = await readJson(request);
        if (url.pathname === '/api/sources') {
          if (typeof body.url !== 'string' || !/^https?:\/\//.test(body.url)) return json(response, 400, { error: 'Paste a full http(s) URL.' });
          const row = await addSource({ url: body.url.trim(), primary: Boolean(body.primary) });
          return json(response, 200, { ok: true, source: { url: row.url, title: row.title, qualifies: Boolean(row.verdict?.qualifies) } });
        }
        if (url.pathname === '/api/briefs') {
          const format = body.format || null;
          const { problems, sourceUrls } = checkSelection(pool(), { ...body, format });
          if (problems.length) return json(response, 400, { error: problems.join(' ') });
          const id = store.addBrief({ leadUrl: body.leadUrl, sourceUrls, notes: String(body.notes ?? '').trim(), format, status: body.generate ? 'generating' : 'queued' });
          if (body.generate) startJob(`brief-${id}`, ['draft', '--brief', String(id)]);
          return json(response, 200, { ok: true, id });
        }
        const id = Number(url.pathname.split('/')[3]);
        if (store.getBrief(id)?.status !== 'queued') return json(response, 409, { error: 'Only a queued brief can be discarded.' });
        store.updateBrief(id, { status: 'discarded' });
        return json(response, 200, { ok: true });
      }
      const markdown = url.pathname.match(/^\/api\/drafts\/(\d+)\/markdown$/);
      if (request.method === 'GET' && markdown) return send(response, 200, draftRun(Number(markdown[1])).draft.markdown);
      const action = url.pathname.match(/^\/api\/drafts\/(\d+)\/(nix|pause|resume|edit|override|preview)$/);
      if (request.method === 'POST' && action) {
        if (request.headers['x-desk-token'] !== token) return json(response, 403, { error: 'Missing or wrong desk token; reload the page.' });
        const result = await actions[action[2]](draftRun(Number(action[1])), await readJson(request));
        return json(response, 200, { ok: true, ...result });
      }
      return send(response, 404, 'Not found');
    } catch (error) {
      return json(response, error.status ?? 400, { error: error.message });
    }
  });

  // The preview needs its own origin: the built site uses root-absolute paths.
  const preview = createServer((request, response) => {
    if (!previewHosts.has(request.headers.host)) return send(response, 421, 'Wrong host for the preview.');
    if (!admitted(request, response)) return undefined;
    if (state.preview === null) return send(response, 404, 'Choose a draft to preview in the desk.');
    return serveStatic(resolve(home, 'pending', String(state.preview), 'site'), request, response);
  });
  return { desk, preview, token, state };
}

async function main() {
  // --host=192.168.0.105 also serves the desk on that address (e.g. to reach it from a laptop or phone on the LAN).
  const networkHost = process.argv.find((arg) => arg.startsWith('--host='))?.slice(7) ?? null;
  const accessKey = networkHost ? randomBytes(18).toString('base64url') : null;
  const store = openStore();
  const { desk, preview } = createDesk({ store, run: modelClient(store), networkHost, accessKey });
  const bind = networkHost ?? '127.0.0.1';
  desk.listen(DESK_PORT, bind);
  preview.listen(PREVIEW_PORT, bind);
  console.log(networkHost
    ? `Editor's desk: http://${networkHost}:${DESK_PORT}/?key=${accessKey}\n(anyone with this link can act on drafts; it changes each start; Ctrl+C to stop)`
    : `Editor's desk: http://127.0.0.1:${DESK_PORT}  (previews on :${PREVIEW_PORT}; Ctrl+C to stop)`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
