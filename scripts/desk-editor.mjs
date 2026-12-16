/**
 * The desk's article editor: the article laid out as it will be published, every part in an editable box, with the
 * sources in a side rail. The page loads the site's own stylesheets (/site/*.css) so it looks like the live page;
 * its behaviour lives in scripts/desk-editor.js, served as /js/editor.js, and its own styles in
 * scripts/desk/styles/editor.css.
 */
import { readFileSync } from 'node:fs';

const editorStyles = () => readFileSync(new URL('./desk/styles/editor.css', import.meta.url), 'utf8').trimEnd();

export function editorPage(token) {
  const stylesheet = editorStyles();
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="desk-token" content="${token}">
<title>Edit · Editor's desk</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=JetBrains+Mono:wght@400;500&family=Manrope:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="/site/tokens.css"><link rel="stylesheet" href="/site/article.css">
<style>
${stylesheet}
</style></head>
<body>
<header class="ed-bar"><a class="back" href="/">← Articles</a><span class="st" id="ed-status">Loading…</span><span class="sp"></span>
<span class="ed-saved" id="ed-saved"></span><span class="ed-dot" id="ed-dirty" title="Edits not yet checked and saved"></span>
<button class="ed-btn" id="ed-discard" title="Throw away edits since the last Save and check">Discard edits</button>
<button class="ed-btn" id="ed-raw">Markdown</button><button class="ed-btn primary" id="ed-save">Save and check</button></header>
<div class="ed-grid">
 <main class="article"><div class="article-inner" id="ed-article"></div></main>
 <aside class="ed-rail" id="ed-rail"></aside>
</div>
<aside class="ed-fly" id="ed-fly"></aside>
<dialog class="ed-raw" id="ed-rawdlg"><form method="dialog">
 <strong>Markdown (frontmatter and body)</strong><textarea id="ed-rawtext" spellcheck="true"></textarea>
 <div style="display:flex;justify-content:space-between;align-items:center"><span style="color:var(--muted);font-size:13px">Saving here replaces the whole article text; it is checked the same way.</span>
 <span><button class="ed-btn" value="cancel">Cancel</button> <button class="ed-btn primary" id="ed-rawsave" value="default">Save Markdown</button></span></div>
</form></dialog>
<div id="ed-toast"></div>
<script type="module" src="/js/editor.js"></script>
</body></html>`;
}
