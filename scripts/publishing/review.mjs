/**
 * Human edits from the editor's desk. An edited draft is re-checked before it
 * can publish: the structural checks must pass, and the AI fact-check runs
 * again. If the fact-check objects, the editor may still publish as the
 * accountable human, and that override is recorded on the run.
 */
import { AUTHOR, CLUSTER_IDS } from '../../shared/site.mjs';
import { parseArticleText } from '../lib/articles.mjs';
import { runPureChecks } from '../lib/checks.mjs';
import { articleContext, digestOf, verifyFactually } from './article.mjs';

// Mirrors AUTHOR.name in src/data/site.ts (checked by scripts/__tests__/mirrors.test.mjs).
/** The named editor credited on reviewed drafts: the site's author. */
export const EDITOR = AUTHOR.name;

/**
 * Intelleo's own pages an edited article may link to: every topic hub and every other published article. The
 * fact-check treats links to them as navigation, not claims; without the list it objected to an editor's link to an
 * earlier article as an unsupported claim (run 48).
 */
export function internalPaths(corpus, slug) {
  return [
    ...CLUSTER_IDS.map((id) => `/topics/${id}`),
    ...corpus.filter((entry) => entry.slug !== slug).map((entry) => `/blog/${entry.slug}`),
  ];
}

/** Adds (or keeps) `reviewedBy` in the frontmatter, so the page can credit the human edit. */
export function markReviewed(markdown, editor = EDITOR) {
  const end = markdown.indexOf('\n---', 4);
  if (!markdown.startsWith('---\n') || end < 0) throw new Error('The article must start with its frontmatter.');
  const front = markdown.slice(0, end).replace(/^reviewedBy: .*\n?/m, '');
  return `${front.replace(/\n?$/, '\n')}reviewedBy: ${editor}${markdown.slice(end)}`;
}

/** Sets (or, with null, removes) a top-level frontmatter field. */
export function setFrontmatter(markdown, key, value) {
  const end = markdown.indexOf('\n---', 4);
  if (!markdown.startsWith('---\n') || end < 0) throw new Error('The article must start with its frontmatter.');
  const front = markdown
    .slice(0, end)
    .replace(new RegExp(`^${key}: .*(\\n[ \\t]+.*)*\\n?`, 'm'), '')
    .replace(/\n$/, '');
  return `${front}${value === null ? '' : `\n${key}: ${value}`}${markdown.slice(end)}`;
}

/**
 * Re-checks an edit to a published article. The structure must pass; an automated article is credited to the editor,
 * and when its evidence is on file (the run that published it) the fact-check runs again. Hand-written articles have
 * no evidence on file, so only the structural checks apply. Returns `{ markdown, facts }`, where facts is null when
 * no fact-check ran.
 */
export async function reviewPublishedEdit(
  run,
  { slug, current, markdown, evidence = null },
  { corpus, registry, now = Date.now(), editor = EDITOR, factCheck = verifyFactually },
) {
  const before = parseArticleText(current, `${slug}.md`);
  let text = setFrontmatter(markdown.replace(/\r\n/g, '\n'), 'updatedDate', new Date(now).toISOString());
  if (before.data.automated) text = markReviewed(text, editor);
  let article;
  try {
    article = parseArticleText(text, `${slug}.md`);
  } catch (error) {
    throw new Error(`The frontmatter could not be read: ${error.message}`);
  }
  if (article.data.hero?.src !== before.data.hero?.src)
    throw new Error('Keep the hero image path; images cannot be changed in the desk.');
  if (Boolean(article.data.draft) !== Boolean(before.data.draft))
    throw new Error('Use Unpublish or Resume to change whether the article is live.');
  const context = articleContext(
    corpus.filter((entry) => entry.slug !== slug),
    registry,
    now,
  );
  const errors = runPureChecks(article, context).filter(({ level }) => level === 'error');
  if (errors.length) throw new Error(errors.map(({ message }) => message).join(' '));
  if (!evidence?.brief) return { markdown: text, facts: null };
  const { data, body } = article;
  const facts = await factCheck(
    run,
    {
      title: data.title,
      kicker: data.kicker,
      description: data.description,
      answer: data.answer,
      body,
      infoboxes: data.infoboxes,
      figures: evidence.figures ?? [],
      claims: evidence.claims ?? [],
    },
    evidence.brief,
    { allowedInternal: internalPaths(corpus, slug) },
  );
  return { markdown: text, facts };
}

/**
 * Re-checks an edited draft. Returns `{ artifact, facts }`: the artifact
 * carries the new Markdown, digest and fact-check verdict, and is ready to
 * publish when `facts.pass`. Throws when the edit breaks the structure.
 */
export async function reviewEdit(
  run,
  artifact,
  markdown,
  { corpus, registry, now = Date.now(), editor = EDITOR, factCheck = verifyFactually },
) {
  const reviewed = markReviewed(markdown.replace(/\r\n/g, '\n'), editor);
  let article;
  try {
    article = parseArticleText(reviewed, `${artifact.slug}.md`);
  } catch (error) {
    throw new Error(`The frontmatter could not be read: ${error.message}`);
  }
  if (article.data.hero?.src !== artifact.hero.src)
    throw new Error('Keep the hero image path; images cannot be changed in the desk.');
  const context = articleContext(
    corpus.filter((entry) => entry.slug !== artifact.slug),
    registry,
    now,
  );
  const errors = runPureChecks(article, context).filter(({ level }) => level === 'error');
  if (errors.length) throw new Error(errors.map(({ message }) => message).join(' '));

  const { data, body } = article;
  const facts = await factCheck(
    run,
    {
      title: data.title,
      kicker: data.kicker,
      description: data.description,
      answer: data.answer,
      body,
      infoboxes: data.infoboxes,
      figures: artifact.evidence?.figures ?? [],
      claims: artifact.evidence?.claims ?? [],
    },
    artifact.evidence.brief,
    { allowedInternal: internalPaths(corpus, artifact.slug) },
  );
  const { override, ...rest } = artifact;
  const next = {
    ...rest,
    markdown: reviewed,
    facts,
    editorial: { ...artifact.editorial, pass: true, reviewedBy: editor },
    ...(artifact.evidence && { evidence: { ...artifact.evidence, grounding: facts.grounding ?? [] } }),
  };
  next.digest = digestOf(next);
  return { artifact: next, facts };
}

// Who publishes a draft over its open issues when no editor acted on it by its slot.
export const AUTOMATIC_PUBLISHER = 'Intelleo editorial run';

/**
 * The publishing protocol for a draft still carrying fact-check or editorial objections at its slot: it publishes
 * anyway ("Published with errors"), and the issues are recorded so they can be fixed and republished later.
 */
export function publishWithErrors(artifact, { now = Date.now() } = {}) {
  const count = artifact.facts?.blockers?.length ?? 0;
  return {
    ...artifact,
    override: {
      by: AUTOMATIC_PUBLISHER,
      at: new Date(now).toISOString(),
      reason: `Published with ${count} open issue${count === 1 ? '' : 's'}, to be fixed and republished.`,
      automatic: true,
    },
  };
}

/** Lets a draft publish despite fact-check blockers, recording who decided and why. */
export function overrideFactCheck(artifact, { editor = EDITOR, now = Date.now(), reason }) {
  if (!reason || reason.trim().length < 10)
    throw new Error('Say briefly why the blockers do not apply (at least 10 characters).');
  return { ...artifact, override: { by: editor, at: new Date(now).toISOString(), reason: reason.trim() } };
}
