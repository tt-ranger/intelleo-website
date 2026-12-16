/** Serialization: figures placed in the body, frontmatter assembled, and the article Markdown and digest produced. */
import { stringify } from 'yaml';
import { hash } from '../store.mjs';
import { clean, FIELD_LENGTHS } from './common.mjs';

function slugFor(title, eventId) {
  const prefix = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64)
    .replace(/-$/, '');
  if (!prefix) throw new Error('Draft title cannot produce a URL slug.');
  return `${prefix}-${eventId.slice(0, 8)}`;
}

const FIGURE_MARKER = /\{\{figure-(\d+)\}\}/;

const safeText = (value) => clean(value).replace(/[[\]*_`<>]/g, '');

export const figureSrc = (slug, n) => `/images/editorial/${slug}-figure-${n}.webp`;

/** Replace {{figure-N}} marker lines with the rendered figure and its caption. */
export function placeFigures(body, figures, slug) {
  const lines = body.split('\n');
  const firstSection = lines.findIndex((line) => /^##\s/.test(line));
  const placed = new Set();
  const output = lines.map((line, index) => {
    if (!FIGURE_MARKER.test(line)) return line;
    const marker = line.trim().match(/^\{\{figure-(\d+)\}\}$/);
    if (!marker) throw new Error('Put each {{figure-N}} marker on a line of its own.');
    const n = Number(marker[1]);
    if (n < 1 || n > figures.length || placed.has(n)) {
      throw new Error('Use each {{figure-N}} marker exactly once, for N from 1 to the number of figures.');
    }
    if (firstSection < 0 || index < firstSection) {
      throw new Error('Place figures after the first section heading, next to the text they support.');
    }
    placed.add(n);
    const figure = figures[n - 1];
    // A paper's figure, reused or redrawn, carries its credit in the caption.
    const credit = figure.credit ? ` ${safeText(figure.credit)}` : '';
    return `\n![${safeText(figure.alt)}](${figureSrc(slug, n)})\n\n*Figure ${n}: ${safeText(figure.caption)}${credit}*\n`;
  });
  if (placed.size !== figures.length) throw new Error('Place every figure in the body with its {{figure-N}} marker.');
  return output.join('\n');
}

/** Digest over the article and every image it ships, so any change after review is detected. */
export function digestOf({ markdown, image, figures = [] }) {
  return hash(markdown + image + figures.map(({ src, image: data }) => src + data).join(''));
}

/** The credit record of every figure taken from a paper, for the gate: `{ src, credit, license, mode }`. */
export function figureCredits(figures = [], slug) {
  return figures
    .map(
      (figure, index) =>
        figure.credit && {
          src: figureSrc(slug, index + 1),
          credit: safeText(figure.credit),
          license: figure.license ?? 'unknown',
          mode: figure.kind === 'paper' ? 'reused' : 'redrawn',
        },
    )
    .filter(Boolean);
}

export function formatArticle(draft, brief, publishDate, { existing, correction, hero: heroMeta, mascot } = {}) {
  for (const [field, min, max] of FIELD_LENGTHS) {
    if (draft[field].length < min || draft[field].length > max || clean(draft[field]) !== draft[field]) {
      throw new Error(`Invalid article ${field}.`);
    }
  }
  if (!draft.body || draft.body.length > 25000) throw new Error('Invalid article body length.');
  const slug = existing?.slug ?? slugFor(draft.title, brief.eventId);
  const hero = { src: `/images/editorial/${slug}.webp`, ...heroMeta };
  const template = brief.template ?? existing?.data.template;
  // Legacy articles keep their shape; templated ones record template, title style, kicker and boxes.
  const shape = !template && existing?.data.shape;
  const headerStyle = brief.titleStyle ?? existing?.data.headerStyle;
  const data = {
    title: draft.title,
    ...(template && draft.kicker && { kicker: draft.kicker }),
    description: draft.description,
    answer: draft.answer,
    author: 'Intelleo Editorial',
    automated: true,
    format: brief.format,
    eventId: brief.eventId,
    cluster: brief.cluster,
    subject: brief.subject,
    ...(shape && { shape }),
    ...(template && { template }),
    ...(template && headerStyle && { headerStyle }),
    ...(draft.infoboxes?.length && { infoboxes: draft.infoboxes }),
    publishDate: existing?.data.publishDate ?? publishDate,
    tags: [...new Set(draft.tags.filter((tag) => /^[a-z0-9][a-z0-9-]{0,35}$/.test(tag)))].slice(0, 6),
    // A paper is cited with its arXiv ID and the version we read, since sections change between versions.
    sources: brief.sources.map(({ url, title, publisher, date, paper }) => ({
      url,
      title,
      publisher: paper ? `arXiv · ${paper.id}v${paper.version}` : publisher,
      date,
    })),
    hero,
    ...((brief.basis ?? existing?.data.basis) && { basis: brief.basis ?? existing.data.basis }),
    ...(figureCredits(draft.figures, slug).length && { figureCredits: figureCredits(draft.figures, slug) }),
    ...((mascot ?? existing?.data.mascot) && { mascot: mascot ?? existing.data.mascot }),
    ...(brief.format === 'news' && {
      newsHook: { headline: brief.lead.title, url: brief.lead.url, date: brief.eventAt },
    }),
    ...(correction && { updatedDate: publishDate, correction }),
  };
  const body = placeFigures(draft.body, draft.figures, slug).trim();
  return { slug, hero, markdown: `---\n${stringify(data)}---\n\n${body}\n` };
}

export function redateArtifact(draft, now = Date.now()) {
  const markdown = draft.markdown.replace(/^publishDate: .+$/m, `publishDate: ${new Date(now).toISOString()}`);
  return { ...draft, markdown, digest: digestOf({ ...draft, markdown }) };
}
