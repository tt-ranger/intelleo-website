/** The editor's desk page: one HTML document with inline styles and script, no build step. */
import { readFileSync } from 'node:fs';

// Read on each render, like the site stylesheets, so a style edit shows on reload.
const deskStyles = () => readFileSync(new URL('./desk/styles/desk.css', import.meta.url), 'utf8').trimEnd();

export function deskPage(token) {
  const stylesheet = deskStyles();
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Editor's desk · Intelleo</title>
<style>
${stylesheet}
</style></head>
<body>
<header><h1>Editor's desk</h1><span class="muted">Drafts publish at 14:30 IST unless you nix or pause them. Doing nothing is fine.</span>
<nav><button data-tab="drafts" class="on">Articles</button><button data-tab="sources">Sources</button></nav></header>
<main class="wide">
 <section id="tab-drafts">
  <div class="bar"><div class="chips" id="chips"></div><input type="text" id="search" placeholder="Search titles" style="margin-left:auto">
   <label class="check">per page <select id="per-page"><option>20</option><option>50</option><option>100</option></select></label></div>
  <div class="table-wrap"><table class="grid"><thead><tr><th>Status</th><th>Article</th><th>Template</th><th>Origin</th><th>Date (IST)</th><th style="text-align:right">Actions</th></tr></thead>
   <tbody id="rows"></tbody></table></div>
  <div class="pager"><button id="prev">‹ Prev</button><span id="page-info"></span><button id="next">Next ›</button></div>
 </section>
 <section id="tab-sources" class="hidden">
  <p class="muted">Choose a hero (◉): the article it anchors. Supporting material is found automatically (our history, Bing News, web search) and composed by an editor model; tick sources (☑) only to require them. Queue it for the 09:00 draft or generate it now. Optional: on days with nothing queued, the pipeline picks a hero on its own.</p>
  <div class="bar"><input type="url" id="add-url" placeholder="Paste an article URL to add it to the pool"><label class="check"><input type="checkbox" id="add-primary"> primary source</label><label class="check"><input type="checkbox" id="add-hero"> use as hero</label><button id="add">Add</button></div>
  <div class="bar"><input type="text" id="filter" placeholder="Filter by title or publisher"><label class="check"><input type="checkbox" id="only-lead" checked> only possible heroes (from our feeds)</label></div>
  <div class="layout"><div id="stories"></div>
   <aside class="panel"><h3>Your brief</h3><div id="picked" class="muted">Choose a hero (◉); tick sources (☑) only to require them.</div>
    <ul class="rules" id="rules"></ul>
    <label class="check" style="margin:8px 0">Format <select id="format"><option value="">let the planner decide</option><option value="news">news</option><option value="analysis">analysis</option><option value="explainer">explainer</option></select></label>
    <textarea id="notes" placeholder="Editor's notes: the angle, the reader, what to stress or avoid, your take (stated as Intelleo's view). Not a source: facts still come from the sources."></textarea>
    <div class="actions"><button id="queue">Queue for 09:00</button><button id="generate" class="primary">Generate now</button></div>
    <p class="muted" style="font-size:12px;margin:8px 0 0">Generate now drafts it within ~10 minutes into the review window for the next 14:30 slot; it replaces an automatic draft waiting there.</p>
    <h3 style="margin-top:16px">Recent briefs</h3><div id="briefs" class="muted" style="font-size:13px">None yet.</div>
   </aside></div>
 </section>
</main>
<div id="toast"></div>
<script>
const TOKEN = ${JSON.stringify(token)};
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
function toast(text, ms = 5000) { const t = $('#toast'); t.textContent = text; t.style.display = 'block'; clearTimeout(toast.timer); toast.timer = setTimeout(() => t.style.display = 'none', ms); }
async function post(path, body = {}) {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-desk-token': TOKEN }, body: JSON.stringify(body) });
  const data = await r.json(); if (!r.ok) throw Object.assign(new Error(data.error || r.statusText), { data }); return data;
}
function countdown(iso) {
  const ms = Date.parse(iso) - Date.now(); if (!(ms > 0)) return 'due now';
  const h = Math.floor(ms / 3.6e6), m = Math.floor(ms % 3.6e6 / 6e4); return 'publishes in ' + (h ? h + 'h ' : '') + m + 'm';
}
const when = (iso) => iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }) : '';
const day = (iso) => iso ? new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }) : '';
const FILTERS = [
  ['active', 'Active', (r) => ['pending', 'paused', 'published', 'published-errors', 'unpublished'].includes(r.status)],
  ['drafts', 'Drafts', (r) => ['pending', 'paused'].includes(r.status)],
  ['published', 'Published', (r) => ['published', 'published-errors'].includes(r.status)],
  ['errors', 'With errors', (r) => r.status === 'published-errors'],
  ['unpublished', 'Unpublished', (r) => r.status === 'unpublished'],
  ['closed', 'Nixed / failed', (r) => ['nixed', 'failed', 'opened'].includes(r.status)],
  ['all', 'All', () => true],
];
const CHANGE = { edit: 'Edit', unpublish: 'Unpublishing', republish: 'Republishing' };
const LIVE = ['published', 'published-errors'];
const STATUS_LABEL = { opened: 'publishing', 'published-errors': 'published with errors' };
const view = { filter: 'active', page: 0, rows: [] };
const btn = (act, label, cls = '', extra = '') => '<button data-act="' + act + '" class="' + cls + '"' + extra + '>' + label + '</button>';
function actions(r) {
  if (r.type === 'draft') {
    if (!['pending', 'paused'].includes(r.status)) return '';
    return [
      r.hasPreview ? btn('preview', 'Preview') : btn('preview', 'Preview', '', ' disabled title="No preview yet"'),
      btn('edit', 'Edit'),
      r.status === 'paused' ? btn('resume', 'Resume', 'primary') : btn('pause', 'Pause'),
      r.blockers.length && !r.override ? btn('override', 'Publish anyway…') : '',
      btn('nix', 'Nix', 'danger'),
    ].join('');
  }
  const busy = r.change && r.change.status !== 'failed' ? ' disabled title="A change is on its way"' : '';
  return [
    LIVE.includes(r.status) ? '<a class="btn" href="' + esc(r.url) + '" target="_blank" rel="noopener">View</a>' : '',
    btn('edit', r.status === 'published-errors' ? 'Fix' : 'Edit', r.status === 'published-errors' ? 'primary' : '', busy),
    LIVE.includes(r.status) ? btn('unpublish', 'Unpublish', 'danger', busy) : btn('republish', 'Resume', 'primary', busy),
  ].join('');
}
function notes(r) {
  const out = [];
  if (r.reviewedBy) out.push('<div class="sub">edited by ' + esc(r.reviewedBy) + '</div>');
  if (r.type === 'draft' && r.reason) out.push('<div class="sub ' + (['nixed', 'failed'].includes(r.status) ? '' : 'info') + '">' + esc(r.reason) + '</div>');
  const n = r.blockers ? r.blockers.length : 0, issues = n + ' issue' + (n === 1 ? '' : 's');
  const listed = r.issues && r.issues.length ? r.issues.map(function (i) { return '[' + i.severity + ' · ' + i.class + '] ' + i.text; }) : r.blockers;
  const high = r.issues ? r.issues.filter(function (i) { return i.severity === 'high'; }).length : 0;
  if (n) out.push('<div class="sub warn" title="' + esc(listed.join('\\n')) + '">' + (high ? high + ' factual · ' : '') + (r.type === 'article'
    ? 'Published with ' + issues + ' open: Fix to correct them and republish'
    : r.override ? 'Fact-check objections: ' + n + ' (overridden by ' + esc(r.override.by) + ')'
    : issues + ' open: publishes with errors at its slot unless fixed') + '</div>');
  if (r.change) out.push(r.change.status === 'failed'
    ? '<div class="sub warn">' + esc(CHANGE[r.change.action] || 'Change') + ' failed: ' + esc(r.change.reason) + '</div>'
    : '<div class="sub info">' + esc(CHANGE[r.change.action] || 'Change') + (r.change.action === 'edit' ? ' on its way' : '') + ' · ' + (r.change.pr ? 'PR #' + r.change.pr + ' merging' : r.change.status) + '</div>');
  const job = window.JOBS && JOBS['preview-' + r.id];
  if (r.type === 'draft' && job && job.status === 'running') out.push('<div class="sub info">Rebuilding preview…</div>');
  return out.join('');
}
function dateCell(r) {
  if (r.type === 'draft' && r.status === 'pending') return when(r.publishAt) + '<span class="countdown">' + countdown(r.publishAt) + '</span>';
  if (r.type === 'draft' && r.status === 'paused') return when(r.publishAt) + '<span class="sub">held until resumed</span>';
  return day(r.date) + (r.updated ? '<span class="sub">updated ' + day(r.updated) + '</span>' : '');
}
function rowHtml(r) {
  const status = STATUS_LABEL[r.status] || r.status;
  const title = r.title || r.slug || 'Run ' + r.id;
  return '<tr class="' + (r.status === 'pending' ? 'live' : esc(r.status)) + '" data-kind="' + r.type + '" data-id="' + esc(r.id ?? '') + '" data-slug="' + esc(r.slug ?? '') + '">'
    + '<td><span class="badge ' + esc(r.status) + '">' + esc(status) + '</span></td>'
    + '<td>' + (r.kicker ? '<div class="k">' + esc(r.kicker) + '</div>' : '')
    + '<div class="t">' + (LIVE.includes(r.status) ? '<a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(title) + '</a>' : esc(title)) + '</div>' + notes(r) + '</td>'
    + '<td>' + esc(r.template || '') + '</td><td>' + esc(r.origin || '') + '</td>'
    + '<td class="d">' + dateCell(r) + '</td><td><div class="acts">' + actions(r) + '</div></td></tr>';
}
function render() {
  const q = $('#search').value.trim().toLowerCase();
  const per = Number($('#per-page').value);
  $('#chips').innerHTML = FILTERS.map(([key, label, test]) => '<button data-filter="' + key + '" class="' + (view.filter === key ? 'on' : '') + '">' + label + '<span class="n">' + view.rows.filter(test).length + '</span></button>').join('');
  const test = FILTERS.find(([key]) => key === view.filter)[2];
  const rows = view.rows.filter((r) => test(r) && (!q || String(r.title || r.slug).toLowerCase().includes(q)));
  const pages = Math.max(1, Math.ceil(rows.length / per));
  view.page = Math.min(view.page, pages - 1);
  const shown = rows.slice(view.page * per, view.page * per + per);
  $('#rows').innerHTML = shown.length ? shown.map(rowHtml).join('') : '<tr><td colspan="6"><div class="empty">Nothing here. Drafts are made at 09:00 IST.</div></td></tr>';
  $('#page-info').textContent = rows.length ? (view.page * per + 1) + '–' + (view.page * per + shown.length) + ' of ' + rows.length + ' · page ' + (view.page + 1) + ' of ' + pages : '';
  $('#prev').disabled = view.page === 0; $('#next').disabled = view.page >= pages - 1;
}
async function load() {
  const data = await (await fetch('/api/articles')).json();
  window.JOBS = data.jobs; view.rows = data.rows; render();
}
document.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-filter]'); if (chip) { view.filter = chip.dataset.filter; view.page = 0; render(); }
});
$('#prev').addEventListener('click', () => { view.page--; render(); });
$('#next').addEventListener('click', () => { view.page++; render(); });
$('#search').addEventListener('input', () => { view.page = 0; render(); });
$('#per-page').addEventListener('change', () => { view.page = 0; render(); });
document.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-act]'); if (!button) return;
  const row = button.closest('tr'); const act = button.dataset.act;
  try {
    if (row.dataset.kind === 'article') {
      const slug = row.dataset.slug;
      if (act === 'edit') { location.href = '/edit?article=' + encodeURIComponent(slug); return; }
      let body = {};
      if (act === 'unpublish') {
        const reason = prompt('Unpublish this article? It leaves the site (the page will 404) once the PR merges, in about 5 minutes. You can resume it later.\\n\\nOptional note for the PR:');
        if (reason === null) return; body = { reason };
      }
      if (act === 'republish' && !confirm('Put this article back on the site?')) return;
      button.disabled = true; await post('/api/articles/' + slug + '/' + act, body);
      toast(act === 'unpublish' ? 'Unpublishing: a PR is on its way.' : 'Resuming: a PR is on its way.', 7000); load(); return;
    }
    const id = row.dataset.id;
    if (act === 'preview') { const r = await post('/api/drafts/' + id + '/preview'); window.open(location.protocol + '//' + location.hostname + ':' + r.port + r.path, 'intelleo-preview'); return; }
    if (act === 'edit') { location.href = '/edit?draft=' + encodeURIComponent(id); return; }
    if (act === 'nix' && !confirm('Nix this draft? It will not publish, and its story will not be picked again.')) return;
    let body = {};
    if (act === 'override') { const reason = prompt('Publish over the fact-check objections. Why do they not apply? (recorded on the run and in the PR)'); if (!reason) return; body = { reason }; }
    button.disabled = true; await post('/api/drafts/' + id + '/' + act, body); toast({ nix: 'Nixed.', pause: 'Paused.', resume: 'Resumed.', override: 'Override recorded; it will publish at its slot.' }[act] || 'Done.'); load();
  } catch (error) { toast(error.message, 9000); button.disabled = false; }
});
// ---- Sources ----
const pick = { lead: null, use: new Set() };
let POOL = [];
const scoreLine = (s) => ['relevance', 'evidence', 'authority', 'specificity', 'freshness', 'novelty'].filter((k) => k in s).map((k) => k[0].toUpperCase() + s[k]).join(' ');
function rules() {
  const urls = [...new Set([pick.lead, ...pick.use].filter(Boolean))];
  const rows = urls.map((u) => POOL.find((s) => s.url === u)).filter(Boolean);
  const format = $('#format').value;
  void rows; void format;
  return [
    [Boolean(pick.lead), 'a hero'],
    [urls.length <= 6, 'at most five required sources (' + Math.max(0, urls.length - 1) + ')'],
  ];
}
function renderPanel() {
  const urls = [...new Set([pick.lead, ...pick.use].filter(Boolean))];
  $('#picked').innerHTML = urls.length ? '<ol class="picked">' + urls.map((u) => { const s = POOL.find((x) => x.url === u); return '<li>' + (u === pick.lead ? '<strong>Hero:</strong> ' : '<span class="muted">Required:</span> ') + esc(s ? s.title : u) + '</li>'; }).join('') + '</ol>' : 'Choose a hero (◉); tick sources (☑) only to require them.';
  const r = rules(); $('#rules').innerHTML = r.map(([ok, text]) => '<li class="' + (ok ? 'ok' : '') + '">' + esc(text) + '</li>').join('');
  const ready = r.every(([ok]) => ok); $('#queue').disabled = !ready; $('#generate').disabled = !ready;
  document.querySelectorAll('.src').forEach((el) => el.classList.toggle('chosen', urls.includes(el.dataset.url)));
}
function renderStories(groups) {
  const q = $('#filter').value.toLowerCase(); const onlyLead = $('#only-lead').checked;
  const shown = groups.filter((g) => (!onlyLead || g.sources.some((s) => s.hero)) && (!q || g.sources.some((s) => (s.title + ' ' + s.publisher).toLowerCase().includes(q))));
  $('#stories').innerHTML = shown.length ? shown.map((g) => '<div class="story">' + g.sources.map((s) =>
    '<div class="src" data-url="' + esc(s.url) + '"><input type="radio" name="lead" title="Hero" ' + (pick.lead === s.url ? 'checked' : '') + '>'
    + '<input type="checkbox" title="Require this source" ' + (pick.use.has(s.url) || pick.lead === s.url ? 'checked' : '') + '>'
    + '<div><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + '</a><div class="info"><span>' + esc(s.publisher) + '</span><span>' + esc(String(s.date).slice(0, 10)) + '</span>'
    + '<span class="tag ' + (s.type === 'primary' ? 'primary' : '') + '">' + esc(s.type) + '</span>' + (s.qualifies ? '<span class="tag lead">lead-quality</span>' : '')
    + (s.syndicated ? '<span class="tag">syndicated</span>' : '') + '<span title="Luna scores, 0–4">' + scoreLine(s.scores) + '</span>'
    + (s.hero ? '<span class="tag lead" title="Hero score from recency, popularity and quality (novelty and interest are judged when the pick runs)">hero ' + s.hero.score + ' · R' + s.hero.recency + ' P' + s.hero.popularity + ' Q' + s.hero.quality + '</span>' : '')
    + (s.origin ? '<span class="muted" style="font-size:11.5px">' + esc(s.origin) + '</span>' : '')
    + '<button class="more">excerpts</button></div></div>'
    + '<div class="excerpts hidden">' + (s.rationale ? '<p><em>' + esc(s.rationale) + '</em></p>' : '') + s.excerpts.map((e) => '<p>“' + esc(e) + '”</p>').join('') + '</div></div>').join('') + '</div>').join('')
    : '<div class="empty">No stories match. Untick the filter or add a URL.</div>';
  renderPanel();
}
function renderBriefs(briefs) {
  $('#briefs').innerHTML = briefs.length ? briefs.map((b) => '<div class="brief"><span class="tag">' + esc(b.status) + '</span> #' + b.id + ' · ' + esc((POOL.find((s) => s.url === b.lead_url) || {}).title || b.lead_url)
    + (b.reason ? '<div class="muted">' + esc(b.reason) + '</div>' : '') + (b.status === 'queued' ? ' <button class="more" data-discard="' + b.id + '">discard</button>' : '') + '</div>').join('') : 'None yet.';
}
let GROUPS = [];
async function loadSources() {
  const data = await (await fetch('/api/sources')).json();
  GROUPS = data.groups; POOL = data.groups.flatMap((g) => g.sources); renderStories(GROUPS); renderBriefs(data.briefs);
}
document.addEventListener('change', (event) => {
  const row = event.target.closest('.src'); if (!row) return; const url = row.dataset.url;
  if (event.target.type === 'radio') { pick.lead = url; pick.use.add(url); }
  if (event.target.type === 'checkbox') { if (event.target.checked) pick.use.add(url); else { pick.use.delete(url); if (pick.lead === url) pick.lead = null; } }
  renderStories(GROUPS);
});
document.addEventListener('click', async (event) => {
  if (event.target.matches('.more') && event.target.closest('.src')) { event.target.closest('.src').querySelector('.excerpts').classList.toggle('hidden'); return; }
  const tab = event.target.closest('nav button'); if (tab) {
    document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b === tab));
    $('#tab-drafts').classList.toggle('hidden', tab.dataset.tab !== 'drafts'); $('#tab-sources').classList.toggle('hidden', tab.dataset.tab !== 'sources');
    if (tab.dataset.tab === 'sources') loadSources(); return;
  }
  if (event.target.dataset.discard) { try { await post('/api/briefs/' + event.target.dataset.discard + '/discard'); loadSources(); } catch (e) { toast(e.message); } }
});
$('#filter').addEventListener('input', () => renderStories(GROUPS)); $('#only-lead').addEventListener('change', () => renderStories(GROUPS)); $('#format').addEventListener('change', renderPanel);
$('#add').addEventListener('click', async () => {
  const button = $('#add'); button.disabled = true; button.textContent = 'Fetching…';
  try { const r = await post('/api/sources', { url: $('#add-url').value, primary: $('#add-primary').checked });
    if ($('#add-hero').checked) { pick.lead = r.source.url; pick.use.add(r.source.url); }
    $('#add-url').value = ''; toast('Added: ' + r.source.title + (r.source.qualifies ? ' (lead-quality)' : '')); $('#only-lead').checked = false; await loadSources();
  } catch (e) { toast(e.message, 9000); } finally { button.disabled = false; button.textContent = 'Add'; }
});
async function submitBrief(generate) {
  try {
    const r = await post('/api/briefs', { leadUrl: pick.lead, sourceUrls: [...pick.use].filter((u) => u !== pick.lead), notes: $('#notes').value, format: $('#format').value, generate });
    toast(generate ? 'Brief #' + r.id + ' is being drafted. It will appear under Drafts in about 10 minutes.' : 'Brief #' + r.id + ' queued for the 09:00 draft.', 9000);
    pick.lead = null; pick.use.clear(); $('#notes').value = ''; loadSources();
  } catch (e) { toast(e.message, 9000); }
}
$('#queue').addEventListener('click', () => submitBrief(false)); $('#generate').addEventListener('click', () => submitBrief(true));

load(); setInterval(load, 15000);
</script></body></html>`;
}
