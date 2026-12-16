// The desk's article editor (browser side). Served as /js/editor.js by scripts/desk.mjs; the page is scripts/desk-editor.mjs.
import { citations, unlink } from '/js/doc-citations.mjs';

const TOKEN = document.querySelector('meta[name="desk-token"]').content;
const params = new URLSearchParams(location.search);
const KIND = params.has('draft') ? 'draft' : 'article';
const REF = params.get('draft') ?? params.get('article');
const $ = (s, root = document) => root.querySelector(s);
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

let D = null; // the editor document (scripts/publishing/edit-doc.mjs)
let IMAGES = {}; // { hero, figures[] } as data URLs
let removed = []; // sources removed in this session, to flag what still cites them
let candidate = null; // a new hero image waiting to be used: { id, preview, alt, credit }
let chosen = null; // the candidate the editor chose
let dirty = false;
let blockers = [];
const SVG = new Map(); // figure index -> { svg, problem }

const BOX_TYPES = {
  tldr: 'In brief',
  metrics: 'By the numbers',
  steps: 'The steps',
  mythPairs: 'Belief vs evidence',
  verdict: 'Verdict',
  checklist: 'Checklist',
  callout: 'Note',
};
const LABELLED = new Set(['steps', 'mythPairs', 'verdict', 'callout', 'checklist']);
const SOURCED_KINDS = new Set(['timeline', 'chart', 'paired', 'stat']);

function toast(text, ms = 6000) {
  const t = $('#ed-toast');
  t.textContent = text;
  t.style.display = 'block';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => {
    t.style.display = 'none';
  }, ms);
}
// ---- Autosave: work in progress is kept on the desk (no checks, no cost); "Save and check" commits it. ----
let autosaveTimer = null;
let autosaving = null; // the request in flight
let autosaveFailed = false;
function status(text, warn = false) {
  const el = $('#ed-saved');
  el.textContent = text;
  el.classList.toggle('warn', warn);
}
const clock = (iso) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
function scheduleAutosave() {
  clearTimeout(autosaveTimer);
  status('Unsaved changes…');
  autosaveTimer = setTimeout(autosave, 1500);
}
async function autosave() {
  autosaveTimer = null;
  if (!D) return;
  status('Saving…');
  autosaving = post(`/api/edit/${KIND}/${REF}/autosave`, {
    state: { doc: D, removed },
    heroCandidate: chosen?.id ?? null,
  });
  try {
    const r = await autosaving;
    autosaveFailed = false;
    status(`Saved ${clock(r.savedAt)} · not checked yet`);
  } catch (error) {
    autosaveFailed = true;
    status(`Couldn't autosave: ${error.message}`, true);
  } finally {
    autosaving = null;
  }
}
async function flushAutosave() {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer);
    await autosave();
  } else if (autosaving) await autosaving.catch(() => {});
}
function touch() {
  dirty = true;
  $('#ed-dirty').classList.add('on');
  renderRail();
  scheduleAutosave();
}
async function post(path, body = {}) {
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-desk-token': TOKEN },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || r.statusText), { data, status: r.status });
  return data;
}
const grow = (el) => {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
};
const day = (iso) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

// ---- Markdown, enough for paragraphs: links, bold, italic, code, lists, quotes ----
function inline(text) {
  return esc(text)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, t, u) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}
function md(text) {
  const lines = text.split('\n');
  if (lines.every((l) => /^\s*[-*] /.test(l)))
    return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*] /, ''))}</li>`).join('')}</ul>`;
  if (lines.every((l) => /^\s*\d+\. /.test(l)))
    return `<ol>${lines.map((l) => `<li>${inline(l.replace(/^\s*\d+\. /, ''))}</li>`).join('')}</ol>`;
  if (lines.every((l) => /^> ?/.test(l)))
    return `<blockquote>${inline(lines.map((l) => l.replace(/^> ?/, '')).join(' '))}</blockquote>`;
  if (/^### /.test(text)) return `<h3>${inline(text.slice(4))}</h3>`;
  return `<p>${inline(text).replace(/\n/g, '<br>')}</p>`;
}

// ---- Citations of removed sources ----
function flags() {
  const out = new Map();
  for (const source of removed) {
    for (const { block } of citations(D, source.url, source)) out.set(block, [...(out.get(block) ?? []), source]);
  }
  return out;
}

// ---- Rendering ----
function field(tag, cls, key, value, placeholder = '') {
  return tag === 'input'
    ? `<input class="ed-f ${cls}" data-front="${key}" value="${esc(value)}" placeholder="${esc(placeholder)}">`
    : `<textarea class="ed-f ${cls}" data-front="${key}" rows="1" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`;
}
const tools = (i) =>
  `<div class="ed-tools"><button data-move="-1" data-i="${i}" title="Move up">↑</button><button data-move="1" data-i="${i}" title="Move down">↓</button><button data-del="${i}" title="Remove">✕</button></div>`;
const adder = (i) =>
  `<div class="ed-add"><button data-add="para" data-i="${i}">+ paragraph</button><button data-add="heading" data-i="${i}">+ section</button><button data-add="box" data-i="${i}">+ box</button></div>`;
const sourceOptions = (selected, by = 'url') =>
  `<option value="">no source</option>${D.sources.map((s) => `<option value="${esc(by === 'url' ? s.url : s.id)}" ${String(by === 'url' ? s.url : s.id) === String(selected) ? 'selected' : ''}>${esc(s.publisher)}: ${esc(s.title.slice(0, 50))}</option>`).join('')}`;

function boxHtml(block) {
  const box = D.infoboxes[block.index];
  const items = box.items
    .map(
      (item, n) => `<li><div class="ed-item"><div class="fields">
      ${box.type === 'metrics' ? `<input class="ed-in val" data-box="${block.index}" data-item="${n}" data-k="value" value="${esc(item.value)}" placeholder="value">` : ''}
      ${LABELLED.has(box.type) ? `<input class="ed-in lbl" data-box="${block.index}" data-item="${n}" data-k="label" value="${esc(item.label)}" placeholder="${box.type === 'mythPairs' ? 'Belief' : box.type === 'verdict' ? 'When' : 'Label (optional)'}">` : ''}
      <textarea class="ed-in" rows="1" data-box="${block.index}" data-item="${n}" data-k="text" placeholder="Text">${esc(item.text)}</textarea>
      <select class="ed-in" data-box="${block.index}" data-item="${n}" data-k="source">${sourceOptions(item.source)}</select>
    </div><button class="ed-x" data-delitem="${block.index}:${n}" title="Remove item">✕</button></div></li>`,
    )
    .join('');
  return `<aside class="infobox ib-${esc(box.type)}"><input class="ed-in ib-k" style="background:none" data-box="${block.index}" data-k="title" value="${esc(box.title ?? '')}" placeholder="${esc(BOX_TYPES[box.type])}">
    <${box.type === 'steps' ? 'ol' : 'ul'}>${items}</${box.type === 'steps' ? 'ol' : 'ul'}>
    <div class="ed-boxbar"><button class="ed-btn small" data-additem="${block.index}">+ item</button>
    type <select class="ed-in" style="width:auto" data-box="${block.index}" data-k="type">${Object.entries(BOX_TYPES)
      .map(([k, v]) => `<option value="${k}" ${k === box.type ? 'selected' : ''}>${v}</option>`)
      .join('')}</select></div></aside>`;
}

function figureHtml(block) {
  const f = D.figures[block.index];
  const shown = SVG.get(block.index);
  const sourced = SOURCED_KINDS.has(f.kind);
  const input = (k, label, n = null, sub = null) => {
    const value = n === null ? f[k] : sub !== null ? f.items[n][k]?.[sub] : f.items[n][k];
    return `<label>${label}<input class="ed-in" data-fig="${block.index}" data-k="${k}" ${n !== null ? `data-item="${n}"` : ''} ${sub !== null ? `data-sub="${sub}"` : ''} value="${esc(value ?? '')}"></label>`;
  };
  const rows = f.items
    .map(
      (
        item,
        n,
      ) => `<div class="row">${input('label', 'Label', n)}${['flow', 'decision', 'timeline', 'quadrant', 'stat'].includes(f.kind) ? input('detail', 'Detail', n) : ''}
    ${['chart', 'paired', 'stat'].includes(f.kind) ? input('value', f.kind === 'paired' ? esc(f.columns?.[0] ?? 'Value') : 'Value', n) : ''}
    ${f.kind === 'paired' ? input('value2', esc(f.columns?.[1] ?? 'Second value'), n) : ''}
    ${f.kind === 'comparison' ? (f.columns ?? []).map((_c, c) => input('cells', `${esc(f.columns[c])}`, n, c)).join('') : ''}
    ${
      sourced
        ? `<label>Source<select class="ed-in" data-fig="${block.index}" data-item="${n}" data-k="sourceId">${sourceOptions(item.sourceId, 'id')}</select></label>
      <label style="grid-column:1/-1">Exact quote from the source<textarea class="ed-in" rows="2" data-fig="${block.index}" data-item="${n}" data-k="excerpt">${esc(item.excerpt ?? '')}</textarea></label>`
        : ''
    }</div>`,
    )
    .join('');
  return `<div class="ed-fig"><div class="svg">${shown?.svg ?? (IMAGES.figures?.[block.index] ? `<img src="${IMAGES.figures[block.index]}" style="width:100%;border-radius:8px">` : '')}</div>
    ${shown?.problem ? `<div class="problem">${esc(shown.problem)}</div>` : ''}
    <input class="ed-f" style="font-style:italic;color:var(--muted);margin-top:8px" data-fig="${block.index}" data-k="caption" value="${esc(f.caption)}" placeholder="Caption">
    <details><summary>Edit figure data (${esc(f.kind)})</summary>
      <div class="row">${input('title', 'Title')}${input('alt', 'Alt text')}${['chart', 'paired', 'stat'].includes(f.kind) ? input('units', 'Units') : ''}
      ${['comparison', 'paired'].includes(f.kind) ? (f.columns ?? []).map((_c, c) => `<label>${f.kind === 'paired' ? 'Series' : 'Column'} ${c + 1}<input class="ed-in" data-fig="${block.index}" data-k="columns" data-col="${c}" value="${esc(f.columns[c])}"></label>`).join('') : ''}
      ${f.kind === 'quadrant' ? `<label>X axis<input class="ed-in" data-fig="${block.index}" data-k="axes" data-sub="x" value="${esc(f.axes?.x)}"></label><label>Y axis<input class="ed-in" data-fig="${block.index}" data-k="axes" data-sub="y" value="${esc(f.axes?.y)}"></label>` : ''}</div>
      ${rows}${sourced ? '<p style="font-size:12px;color:var(--muted)">Values and dates must appear in the quoted passage; the fact-check re-verifies them on save.</p>' : ''}
    </details></div>`;
}

// ---- What the last check said: coherence of sources, grounding of paragraphs ----
const COHERENCE = {
  3: ['same story', 'ok'],
  2: ['on the question', 'ok'],
  1: ['tangential', 'bad'],
  0: ['unrelated', 'bad'],
};
function roleTag(source) {
  const r = D.check?.roles?.[source.url];
  if (!r) return '';
  return `<span class="ed-tag coh ok" title="${esc(r.use)}">${esc(r.role)}</span><span title="Facts current as of">as of ${esc(r.asOf)}</span>${r.found && r.found !== 'hero' ? `<span>via ${esc(r.found)}</span>` : ''}`;
}
function coherenceTag(source) {
  const c = D.check?.coherence?.[source.url];
  if (!c) return '';
  const [label, tone] = COHERENCE[c.score] ?? ['?', ''];
  return `<span class="ed-tag coh ${tone}" title="${esc(c.reason)}">${label}${c.added ? ' · added' : ''}</span>`;
}
/** The grounding entry for the n-th paragraph: matched by its opening text, else by position. */
function groundingFor(block, n) {
  const list = D.check?.grounding ?? [];
  const start = block.text.replace(/\s+/g, ' ').trim().slice(0, 40);
  return (
    list.find((g) => g.text && g.text.replace(/\s+/g, ' ').startsWith(start)) ??
    list.find((g) => g.paragraph === n + 1) ??
    null
  );
}
function groundingChip(block, n) {
  const g = groundingFor(block, n);
  if (!g) return '';
  if (g.kind === 'sourced')
    return `<div class="ed-ground ok" title="As of the last check">Built on ${esc(g.sources.join(', ') || 'the sources')}</div>`;
  if (g.kind === 'analysis')
    return '<div class="ed-ground" title="As of the last check">Intelleo analysis of cited facts</div>';
  return '<div class="ed-ground bad" title="As of the last check">Not in the sources: base it on a cited passage or cut it</div>';
}

function blockHtml(block, i, flagged) {
  let inner = '';
  if (block.type === 'heading')
    inner = `<h2><input class="ed-f" data-block="${i}" value="${esc(block.text)}" placeholder="Section heading"></h2>`;
  else if (block.type === 'para') {
    const n = D.blocks.slice(0, i).filter((b) => b.type === 'para').length;
    inner = `<div class="ed-view" data-edit="${i}">${block.text.trim() ? md(block.text) : ''}</div>${groundingChip(block, n)}`;
  } else if (block.type === 'box') inner = boxHtml(block);
  else if (block.type === 'figure') inner = figureHtml(block);
  const flag = flagged
    ? `<div class="ed-flag">Cites removed ${flagged.map((s) => esc(s.publisher)).join(', ')}
    ${flagged.map((s) => `<button class="ed-btn small" data-unlink="${i}" data-url="${esc(s.url)}">Unlink ${esc(s.publisher)}</button>`).join('')}</div>`
    : '';
  return `<div class="ed-block ${flagged ? 'flag' : ''}" id="b${i}">${tools(i)}${inner}${flag}</div>${adder(i + 1)}`;
}

function heroHtml() {
  if (!D.hero) return '<p class="muted">This article has no header image.</p>';
  const src = chosen ? chosen.preview : IMAGES.hero;
  return `<figure class="article-hero"><img src="${src}" alt="${esc(D.hero.alt)}" width="1200" height="630">
    <figcaption><input class="ed-f muted" data-hero="credit" value="${esc(D.hero.credit)}"></figcaption></figure>
    <label class="ed-label">Alt text</label><textarea class="ed-f ed-desc" rows="1" data-hero="alt">${esc(D.hero.alt)}</textarea>
    <div class="ed-hero-tools"><button class="ed-btn" id="ed-newimg">New image…</button>${chosen ? '<span class="muted" style="font-size:13px">New image chosen; it is saved with the article.</span> <button class="ed-btn small" id="ed-undoimg">Keep the old one</button>' : ''}</div>
    <div class="ed-gen" id="ed-gen" hidden>
      <textarea id="ed-instr" placeholder="Describe the scene: who is there, what they are doing, where, the light. E.g. Two engineers at a sunlit workbench hand a colleague the one folder she needs."></textarea>
      <p class="muted" style="font-size:12px;margin-top:4px">Images with any writing are rejected, so leave out signs, labels, lists, screens and notes.</p>
      <div class="ed-hero-tools"><label class="muted" style="font-size:13px"><input type="radio" name="style" value="people" checked> People (photo)</label>
      <label class="muted" style="font-size:13px"><input type="radio" name="style" value="intelleo"> Intelleo the lion</label>
      <span class="sp" style="flex:1"></span><span class="muted" style="font-size:12px">≈ $0.01–0.03, up to a minute</span><button class="ed-btn primary" id="ed-generate">Generate</button></div>
      <div id="ed-cand"></div></div>`;
}

function renderArticle() {
  const f = flags();
  $('#ed-article').innerHTML = `
    <nav class="article-meta">${esc(D.meta.template ?? '')}${D.meta.cluster ? ` · ${esc(D.meta.cluster)}` : ''}</nav>
    ${field('input', 'kicker', 'kicker', D.front.kicker, 'Kicker: a short line above the title')}
    ${field('textarea', 'h1', 'title', D.front.title, 'Title')}
    <label class="ed-label">Description (search and social snippet)</label>${field('textarea', 'ed-desc', 'description', D.front.description)}
    <div class="article-meta" style="margin-top:14px"><time>${day(D.meta.publishDate)}</time><span>Intelleo Editorial</span></div>
    ${heroHtml()}
    <div class="answer"><span class="k">In short</span>${field('textarea', '', 'answer', D.front.answer)}</div>
    <div class="prose">${adder(0)}${D.blocks.map((b, i) => blockHtml(b, i, f.get(i))).join('')}</div>`;
  document.querySelectorAll('#ed-article textarea').forEach(grow);
}

function rules() {
  const n = D.sources.length;
  return [
    [n >= 3 && n <= 6, `three to six sources (${n})`],
    [D.sources.some((s) => s.kind === 'primary') || D.sources.every((s) => !s.kind), 'at least one primary source'],
    [new Set(D.sources.map((s) => (s.publisher || '').toLowerCase())).size >= 2, 'two or more publishers'],
    [D.front.title.length >= 10 && D.front.title.length <= 60, `title 10–60 characters (${D.front.title.length})`],
    [
      D.front.description.length >= 50 && D.front.description.length <= 155,
      `description 50–155 characters (${D.front.description.length})`,
    ],
  ];
}

function renderRail() {
  const f = flags();
  const stillCited = removed.map((s) => [s, citations(D, s.url, s).length]).filter(([, n]) => n);
  const question = D.check?.centralQuestion
    ? `<div class="ed-card"><h3>Central question</h3><p style="font-size:14.5px;line-height:1.5">${esc(D.check.centralQuestion)}</p>
       <p class="muted" style="font-size:12px;margin-top:6px">Every source must address it; every paragraph should rest on them.</p></div>`
    : `<div class="ed-card"><h3>Central question</h3><p class="muted" style="font-size:13px">This article was planned before central questions were required, so its sources were not checked for coherence.</p></div>`;
  const hero = D.check?.hero;
  const heroCard = hero
    ? `<div class="ed-card"><h3>Why this hero</h3><p style="font-size:13.5px"><strong>${esc(hero.title)}</strong></p>
    <p class="muted" style="font-size:12.5px;margin-top:4px">${esc(hero.reason)}</p>
    <p style="font-size:12px;margin-top:6px;font-family:var(--mono)">score ${hero.total} · ${Object.entries(hero.scores)
      .map(([k, v]) => `${k} ${v}`)
      .join(' · ')}</p>
    <p class="muted" style="font-size:11.5px">from ${esc(hero.origin)}</p></div>`
    : '';
  const list = (label, items, style = '') =>
    items.length
      ? `<p class="muted" style="font-size:12px;margin-top:8px">${label}</p><ul style="font-size:12.5px;padding-left:16px${style}">${items.map((item) => `<li>${item}</li>`).join('')}</ul>`
      : '';
  const fixedGaps = D.check?.resolved ?? [],
    openGaps = D.check?.open ?? [],
    limits = D.check?.limits ?? D.check?.gaps ?? [];
  const composer =
    D.check?.notes?.length || fixedGaps.length || openGaps.length || limits.length || D.check?.dropped?.length
      ? `<div class="ed-card"><h3>Composer</h3>
    ${D.check.notes.length ? `<ul class="ed-rules" style="list-style:disc;padding-left:16px">${D.check.notes.map((n) => `<li class="ok" style="list-style:disc">${esc(n)}</li>`).join('')}</ul>` : ''}
    ${list(
      'Fixed by the composer:',
      fixedGaps.map(({ gap, how }) => `${esc(gap)} <span class="muted">(${esc(how)})</span>`),
    )}
    ${list('Open, to fix later:', openGaps.map(esc), ';color:#F0907F')}
    ${list('Limits the article respects:', limits.map(esc))}
    ${D.check.dropped.length ? `<p class="muted" style="font-size:12px;margin-top:8px">Left out:</p><ul style="font-size:12.5px;padding-left:16px">${D.check.dropped.map((d) => `<li>${esc(d.publisher)}: ${esc(d.reason)}</li>`).join('')}</ul>` : ''}</div>`
      : '';
  $('#ed-rail').innerHTML = `${question}${heroCard}${composer}<div class="ed-card"><h3>Sources</h3>
    ${
      D.sources
        .map(
          (s, n) => `<div class="ed-src"><div><div class="t" data-fly="${n}">${esc(s.title)}</div>
      <div class="m"><span>${esc(s.publisher)}</span><span>${day(s.date)}</span>${s.kind ? `<span class="ed-tag ${s.kind === 'primary' ? 'primary' : ''}">${esc(s.kind)}</span>` : ''}${s.lead ? '<span class="ed-tag lead">lead</span>' : ''}${coherenceTag(s)}${roleTag(s)}
      <span>${citations(D, s.url).length} cited</span></div></div>
      <button class="ed-x" data-rmsrc="${n}" title="Remove this source">✕</button></div>`,
        )
        .join('') || '<p class="muted">No sources.</p>'
    }
    <div class="ed-addsrc"><input type="url" class="ed-in" id="ed-url" placeholder="Add a link: https://…"><button class="ed-btn" id="ed-addurl">Add</button></div>
    <label class="muted" style="font-size:12px;display:flex;gap:6px;margin-top:6px"><input type="checkbox" id="ed-primary"> primary source (the original announcement or report)</label>
    ${stillCited.length ? `<div class="ed-warn">${stillCited.map(([s, n]) => `<div>Removed <strong>${esc(s.publisher)}</strong> is still cited in ${n} place${n > 1 ? 's' : ''}. <button class="ed-btn small" data-unlinkall="${esc(s.url)}">Unlink all</button></div>`).join('')}</div>` : ''}
    <ul class="ed-rules">${rules()
      .map(([ok, t]) => `<li class="${ok ? 'ok' : ''}">${esc(t)}</li>`)
      .join('')}</ul></div>
    ${
      blockers.length
        ? `<div class="ed-card"><h3>${KIND === 'draft' ? 'Fact-check objections' : 'Open issues (published with errors)'}</h3><div class="ed-warn" style="margin:0"><ul>${blockers.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></div>
      ${KIND === 'draft' ? '<p style="margin-top:10px"><button class="ed-btn" id="ed-override">Publish anyway…</button></p>' : ''}</div>`
        : ''
    }
    <div class="ed-card"><h3>How saving works</h3><p class="muted" style="font-size:13px">${
      KIND === 'draft'
        ? 'Save runs the quality checks and the fact-check (about $0.05) on the whole article, then rebuilds the preview. The draft keeps its publish slot.'
        : 'Save runs the quality checks (and the fact-check when the article’s sources are on file), then opens a PR that merges itself. Live in about 5 minutes.'
    }</p></div>`;
  void f;
}

function openFly(source) {
  const used = citations(D, source.url);
  $('#ed-fly').innerHTML = `<button class="ed-btn small" id="ed-flyclose">Close ✕</button>
    <h4>${esc(source.title)}</h4><div class="muted" style="font-size:13px">${esc(source.publisher)} · ${day(source.date)} ${source.kind ? `· ${esc(source.kind)}` : ''}</div>
    <p style="margin-top:8px"><a href="${esc(source.url)}" target="_blank" rel="noopener">Open the original ↗</a></p>
    ${used.length ? `<p class="note">Cited in: ${used.map((u) => `<a href="#b${u.block}" data-goto="${u.block}">${u.where} ↓</a>`).join(', ')}</p>` : '<p class="note">Not cited in the article yet.</p>'}
    ${D.check?.coherence?.[source.url] ? `<p class="note"><strong>Why it's here:</strong> ${esc(D.check.coherence[source.url].reason)}</p>` : ''}
    <p class="note">Stored passages: the text the writer and fact-check read, not the whole page. The highlighted one shows it addresses the central question.</p>
    ${
      source.excerpts.length
        ? source.excerpts
            .map((e) => {
              const quote = D.check?.coherence?.[source.url]?.quote;
              const hit = quote && e.replace(/\s+/g, ' ').includes(quote.replace(/\s+/g, ' ').trim());
              return `<blockquote${hit ? ' class="hit"' : ''}>${esc(e)}</blockquote>`;
            })
            .join('')
        : '<p class="muted" style="margin-top:12px">No stored text for this source.</p>'
    }`;
  $('#ed-fly').classList.add('open');
}

function render() {
  renderArticle();
  renderRail();
}

// ---- Figures: live redraw ----
const redraw = {};
function scheduleFigure(index) {
  clearTimeout(redraw[index]);
  redraw[index] = setTimeout(async () => {
    try {
      const r = await post('/api/edit/figure', { figure: D.figures[index], sources: D.sources });
      SVG.set(index, r);
      const block = D.blocks.findIndex((b) => b.type === 'figure' && b.index === index);
      const el = document.getElementById(`b${block}`);
      if (el) {
        $('.svg', el).innerHTML = r.svg ?? '';
        const p = $('.problem', el);
        if (p) p.remove();
        if (r.problem) $('.svg', el).insertAdjacentHTML('afterend', `<div class="problem">${esc(r.problem)}</div>`);
      }
    } catch (error) {
      toast(error.message);
    }
  }, 350);
}

// ---- Events ----
document.addEventListener('input', (event) => {
  const el = event.target;
  if (el.tagName === 'TEXTAREA') grow(el);
  if (el.dataset.front) {
    D.front[el.dataset.front] = el.value;
    touch();
    return;
  }
  if (el.dataset.hero) {
    D.hero[el.dataset.hero] = el.value;
    touch();
    return;
  }
  if (el.dataset.block) {
    D.blocks[Number(el.dataset.block)].text = el.value;
    touch();
    return;
  }
  if (el.dataset.box !== undefined && el.dataset.k !== 'type' && el.dataset.k !== 'source') {
    const box = D.infoboxes[Number(el.dataset.box)];
    if (el.dataset.item === undefined) box[el.dataset.k] = el.value;
    else box.items[Number(el.dataset.item)][el.dataset.k] = el.value;
    touch();
    return;
  }
  if (el.dataset.fig !== undefined && el.tagName !== 'SELECT') {
    const index = Number(el.dataset.fig);
    const f = D.figures[index];
    const { k, item, sub, col } = el.dataset;
    if (k === 'columns') f.columns[Number(col)] = el.value;
    else if (k === 'axes') f.axes = { ...f.axes, [sub]: el.value };
    else if (item === undefined) f[k] = el.value;
    else if (k === 'cells') f.items[Number(item)].cells[Number(sub)] = el.value;
    else if (k === 'value' || k === 'value2') f.items[Number(item)][k] = el.value === '' ? null : Number(el.value);
    else f.items[Number(item)][k] = el.value;
    touch();
    scheduleFigure(index);
  }
});
document.addEventListener('change', (event) => {
  const el = event.target;
  if (el.dataset.box !== undefined && el.dataset.k === 'source') {
    const item = D.infoboxes[Number(el.dataset.box)].items[Number(el.dataset.item)];
    if (el.value) item.source = el.value;
    else delete item.source;
    touch();
    renderArticle();
  } else if (el.dataset.box !== undefined && el.dataset.k === 'type') {
    D.infoboxes[Number(el.dataset.box)].type = el.value;
    touch();
    renderArticle();
  } else if (el.dataset.fig !== undefined && el.dataset.k === 'sourceId') {
    D.figures[Number(el.dataset.fig)].items[Number(el.dataset.item)].sourceId = el.value === '' ? -1 : Number(el.value);
    touch();
    scheduleFigure(Number(el.dataset.fig));
  }
});
document.addEventListener('click', async (event) => {
  const t = event.target;
  // Paragraph: click to edit its Markdown, blur to see it rendered again.
  const view = t.closest('.ed-view');
  if (view && !t.closest('a')) {
    const i = Number(view.dataset.edit);
    const area = document.createElement('textarea');
    area.className = 'ed-md';
    area.value = D.blocks[i].text;
    view.replaceWith(area);
    grow(area);
    area.focus();
    area.addEventListener('input', () => {
      D.blocks[i].text = area.value;
      grow(area);
      touch();
    });
    area.addEventListener('blur', () => renderArticle());
    return;
  }
  if (t.dataset.move) {
    const i = Number(t.dataset.i);
    const j = i + Number(t.dataset.move);
    if (j < 0 || j >= D.blocks.length) return;
    [D.blocks[i], D.blocks[j]] = [D.blocks[j], D.blocks[i]];
    touch();
    renderArticle();
    return;
  }
  if (t.dataset.del !== undefined) {
    const block = D.blocks[Number(t.dataset.del)];
    if (block.type === 'figure' && !confirm('Remove this figure from the article?')) return;
    if (block.type === 'box' && !confirm('Remove this box?')) return;
    D.blocks.splice(Number(t.dataset.del), 1);
    touch();
    renderArticle();
    return;
  }
  if (t.dataset.add) {
    const i = Number(t.dataset.i);
    let block;
    if (t.dataset.add === 'para') block = { type: 'para', text: '' };
    if (t.dataset.add === 'heading') block = { type: 'heading', text: '' };
    if (t.dataset.add === 'box') {
      D.infoboxes.push({ type: 'callout', items: [{ text: '' }] });
      block = { type: 'box', index: D.infoboxes.length - 1 };
    }
    D.blocks.splice(i, 0, block);
    touch();
    renderArticle();
    return;
  }
  if (t.dataset.additem !== undefined) {
    D.infoboxes[Number(t.dataset.additem)].items.push({ text: '' });
    touch();
    renderArticle();
    return;
  }
  if (t.dataset.delitem) {
    const [b, n] = t.dataset.delitem.split(':').map(Number);
    D.infoboxes[b].items.splice(n, 1);
    touch();
    renderArticle();
    return;
  }
  if (t.dataset.rmsrc !== undefined) {
    const source = D.sources[Number(t.dataset.rmsrc)];
    const used = citations(D, source.url).length;
    if (
      used &&
      !confirm(
        `${source.publisher} is cited in ${used} place${used > 1 ? 's' : ''}. Remove it? The places are flagged so you can unlink or rewrite them.`,
      )
    )
      return;
    D.sources.splice(Number(t.dataset.rmsrc), 1);
    removed.push(source);
    touch();
    render();
    return;
  }
  if (t.dataset.unlink !== undefined) {
    const source = removed.find((s) => s.url === t.dataset.url) ?? D.sources.find((s) => s.url === t.dataset.url);
    unlink(D, t.dataset.url, Number(t.dataset.unlink), source);
    touch();
    render();
    return;
  }
  if (t.dataset.unlinkall) {
    const source = removed.find((s) => s.url === t.dataset.unlinkall);
    unlink(D, source.url, null, source);
    touch();
    render();
    return;
  }
  if (t.dataset.fly !== undefined) {
    openFly(D.sources[Number(t.dataset.fly)]);
    return;
  }
  if (t.id === 'ed-flyclose') {
    $('#ed-fly').classList.remove('open');
    return;
  }
  if (t.dataset.goto !== undefined) {
    $('#ed-fly').classList.remove('open');
    return;
  }
  if (t.id === 'ed-addurl') {
    addSource(t);
    return;
  }
  if (t.id === 'ed-newimg') {
    $('#ed-gen').hidden = !$('#ed-gen').hidden;
    return;
  }
  if (t.id === 'ed-generate') {
    generate(t);
    return;
  }
  if (t.id === 'ed-usecand') {
    chosen = candidate;
    D.hero.alt = candidate.alt;
    D.hero.credit = candidate.credit;
    touch();
    renderArticle();
    return;
  }
  if (t.id === 'ed-dropcand') {
    candidate = null;
    $('#ed-cand').innerHTML = '';
    return;
  }
  if (t.id === 'ed-undoimg') {
    chosen = null;
    touch();
    renderArticle();
    return;
  }
  if (t.id === 'ed-discard') {
    if (!confirm('Discard all edits made since the last "Save and check"?')) return;
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
    await post(`/api/edit/${KIND}/${REF}/discard`);
    await load();
    toast('Discarded. Back to the saved article.');
    return;
  }
  if (t.id === 'ed-override') {
    const reason = prompt(
      'Publish over the fact-check objections. Why do they not apply? (recorded on the run and in the PR)',
    );
    if (!reason) return;
    try {
      await post(`/api/drafts/${REF}/override`, { reason });
      toast('Override recorded; it will publish at its slot.');
      await load();
    } catch (e) {
      toast(e.message, 9000);
    }
  }
});

async function addSource(button) {
  const url = $('#ed-url').value.trim();
  if (D.sources.some((s) => s.url === url)) {
    toast('That source is already in the list.');
    return;
  }
  button.disabled = true;
  button.textContent = 'Fetching…';
  try {
    const { source } = await post('/api/edit/source', { url, primary: $('#ed-primary').checked });
    const id = Math.max(0, ...D.sources.map((s) => s.id), ...removed.map((s) => s.id)) + 1;
    D.sources.push({ ...source, id });
    removed = removed.filter((s) => s.url !== source.url);
    touch();
    render();
    openFly(D.sources.at(-1));
    toast('Added. Cite it in the text with a link; the fact-check reads its stored passages.');
  } catch (error) {
    toast(error.message, 9000);
  } finally {
    button.disabled = false;
    button.textContent = 'Add';
  }
}

async function generate(button) {
  const instructions = $('#ed-instr').value;
  const style = document.querySelector('input[name="style"]:checked').value;
  button.disabled = true;
  button.textContent = 'Generating…';
  $('#ed-cand').innerHTML =
    '<p class="muted" style="margin-top:10px;font-size:13px">Drawing and checking the image (text, logos, anatomy). Up to a minute…</p>';
  try {
    candidate = await post('/api/edit/hero', { instructions, style });
    $('#ed-cand').innerHTML =
      `<div class="ed-cand"><div class="old"><span>Current</span><img src="${chosen ? chosen.preview : IMAGES.hero}"></div><div><span>New</span><img src="${candidate.preview}"></div></div>
      <div class="ed-hero-tools"><button class="ed-btn primary" id="ed-usecand">Use the new image</button><button class="ed-btn" id="ed-dropcand">Discard</button><span class="muted" style="font-size:12px">Or change the instructions and generate again.</span></div>`;
  } catch (error) {
    $('#ed-cand').innerHTML = `<div class="ed-warn">${esc(error.message)}</div>`;
  } finally {
    button.disabled = false;
    button.textContent = 'Generate';
  }
}

async function save(override = null) {
  const button = $('#ed-save');
  button.disabled = true;
  button.textContent = 'Checking…';
  await flushAutosave();
  try {
    const r = await post(`/api/edit/${KIND}/${REF}/save`, {
      doc: D,
      heroCandidate: chosen?.id ?? null,
      ...(override && { override }),
    });
    dirty = false;
    $('#ed-dirty').classList.remove('on');
    removed = [];
    chosen = null;
    candidate = null;
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
    if (KIND === 'draft') {
      toast(
        r.facts.pass
          ? 'Saved. Fact-check passed; the preview is rebuilding.'
          : 'Saved, but the fact-check objects. See the objections on the right: fix them, or it publishes with errors at its slot.',
        9000,
      );
      await load();
    } else if (r.issues && r.issues.length) {
      blockers = r.issues;
      renderRail();
      toast(
        `Published with errors: ${r.issues.length} issue${r.issues.length === 1 ? '' : 's'} still open (listed on the right). The edit is on its way; fix them and save again.`,
        12000,
      );
    } else {
      toast('Checked and clean. The edit is on its way as a PR; live in about 5 minutes.', 6000);
      setTimeout(() => {
        location.href = '/';
      }, 2500);
    }
  } catch (error) {
    if (error.data?.blockers) {
      blockers = error.data.blockers;
      renderRail();
      const reason = prompt(
        `The fact-check objects:\n\n- ${error.data.blockers.join('\n- ')}\n\nCancel to keep editing, or say why they do not apply to publish anyway:`,
      );
      if (reason) return save(reason);
    } else toast(error.message, 12000);
  } finally {
    button.disabled = false;
    button.textContent = 'Save and check';
  }
  return undefined;
}
$('#ed-save').addEventListener('click', () => save());

// ---- Markdown mode (the whole text at once) ----
$('#ed-raw').addEventListener('click', async () => {
  if (dirty && !confirm('Markdown mode starts from the saved text; your unsaved box edits are dropped. Continue?'))
    return;
  const path = KIND === 'draft' ? `/api/drafts/${REF}/markdown` : `/api/articles/${REF}/markdown`;
  $('#ed-rawtext').value = await (await fetch(path)).text();
  $('#ed-rawdlg').showModal();
});
$('#ed-rawsave').addEventListener('click', async (event) => {
  event.preventDefault();
  try {
    await post(KIND === 'draft' ? `/api/drafts/${REF}/edit` : `/api/articles/${REF}/edit`, {
      markdown: $('#ed-rawtext').value,
    });
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
    await post(`/api/edit/${KIND}/${REF}/discard`);
    $('#ed-rawdlg').close();
    dirty = false;
    $('#ed-dirty').classList.remove('on');
    toast(KIND === 'draft' ? 'Saved and checked.' : 'The edit is on its way as a PR.');
    if (KIND === 'draft') await load();
    else location.href = '/';
  } catch (error) {
    toast(error.message, 12000);
  }
});

// Leaving is safe once the autosave has landed; warn only while one is pending or after it failed.
window.addEventListener('beforeunload', (event) => {
  if (autosaveTimer || autosaving || autosaveFailed) {
    autosave();
    event.preventDefault();
    event.returnValue = '';
  }
});

async function load() {
  const r = await fetch(`/api/edit/${KIND}/${REF}`);
  const data = await r.json();
  if (!r.ok) {
    $('#ed-article').innerHTML = `<div class="ed-warn">${esc(data.error || 'Could not load the article.')}</div>`;
    $('#ed-status').textContent = '';
    return;
  }
  D = data.doc;
  IMAGES = data.images;
  blockers = data.blockers ?? [];
  SVG.clear();
  removed = [];
  chosen = null;
  dirty = false;
  $('#ed-dirty').classList.remove('on');
  const saved = data.autosave;
  const restore =
    saved &&
    (!saved.stale ||
      confirm(
        `You have edits autosaved at ${clock(saved.savedAt)}, but the article has changed since (another save, or a change on main). Restore your edits anyway?\n\nOK restores them; Cancel discards them.`,
      ));
  if (saved && !restore) await post(`/api/edit/${KIND}/${REF}/discard`);
  if (restore) {
    D = saved.state.doc;
    removed = saved.state.removed ?? [];
    chosen = saved.hero ?? null;
    dirty = true;
    $('#ed-dirty').classList.add('on');
    status(`Restored edits autosaved ${clock(saved.savedAt)} · not checked yet`);
  } else status('No unsaved changes');
  $('#ed-status').textContent =
    KIND === 'draft'
      ? `Draft #${REF} · ${data.status}${data.publishAt ? ` · publishes ${new Date(data.publishAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} IST` : ''}`
      : `Published article · edits ship as a PR`;
  document.title = `Edit: ${D.front.title}`;
  render();
  D.figures.forEach((_f, index) => scheduleFigure(index));
}
load();
