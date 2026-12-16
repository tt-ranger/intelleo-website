/** The desk's routes: the page, its scripts and styles, and the JSON API behind it. */
import { readFileSync } from 'node:fs';
import { editorPage } from '../desk-editor.mjs';
import { deskPage } from '../desk-page.mjs';
import { deskRows, summary } from './catalog.mjs';
import { json, readJson, send } from './http.mjs';
import { checkSelection, sourceGroups } from './sources.mjs';

/** The desk's HTTP handler. Every write needs the page token; only the allowed hosts are answered. */
export function deskHandler(ctx) {
  const {
    actions,
    addSource,
    allowedHosts,
    articleActions,
    catalog,
    draftRun,
    editDoc,
    editor,
    home,
    pool,
    scripts,
    startJob,
    state,
    store,
    styles,
    token,
  } = ctx;
  return async (request, response) => {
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
      const script = url.pathname.match(/^\/js\/(editor\.js|doc-citations\.mjs|desk\/client\/[a-z-]+\.js)$/);
      if (request.method === 'GET' && script && Object.hasOwn(scripts, script[1]))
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
  };
}
