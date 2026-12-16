// The desk's article editor (browser side). Served as /js/editor.js by scripts/desk.mjs; the page is scripts/desk-editor.mjs.
import { citations, unlink } from '/js/doc-citations.mjs';
import { post } from './desk/client/api.js';
import { autosave, flushAutosave, touch } from './desk/client/autosave.js';
import { $, clock, esc, grow, status, toast } from './desk/client/dom.js';
import { scheduleFigure } from './desk/client/figures.js';
import { openFly, render, renderArticle, renderRail } from './desk/client/render.js';
import { addSource, generate } from './desk/client/sources.js';
import { KIND, REF, state, SVG } from './desk/client/state.js';

// ---- Events ----
document.addEventListener('input', (event) => {
  const el = event.target;
  if (el.tagName === 'TEXTAREA') grow(el);
  if (el.dataset.front) {
    state.D.front[el.dataset.front] = el.value;
    touch();
    return;
  }
  if (el.dataset.hero) {
    state.D.hero[el.dataset.hero] = el.value;
    touch();
    return;
  }
  if (el.dataset.block) {
    state.D.blocks[Number(el.dataset.block)].text = el.value;
    touch();
    return;
  }
  if (el.dataset.box !== undefined && el.dataset.k !== 'type' && el.dataset.k !== 'source') {
    const box = state.D.infoboxes[Number(el.dataset.box)];
    if (el.dataset.item === undefined) box[el.dataset.k] = el.value;
    else box.items[Number(el.dataset.item)][el.dataset.k] = el.value;
    touch();
    return;
  }
  if (el.dataset.fig !== undefined && el.tagName !== 'SELECT') {
    const index = Number(el.dataset.fig);
    const f = state.D.figures[index];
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
    const item = state.D.infoboxes[Number(el.dataset.box)].items[Number(el.dataset.item)];
    if (el.value) item.source = el.value;
    else delete item.source;
    touch();
    renderArticle();
  } else if (el.dataset.box !== undefined && el.dataset.k === 'type') {
    state.D.infoboxes[Number(el.dataset.box)].type = el.value;
    touch();
    renderArticle();
  } else if (el.dataset.fig !== undefined && el.dataset.k === 'sourceId') {
    state.D.figures[Number(el.dataset.fig)].items[Number(el.dataset.item)].sourceId =
      el.value === '' ? -1 : Number(el.value);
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
    area.value = state.D.blocks[i].text;
    view.replaceWith(area);
    grow(area);
    area.focus();
    area.addEventListener('input', () => {
      state.D.blocks[i].text = area.value;
      grow(area);
      touch();
    });
    area.addEventListener('blur', () => renderArticle());
    return;
  }
  if (t.dataset.move) {
    const i = Number(t.dataset.i);
    const j = i + Number(t.dataset.move);
    if (j < 0 || j >= state.D.blocks.length) return;
    [state.D.blocks[i], state.D.blocks[j]] = [state.D.blocks[j], state.D.blocks[i]];
    touch();
    renderArticle();
    return;
  }
  if (t.dataset.del !== undefined) {
    const block = state.D.blocks[Number(t.dataset.del)];
    if (block.type === 'figure' && !confirm('Remove this figure from the article?')) return;
    if (block.type === 'box' && !confirm('Remove this box?')) return;
    state.D.blocks.splice(Number(t.dataset.del), 1);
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
      state.D.infoboxes.push({ type: 'callout', items: [{ text: '' }] });
      block = { type: 'box', index: state.D.infoboxes.length - 1 };
    }
    state.D.blocks.splice(i, 0, block);
    touch();
    renderArticle();
    return;
  }
  if (t.dataset.additem !== undefined) {
    state.D.infoboxes[Number(t.dataset.additem)].items.push({ text: '' });
    touch();
    renderArticle();
    return;
  }
  if (t.dataset.delitem) {
    const [b, n] = t.dataset.delitem.split(':').map(Number);
    state.D.infoboxes[b].items.splice(n, 1);
    touch();
    renderArticle();
    return;
  }
  if (t.dataset.rmsrc !== undefined) {
    const source = state.D.sources[Number(t.dataset.rmsrc)];
    const used = citations(state.D, source.url).length;
    if (
      used &&
      !confirm(
        `${source.publisher} is cited in ${used} place${used > 1 ? 's' : ''}. Remove it? The places are flagged so you can unlink or rewrite them.`,
      )
    )
      return;
    state.D.sources.splice(Number(t.dataset.rmsrc), 1);
    state.removed.push(source);
    touch();
    render();
    return;
  }
  if (t.dataset.unlink !== undefined) {
    const source =
      state.removed.find((s) => s.url === t.dataset.url) ?? state.D.sources.find((s) => s.url === t.dataset.url);
    unlink(state.D, t.dataset.url, Number(t.dataset.unlink), source);
    touch();
    render();
    return;
  }
  if (t.dataset.unlinkall) {
    const source = state.removed.find((s) => s.url === t.dataset.unlinkall);
    unlink(state.D, source.url, null, source);
    touch();
    render();
    return;
  }
  if (t.dataset.fly !== undefined) {
    openFly(state.D.sources[Number(t.dataset.fly)]);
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
    state.chosen = state.candidate;
    state.D.hero.alt = state.candidate.alt;
    state.D.hero.credit = state.candidate.credit;
    touch();
    renderArticle();
    return;
  }
  if (t.id === 'ed-dropcand') {
    state.candidate = null;
    $('#ed-cand').innerHTML = '';
    return;
  }
  if (t.id === 'ed-undoimg') {
    state.chosen = null;
    touch();
    renderArticle();
    return;
  }
  if (t.id === 'ed-discard') {
    if (!confirm('Discard all edits made since the last "Save and check"?')) return;
    clearTimeout(state.autosaveTimer);
    state.autosaveTimer = null;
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

async function save(override = null) {
  const button = $('#ed-save');
  button.disabled = true;
  button.textContent = 'Checking…';
  await flushAutosave();
  try {
    const r = await post(`/api/edit/${KIND}/${REF}/save`, {
      doc: state.D,
      heroCandidate: state.chosen?.id ?? null,
      ...(override && { override }),
    });
    state.dirty = false;
    $('#ed-dirty').classList.remove('on');
    state.removed = [];
    state.chosen = null;
    state.candidate = null;
    clearTimeout(state.autosaveTimer);
    state.autosaveTimer = null;
    if (KIND === 'draft') {
      toast(
        r.facts.pass
          ? 'Saved. Fact-check passed; the preview is rebuilding.'
          : 'Saved, but the fact-check objects. See the objections on the right: fix them, or it publishes with errors at its slot.',
        9000,
      );
      await load();
    } else if (r.issues && r.issues.length) {
      state.blockers = r.issues;
      state.issues = [];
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
      state.blockers = error.data.blockers;
      state.issues = [];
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
  if (
    state.dirty &&
    !confirm('Markdown mode starts from the saved text; your unsaved box edits are dropped. Continue?')
  )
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
    clearTimeout(state.autosaveTimer);
    state.autosaveTimer = null;
    await post(`/api/edit/${KIND}/${REF}/discard`);
    $('#ed-rawdlg').close();
    state.dirty = false;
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
  if (state.autosaveTimer || state.autosaving || state.autosaveFailed) {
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
  state.D = data.doc;
  state.IMAGES = data.images;
  state.blockers = data.blockers ?? [];
  state.issues = data.issues ?? [];
  SVG.clear();
  state.removed = [];
  state.chosen = null;
  state.dirty = false;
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
    state.D = saved.state.doc;
    state.removed = saved.state.removed ?? [];
    state.chosen = saved.hero ?? null;
    state.dirty = true;
    $('#ed-dirty').classList.add('on');
    status(`Restored edits autosaved ${clock(saved.savedAt)} · not checked yet`);
  } else status('No unsaved changes');
  $('#ed-status').textContent =
    KIND === 'draft'
      ? `Draft #${REF} · ${data.status}${data.publishAt ? ` · publishes ${new Date(data.publishAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} IST` : ''}`
      : `Published article · edits ship as a PR`;
  document.title = `Edit: ${state.D.front.title}`;
  render();
  state.D.figures.forEach((_f, index) => scheduleFigure(index));
}

load();
