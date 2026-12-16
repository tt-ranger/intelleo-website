/** Source curation: the scored pool grouped into stories, an editor's lead-and-supporting selection, and added URLs. */
import { ARTICLE_FORMATS } from '../../shared/content-types.mjs';
import { scoredSources, scoreSources } from '../publishing/editorial.mjs';
import { heroCandidates } from '../publishing/research.mjs';
import { fetchPublisher, groupEvent } from '../publishing/sources.mjs';

const FORMATS = [null, ...ARTICLE_FORMATS];

/** The scored pool grouped by story (event), newest first, as the Sources page shows it, with hero scores. */
export function sourceGroups(rows, now = Date.now()) {
  const groups = new Map();
  const heroes = new Map(
    heroCandidates(rows, { now }).map(({ row, criteria, cheap }) => [
      row.url,
      {
        score: cheap.toFixed(2),
        recency: criteria.recency.toFixed(2),
        popularity: criteria.popularity.toFixed(2),
        quality: criteria.quality.toFixed(2),
      },
    ]),
  );
  for (const row of rows) {
    const group = groups.get(row.event_id) ?? { event: row.event_id, sources: [] };
    group.sources.push({
      url: row.url,
      title: row.title,
      publisher: row.publisher,
      date: row.published_at,
      type: row.source_type,
      qualifies: Boolean(row.verdict?.qualifies),
      scores: row.verdict?.scores ?? {},
      evergreen: Boolean(row.verdict?.evergreen),
      syndicated: Boolean(row.verdict?.syndicated),
      rationale: row.verdict?.rationale ?? '',
      excerpts: row.excerpts.slice(0, 4),
      origin: row.origin ?? null,
      hero: heroes.get(row.url) ?? null,
    });
    groups.set(row.event_id, group);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      latest: group.sources
        .map(({ date }) => date)
        .sort()
        .at(-1),
      qualifies: group.sources.some(({ qualifies }) => qualifies),
    }))
    .sort((a, b) => String(b.latest).localeCompare(String(a.latest)));
}

/**
 * Checks a curated brief before it is saved: a hero (the article's anchor) and at most five sources the editor
 * requires. Supporting material is gathered and composed automatically (research.mjs), which applies the source rules.
 */
export function checkSelection(rows, { leadUrl, sourceUrls = [], notes = '', format = null }) {
  const problems = [];
  const urls = [...new Set([leadUrl, ...sourceUrls].filter(Boolean))];
  const chosen = urls.map((url) => rows.find((row) => row.url === url));
  if (!leadUrl) problems.push('Choose a hero.');
  if (chosen.some((row) => !row)) problems.push('A chosen source is no longer in the scored pool; reload.');
  if (urls.length > 6) problems.push(`Require at most five sources besides the hero (now ${urls.length - 1}).`);
  if (!FORMATS.includes(format)) problems.push('Unknown format.');
  if (notes.length > 2000) problems.push('Keep the notes under 2,000 characters.');
  return { problems, sourceUrls: urls.filter((url) => url !== leadUrl) };
}

/** Fetches a URL the editor pasted, files it under its story, and scores it. */
export async function addSourceUrl(store, run, { url, primary = false }, now = Date.now()) {
  const source = await fetchPublisher({ url, primary }, now);
  if (!source)
    throw Object.assign(
      new Error('That page could not be fetched as an article (blocked by robots.txt, not HTML, or unreachable).'),
      { status: 422 },
    );
  const events = store.recentEvents(now);
  const previous = store.sourceEventId(source.url);
  const event = events.find(({ id }) => id === previous) ?? groupEvent(source, events);
  store.saveSource({ ...source, origin: 'editor' }, event, now);
  await scoreSources(store, run, { urls: [source.url] });
  const row = scoredSources(store).find((candidate) => candidate.url === source.url);
  if (!row)
    throw Object.assign(
      new Error('The page was saved but has no usable date or text, so it cannot be used as a source.'),
      { status: 422 },
    );
  return row;
}
