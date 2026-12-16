// Autosave: work in progress is kept on the desk (no checks, no cost); "Save and check" commits it.
import { post } from './api.js';
import { $, clock, status } from './dom.js';
import { renderRail } from './render.js';
import { KIND, REF, state } from './state.js';

function scheduleAutosave() {
  clearTimeout(state.autosaveTimer);
  status('Unsaved changes…');
  state.autosaveTimer = setTimeout(autosave, 1500);
}

export async function autosave() {
  state.autosaveTimer = null;
  if (!state.D) return;
  status('Saving…');
  state.autosaving = post(`/api/edit/${KIND}/${REF}/autosave`, {
    state: { doc: state.D, removed: state.removed },
    heroCandidate: state.chosen?.id ?? null,
  });
  try {
    const r = await state.autosaving;
    state.autosaveFailed = false;
    status(`Saved ${clock(r.savedAt)} · not checked yet`);
  } catch (error) {
    state.autosaveFailed = true;
    status(`Couldn't autosave: ${error.message}`, true);
  } finally {
    state.autosaving = null;
  }
}

export async function flushAutosave() {
  if (state.autosaveTimer) {
    clearTimeout(state.autosaveTimer);
    await autosave();
  } else if (state.autosaving) await state.autosaving.catch(() => {});
}

export function touch() {
  state.dirty = true;
  $('#ed-dirty').classList.add('on');
  renderRail();
  scheduleAutosave();
}
