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
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { gitCatalog } from './desk/catalog.mjs';
import { draftActions, launcherJob } from './desk/drafts.mjs';
import { editingActions } from './desk/editing.mjs';
import { previewHandler } from './desk/preview.mjs';
import { deskHandler } from './desk/routes.mjs';
import { addSourceUrl } from './desk/sources.mjs';
import { listPublished, loadRegistry } from './lib/articles.mjs';
import { scoredSources } from './publishing/editorial.mjs';
import { illustrationClient } from './publishing/illustration.mjs';
import { mascotClient } from './publishing/mascot.mjs';
import { modelClient } from './publishing/models.mjs';
import { reviewEdit, reviewPublishedEdit } from './publishing/review.mjs';
import { editorialHome, openStore } from './publishing/store.mjs';

export { deskRows, gitCatalog, issueList, rejectionAdvice } from './desk/catalog.mjs';
export { addSourceUrl, checkSelection, sourceGroups } from './desk/sources.mjs';
export { launcherJob } from './desk/drafts.mjs';

export const DESK_PORT = 4400;

export const PREVIEW_PORT = 4401;

// The editor's browser modules (scripts/desk/client/), imported by /js/editor.js and served as /js/desk/client/<name>.
const CLIENT_MODULES = [
  'api.js',
  'autosave.js',
  'dom.js',
  'figures.js',
  'markdown.js',
  'render.js',
  'sources.js',
  'state.js',
];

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
    ...Object.fromEntries(
      CLIENT_MODULES.map((name) => [`desk/client/${name}`, new URL(`./desk/client/${name}`, import.meta.url)]),
    ),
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

  const ctx = {
    store,
    home,
    token,
    run,
    review,
    reviewPublished,
    job,
    catalog,
    context,
    pool,
    addSource,
    deskPort,
    previewPort,
    heroClients,
    styles,
    scripts,
    networkHost,
    state,
    allowedHosts,
    previewHosts,
  };

  Object.assign(ctx, draftActions(ctx));

  Object.assign(ctx, editingActions(ctx));

  const desk = createServer(deskHandler(ctx));

  // The preview needs its own origin: the built site uses root-absolute paths.
  const preview = createServer(previewHandler(ctx));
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
