/**
 * The desk's article editor: the article laid out as it will be published, every part in an editable box, with the
 * sources in a side rail. The page loads the site's own stylesheets (/site/*.css) so it looks like the live page;
 * its behaviour lives in scripts/desk-editor.js, served as /js/editor.js.
 */
export function editorPage(token) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="desk-token" content="${token}">
<title>Edit · Editor's desk</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=JetBrains+Mono:wght@400;500&family=Manrope:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="/site/tokens.css"><link rel="stylesheet" href="/site/article.css">
<style>
.ed-bar{position:sticky;top:0;z-index:20;display:flex;gap:12px;align-items:center;padding:10px 20px;background:rgba(11,15,26,.96);border-bottom:1px solid var(--line);font-size:14px}
.ed-bar a.back{color:var(--copper-bright);text-decoration:none}.ed-bar .st{color:var(--muted)}.ed-bar .sp{flex:1}
.ed-saved{color:var(--muted);font-size:12.5px}.ed-saved.warn{color:#F0907F}
.ed-dot{width:9px;height:9px;border-radius:50%;background:var(--copper);display:none}.ed-dot.on{display:inline-block}
.ed-btn{font:500 13px var(--body);padding:7px 13px;border-radius:6px;border:1px solid var(--line);background:var(--panel-2);color:var(--text);cursor:pointer}
.ed-btn:hover{border-color:var(--copper)}.ed-btn.primary{background:var(--copper);border-color:var(--copper);color:#16100A}.ed-btn:disabled{opacity:.5;cursor:wait}
.ed-btn.small{padding:3px 8px;font-size:12px}.ed-btn.danger:hover{border-color:#E0675A;color:#E0675A}
.ed-grid{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:28px;max-width:1240px;margin:0 auto;padding:0 20px}
@media(max-width:1000px){.ed-grid{grid-template-columns:1fr}}
.ed-grid .article{padding-top:32px}
.ed-f{width:100%;background:transparent;color:inherit;font:inherit;border:1px dashed transparent;border-radius:6px;padding:4px 6px;margin:-5px -7px;resize:none;overflow:hidden;display:block}
.ed-f:hover{border-color:var(--line)}.ed-f:focus{outline:none;border-color:var(--copper);background:rgba(224,147,90,.05)}
textarea.ed-f.h1{font:700 clamp(30px,4.6vw,46px)/1.15 var(--display);margin-bottom:12px}
input.ed-f.kicker{font-family:var(--mono);font-size:13px;letter-spacing:.06em;color:var(--copper-bright)}
.ed-label{font:11px/1 var(--mono);text-transform:uppercase;letter-spacing:.1em;color:var(--muted);margin:14px 0 6px;display:block}
.ed-desc{color:var(--muted);font-size:15px}
.ed-block{position:relative;border-radius:8px;margin-left:-12px;margin-right:-12px;padding:4px 12px}
.ed-block:hover{background:rgba(255,255,255,.015)}.ed-block:hover>.ed-tools{opacity:1}
.ed-tools{position:absolute;right:-6px;top:-12px;display:flex;gap:3px;opacity:0;transition:opacity .15s;z-index:3}
.ed-tools button{font:12px var(--mono);background:var(--panel);color:var(--muted);border:1px solid var(--line);border-radius:4px;padding:1px 6px;cursor:pointer}
.ed-tools button:hover{color:var(--copper-bright);border-color:var(--copper)}
.ed-block.flag{box-shadow:inset 3px 0 0 #E0675A;background:rgba(224,103,90,.06)}
.ed-flag{font-size:12.5px;color:#F0907F;margin-top:6px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.ed-view{cursor:text;min-height:1.6em}.ed-view:empty::before{content:"Empty paragraph: click to write";color:var(--muted)}
.ed-md{width:100%;min-height:90px;background:var(--panel-2);color:var(--text);border:1px solid var(--copper);border-radius:8px;padding:10px 12px;font:14px/1.6 var(--mono);resize:vertical}
.prose h2 .ed-f{font:inherit}
.ed-add{display:flex;gap:6px;justify-content:center;opacity:0;height:14px;transition:opacity .15s}.ed-add:hover,.ed-block:hover+.ed-add{opacity:1}
.ed-add button{font:11px var(--mono);background:none;border:1px dashed var(--line);color:var(--muted);border-radius:4px;padding:0 8px;cursor:pointer}
.ed-add button:hover{color:var(--copper-bright);border-color:var(--copper)}
/* Grid and flex items default to their content's width; a long source title would widen the tile past its column. */
.infobox li,.infobox .ed-item,.infobox .ed-item .fields{min-width:0}
.infobox .ed-item{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:start}
.infobox .ed-item .fields{display:flex;flex-direction:column;gap:4px}
.ed-in{width:100%;font:inherit;font-size:14px;background:rgba(0,0,0,.18);color:inherit;border:1px solid transparent;border-radius:5px;padding:4px 7px}
.ed-in:focus{outline:none;border-color:var(--copper)}.ed-in.lbl{font-weight:700}.ed-in.val{font:700 18px var(--display);width:140px}
select.ed-in{font-size:12.5px;color:var(--muted)}
.infobox .ed-in{background:transparent;border-color:transparent;color:inherit}.infobox .ed-in:hover{border-color:var(--line)}.infobox .ed-in:focus{border-color:var(--copper);background:rgba(224,147,90,.06)}
.ed-in{resize:none}.infobox input.ib-k,.infobox input.ib-k::placeholder{color:var(--ib-accent);font-family:var(--mono);font-size:11px;letter-spacing:.14em;text-transform:uppercase}:root{color-scheme:dark}select.ed-in option{background:var(--panel);color:var(--text)}
.infobox select.ed-in{width:100%;min-width:0;text-overflow:ellipsis;font-size:11.5px;opacity:.7;padding:1px 4px}
.ed-boxbar{display:flex;gap:8px;align-items:center;margin-top:10px;font-size:12px;color:var(--muted)}
.ed-fig{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px;margin:24px 0}
.ed-fig .svg svg{width:100%;height:auto;display:block;border-radius:8px}
.ed-fig .problem{color:#F0907F;font-size:13px;margin:8px 0}
.ed-fig details{margin-top:10px}.ed-fig summary{cursor:pointer;color:var(--copper-bright);font-size:13px}
.ed-fig .row{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px;padding:8px 0;border-top:1px solid var(--line)}
.ed-fig label{font:10.5px var(--mono);color:var(--muted);text-transform:uppercase;letter-spacing:.06em;display:flex;flex-direction:column;gap:3px}
.ed-hero-tools{display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap}
.ed-gen{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px;margin-top:10px}
.ed-gen textarea{width:100%;min-height:80px;background:var(--panel-2);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:10px;font:14px/1.5 var(--body)}
.ed-cand{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}.ed-cand img{width:100%;border-radius:8px;border:2px solid var(--copper)}
.ed-cand .old img{border-color:var(--line);opacity:.7}.ed-cand span{font:11px var(--mono);color:var(--muted)}
.ed-rail{position:sticky;top:64px;align-self:start;max-height:calc(100vh - 80px);overflow:auto;padding:28px 0 40px}
.ed-card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px;margin-bottom:14px}
.ed-card h3{font:600 13px var(--mono);text-transform:uppercase;letter-spacing:.1em;color:var(--copper);margin-bottom:10px}
.ed-src{display:grid;grid-template-columns:1fr auto;gap:6px;padding:9px 0;border-top:1px solid var(--line);font-size:13.5px}
.ed-src:first-of-type{border-top:0}.ed-src .t{cursor:pointer;font-weight:600;line-height:1.35}.ed-src .t:hover{color:var(--copper-bright)}
.ed-src .m{color:var(--muted);font-size:12px;margin-top:3px;display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.ed-tag{font:10px/1 var(--mono);text-transform:uppercase;letter-spacing:.06em;padding:3px 5px;border-radius:4px;border:1px solid var(--line)}
.ed-tag.primary{color:var(--signal);border-color:var(--signal)}.ed-tag.lead{color:var(--copper);border-color:var(--copper)}
.ed-x{background:none;border:1px solid var(--line);color:var(--muted);border-radius:5px;width:26px;height:26px;cursor:pointer;font-size:14px}
.ed-x:hover{color:#E0675A;border-color:#E0675A}
.ed-addsrc{display:flex;gap:6px;margin-top:12px}.ed-addsrc input[type=url]{flex:1;min-width:0}
.ed-rules{list-style:none;font-size:12.5px;margin-top:10px}.ed-rules li::before{content:"✗ ";color:#E0675A}.ed-rules li.ok::before{content:"✓ ";color:#7ED6A0}
.ed-warn{background:#2A1716;border:1px solid #5A2A26;border-radius:8px;padding:10px 12px;font-size:13px;margin-top:10px}
.ed-warn ul{padding-left:18px;margin-top:6px}
.ed-fly{position:fixed;top:0;right:0;bottom:0;width:min(460px,100vw);background:var(--panel);border-left:1px solid var(--line);z-index:30;transform:translateX(100%);transition:transform .2s;overflow:auto;padding:22px;box-shadow:-20px 0 40px rgba(0,0,0,.4)}
.ed-fly.open{transform:none}.ed-fly blockquote.hit{border-left-color:#7ED6A0;background:rgba(126,214,160,.07)}
.ed-tag.coh.ok{color:#7ED6A0;border-color:#7ED6A0}.ed-tag.coh.bad{color:#F0907F;border-color:#F0907F}
.ed-ground{font:11.5px var(--mono);color:var(--muted);margin-top:4px}.ed-ground.ok{color:#7ED6A0}.ed-ground.bad{color:#F0907F}.ed-fly h4{font:600 18px/1.3 var(--display);margin:8px 0}
.ed-fly blockquote{border-left:2px solid var(--copper);padding:4px 0 4px 12px;margin:12px 0;font-size:14px;color:#C9CEDC}
.ed-fly .note{font-size:12px;color:var(--muted);margin-top:6px}.ed-fly a{color:var(--copper-bright)}
#ed-toast{position:fixed;bottom:18px;left:50%;transform:translateX(-50%);max-width:560px;background:var(--panel);border:1px solid var(--copper);border-radius:8px;padding:12px 16px;display:none;z-index:40;font-size:14px}
dialog.ed-raw{width:min(1000px,96vw);height:min(86vh,900px);background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:12px;padding:16px}
dialog.ed-raw::backdrop{background:rgba(0,0,0,.6)}dialog.ed-raw form{display:flex;flex-direction:column;height:100%;gap:10px}
dialog.ed-raw textarea{flex:1;background:var(--panel-2);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:14px;font:13px/1.5 var(--mono);resize:none}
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
