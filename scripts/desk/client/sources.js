// Adding a source by URL, and a new hero image from the image clients.
import { post } from './api.js';
import { touch } from './autosave.js';
import { $, esc, toast } from './dom.js';
import { openFly, render } from './render.js';
import { state } from './state.js';

export async function addSource(button) {
  const url = $('#ed-url').value.trim();
  if (state.D.sources.some((s) => s.url === url)) {
    toast('That source is already in the list.');
    return;
  }
  button.disabled = true;
  button.textContent = 'Fetching…';
  try {
    const { source } = await post('/api/edit/source', { url, primary: $('#ed-primary').checked });
    const id = Math.max(0, ...state.D.sources.map((s) => s.id), ...state.removed.map((s) => s.id)) + 1;
    state.D.sources.push({ ...source, id });
    state.removed = state.removed.filter((s) => s.url !== source.url);
    touch();
    render();
    openFly(state.D.sources.at(-1));
    toast('Added. Cite it in the text with a link; the fact-check reads its stored passages.');
  } catch (error) {
    toast(error.message, 9000);
  } finally {
    button.disabled = false;
    button.textContent = 'Add';
  }
}

export async function generate(button) {
  const instructions = $('#ed-instr').value;
  const style = document.querySelector('input[name="style"]:checked').value;
  button.disabled = true;
  button.textContent = 'Generating…';
  $('#ed-cand').innerHTML =
    '<p class="muted" style="margin-top:10px;font-size:13px">Drawing and checking the image (text, logos, anatomy). Up to a minute…</p>';
  try {
    state.candidate = await post('/api/edit/hero', { instructions, style });
    $('#ed-cand').innerHTML =
      `<div class="ed-cand"><div class="old"><span>Current</span><img src="${state.chosen ? state.chosen.preview : state.IMAGES.hero}"></div><div><span>New</span><img src="${state.candidate.preview}"></div></div>
      <div class="ed-hero-tools"><button class="ed-btn primary" id="ed-usecand">Use the new image</button><button class="ed-btn" id="ed-dropcand">Discard</button><span class="muted" style="font-size:12px">Or change the instructions and generate again.</span></div>`;
  } catch (error) {
    $('#ed-cand').innerHTML = `<div class="ed-warn">${esc(error.message)}</div>`;
  } finally {
    button.disabled = false;
    button.textContent = 'Generate';
  }
}
