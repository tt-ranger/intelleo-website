/** The editor's desk page: one HTML document with inline styles and script, no build step. */
export function deskPage(token) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Editor's desk · Intelleo</title>
<style>
:root{--bg:#0B0F1A;--panel:#121828;--panel2:#0E1320;--line:#222B42;--text:#EDEFF7;--muted:#8A93AB;--copper:#E0935A;--bright:#F2B07C;--teal:#5AC8E0;--red:#E0675A;--paper:#F4EDE1;--ink:#1B1712}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
header{display:flex;align-items:baseline;gap:16px;padding:18px 24px;border-bottom:1px solid var(--line)}
header h1{font-size:20px;margin:0}header .muted{font-size:13px}
main{max-width:1000px;margin:0 auto;padding:24px}
.muted{color:var(--muted)}h2{font-size:15px;letter-spacing:.12em;text-transform:uppercase;color:var(--copper);margin:28px 0 12px;font-weight:600}
.card{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:18px 20px;margin-bottom:14px}
.card.paused{border-left:3px solid var(--teal)}.card.pending{border-left:3px solid var(--copper)}
.kicker{font:12px/1.4 ui-monospace,monospace;color:var(--bright)}.title{font-size:19px;font-weight:650;margin:4px 0 6px}
.meta{display:flex;flex-wrap:wrap;gap:8px 14px;font-size:13px;color:var(--muted)}
.badge{font:11px/1 ui-monospace,monospace;text-transform:uppercase;letter-spacing:.08em;padding:4px 7px;border-radius:4px;border:1px solid var(--line)}
.badge.pending{color:var(--copper);border-color:var(--copper)}.badge.paused{color:var(--teal);border-color:var(--teal)}
.badge.published{color:#7ED6A0;border-color:#7ED6A0}.badge.nixed,.badge.failed{color:var(--red);border-color:var(--red)}
.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
button{font:inherit;font-size:13px;padding:7px 14px;border-radius:6px;border:1px solid var(--line);background:var(--panel2);color:var(--text);cursor:pointer}
button:hover{border-color:var(--copper)}button.primary{background:var(--copper);color:#16100A;border-color:var(--copper)}
button.danger:hover{border-color:var(--red);color:var(--red)}button:disabled{opacity:.5;cursor:wait}
.blockers{margin-top:12px;background:#2A1716;border:1px solid #5A2A26;border-radius:8px;padding:10px 14px;font-size:14px}
.blockers ul{margin:6px 0 0;padding-left:18px}.note{margin-top:10px;font-size:13px;color:var(--teal)}
.countdown{color:var(--bright);font-weight:600}
dialog{width:min(1000px,96vw);height:min(86vh,900px);background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:12px;padding:16px}
dialog::backdrop{background:rgba(0,0,0,.6)}dialog form{display:flex;flex-direction:column;height:100%;gap:10px}
textarea{flex:1;width:100%;background:var(--paper);color:var(--ink);border:0;border-radius:8px;padding:14px;font:13px/1.5 ui-monospace,monospace;resize:none}
.row{display:flex;gap:8px;align-items:center;justify-content:space-between}
#toast{position:fixed;bottom:18px;right:18px;max-width:420px;background:var(--panel);border:1px solid var(--copper);border-radius:8px;padding:12px 16px;display:none}
.empty{padding:22px;text-align:center;color:var(--muted);border:1px dashed var(--line);border-radius:10px}
nav{display:flex;gap:4px;margin-left:auto}nav button{border-radius:6px}nav button.on{border-color:var(--copper);color:var(--bright)}
.hidden{display:none}
.bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}
input[type=text],input[type=url],select{font:inherit;font-size:14px;background:var(--panel2);color:var(--text);border:1px solid var(--line);border-radius:6px;padding:7px 10px}
input[type=url]{flex:1;min-width:260px}label.check{font-size:13px;color:var(--muted);display:flex;gap:6px;align-items:center}
.layout{display:grid;grid-template-columns:1fr 330px;gap:18px;align-items:start}@media(max-width:900px){.layout{grid-template-columns:1fr}}
.story{background:var(--panel);border:1px solid var(--line);border-radius:10px;margin-bottom:10px;overflow:hidden}
.src{display:grid;grid-template-columns:22px 22px 1fr;gap:6px;padding:10px 14px;border-top:1px solid var(--line);align-items:start}
.src:first-child{border-top:0}.src.chosen{background:#17203A}.src input{margin-top:5px}
.src a{color:var(--text);text-decoration:none;font-weight:550}.src a:hover{color:var(--bright)}
.src .info{font-size:12.5px;color:var(--muted);display:flex;flex-wrap:wrap;gap:6px 10px;margin-top:3px}
.tag{font:10.5px/1 ui-monospace,monospace;text-transform:uppercase;letter-spacing:.06em;padding:3px 6px;border-radius:4px;border:1px solid var(--line)}
.tag.primary{color:var(--teal);border-color:var(--teal)}.tag.lead{color:var(--copper);border-color:var(--copper)}
.excerpts{grid-column:3;font-size:13px;color:#C9CEDC;border-left:2px solid var(--line);padding-left:10px;margin-top:6px}
.excerpts p{margin:4px 0}.more{background:none;border:0;padding:0;color:var(--teal);font-size:12px;cursor:pointer}
aside.panel{position:sticky;top:12px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:16px}
aside.panel h3{margin:0 0 8px;font-size:14px}aside.panel textarea{width:100%;height:150px;flex:none;font:13px/1.5 system-ui,sans-serif;background:var(--panel2);color:var(--text);border:1px solid var(--line)}
.rules{list-style:none;padding:0;margin:8px 0;font-size:13px}.rules li::before{content:"✗ ";color:var(--red)}.rules li.ok::before{content:"✓ ";color:#7ED6A0}
.picked{font-size:13px;margin:6px 0;padding-left:16px}.brief{font-size:13px;padding:8px 0;border-top:1px solid var(--line)}
</style></head>
<body>
<header><h1>Editor's desk</h1><span class="muted">Drafts publish at 14:30 IST unless you nix or pause them. Doing nothing is fine.</span>
<nav><button data-tab="drafts" class="on">Drafts</button><button data-tab="sources">Sources</button></nav></header>
<main>
 <section id="tab-drafts">
  <h2>In the review window</h2><div id="drafts"></div>
  <h2>Recent</h2><div id="recent"></div>
 </section>
 <section id="tab-sources" class="hidden">
  <p class="muted">Pick a story's sources, add your notes, then queue it for the 09:00 draft or generate it now. Optional: on days with nothing queued, the pipeline picks on its own.</p>
  <div class="bar"><input type="url" id="add-url" placeholder="Paste an article URL to add it to the pool"><label class="check"><input type="checkbox" id="add-primary"> primary source</label><button id="add">Add</button></div>
  <div class="bar"><input type="text" id="filter" placeholder="Filter by title or publisher"><label class="check"><input type="checkbox" id="only-lead" checked> only stories with a lead-quality source</label></div>
  <div class="layout"><div id="stories"></div>
   <aside class="panel"><h3>Your brief</h3><div id="picked" class="muted">Choose a lead (◉) and supporting sources (☑).</div>
    <ul class="rules" id="rules"></ul>
    <label class="check" style="margin:8px 0">Format <select id="format"><option value="">let the planner decide</option><option value="news">news</option><option value="analysis">analysis</option><option value="explainer">explainer</option></select></label>
    <textarea id="notes" placeholder="Editor's notes: the angle, the reader, what to stress or avoid, your take (stated as Intelleo's view). Not a source: facts still come from the sources."></textarea>
    <div class="actions"><button id="queue">Queue for 09:00</button><button id="generate" class="primary">Generate now</button></div>
    <p class="muted" style="font-size:12px;margin:8px 0 0">Generate now drafts it within ~10 minutes into the review window for the next 14:30 slot; it replaces an automatic draft waiting there.</p>
    <h3 style="margin-top:16px">Recent briefs</h3><div id="briefs" class="muted" style="font-size:13px">None yet.</div>
   </aside></div>
 </section>
</main>
<dialog id="editor"><form method="dialog">
  <div class="row"><strong id="editor-title">Edit draft</strong><span class="muted">Frontmatter and body. Quotes in the sources can't change; images can't be swapped here.</span></div>
  <textarea id="markdown" spellcheck="true"></textarea>
  <div class="row"><span class="muted">Saving runs the quality checks and the fact-check again (~$0.05), then rebuilds the preview.</span>
  <span><button value="cancel">Cancel</button> <button id="save" class="primary" value="default">Save and check</button></span></div>
</form></dialog>
<div id="toast"></div>
<script>
const TOKEN = ${JSON.stringify(token)};
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
function toast(text, ms = 5000) { const t = $('#toast'); t.textContent = text; t.style.display = 'block'; clearTimeout(toast.timer); toast.timer = setTimeout(() => t.style.display = 'none', ms); }
async function post(path, body = {}) {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-desk-token': TOKEN }, body: JSON.stringify(body) });
  const data = await r.json(); if (!r.ok) throw new Error(data.error || r.statusText); return data;
}
function countdown(iso) {
  const ms = Date.parse(iso) - Date.now(); if (!(ms > 0)) return 'due now';
  const h = Math.floor(ms / 3.6e6), m = Math.floor(ms % 3.6e6 / 6e4); return 'publishes in ' + (h ? h + 'h ' : '') + m + 'm';
}
const when = (iso) => iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }) + ' IST' : '';
function card(d, live) {
  const buttons = live ? [
    d.hasPreview ? '<button data-act="preview">Preview</button>' : '<button disabled title="No preview yet">Preview</button>',
    '<button data-act="edit">Edit</button>',
    d.status === 'paused' ? '<button data-act="resume" class="primary">Resume</button>' : '<button data-act="pause">Pause</button>',
    d.blockers.length && !d.override ? '<button data-act="override">Publish anyway…</button>' : '',
    '<button data-act="nix" class="danger">Nix</button>',
  ].join('') : '';
  const job = window.JOBS && JOBS['preview-' + d.id];
  return '<div class="card ' + esc(d.status) + '" data-id="' + d.id + '" data-slug="' + esc(d.slug) + '">'
    + (d.kicker ? '<div class="kicker">' + esc(d.kicker) + '</div>' : '')
    + '<div class="title">' + esc(d.title || d.slug || 'Run ' + d.id) + '</div>'
    + '<div class="meta"><span class="badge ' + esc(d.status) + '">' + esc(d.status) + '</span>'
    + (d.template ? '<span>' + esc(d.template) + '</span>' : '') + '<span>' + esc(d.origin) + '</span>'
    + (live && d.status === 'pending' ? '<span class="countdown">' + countdown(d.publishAt) + '</span><span>' + when(d.publishAt) + '</span>' : '')
    + (live && d.status === 'paused' ? '<span>paused: will not publish until resumed (expires after 7 days)</span>' : '')
    + (!live ? '<span>' + esc(d.day) + '</span>' + (d.pr ? '<span>PR #' + d.pr + '</span>' : '') : '')
    + (d.reviewedBy ? '<span>edited by ' + esc(d.reviewedBy) + '</span>' : '') + '</div>'
    + (d.reason && !live ? '<div class="note muted">' + esc(d.reason) + '</div>' : '')
    + (live && d.reason ? '<div class="note">' + esc(d.reason) + '</div>' : '')
    + (d.blockers.length ? '<div class="blockers"><strong>Fact-check objections' + (d.override ? ' (overridden by ' + esc(d.override.by) + ')' : '') + '</strong><ul>'
      + d.blockers.map((b) => '<li>' + esc(b) + '</li>').join('') + '</ul></div>' : '')
    + (job && job.status === 'running' ? '<div class="note">Rebuilding preview…</div>' : '')
    + (buttons ? '<div class="actions">' + buttons + '</div>' : '') + '</div>';
}
async function load() {
  const data = await (await fetch('/api/drafts')).json();
  window.JOBS = data.jobs;
  $('#drafts').innerHTML = data.drafts.length ? data.drafts.map((d) => card(d, true)).join('') : '<div class="empty">No draft waiting. The next one is made at 09:00 IST.</div>';
  $('#recent').innerHTML = data.recent.length ? data.recent.map((d) => card(d, false)).join('') : '<div class="empty">Nothing yet.</div>';
}
let editing = null;
document.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-act]'); if (!button) return;
  const el = button.closest('.card'); const id = el.dataset.id; const act = button.dataset.act;
  try {
    if (act === 'preview') { const r = await post('/api/drafts/' + id + '/preview'); window.open(location.protocol + '//' + location.hostname + ':' + r.port + r.path, 'intelleo-preview'); return; }
    if (act === 'edit') { editing = id; $('#markdown').value = await (await fetch('/api/drafts/' + id + '/markdown')).text(); $('#editor').showModal(); return; }
    if (act === 'nix' && !confirm('Nix this draft? It will not publish, and its story will not be picked again.')) return;
    let body = {};
    if (act === 'override') { const reason = prompt('Publish over the fact-check objections. Why do they not apply? (recorded on the run and in the PR)'); if (!reason) return; body = { reason }; }
    button.disabled = true; await post('/api/drafts/' + id + '/' + act, body); toast({ nix: 'Nixed.', pause: 'Paused.', resume: 'Resumed.', override: 'Override recorded; it will publish at its slot.' }[act] || 'Done.'); load();
  } catch (error) { toast(error.message, 9000); button.disabled = false; }
});
$('#save').addEventListener('click', async (event) => {
  event.preventDefault(); const save = $('#save'); save.disabled = true; save.textContent = 'Checking…';
  try {
    const r = await post('/api/drafts/' + editing + '/edit', { markdown: $('#markdown').value });
    $('#editor').close(); toast(r.facts.pass ? 'Saved. Fact-check passed; rebuilding the preview.' : 'Saved, but the fact-check objects. See the card: fix it, or publish anyway.', 9000); load();
  } catch (error) { toast(error.message, 12000); }
  finally { save.disabled = false; save.textContent = 'Save and check'; }
});
// ---- Sources ----
const pick = { lead: null, use: new Set() };
let POOL = [];
const scoreLine = (s) => ['relevance', 'evidence', 'authority', 'specificity', 'freshness', 'novelty'].filter((k) => k in s).map((k) => k[0].toUpperCase() + s[k]).join(' ');
function rules() {
  const urls = [...new Set([pick.lead, ...pick.use].filter(Boolean))];
  const rows = urls.map((u) => POOL.find((s) => s.url === u)).filter(Boolean);
  const format = $('#format').value;
  return [
    [Boolean(pick.lead), 'a lead source'],
    [urls.length >= 3 && urls.length <= 6, 'three to six sources (' + urls.length + ')'],
    [rows.some((r) => r.type === 'primary'), 'at least one primary source'],
    [new Set(rows.map((r) => r.publisher.toLowerCase())).size >= 2, 'two or more publishers'],
    ...(format === 'news' ? [[POOL.find((s) => s.url === pick.lead)?.type === 'primary', 'news: a primary lead']] : []),
  ];
}
function renderPanel() {
  const urls = [...new Set([pick.lead, ...pick.use].filter(Boolean))];
  $('#picked').innerHTML = urls.length ? '<ol class="picked">' + urls.map((u) => { const s = POOL.find((x) => x.url === u); return '<li>' + (u === pick.lead ? '<strong>Lead:</strong> ' : '') + esc(s ? s.title : u) + '</li>'; }).join('') + '</ol>' : 'Choose a lead (◉) and supporting sources (☑).';
  const r = rules(); $('#rules').innerHTML = r.map(([ok, text]) => '<li class="' + (ok ? 'ok' : '') + '">' + esc(text) + '</li>').join('');
  const ready = r.every(([ok]) => ok); $('#queue').disabled = !ready; $('#generate').disabled = !ready;
  document.querySelectorAll('.src').forEach((el) => el.classList.toggle('chosen', urls.includes(el.dataset.url)));
}
function renderStories(groups) {
  const q = $('#filter').value.toLowerCase(); const onlyLead = $('#only-lead').checked;
  const shown = groups.filter((g) => (!onlyLead || g.qualifies) && (!q || g.sources.some((s) => (s.title + ' ' + s.publisher).toLowerCase().includes(q))));
  $('#stories').innerHTML = shown.length ? shown.map((g) => '<div class="story">' + g.sources.map((s) =>
    '<div class="src" data-url="' + esc(s.url) + '"><input type="radio" name="lead" title="Lead" ' + (pick.lead === s.url ? 'checked' : '') + '>'
    + '<input type="checkbox" title="Use" ' + (pick.use.has(s.url) || pick.lead === s.url ? 'checked' : '') + '>'
    + '<div><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + '</a><div class="info"><span>' + esc(s.publisher) + '</span><span>' + esc(String(s.date).slice(0, 10)) + '</span>'
    + '<span class="tag ' + (s.type === 'primary' ? 'primary' : '') + '">' + esc(s.type) + '</span>' + (s.qualifies ? '<span class="tag lead">lead-quality</span>' : '')
    + (s.syndicated ? '<span class="tag">syndicated</span>' : '') + '<span title="Luna scores, 0–4">' + scoreLine(s.scores) + '</span>'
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
