// Figures: live redraw as their data is edited.
import { post } from './api.js';
import { $, esc, toast } from './dom.js';
import { state, SVG } from './state.js';

const redraw = {};

export function scheduleFigure(index) {
  clearTimeout(redraw[index]);
  redraw[index] = setTimeout(async () => {
    try {
      const r = await post('/api/edit/figure', { figure: state.D.figures[index], sources: state.D.sources });
      SVG.set(index, r);
      const block = state.D.blocks.findIndex((b) => b.type === 'figure' && b.index === index);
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
