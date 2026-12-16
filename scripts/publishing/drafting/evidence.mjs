/** Evidence validation: every claim and link in a draft must trace to a supplied source or an existing article. */
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { EXPERIENCE_KIND } from '../experience.mjs';
import { validateFigures } from '../figures.mjs';
import { locateQuote, numbersIn } from '../quotes.mjs';
import { clean } from './common.mjs';

/**
 * Blockers from the grounding verdict, for briefs that state a central question: no unsupported paragraph, at least
 * 40% of paragraphs built on cited sources, and an opening answer the sources support.
 */
// Advice and analysis may fill the rest, as long as no paragraph is unsupported.
export const SOURCED_SHARE = 0.4;

export function groundingBlockers(grounding, paragraphs, answerSupported) {
  const kinds = new Map(grounding.map(({ paragraph, kind }) => [paragraph, kind]));
  const blockers = paragraphs.flatMap((text, index) =>
    kinds.get(index + 1) === 'unsupported'
      ? [
          `Paragraph ${index + 1} ("${text.slice(0, 60)}…") is not supported by the sources: build it on a cited source passage, or cut it.`,
        ]
      : [],
  );
  const sourced = paragraphs.filter((_text, index) => kinds.get(index + 1) === 'sourced').length;
  if (paragraphs.length && sourced / paragraphs.length < SOURCED_SHARE) {
    blockers.push(
      `Only ${sourced} of ${paragraphs.length} paragraphs are built on the sources; at least ${SOURCED_SHARE * 100}% must be. Build the advice on what the sources report.`,
    );
  }
  if (!answerSupported)
    blockers.push(
      'The opening answer is not supported by the sources; answer the central question from what they report.',
    );
  return blockers;
}

export function validateMarkdown(body, sources, internal) {
  const allowed = new Set([...sources.map(({ url }) => url), ...internal]);
  const own = new Set(sources.filter(({ kind }) => kind === EXPERIENCE_KIND).map(({ url }) => url));
  const cited = new Set();
  const visit = (node) => {
    if (['html', 'image', 'imageReference', 'linkReference', 'definition'].includes(node.type)) {
      throw new Error('Draft contains HTML, images, or indirect links.');
    }
    if (node.type === 'link') {
      if (!allowed.has(node.url)) throw new Error('Draft links to an unverified destination.');
      if (!node.url.startsWith('/') && !own.has(node.url)) cited.add(node.url);
    }
    for (const child of node.children ?? []) visit(child);
  };
  visit(unified().use(remarkParse).parse(body));
  // An article on one or two sources (a basis) cites each of them; otherwise three.
  const external = new Set(sources.filter(({ kind }) => kind !== EXPERIENCE_KIND).map(({ url }) => url)).size;
  const needed = Math.min(3, Math.max(1, external));
  if (cited.size < needed) {
    throw new Error(
      needed === 3
        ? 'Draft requires at least three inline citations of external sources.'
        : `Draft requires inline citations of all ${needed === 1 ? 'its source' : `${needed} external sources`}.`,
    );
  }
}

/**
 * Checks the writer's evidence ledger: every quote is in its source (a quote cited to the wrong source is credited to
 * the one source that contains it). Returns the consequential claims that rest on one publisher or on no independent
 * one; the fact-check then blocks any of them the prose states as fact rather than attributing to its source.
 */
export function verifyEvidence(draft, sources) {
  if (draft.claims.length < 3 || draft.claims.length > 36) throw new Error('Invalid number of evidence records.');
  const problems = [];
  const singleSource = [];
  for (const record of draft.claims) {
    if (clean(record.claim).length < 12 || !record.evidence.length) {
      problems.push(
        `The claim "${clean(record.claim).slice(0, 100)}" has no evidence: quote a source passage for it, or remove it.`,
      );
      continue;
    }
    const publishers = new Set();
    let independent = false;
    let quoted = true;
    for (const entry of record.evidence) {
      const source = locateQuote(entry, sources);
      if (!source) {
        const cited = sources.some(({ id }) => id === entry.sourceId);
        problems.push(
          `The evidence quote "${clean(entry.excerpt).slice(0, 120)}" for the claim "${clean(record.claim).slice(0, 100)}" is not in source ${entry.sourceId}${cited ? '' : ' (no such source)'}: copy the exact words of one passage of that source, without joining passages or changing any wording.`,
        );
        quoted = false;
        continue;
      }
      entry.sourceId = source.id;
      publishers.add(source.publisher.toLowerCase());
      independent ||= source.kind === 'independent';
    }
    if (quoted && record.consequential && (!independent || publishers.size < 2)) singleSource.push(clean(record.claim));
  }
  if (problems.length)
    throw new Error(
      problems.length === 1
        ? problems[0]
        : `Fix all of these: ${problems.map((problem, index) => `(${index + 1}) ${problem}`).join(' ')}`,
    );
  if (draft.figures?.length) validateFigures(draft.figures, sources);
  return singleSource;
}

/**
 * Drops claim-ledger evidence whose quote is not in its source, and claims left with none, while at least three claims
 * remain: the ledger then holds only quotes that check, and the prose is still fact-checked against the sources.
 * Returns `{ draft, dropped }` (the claims that lost evidence); the draft is unchanged when nothing can be dropped.
 */
export function repairClaims(draft, sources) {
  const dropped = [];
  const claims = (draft.claims ?? []).flatMap((record) => {
    const evidence = (record.evidence ?? []).filter((entry) => locateQuote(entry, sources));
    if (evidence.length < (record.evidence ?? []).length || !evidence.length)
      dropped.push(clean(record.claim ?? '').slice(0, 100));
    return evidence.length ? [{ ...record, evidence }] : [];
  });
  if (!dropped.length || claims.length < 3) return { draft, dropped: [] };
  return { draft: { ...draft, claims }, dropped };
}

const dataNumbers = (text) =>
  numbersIn(text).filter((value) => !(Number.isInteger(value) && value >= 1900 && value <= 2100));

/**
 * Keeps the claim ledger in step with the final text after revisions: a claim that states numbers none of which the
 * article still contains was edited out, so it is dropped (while at least three claims remain), and the fact-check
 * and the desk see the evidence for what the article now says. Returns `{ draft, dropped }`.
 */
export function syncLedger(draft) {
  const text = [draft.title, draft.description, draft.answer, draft.body].join(' ').replace(/\]\([^)]*\)/g, ']');
  const shown = dataNumbers(text);
  const present = (value) => shown.some((number) => number === value || Math.round(number) === Math.round(value));
  const dropped = [];
  const claims = (draft.claims ?? []).filter((record) => {
    const numbers = dataNumbers(record.claim ?? '');
    if (!numbers.length || numbers.some(present)) return true;
    dropped.push(clean(record.claim ?? '').slice(0, 100));
    return false;
  });
  if (!dropped.length || claims.length < 3) return { draft, dropped: [] };
  return { draft: { ...draft, claims }, dropped };
}
