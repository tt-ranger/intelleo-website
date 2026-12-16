// Markdown, enough for paragraphs: links, bold, italic, code, lists, quotes.
import { esc } from './dom.js';

function inline(text) {
  return esc(text)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, t, u) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

export function md(text) {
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
