/**
 * Where an editor document cites a source, and how to remove those citations. No imports: the desk serves this file
 * to the browser too (scripts/desk-editor.js), so the page and the server agree on what "cited" means.
 */
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Where a source is used: paragraphs that link to it, box items that cite it, figure items quoting it. Pass the
 * source itself when it has already been removed from `doc.sources`.
 */
export function citations(doc, url, source = doc.sources.find((s) => s.url === url)) {
  const link = new RegExp(`\\]\\(${escapeRegExp(url)}\\)`);
  const out = [];
  doc.blocks.forEach((block, index) => {
    if (block.type === 'para' && link.test(block.text)) out.push({ block: index, where: 'paragraph' });
    if (block.type === 'box' && doc.infoboxes[block.index]?.items.some((item) => item.source === url))
      out.push({ block: index, where: 'box' });
    if (
      block.type === 'figure' &&
      source &&
      doc.figures[block.index]?.items?.some((item) => item.sourceId === source.id)
    )
      out.push({ block: index, where: 'figure' });
  });
  return out;
}

/** Removes every citation of a source: links become plain text, box items lose their source, figure items lose their quote. */
export function unlink(doc, url, blockIndex = null, source = doc.sources.find((s) => s.url === url)) {
  const link = new RegExp(`\\[([^\\]]+)\\]\\(${escapeRegExp(url)}\\)`, 'g');
  doc.blocks.forEach((block, index) => {
    if (blockIndex !== null && index !== blockIndex) return;
    if (block.type === 'para') block.text = block.text.replace(link, '$1');
    if (block.type === 'box')
      doc.infoboxes[block.index]?.items.forEach((item) => {
        if (item.source === url) delete item.source;
      });
    if (block.type === 'figure' && source) {
      doc.figures[block.index]?.items?.forEach((item) => {
        if (item.sourceId === source.id) {
          item.sourceId = -1;
          item.excerpt = '';
        }
      });
    }
  });
  return doc;
}
