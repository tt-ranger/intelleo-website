/**
 * arXiv papers, read in full. A paper's metadata (title, date, abstract, latest version, licence) comes from its
 * abstract page and its text from arXiv's HTML rendering (arxiv.org/html/<id>): paragraphs, section headings, figure
 * and table captions and table rows, without the bibliography. A paper with no HTML rendering is left out: an abstract
 * alone is too thin to write from.
 *
 * arXiv asks crawlers to wait 15 seconds between requests (robots.txt Crawl-delay) and disallows its export mirror, so
 * every request goes to arxiv.org through one queue. The text is kept privately for research; articles link to the
 * abstract page and quote briefly (see the writer's rules in article.mjs). arXiv's bulk S3 data is updated monthly
 * and packaged in ~500 MB archives, so it does not suit a daily news pipeline.
 */
import { load } from 'cheerio';
import { hash } from './store.mjs';

export const CRAWL_DELAY_MS = 15_000;
// A safety bound on one paper's stored text; a paper is typically 50–150k characters.
const MAX_PAPER_CHARS = 400_000;
const ID = /^(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})(v\d+)?$/i;
const RESULTS = /result|experiment|evaluat|benchmark|ablation|finding|conclu|limitation|discussion/i;

const compact = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

/** The arXiv ID (without version) of an arXiv abstract, PDF or HTML URL or a Hugging Face paper page, else null. */
export function arxivId(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  const path = host === 'arxiv.org' || host === 'export.arxiv.org'
    ? url.pathname.match(/^\/(?:abs|pdf|html)\/(.+?)(?:\.pdf)?\/?$/i)?.[1]
    : host === 'huggingface.co' ? url.pathname.match(/^\/papers\/(.+?)\/?$/)?.[1] : null;
  return path?.match(ID)?.[1] ?? null;
}

export const arxivAbsUrl = (id) => `https://arxiv.org/abs/${id}`;

/** The licence named by an abstract page's licence link: `cc-by`, `cc-by-nc-sa`, …, `cc0`, or `arxiv` (the default). */
export function licenseOf(href = '') {
  if (/creativecommons\.org\/publicdomain\/zero/i.test(href)) return 'cc0';
  const cc = href.match(/creativecommons\.org\/licenses\/([a-z-]+)\//i);
  return cc ? `cc-${cc[1].toLowerCase()}` : 'arxiv';
}

/** How a licence reads to the writer. */
export function licenseLabel(license) {
  if (license === 'arxiv') return "arXiv's default licence: the authors keep all rights; quote briefly and summarise";
  if (license === 'cc0') return 'CC0 (public domain dedication); still quote briefly and credit the authors';
  return `${license.replace(/^cc-/, 'CC ').toUpperCase()}: credit the authors; still quote briefly`;
}

/** The abstract page's metadata: `{ id, title, date, abstract, version, license }`, or null when it is not a paper. */
export function parseAbstractPage(html, now = Date.now()) {
  const $ = load(html);
  const meta = (name) => compact($(`meta[name="${name}"]`).first().attr('content'));
  const id = meta('citation_arxiv_id').match(ID)?.[1];
  const title = meta('citation_title');
  if (!id || title.length < 10) return null;
  const [year, month, day] = meta('citation_date').split('/').map(Number);
  const time = Date.UTC(year, (month || 1) - 1, day || 1);
  const versions = [...$('.submission-history').text().matchAll(/\[v(\d+)\]/g)].map((match) => Number(match[1]));
  const href = $('.abs-license a[href], a[href*="creativecommons.org"], a[href*="arxiv.org/licenses"]').first().attr('href') ?? '';
  return {
    id, title, abstract: meta('citation_abstract'),
    date: year && Number.isFinite(time) && time <= now ? new Date(time).toISOString() : null,
    version: versions.length ? Math.max(...versions) : 1, license: licenseOf(href),
  };
}

const SYMBOLS = [
  [/\\%/g, '%'], [/\\bullet/g, '•'], [/\\times/g, '×'], [/\\pm/g, '±'], [/\\(leq|le)\b/g, '≤'], [/\\(geq|ge)\b/g, '≥'],
  [/\\approx/g, '≈'], [/\\sim/g, '~'], [/\\(to|rightarrow)\b/g, '→'], [/\\cdot/g, '·'], [/\\(checkmark|ding\{51\})/g, '✓'],
  [/\\(mathrm|text|textbf|mathbf|operatorname|textit|mathit)\s*\{([^{}]*)\}/g, '$2'], [/\\[,;!: ]/g, ' '],
];

/** A formula's LaTeX made readable inline: common symbols as characters, wrappers and braces dropped. */
export function mathText(alttext = '') {
  let text = alttext;
  for (const [pattern, replacement] of SYMBOLS) text = text.replace(pattern, replacement);
  return compact(text.replace(/[{}]/g, '').replace(/\\(?=[A-Za-z])/g, ''));
}

/**
 * The text of arXiv's HTML rendering of a paper, in reading order: section headings, paragraphs, captions and table
 * rows (cells joined with " | "), without the bibliography, author block or navigation. Returns
 * `{ passages, sections }`, `sections[i]` naming the section of `passages[i]`; null when the page has no paper body.
 */
export function parsePaperHtml(html) {
  const $ = load(html);
  const root = $('article.ltx_document').first();
  if (!root.length) return null;
  // The abstract comes from the abstract page's metadata; the bibliography and author block are not evidence.
  root.find('script, style, nav, .ltx_abstract, .ltx_bibliography, .ltx_authors, .ltx_dates, .ltx_page_footer').remove();
  // replaceWith parses HTML, so a formula's text is escaped ("a<b" stays text).
  const escape = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  root.find('math').each((_index, node) => { $(node).replaceWith(escape(mathText($(node).attr('alttext')))); });
  const passages = [];
  const sections = [];
  let section = '';
  let size = 0;
  let truncated = false;
  for (const node of root.find('h2, h3, h4, p, figcaption, tr').toArray()) {
    const element = $(node);
    if (node.tagName !== 'tr' && element.parents('figcaption, table').length) continue;
    let line;
    if (node.tagName === 'tr') {
      const cells = element.children('td, th').toArray().map((cell) => compact($(cell).text()));
      if (cells.filter(Boolean).length < 2) continue;
      line = cells.join(' | ');
    } else {
      line = compact(element.text());
      if (node.tagName === 'h2') section = line;
      if (!line || (node.tagName === 'p' && line.length < 40)) continue;
    }
    if (size + line.length > MAX_PAPER_CHARS) {
      truncated = true;
      break;
    }
    passages.push(line);
    sections.push(section);
    size += line.length;
  }
  return passages.length ? { passages, sections, truncated } : null;
}

/**
 * The ten excerpts the source scorer reads: the abstract, the opening paragraphs of the results, evaluation,
 * conclusion and limitations sections (where a paper's evidence is), then the introduction.
 */
export function paperExcerpts(abstract, { passages, sections }) {
  const paragraphs = passages.map((text, index) => ({ text, section: sections[index] }))
    .filter(({ text }) => text.length >= 80 && !text.includes(' | '));
  const firstOf = (rows, perSection) => {
    const seen = new Map();
    return rows.filter(({ section }) => {
      seen.set(section, (seen.get(section) ?? 0) + 1);
      return seen.get(section) <= perSection;
    }).map(({ text }) => text);
  };
  const evidence = firstOf(paragraphs.filter(({ section }) => RESULTS.test(section)), 2);
  const opening = paragraphs.filter(({ section }) => !RESULTS.test(section)).map(({ text }) => text);
  return [...new Set([abstract, ...evidence, ...opening].filter((text) => compact(text).length >= 40))]
    .slice(0, 10).map((text) => text.slice(0, 380));
}

/** One request at a time to arXiv, each starting at least `delay` ms after the previous one started. */
export function requestQueue(delay = CRAWL_DELAY_MS, { clock = Date.now, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
  let chain = Promise.resolve();
  let last = -Infinity;
  return (task) => {
    const result = chain.then(async () => {
      const wait = last + delay - clock();
      if (wait > 0) await sleep(wait);
      last = clock();
      return task();
    });
    chain = result.catch(() => {});
    return result;
  };
}

const arxivQueue = requestQueue();

/**
 * Reads a paper in full: its abstract page, then its HTML rendering, both through the arXiv queue. Returns a source
 * in the shape `extractPublisher` returns, plus `paper: { id, version, license }`; null when either page is missing
 * or not a paper (no HTML rendering means the paper is left out).
 */
export async function fetchArxivPaper(id, { hint = {}, now = Date.now(), get, permitted, queue = arxivQueue, log = console.log }) {
  const absUrl = arxivAbsUrl(id);
  const htmlUrl = `https://arxiv.org/html/${id}`;
  if (!await permitted(absUrl) || !await permitted(htmlUrl)) return null;
  const page = async (url, limit) => {
    const response = await queue(() => get(url, { limit }));
    return response.ok && response.headers.get('content-type')?.includes('text/html') ? response.text() : null;
  };
  const absHtml = await page(absUrl, 1_500_000);
  const meta = absHtml && parseAbstractPage(absHtml, now);
  if (!meta) return null;
  const bodyHtml = await page(htmlUrl, 20_000_000);
  const paper = bodyHtml && parsePaperHtml(bodyHtml);
  if (!paper) {
    log(JSON.stringify({ arxiv: id, skipped: 'no full text (no HTML rendering)' }));
    return null;
  }
  if (paper.truncated) log(JSON.stringify({ arxiv: id, note: `full text cut at ${MAX_PAPER_CHARS} characters` }));
  const passages = [...new Set([meta.abstract, ...paper.passages].filter(Boolean))];
  return {
    url: absUrl, title: meta.title.slice(0, 240), publisher: 'arXiv', date: meta.date ?? hint.date ?? null, lang: 'en', type: 'primary',
    hash: hash(passages.join('\n').slice(0, 12000)),
    excerpts: paperExcerpts(meta.abstract, paper),
    passages,
    paper: { id, version: meta.version, license: meta.license },
  };
}
