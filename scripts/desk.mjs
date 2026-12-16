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
import { SITE_URL } from '../shared/site.mjs';
import { ARTICLE_FORMATS } from '../shared/content-types.mjs';
import { editorialDay, listPublished, loadRegistry, parseArticleText } from './lib/articles.mjs';
import { editorialHome, openStore } from './publishing/store.mjs';
import { modelClient } from './publishing/models.mjs';
import { EDITOR, reviewEdit, reviewPublishedEdit, overrideFactCheck } from './publishing/review.mjs';
import { contentHash } from './daily-publish.mjs';
import { scoredSources, scoreSources } from './publishing/editorial.mjs';
import { fetchPublisher, groupEvent } from './publishing/sources.mjs';
import { deskPage } from './desk-page.mjs';
import { heroCandidates } from './publishing/research.mjs';
import { editorPage } from './desk-editor.mjs';
import { fromDoc, toDoc } from './publishing/edit-doc.mjs';
import { figureSvg, validateFigures } from './publishing/figures.mjs';
import { figureSrc, illustrationMeta } from './publishing/article.mjs';
import { illustrationClient } from './publishing/illustration.mjs';
import { chooseMascot, mascotClient } from './publishing/mascot.mjs';

export const DESK_PORT = 4400;
export const PREVIEW_PORT = 4401;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

function summary(run, home) {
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
    override: run.draft?.override ?? null,
    reviewedBy: article?.data.reviewedBy ?? null,
    hasPreview: existsSync(join(home, 'pending', String(run.id), 'site', 'index.html')),
  };
}

const FORMATS = [null, ...ARTICLE_FORMATS];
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
export const issueList = (record) =>
  record ? [...record.issues, ...record.open.map((gap) => `Open gap: ${gap}`)] : [];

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

/** The scored pool grouped by story (event), newest first, as the Sources page shows it, with hero scores. */
export function sourceGroups(rows, now = Date.now()) {
  const groups = new Map();
  const heroes = new Map(
    heroCandidates(rows, { now }).map(({ row, criteria, cheap }) => [
      row.url,
      {
        score: cheap.toFixed(2),
        recency: criteria.recency.toFixed(2),
        popularity: criteria.popularity.toFixed(2),
        quality: criteria.quality.toFixed(2),
      },
    ]),
  );
  for (const row of rows) {
    const group = groups.get(row.event_id) ?? { event: row.event_id, sources: [] };
    group.sources.push({
      url: row.url,
      title: row.title,
      publisher: row.publisher,
      date: row.published_at,
      type: row.source_type,
      qualifies: Boolean(row.verdict?.qualifies),
      scores: row.verdict?.scores ?? {},
      evergreen: Boolean(row.verdict?.evergreen),
      syndicated: Boolean(row.verdict?.syndicated),
      rationale: row.verdict?.rationale ?? '',
      excerpts: row.excerpts.slice(0, 4),
      origin: row.origin ?? null,
      hero: heroes.get(row.url) ?? null,
    });
    groups.set(row.event_id, group);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      latest: group.sources
        .map(({ date }) => date)
        .sort()
        .at(-1),
      qualifies: group.sources.some(({ qualifies }) => qualifies),
    }))
    .sort((a, b) => String(b.latest).localeCompare(String(a.latest)));
}

/**
 * Checks a curated brief before it is saved: a hero (the article's anchor) and at most five sources the editor
 * requires. Supporting material is gathered and composed automatically (research.mjs), which applies the source rules.
 */
export function checkSelection(rows, { leadUrl, sourceUrls = [], notes = '', format = null }) {
  const problems = [];
  const urls = [...new Set([leadUrl, ...sourceUrls].filter(Boolean))];
  const chosen = urls.map((url) => rows.find((row) => row.url === url));
  if (!leadUrl) problems.push('Choose a hero.');
  if (chosen.some((row) => !row)) problems.push('A chosen source is no longer in the scored pool; reload.');
  if (urls.length > 6) problems.push(`Require at most five sources besides the hero (now ${urls.length - 1}).`);
  if (!FORMATS.includes(format)) problems.push('Unknown format.');
  if (notes.length > 2000) problems.push('Keep the notes under 2,000 characters.');
  return { problems, sourceUrls: urls.filter((url) => url !== leadUrl) };
}

/** Fetches a URL the editor pasted, files it under its story, and scores it. */
export async function addSourceUrl(store, run, { url, primary = false }, now = Date.now()) {
  const source = await fetchPublisher({ url, primary }, now);
  if (!source)
    throw Object.assign(
      new Error('That page could not be fetched as an article (blocked by robots.txt, not HTML, or unreachable).'),
      { status: 422 },
    );
  const events = store.recentEvents(now);
  const previous = store.sourceEventId(source.url);
  const event = events.find(({ id }) => id === previous) ?? groupEvent(source, events);
  store.saveSource({ ...source, origin: 'editor' }, event, now);
  await scoreSources(store, run, { urls: [source.url] });
  const row = scoredSources(store).find((candidate) => candidate.url === source.url);
  if (!row)
    throw Object.assign(
      new Error('The page was saved but has no usable date or text, so it cannot be used as a source.'),
      { status: 422 },
    );
  return row;
}

/** Serves `root` as a static site, refusing paths that leave it. */
function serveStatic(root, request, response) {
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  let file = normalize(join(root, path));
  if (file !== root && !file.startsWith(root + sep)) return send(response, 403, 'Forbidden');
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) return send(response, 404, 'Not found');
  response.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': 'no-store',
  });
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
  const child = spawn('bash', [join(repo, 'scripts/daily-run.sh'), ...args], {
    cwd: repo,
    stdio: 'ignore',
    detached: true,
  });
  child.unref();
  return new Promise((done) => child.on('exit', (code) => done(code)));
}

export function createDesk({
  store,
  home = editorialHome(),
  token = randomBytes(16).toString('hex'),
  run = null,
  review = reviewEdit,
  reviewPublished = reviewPublishedEdit,
  job = launcherJob,
  catalog = gitCatalog(),
  context = () => ({ corpus: listPublished(), registry: loadRegistry(), now: Date.now() }),
  pool = () => scoredSources(store),
  addSource = (body) => addSourceUrl(store, run, body),
  deskPort = DESK_PORT,
  previewPort = PREVIEW_PORT,
  // The editor's "New image": people scenes and Intelleo, made on first use.
  heroClients = () => ({ people: illustrationClient(store, run), intelleo: mascotClient(store, run) }),
  styles = (name) => readFileSync(new URL(`../src/styles/${name}`, import.meta.url), 'utf8'),
  scripts = {
    'editor.js': new URL('./desk-editor.js', import.meta.url),
    'doc-citations.mjs': new URL('./publishing/doc-citations.mjs', import.meta.url),
  },
  // Network mode: also answer on this address (e.g. the LAN IP), so the desk can be used from another device.
  networkHost = null,
}) {
  const state = { preview: null, jobs: new Map(), heroCandidates: new Map() };
  const allowedHosts = new Set([
    `127.0.0.1:${deskPort}`,
    `localhost:${deskPort}`,
    ...(networkHost ? [`${networkHost}:${deskPort}`] : []),
  ]);
  const previewHosts = new Set([
    `127.0.0.1:${previewPort}`,
    `localhost:${previewPort}`,
    ...(networkHost ? [`${networkHost}:${previewPort}`] : []),
  ]);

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
    if (!found || !['pending', 'paused'].includes(found.status))
      throw Object.assign(new Error('That draft is no longer in the review window.'), { status: 409 });
    return found;
  }

  const actions = {
    nix(found) {
      store.updateRun(found.id, { status: 'nixed', reason: 'Nixed in the desk.' });
      rmSync(join(home, 'pending', String(found.id)), { recursive: true, force: true });
    },
    pause(found) {
      if (found.status !== 'pending')
        throw Object.assign(new Error('Only a pending draft can be paused.'), { status: 409 });
      store.updateRun(found.id, { status: 'paused', reason: 'Paused in the desk.' });
    },
    resume(found) {
      if (found.status !== 'paused')
        throw Object.assign(new Error('Only a paused draft can be resumed.'), { status: 409 });
      store.updateRun(found.id, { status: 'pending', reason: null });
    },
    async edit(found, body) {
      if (typeof body.markdown !== 'string' || body.markdown.length < 200)
        throw Object.assign(new Error('Send the full article Markdown.'), { status: 400 });
      const result = await review(run, found.draft, body.markdown, context());
      store.updateRun(found.id, {
        draft: result.artifact,
        edited_by: result.artifact.editorial.reviewedBy,
        reason: null,
      });
      startJob(`preview-${found.id}`, ['preview', String(found.id)]);
      return { facts: result.facts };
    },
    override(found, body) {
      store.updateRun(found.id, {
        draft: overrideFactCheck(found.draft, { reason: body.reason }),
        edit_note: `Published over fact-check: ${body.reason}`,
      });
    },
    preview(found) {
      state.preview = found.id;
      return { path: `/blog/${found.slug}/`, port: previewPort };
    },
  };

  /** Queues a change to a published article and starts the launcher job that ships it. */
  function queueChange(slug, change) {
    if (store.activeChanges().some((run) => run.slug === slug)) {
      throw Object.assign(new Error('A change to this article is already on its way; wait for it to merge.'), {
        status: 409,
      });
    }
    const id = store.startRun(editorialDay(Date.now()), 'change');
    store.updateRun(id, {
      status: 'queued',
      slug,
      draft: { ...change, slug, by: EDITOR },
      ...(change.action === 'edit' && { edited_by: EDITOR }),
      ...(change.note && { edit_note: change.note }),
    });
    startJob(`change-${id}`, ['apply', String(id)]);
    return { id };
  }

  /**
   * The publishing protocol for an edit to a live article: a clean fact-check clears its recorded issues (and so its
   * "Published with errors" status); objections are recorded and the edit ships anyway, unless the editor says why
   * they do not apply. An article with no evidence on file is not re-checked, so its record stands.
   */
  // An edit that checks clean clears the article's issues; one shipped over objections (with or without the
  // editor's reason, which is kept in the edit note) records them, so they stay listed until fixed.
  function settleIssues(slug, facts) {
    if (!facts) return [];
    if (facts.pass) {
      store.clearIssues(slug);
      return [];
    }
    store.recordIssues(slug, { issues: facts.blockers, open: store.openIssues().get(slug)?.open ?? [] });
    return facts.blockers;
  }
  const editNote = (facts, reason) =>
    facts && !facts.pass
      ? reason.length >= 10
        ? `Published over fact-check: ${reason}`
        : `Published with errors: ${facts.blockers.length} open issues`
      : null;

  const articleActions = {
    async edit(slug, body) {
      if (typeof body.markdown !== 'string' || body.markdown.length < 200)
        throw Object.assign(new Error('Send the full article Markdown.'), { status: 400 });
      const current = catalog.markdown(slug);
      const evidence = store.articleEvidence(slug);
      const { markdown, facts } = await reviewPublished(
        run,
        { slug, current, markdown: body.markdown, evidence },
        context(),
      );
      const reason = String(body.override ?? '').trim();
      const issues = settleIssues(slug, facts);
      return {
        ...queueChange(slug, {
          action: 'edit',
          markdown,
          base: contentHash(current),
          facts,
          note: editNote(facts, reason),
        }),
        issues,
      };
    },
    unpublish(slug, body) {
      if (catalog.list().find((article) => article.slug === slug)?.data.draft)
        throw Object.assign(new Error('That article is already unpublished.'), { status: 409 });
      catalog.markdown(slug);
      return queueChange(slug, {
        action: 'unpublish',
        note:
          String(body.reason ?? '')
            .trim()
            .slice(0, 300) || null,
      });
    },
    republish(slug) {
      if (!catalog.list().find((article) => article.slug === slug)?.data.draft)
        throw Object.assign(new Error('That article is already live.'), { status: 409 });
      return queueChange(slug, { action: 'republish' });
    },
  };

  // ---- The article editor (scripts/desk-editor.mjs) ----

  const webp = (base64) => (base64 ? `data:image/webp;base64,${base64}` : null);

  /** What an editor document is made from: a draft's artifact, or a published article as it is on main. */
  function editBase(kind, ref) {
    if (kind === 'draft') {
      const found = draftRun(Number(ref));
      return { found, slug: found.slug, base: found.draft };
    }
    const markdown = catalog.markdown(ref);
    const evidence = store.articleEvidence(ref);
    const { data } = parseArticleText(markdown, `${ref}.md`);
    const figures = (evidence?.figures ?? []).map((_figure, n) => ({
      src: figureSrc(ref, n + 1),
      image: catalog.file(`public${figureSrc(ref, n + 1)}`),
    }));
    return {
      slug: ref,
      base: { markdown, evidence, image: data.hero ? catalog.file(`public${data.hero.src}`) : null, figures },
    };
  }

  const autosaveKey = (kind, ref) => `${kind}:${ref}`;

  /** The editor's autosaved work for this article, if any; a new header image in it is made usable again. */
  function autosaved(kind, ref, base) {
    const saved = store.getAutosave(autosaveKey(kind, ref));
    if (!saved) return null;
    if (saved.hero)
      state.heroCandidates.set(saved.hero.id, {
        image: saved.hero.image,
        mascot: saved.hero.mascot,
        alt: saved.hero.alt,
        credit: saved.hero.credit,
        at: Date.now(),
      });
    return {
      state: saved.state,
      savedAt: saved.savedAt,
      stale: saved.baseHash !== contentHash(base.markdown),
      hero: saved.hero && {
        id: saved.hero.id,
        preview: webp(saved.hero.image),
        alt: saved.hero.alt,
        credit: saved.hero.credit,
      },
    };
  }

  function editDoc(kind, ref) {
    const { found, slug, base } = editBase(kind, ref);
    const doc = toDoc({
      slug,
      markdown: base.markdown,
      evidence: base.evidence,
      pool: (urls) => store.sourcesByUrl(urls),
    });
    return {
      autosave: autosaved(kind, ref, base),
      kind,
      ref,
      doc,
      status: found?.status ?? 'published',
      publishAt: found?.publish_at ?? null,
      blockers:
        kind === 'draft'
          ? found?.draft?.facts && !found.draft.facts.pass
            ? found.draft.facts.blockers
            : []
          : issueList(store.openIssues().get(slug)),
      images: { hero: webp(base.image), figures: (base.figures ?? []).map(({ image }) => webp(image)) },
    };
  }

  const editor = {
    async source(body) {
      if (typeof body.url !== 'string' || !/^https?:\/\//.test(body.url.trim()))
        throw Object.assign(new Error('Paste a full http(s) URL.'), { status: 400 });
      const row = await addSource({ url: body.url.trim(), primary: Boolean(body.primary) });
      return {
        source: {
          url: row.url,
          title: row.title,
          publisher: row.publisher,
          date: row.published_at,
          kind: row.source_type,
          lead: false,
          excerpts: row.excerpts,
        },
      };
    },
    figure(body) {
      const figure = body.figure;
      let problem = null;
      try {
        validateFigures([figure], body.sources ?? []);
      } catch (error) {
        problem = error.message.replace(/^Figure 1: /, '');
      }
      let svg = null;
      try {
        svg = figureSvg(figure);
      } catch {
        /* Too broken to draw; the problem says why. */
      }
      return { svg, problem };
    },
    async hero(body) {
      const instructions = String(body.instructions ?? '')
        .replace(/\s+/g, ' ')
        .trim();
      if (instructions.length < 20 || instructions.length > 400)
        throw Object.assign(new Error('Describe the image in 20–400 characters.'), { status: 400 });
      const mascot = body.style === 'intelleo';
      const client = heroClients()[mascot ? 'intelleo' : 'people'];
      if (!client)
        throw Object.assign(new Error('Image generation is not configured (LITELLM_URL and GPT_IMAGE_API_KEY).'), {
          status: 503,
        });
      let drawn;
      let rotation;
      if (mascot) {
        const { pose, band } = chooseMascot(listPublished(), Date.now());
        rotation = { pose: pose.id, shirtBand: band.id };
        drawn = await client({ concept: instructions, pose, band });
      } else {
        drawn = await client(instructions);
      }
      if (!drawn) throw Object.assign(new Error(rejectionAdvice(client.rejections ?? [])), { status: 422 });
      const id = randomBytes(9).toString('base64url');
      const now = Date.now();
      for (const [key, entry] of state.heroCandidates) if (now - entry.at > 3_600_000) state.heroCandidates.delete(key);
      const meta = illustrationMeta(instructions, drawn.model, { mascot });
      state.heroCandidates.set(id, {
        image: drawn.image.toString('base64'),
        mascot: rotation ?? null,
        ...meta,
        at: now,
      });
      return { id, preview: webp(drawn.image.toString('base64')), ...meta };
    },
    /** Keeps the editor's work in progress (no checks, no cost); "Save and check" commits it. */
    autosave(kind, ref, body) {
      const { slug, base } = editBase(kind, ref);
      if (body.state?.doc?.slug !== slug)
        throw Object.assign(new Error('Reload the editor: the document does not match this article.'), { status: 400 });
      const candidate = body.heroCandidate ? state.heroCandidates.get(body.heroCandidate) : null;
      const hero = candidate && {
        id: body.heroCandidate,
        image: candidate.image,
        mascot: candidate.mascot,
        alt: candidate.alt,
        credit: candidate.credit,
      };
      return {
        savedAt: store.saveAutosave(autosaveKey(kind, ref), {
          baseHash: contentHash(base.markdown),
          state: body.state,
          hero,
        }),
      };
    },
    discard(kind, ref) {
      store.deleteAutosave(autosaveKey(kind, ref));
      return {};
    },
    async save(kind, ref, body) {
      const { found, slug, base } = editBase(kind, ref);
      const doc = body.doc;
      if (!doc || doc.slug !== slug || !Array.isArray(doc.blocks) || !Array.isArray(doc.sources))
        throw Object.assign(new Error('Reload the editor: the document does not match this article.'), { status: 400 });
      const candidate = body.heroCandidate ? state.heroCandidates.get(body.heroCandidate) : null;
      if (body.heroCandidate && !candidate)
        throw Object.assign(new Error('That new image has expired; generate it again.'), { status: 410 });
      let out;
      try {
        out = await fromDoc(doc, base, {
          image: candidate?.image ?? base.image,
          ...(candidate && { mascot: candidate.mascot }),
        });
      } catch (error) {
        throw Object.assign(error, { status: 400 });
      }
      const reason = String(body.override ?? '').trim();
      if (kind === 'draft') {
        const artifact = {
          ...base,
          image: out.image,
          figures: out.figures,
          evidence: out.evidence ?? base.evidence,
          hero: { ...base.hero, ...out.hero },
        };
        const result = await review(run, artifact, out.markdown, context());
        let draft = result.artifact;
        if (!result.facts.pass && reason.length >= 10) draft = overrideFactCheck(draft, { reason });
        store.updateRun(found.id, {
          draft,
          edited_by: draft.editorial.reviewedBy,
          reason: null,
          ...(draft.override && { edit_note: `Published over fact-check: ${reason}` }),
        });
        if (candidate) state.heroCandidates.delete(body.heroCandidate);
        store.deleteAutosave(autosaveKey(kind, ref));
        startJob(`preview-${found.id}`, ['preview', String(found.id)]);
        return { facts: result.facts, overridden: Boolean(draft.override) };
      }
      const current = base.markdown;
      const { markdown, facts } = await reviewPublished(
        run,
        { slug, current, markdown: out.markdown, evidence: out.evidence },
        context(),
      );
      const files = [
        ...(out.image && out.image !== base.image && out.hero ? [[`public${out.hero.src}`, out.image]] : []),
        ...out.figures
          .filter(({ src, image }, n) => base.figures?.[n]?.src !== src || base.figures[n].image !== image)
          .map(({ src, image }) => [`public${src}`, image]),
        ...out.removedFigures.map((src) => [`public${src}`, null]),
      ];
      if (candidate) state.heroCandidates.delete(body.heroCandidate);
      store.deleteAutosave(autosaveKey(kind, ref));
      const issues = settleIssues(slug, facts);
      const evidence = out.evidence && { ...out.evidence, grounding: facts?.grounding ?? out.evidence.grounding ?? [] };
      return {
        ...queueChange(slug, {
          action: 'edit',
          markdown,
          base: contentHash(current),
          facts,
          note: editNote(facts, reason),
          files,
          evidence,
        }),
        issues,
      };
    },
  };

  const desk = createServer(async (request, response) => {
    try {
      if (!allowedHosts.has(request.headers.host)) return send(response, 421, 'Use http://127.0.0.1:4400');
      const url = new URL(request.url, `http://${request.headers.host}`);
      if (request.method === 'GET' && url.pathname === '/')
        return send(response, 200, deskPage(token), 'text/html; charset=utf-8');
      if (request.method === 'GET' && url.pathname === '/api/drafts') {
        const waiting = store.pendingRuns();
        const recent = store
          .recentRuns(12)
          .filter(({ status, kind }) => kind === 'article' && !['pending', 'paused'].includes(status));
        return json(response, 200, {
          drafts: waiting.map((r) => summary(r, home)),
          recent: recent.map((r) => summary(r, home)),
          jobs: Object.fromEntries(state.jobs),
        });
      }
      if (request.method === 'GET' && url.pathname === '/edit')
        return send(response, 200, editorPage(token), 'text/html; charset=utf-8');
      const script = url.pathname.match(/^\/js\/(editor\.js|doc-citations\.mjs)$/);
      if (request.method === 'GET' && script)
        return send(response, 200, readFileSync(scripts[script[1]], 'utf8'), 'text/javascript; charset=utf-8');
      const sheet = url.pathname.match(/^\/site\/(tokens|article)\.css$/);
      if (request.method === 'GET' && sheet)
        return send(response, 200, styles(`${sheet[1]}.css`), 'text/css; charset=utf-8');
      const editGet = url.pathname.match(/^\/api\/edit\/(draft|article)\/([a-z0-9-]+)$/);
      if (request.method === 'GET' && editGet) return json(response, 200, editDoc(editGet[1], editGet[2]));
      const editPost = url.pathname.match(
        /^\/api\/edit\/(?:(source|figure|hero)|(draft|article)\/([a-z0-9-]+)\/(save|autosave|discard))$/,
      );
      if (request.method === 'POST' && editPost) {
        if (request.headers['x-desk-token'] !== token)
          return json(response, 403, { error: 'Missing or wrong desk token; reload the page.' });
        const body = await readJson(request);
        const result = editPost[1]
          ? await editor[editPost[1]](body)
          : await editor[editPost[4]](editPost[2], editPost[3], body);
        return result.status
          ? json(response, result.status, result.body)
          : json(response, 200, { ok: true, ...result });
      }
      if (request.method === 'GET' && url.pathname === '/api/articles') {
        return json(response, 200, { rows: deskRows({ store, catalog, home }), jobs: Object.fromEntries(state.jobs) });
      }
      const articleText = url.pathname.match(/^\/api\/articles\/([a-z0-9-]+)\/markdown$/);
      if (request.method === 'GET' && articleText) return send(response, 200, catalog.markdown(articleText[1]));
      const articleAction = url.pathname.match(/^\/api\/articles\/([a-z0-9-]+)\/(edit|unpublish|republish)$/);
      if (request.method === 'POST' && articleAction) {
        if (request.headers['x-desk-token'] !== token)
          return json(response, 403, { error: 'Missing or wrong desk token; reload the page.' });
        const result = await articleActions[articleAction[2]](articleAction[1], await readJson(request));
        return result.status
          ? json(response, result.status, result.body)
          : json(response, 200, { ok: true, ...result });
      }
      if (request.method === 'GET' && url.pathname === '/api/sources') {
        return json(response, 200, {
          groups: sourceGroups(pool()),
          briefs: store.recentBriefs(10),
          jobs: Object.fromEntries(state.jobs),
        });
      }
      if (
        request.method === 'POST' &&
        (['/api/sources', '/api/briefs'].includes(url.pathname) || /^\/api\/briefs\/\d+\/discard$/.test(url.pathname))
      ) {
        if (request.headers['x-desk-token'] !== token)
          return json(response, 403, { error: 'Missing or wrong desk token; reload the page.' });
        const body = await readJson(request);
        if (url.pathname === '/api/sources') {
          if (typeof body.url !== 'string' || !/^https?:\/\//.test(body.url))
            return json(response, 400, { error: 'Paste a full http(s) URL.' });
          const row = await addSource({ url: body.url.trim(), primary: Boolean(body.primary) });
          return json(response, 200, {
            ok: true,
            source: { url: row.url, title: row.title, qualifies: Boolean(row.verdict?.qualifies) },
          });
        }
        if (url.pathname === '/api/briefs') {
          const format = body.format || null;
          const { problems, sourceUrls } = checkSelection(pool(), { ...body, format });
          if (problems.length) return json(response, 400, { error: problems.join(' ') });
          const id = store.addBrief({
            leadUrl: body.leadUrl,
            sourceUrls,
            notes: String(body.notes ?? '').trim(),
            format,
            status: body.generate ? 'generating' : 'queued',
          });
          if (body.generate) startJob(`brief-${id}`, ['draft', '--brief', String(id)]);
          return json(response, 200, { ok: true, id });
        }
        const id = Number(url.pathname.split('/')[3]);
        if (store.getBrief(id)?.status !== 'queued')
          return json(response, 409, { error: 'Only a queued brief can be discarded.' });
        store.updateBrief(id, { status: 'discarded' });
        return json(response, 200, { ok: true });
      }
      const markdown = url.pathname.match(/^\/api\/drafts\/(\d+)\/markdown$/);
      if (request.method === 'GET' && markdown)
        return send(response, 200, draftRun(Number(markdown[1])).draft.markdown);
      const action = url.pathname.match(/^\/api\/drafts\/(\d+)\/(nix|pause|resume|edit|override|preview)$/);
      if (request.method === 'POST' && action) {
        if (request.headers['x-desk-token'] !== token)
          return json(response, 403, { error: 'Missing or wrong desk token; reload the page.' });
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
    if (state.preview === null) return send(response, 404, 'Choose a draft to preview in the desk.');
    return serveStatic(resolve(home, 'pending', String(state.preview), 'site'), request, response);
  });
  return { desk, preview, token, state };
}

async function main() {
  // --host=192.168.0.105 also serves the desk on that address (e.g. to reach it from a laptop or phone on the LAN).
  const networkHost = process.argv.find((arg) => arg.startsWith('--host='))?.slice(7) ?? null;
  const store = openStore();
  const { desk, preview } = createDesk({ store, run: modelClient(store), networkHost });
  const bind = networkHost ?? '127.0.0.1';
  desk.listen(DESK_PORT, bind);
  preview.listen(PREVIEW_PORT, bind);
  console.log(
    networkHost
      ? `Editor's desk: http://${networkHost}:${DESK_PORT}  (open to anyone on this network; previews on :${PREVIEW_PORT}; Ctrl+C to stop)`
      : `Editor's desk: http://127.0.0.1:${DESK_PORT}  (previews on :${PREVIEW_PORT}; Ctrl+C to stop)`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
