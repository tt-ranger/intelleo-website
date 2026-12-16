/**
 * Renders info boxes into an article body.
 *
 * Boxes are structured data in the article's frontmatter (`infoboxes`), so
 * the gate can validate them and the pipeline can fact-check them. The body
 * marks where each goes with a line containing only `{{box-N}}`. This plugin
 * replaces each marker with escaped HTML built from the data; nothing in a
 * box is ever interpreted as Markdown or HTML.
 */
const MARKER = /^\{\{box-(\d+)\}\}$/;

export const INFOBOX_LABELS = {
  tldr: 'In brief',
  metrics: 'By the numbers',
  steps: 'The steps',
  mythPairs: 'Belief vs evidence',
  verdict: 'Verdict',
  checklist: 'Checklist',
  callout: 'Note',
};

const escape = (value = '') =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function source(item) {
  if (!item.source) return '';
  let host;
  try {
    host = new URL(item.source).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
  return ` <a class="ib-src" href="${escape(item.source)}" rel="noopener nofollow">${escape(host)}</a>`;
}

function itemHtml(type, item) {
  switch (type) {
    case 'metrics':
      return `<li><span class="ib-value">${escape(item.value)}</span><span class="ib-label">${escape(item.text)}${source(item)}</span></li>`;
    case 'mythPairs':
      return (
        `<li><span class="ib-myth"><span class="ib-tag">Belief</span><s>${escape(item.label)}</s></span>` +
        `<span class="ib-fact"><span class="ib-tag">Evidence</span>${escape(item.text)}${source(item)}</span></li>`
      );
    case 'verdict':
      return `<li><span class="ib-when">${escape(item.label)}</span><span class="ib-pick">${escape(item.text)}</span></li>`;
    default:
      // One wrapper per item, so grid layouts (steps, checklist) get exactly two cells: marker and content.
      return `<li><span class="ib-body">${item.label ? `<strong>${escape(item.label)}</strong> ` : ''}${escape(item.text)}${source(item)}</span></li>`;
  }
}

export function renderInfobox(box) {
  const tag = box.type === 'steps' ? 'ol' : 'ul';
  const title = box.title || INFOBOX_LABELS[box.type] || 'Note';
  return (
    `<aside class="infobox ib-${escape(box.type)}" aria-label="${escape(title)}">` +
    `<span class="ib-k">${escape(title)}</span>` +
    `<${tag}>${box.items.map((item) => itemHtml(box.type, item)).join('')}</${tag}></aside>`
  );
}

export default function remarkInfoboxes() {
  return (tree, file) => {
    const boxes = file.data.astro?.frontmatter?.infoboxes ?? [];
    tree.children = tree.children.map((node) => {
      if (node.type !== 'paragraph' || node.children.length !== 1 || node.children[0].type !== 'text') return node;
      const marker = node.children[0].value.trim().match(MARKER);
      if (!marker) return node;
      const box = boxes[Number(marker[1]) - 1];
      // An unknown marker is dropped rather than shown; the quality gate rejects it before publishing.
      return box ? { type: 'html', value: renderInfobox(box) } : { type: 'html', value: '' };
    });
  };
}
