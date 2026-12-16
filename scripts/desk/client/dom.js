// Small DOM and formatting helpers.

export const $ = (s, root = document) => root.querySelector(s);

export const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

export function toast(text, ms = 6000) {
  const t = $('#ed-toast');
  t.textContent = text;
  t.style.display = 'block';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => {
    t.style.display = 'none';
  }, ms);
}

/** The autosave status beside the Save button. */
export function status(text, warn = false) {
  const el = $('#ed-saved');
  el.textContent = text;
  el.classList.toggle('warn', warn);
}

export const clock = (iso) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export const grow = (el) => {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
};

export const day = (iso) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
