// Rendering the article and the side rail from the editor document.
import { citations } from '/js/doc-citations.mjs';
import { $, day, esc, grow } from './dom.js';
import { md } from './markdown.js';
import { KIND, state, SVG } from './state.js';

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

// ---- Citations of removed sources ----
function flags() {
  const out = new Map();
  for (const source of state.removed) {
    for (const { block } of citations(state.D, source.url, source)) out.set(block, [...(out.get(block) ?? []), source]);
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
  `<option value="">no source</option>${state.D.sources.map((s) => `<option value="${esc(by === 'url' ? s.url : s.id)}" ${String(by === 'url' ? s.url : s.id) === String(selected) ? 'selected' : ''}>${esc(s.publisher)}: ${esc(s.title.slice(0, 50))}</option>`).join('')}`;

function boxHtml(block) {
  const box = state.D.infoboxes[block.index];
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
  const f = state.D.figures[block.index];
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
  return `<div class="ed-fig"><div class="svg">${shown?.svg ?? (state.IMAGES.figures?.[block.index] ? `<img src="${state.IMAGES.figures[block.index]}" style="width:100%;border-radius:8px">` : '')}</div>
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
  const r = state.D.check?.roles?.[source.url];
  if (!r) return '';
  return `<span class="ed-tag coh ok" title="${esc(r.use)}">${esc(r.role)}</span><span title="Facts current as of">as of ${esc(r.asOf)}</span>${r.found && r.found !== 'hero' ? `<span>via ${esc(r.found)}</span>` : ''}`;
}

function coherenceTag(source) {
  const c = state.D.check?.coherence?.[source.url];
  if (!c) return '';
  const [label, tone] = COHERENCE[c.score] ?? ['?', ''];
  return `<span class="ed-tag coh ${tone}" title="${esc(c.reason)}">${label}${c.added ? ' · added' : ''}</span>`;
}

/** The grounding entry for the n-th paragraph: matched by its opening text, else by position. */
function groundingFor(block, n) {
  const list = state.D.check?.grounding ?? [];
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
    const n = state.D.blocks.slice(0, i).filter((b) => b.type === 'para').length;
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
  if (!state.D.hero) return '<p class="muted">This article has no header image.</p>';
  const src = state.chosen ? state.chosen.preview : state.IMAGES.hero;
  return `<figure class="article-hero"><img src="${src}" alt="${esc(state.D.hero.alt)}" width="1200" height="630">
    <figcaption><input class="ed-f muted" data-hero="credit" value="${esc(state.D.hero.credit)}"></figcaption></figure>
    <label class="ed-label">Alt text</label><textarea class="ed-f ed-desc" rows="1" data-hero="alt">${esc(state.D.hero.alt)}</textarea>
    <div class="ed-hero-tools"><button class="ed-btn" id="ed-newimg">New image…</button>${state.chosen ? '<span class="muted" style="font-size:13px">New image chosen; it is saved with the article.</span> <button class="ed-btn small" id="ed-undoimg">Keep the old one</button>' : ''}</div>
    <div class="ed-gen" id="ed-gen" hidden>
      <textarea id="ed-instr" placeholder="Describe the scene: who is there, what they are doing, where, the light. E.g. Two engineers at a sunlit workbench hand a colleague the one folder she needs."></textarea>
      <p class="muted" style="font-size:12px;margin-top:4px">Images with any writing are rejected, so leave out signs, labels, lists, screens and notes.</p>
      <div class="ed-hero-tools"><label class="muted" style="font-size:13px"><input type="radio" name="style" value="people" checked> People (photo)</label>
      <label class="muted" style="font-size:13px"><input type="radio" name="style" value="intelleo"> Intelleo the lion</label>
      <span class="sp" style="flex:1"></span><span class="muted" style="font-size:12px">≈ $0.01–0.03, up to a minute</span><button class="ed-btn primary" id="ed-generate">Generate</button></div>
      <div id="ed-cand"></div></div>`;
}

// Severity first, then class: "high · factual". Issues stored before they were classified show as plain text.
const SEVERITY_COLOUR = { high: '#E2725B', medium: '#E0B04A', low: '#8FA3BF' };
function issueItems() {
  if (!state.issues.length) return state.blockers.map((b) => `<li>${esc(b)}</li>`).join('');
  return state.issues
    .map(
      (issue) =>
        `<li><span style="font:600 11px var(--mono);color:${SEVERITY_COLOUR[issue.severity] ?? 'inherit'};text-transform:uppercase">${esc(issue.severity)} · ${esc(issue.class)}</span> ${esc(issue.text)}</li>`,
    )
    .join('');
}

export function renderArticle() {
  const f = flags();
  $('#ed-article').innerHTML = `
    <nav class="article-meta">${esc(state.D.meta.template ?? '')}${state.D.meta.cluster ? ` · ${esc(state.D.meta.cluster)}` : ''}</nav>
    ${field('input', 'kicker', 'kicker', state.D.front.kicker, 'Kicker: a short line above the title')}
    ${field('textarea', 'h1', 'title', state.D.front.title, 'Title')}
    <label class="ed-label">Description (search and social snippet)</label>${field('textarea', 'ed-desc', 'description', state.D.front.description)}
    <div class="article-meta" style="margin-top:14px"><time>${day(state.D.meta.publishDate)}</time><span>Intelleo Editorial</span></div>
    ${heroHtml()}
    <div class="answer"><span class="k">In short</span>${field('textarea', '', 'answer', state.D.front.answer)}</div>
    <div class="prose">${adder(0)}${state.D.blocks.map((b, i) => blockHtml(b, i, f.get(i))).join('')}</div>`;
  document.querySelectorAll('#ed-article textarea').forEach(grow);
}

function rules() {
  const n = state.D.sources.length;
  return [
    [n >= 3 && n <= 6, `three to six sources (${n})`],
    [
      state.D.sources.some((s) => s.kind === 'primary') || state.D.sources.every((s) => !s.kind),
      'at least one primary source',
    ],
    [new Set(state.D.sources.map((s) => (s.publisher || '').toLowerCase())).size >= 2, 'two or more publishers'],
    [
      state.D.front.title.length >= 10 && state.D.front.title.length <= 60,
      `title 10–60 characters (${state.D.front.title.length})`,
    ],
    [
      state.D.front.description.length >= 50 && state.D.front.description.length <= 155,
      `description 50–155 characters (${state.D.front.description.length})`,
    ],
  ];
}

export function renderRail() {
  const f = flags();
  const stillCited = state.removed.map((s) => [s, citations(state.D, s.url, s).length]).filter(([, n]) => n);
  const question = state.D.check?.centralQuestion
    ? `<div class="ed-card"><h3>Central question</h3><p style="font-size:14.5px;line-height:1.5">${esc(state.D.check.centralQuestion)}</p>
       <p class="muted" style="font-size:12px;margin-top:6px">Every source must address it; every paragraph should rest on them.</p></div>`
    : `<div class="ed-card"><h3>Central question</h3><p class="muted" style="font-size:13px">This article was planned before central questions were required, so its sources were not checked for coherence.</p></div>`;
  const hero = state.D.check?.hero;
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
  const fixedGaps = state.D.check?.resolved ?? [],
    openGaps = state.D.check?.open ?? [],
    limits = state.D.check?.limits ?? state.D.check?.gaps ?? [];
  const composer =
    state.D.check?.notes?.length ||
    fixedGaps.length ||
    openGaps.length ||
    limits.length ||
    state.D.check?.dropped?.length
      ? `<div class="ed-card"><h3>Composer</h3>
    ${state.D.check.notes.length ? `<ul class="ed-rules" style="list-style:disc;padding-left:16px">${state.D.check.notes.map((n) => `<li class="ok" style="list-style:disc">${esc(n)}</li>`).join('')}</ul>` : ''}
    ${list(
      'Fixed by the composer:',
      fixedGaps.map(({ gap, how }) => `${esc(gap)} <span class="muted">(${esc(how)})</span>`),
    )}
    ${list('Open, to fix later:', openGaps.map(esc), ';color:#F0907F')}
    ${list('Limits the article respects:', limits.map(esc))}
    ${state.D.check.dropped.length ? `<p class="muted" style="font-size:12px;margin-top:8px">Left out:</p><ul style="font-size:12.5px;padding-left:16px">${state.D.check.dropped.map((d) => `<li>${esc(d.publisher)}: ${esc(d.reason)}</li>`).join('')}</ul>` : ''}</div>`
      : '';
  $('#ed-rail').innerHTML = `${question}${heroCard}${composer}<div class="ed-card"><h3>Sources</h3>
    ${
      state.D.sources
        .map(
          (s, n) => `<div class="ed-src"><div><div class="t" data-fly="${n}">${esc(s.title)}</div>
      <div class="m"><span>${esc(s.publisher)}</span><span>${day(s.date)}</span>${s.kind ? `<span class="ed-tag ${s.kind === 'primary' ? 'primary' : ''}">${esc(s.kind)}</span>` : ''}${s.lead ? '<span class="ed-tag lead">lead</span>' : ''}${coherenceTag(s)}${roleTag(s)}
      <span>${citations(state.D, s.url).length} cited</span></div></div>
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
      state.blockers.length
        ? `<div class="ed-card"><h3>${KIND === 'draft' ? 'Fact-check objections' : 'Open issues (published with errors)'}</h3><div class="ed-warn" style="margin:0"><ul>${issueItems()}</ul></div>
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

export function openFly(source) {
  const used = citations(state.D, source.url);
  $('#ed-fly').innerHTML = `<button class="ed-btn small" id="ed-flyclose">Close ✕</button>
    <h4>${esc(source.title)}</h4><div class="muted" style="font-size:13px">${esc(source.publisher)} · ${day(source.date)} ${source.kind ? `· ${esc(source.kind)}` : ''}</div>
    <p style="margin-top:8px"><a href="${esc(source.url)}" target="_blank" rel="noopener">Open the original ↗</a></p>
    ${used.length ? `<p class="note">Cited in: ${used.map((u) => `<a href="#b${u.block}" data-goto="${u.block}">${u.where} ↓</a>`).join(', ')}</p>` : '<p class="note">Not cited in the article yet.</p>'}
    ${state.D.check?.coherence?.[source.url] ? `<p class="note"><strong>Why it's here:</strong> ${esc(state.D.check.coherence[source.url].reason)}</p>` : ''}
    <p class="note">Stored passages: the text the writer and fact-check read, not the whole page. The highlighted one shows it addresses the central question.</p>
    ${
      source.excerpts.length
        ? source.excerpts
            .map((e) => {
              const quote = state.D.check?.coherence?.[source.url]?.quote;
              const hit = quote && e.replace(/\s+/g, ' ').includes(quote.replace(/\s+/g, ' ').trim());
              return `<blockquote${hit ? ' class="hit"' : ''}>${esc(e)}</blockquote>`;
            })
            .join('')
        : '<p class="muted" style="margin-top:12px">No stored text for this source.</p>'
    }`;
  $('#ed-fly').classList.add('open');
}

export function render() {
  renderArticle();
  renderRail();
}
