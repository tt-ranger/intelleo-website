// @ts-check
/**
 * Word counts from raw Markdown. Two modes, because the two uses disagree on tables:
 * - `reading`: everything a reader reads, tables included; drives reading time and the review dashboard.
 * - `gate`: prose only, table rows dropped; drives the editorial length floors (scripts/lib/checks.mjs).
 * Fenced code is never counted, and Markdown punctuation is not a word.
 */

/** Average reading speed used for "N min read". */
export const WORDS_PER_MINUTE = 225;

/**
 * @param {string} body Markdown body without frontmatter.
 * @param {{ mode: 'reading' | 'gate' }} options
 * @returns {number}
 */
export function wordCount(body, { mode }) {
  if (mode !== 'reading' && mode !== 'gate')
    throw new Error(`wordCount mode must be "reading" or "gate", not ${mode}.`);
  let text = body.replace(/```[\s\S]*?```/g, ' ');
  if (mode === 'gate') text = text.replace(/^\|.*\|$/gm, ' ');
  return text
    .replace(/[#*_>[\]()`]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
}

/**
 * Whole minutes to read the body, at least one.
 * @param {string} body
 * @returns {number}
 */
export function readingTime(body) {
  return Math.max(1, Math.round(wordCount(body, { mode: 'reading' }) / WORDS_PER_MINUTE));
}
