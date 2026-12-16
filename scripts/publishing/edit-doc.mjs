/**
 * The desk editor's document: an article split into the parts a reader sees
 * (title, kicker, answer, sections, info boxes, figures, hero) plus its
 * sources, so each part can be edited in its own box and written back to the
 * same Markdown the pipeline produces.
 *
 * Info boxes live in frontmatter and are placed with {{box-N}}; figures are
 * drawn from data (evidence.figures) and placed as image + caption by
 * placeFigures. Both are renumbered in reading order on save, so removing one
 * keeps the numbering the gate and artifactPaths expect.
 */
import { parseDocument } from 'yaml';
import { parseArticleText } from '../lib/articles.mjs';
import { figureCredits, figureSrc, placeFigures } from './article.mjs';
import { renderFigure, validateFigures } from './figures.mjs';

export { citations, unlink } from './doc-citations.mjs';

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;
const BOX = /^\{\{box-(\d+)\}\}$/;
const FIGURE_IMAGE = /^!\[[^\]]*\]\(\/images\/editorial\/[a-z0-9-]+-figure-(\d+)\.webp\)$/;
const FIGURE_CAPTION = /^\*Figure (\d+): .*\*$/;

/** Splits a body into heading, paragraph, box and figure blocks. Figures become blocks only when their data is known. */
function bodyBlocks(body, figureCount) {
  const raw = body
    .replace(/\r\n/g, '\n')
    .trim()
    .split(/\n{2,}/)
    .flatMap((block) =>
      /^#{2,3} /.test(block) && block.includes('\n')
        ? [block.slice(0, block.indexOf('\n')), block.slice(block.indexOf('\n') + 1)]
        : [block],
    );
  const blocks = [];
  for (let i = 0; i < raw.length; i++) {
    const text = raw[i].trim();
    const image = text.match(FIGURE_IMAGE);
    if (image && Number(image[1]) <= figureCount) {
      blocks.push({ type: 'figure', index: Number(image[1]) - 1 });
      if (FIGURE_CAPTION.test(raw[i + 1]?.trim() ?? '')) i++;
      continue;
    }
    const box = text.match(BOX);
    if (box) blocks.push({ type: 'box', index: Number(box[1]) - 1 });
    else if (/^## /.test(text)) blocks.push({ type: 'heading', text: text.slice(3).trim() });
    else if (text) blocks.push({ type: 'para', text });
  }
  return blocks;
}

/**
 * The editable document. `pool(urls)` supplies stored passages for sources with no evidence on file (hand-written
 * articles), so the flyout can still show what is known about them.
 */
export function toDoc({ slug, markdown, evidence = null, pool = () => [] }) {
  const { data, body } = parseArticleText(markdown, `${slug}.md`);
  const briefSources = evidence?.brief?.sources ?? [];
  const known = pool(
    (data.sources ?? []).map(({ url }) => url).filter((url) => !briefSources.some((s) => s.url === url)),
  );
  const sources = (data.sources ?? []).map((source, index) => {
    const brief = briefSources.find((s) => s.url === source.url);
    const stored = known.find((row) => row.url === source.url);
    return {
      id: brief?.id ?? 10_000 + index,
      url: source.url,
      title: source.title,
      publisher: source.publisher,
      date: source.date ? new Date(source.date).toISOString() : null,
      kind: brief?.kind ?? stored?.source_type ?? null,
      lead: Boolean(brief?.lead),
      excerpts: brief?.excerpts ?? stored?.excerpts ?? [],
    };
  });
  const figures = evidence?.figures?.length ? structuredClone(evidence.figures) : [];
  return {
    slug,
    front: {
      title: data.title ?? '',
      kicker: data.kicker ?? '',
      description: data.description ?? '',
      answer: data.answer ?? '',
    },
    meta: {
      template: data.template ?? data.shape ?? null,
      cluster: data.cluster,
      publishDate: data.publishDate ? new Date(data.publishDate).toISOString() : null,
      automated: Boolean(data.automated),
    },
    hero: data.hero ? { src: data.hero.src, alt: data.hero.alt, credit: data.hero.credit } : null,
    sources,
    infoboxes: structuredClone(data.infoboxes ?? []),
    figures,
    figuresEditable: figures.length > 0,
    blocks: bodyBlocks(body, figures.length),
    check: briefCheck(evidence),
  };
}

/**
 * What the last checks said, for display: the brief's central question, each source's coherence score and the
 * passage showing it addresses the question (by URL), and whether each paragraph is built on the sources.
 */
function briefCheck(evidence) {
  const brief = evidence?.brief;
  if (!brief) return null;
  const byId = new Map((brief.sources ?? []).map((source) => [source.id, source]));
  const quotes = new Map((brief.relevance ?? []).map(({ sourceId, quote }) => [sourceId, quote]));
  const coherence = Object.fromEntries(
    (brief.coherence ?? []).map(({ id, url, score, reason, added }) => [
      url,
      { score, reason, added: Boolean(added), quote: quotes.get(id) ?? null },
    ]),
  );
  const grounding = (evidence.grounding ?? []).map(({ paragraph, kind, sourceIds = [], text }) => ({
    paragraph,
    kind,
    text: text ?? '',
    sources: sourceIds.map((id) => byId.get(id)?.publisher).filter(Boolean),
  }));
  // Hero-first briefs (research.mjs): why this hero, and the composing editor's roles, dates, notes and gaps.
  const composition = brief.composition ?? null;
  return {
    centralQuestion: brief.centralQuestion ?? null,
    coherence,
    grounding,
    hero: brief.hero ?? null,
    roles: Object.fromEntries(
      (composition?.sources ?? []).map(({ url, role, asOf, use, found }) => [url, { role, asOf, use, found }]),
    ),
    notes: composition?.notes ?? [],
    gaps: composition?.gaps ?? [],
    dropped: composition?.dropped ?? [],
    // The composer's autocorrect: what it fixed, what stays open to fix later, and the limits the article respects.
    // Older briefs only have gaps, which read as limits.
    resolved: (composition?.resolved ?? []).map(({ gap, how }) => ({ gap, how })),
    open: composition?.open ?? [],
    limits: composition?.limits ?? (composition?.resolved ? [] : (composition?.gaps ?? [])),
  };
}

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Dates read from YAML may be strings or Dates; compare them as ISO strings.
const normalise = (value) =>
  JSON.parse(
    JSON.stringify(value ?? null, (_key, v) =>
      typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v).toISOString() : v,
    ),
  );

/**
 * Writes the document back. `base` is what it was made from: `{ markdown, evidence, image, figures: [{ src, image }] }`.
 * Returns `{ markdown, evidence, image, figures, hero, removedFigures }`; images are base64, redrawn only when a
 * figure's data changed. Throws a readable error when a figure is invalid.
 */
export async function fromDoc(doc, base, { image = base.image, mascot } = {}) {
  const match = base.markdown.replace(/\r\n/g, '\n').match(FRONTMATTER);
  if (!match) throw new Error('The article must start with its frontmatter.');
  const front = parseDocument(match[1]);
  const current = front.toJS() ?? {};
  // Unchanged keys are left as written, so a save changes only what was edited.
  const set = (key, value) => {
    if (value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length))
      front.delete(key);
    else if (!sameJson(normalise(current[key]), normalise(value))) front.set(key, value);
  };
  const clean = (value) =>
    String(value ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  set('title', clean(doc.front.title));
  set('kicker', clean(doc.front.kicker));
  set('description', clean(doc.front.description));
  set('answer', clean(doc.front.answer));

  // Boxes and figures in reading order, renumbered.
  const boxes = [];
  const figures = [];
  const lines = doc.blocks
    .map((block) => {
      if (block.type === 'heading') return `## ${clean(block.text)}`;
      if (block.type === 'para') return block.text.replace(/\r\n/g, '\n').trim();
      if (block.type === 'box') {
        const box = doc.infoboxes[block.index];
        if (!box) return '';
        boxes.push({
          type: box.type,
          ...(clean(box.title) && { title: clean(box.title) }),
          items: box.items.map((item) => ({
            ...(clean(item.label) && { label: clean(item.label) }),
            text: clean(item.text),
            ...(box.type === 'metrics' && { value: clean(item.value) }),
            ...(item.source && { source: item.source }),
          })),
        });
        return `{{box-${boxes.length}}}`;
      }
      if (block.type === 'figure') {
        const figure = doc.figures[block.index];
        if (!figure) return '';
        figures.push(figure);
        return `{{figure-${figures.length}}}`;
      }
      return '';
    })
    .filter(Boolean);
  set('infoboxes', boxes);
  set(
    'sources',
    doc.sources.map(({ url, title, publisher, date }) => ({
      url,
      title: clean(title),
      publisher: clean(publisher),
      ...(date && { date }),
    })),
  );
  if (doc.hero) set('hero', { src: doc.hero.src, alt: clean(doc.hero.alt), credit: clean(doc.hero.credit) });
  if (mascot !== undefined) set('mascot', mascot);

  // Credits follow the figures as renumbered; a removed paper figure takes its credit with it.
  set('figureCredits', figureCredits(figures, doc.slug));
  const briefSources = doc.sources.map(({ id, url, title, publisher, kind, date, lead, excerpts }) => ({
    id,
    url,
    title,
    publisher,
    kind,
    date,
    lead,
    excerpts,
  }));
  if (figures.length) validateFigures(figures, briefSources);
  // Every figure is redrawn (locally, at no cost), so a save also brings older drafts' figures up to the current drawing.
  const images = await Promise.all(
    figures.map(async (figure, n) => ({
      src: figureSrc(doc.slug, n + 1),
      image: (await renderFigure(figure)).toString('base64'),
    })),
  );
  const body = placeFigures(lines.join('\n\n'), figures, doc.slug)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const markdown = `---\n${String(front)}---\n\n${body}\n`;
  // Evidence records lose quotes from removed sources; a claim with none left is dropped (the fact-check reruns).
  const ids = new Set(briefSources.map(({ id }) => id));
  const claims = (base.evidence?.claims ?? [])
    .map((claim) => ({ ...claim, evidence: claim.evidence.filter(({ sourceId }) => ids.has(sourceId)) }))
    .filter((claim) => claim.evidence.length);
  const evidence = base.evidence
    ? { ...base.evidence, brief: { ...base.evidence.brief, sources: briefSources }, claims, figures }
    : null;
  const removedFigures = (base.figures ?? []).slice(figures.length).map(({ src }) => src);
  return { markdown, evidence, image, figures: images, hero: doc.hero, removedFigures };
}
