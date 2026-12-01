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
</style></head>
<body>
<header><h1>Editor's desk</h1><span class="muted">Drafts publish at 14:30 IST unless you nix or pause them. Doing nothing is fine.</span></header>
<main>
  <h2>In the review window</h2><div id="drafts"></div>
  <h2>Recent</h2><div id="recent"></div>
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
    if (act === 'preview') { const r = await post('/api/drafts/' + id + '/preview'); window.open(r.url, 'intelleo-preview'); return; }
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
load(); setInterval(load, 15000);
</script></body></html>`;
}
