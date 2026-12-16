/**
 * Node-side article reader.
 *
 * The CI scripts run outside Astro, so they cannot use `astro:content`.
 * This parses the same markdown files directly and is the single source of
 * truth for counts used by the balance rules and the quality gate.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { REGISTRY_FILE, loadRegistry as readRegistry } from '../../shared/subjects.mjs';
import { wordCount as countWords } from '../../shared/words.mjs';

export const ROOT = resolve(process.cwd());
export const BLOG_DIR = join(ROOT, 'src/content/blog');
export const DRAFTS_DIR = join(ROOT, 'drafts');
export const REGISTRY_PATH = join(ROOT, REGISTRY_FILE);

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

export function parseArticle(inputPath) {
  // Resolve to absolute so paths given on the CLI compare correctly against
  // BLOG_DIR (quarantine depends on that check).
  const path = resolve(inputPath);
  return parseArticleText(readFileSync(path, 'utf8'), path);
}

export function parseArticleText(raw, path) {
  const m = raw.match(FRONTMATTER);
  if (!m) throw new Error(`${path}: missing YAML frontmatter`);
  let data;
  try {
    data = parseYaml(m[1]);
  } catch (e) {
    throw new Error(`${path}: frontmatter is not valid YAML — ${e.message}`);
  }
  return { path, slug: path.split('/').pop().replace(/\.md$/, ''), data: data ?? {}, body: m[2] ?? '' };
}

export function listArticles(dir = BLOG_DIR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => parseArticle(join(dir, f)));
}

/** Published = present in the collection and not flagged draft. */
export function listPublished(dir = BLOG_DIR) {
  return listArticles(dir).filter((a) => a.data.draft !== true);
}

/** The subject registry with its balance defaults (shared/subjects.mjs). */
export const loadRegistry = () => readRegistry(REGISTRY_PATH);

/** Prose words for the editorial length floors: tables and code are not counted (shared/words.mjs). */
export const wordCount = (body) => countWords(body, { mode: 'gate' });

export function daysSince(date) {
  return (Date.now() - new Date(date).getTime()) / 86_400_000;
}

export function articlesInWindow(articles, days, asOf = Date.now()) {
  const end = new Date(asOf).valueOf();
  return articles.filter(({ data }) => {
    const age = end - new Date(data.publishDate).valueOf();
    return age >= 0 && age < days * 86_400_000;
  });
}

export function editorialDay(value = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
}

/** Subject -> published count. Drives cap enforcement and the /review bars. */
export function subjectCounts(articles) {
  const counts = {};
  for (const a of articles) counts[a.data.subject] = (counts[a.data.subject] ?? 0) + 1;
  return counts;
}

export function clusterCounts(articles) {
  const counts = {};
  for (const a of articles) counts[a.data.cluster] = (counts[a.data.cluster] ?? 0) + 1;
  return counts;
}
