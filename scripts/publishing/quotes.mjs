/** Shared checks that a value shown to readers is quoted, verbatim, from a supplied source. */
export const clean = (value = '') => String(value).replace(/\s+/g, ' ').trim();

/**
 * A passage as compared for quoting: typographic quotes, apostrophes, dashes, ellipses and non-breaking spaces become
 * their plain forms, so a quote typed with straight quotes still matches a source that uses curly ones. The words
 * must still match exactly.
 */
export const comparable = (value = '') =>
  clean(
    String(value)
      .replace(/[\u2018\u2019\u201A\u2032]/g, "'")
      .replace(/[\u201C\u201D\u201E\u2033]/g, '"')
      .replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/\u2026/g, '...')
      .replace(/[\u00A0\u202F]/g, ' '),
  );

/**
 * The source an exact quote comes from: the cited one when the quote is in it, otherwise the only other source that
 * contains it verbatim (the writer quoted correctly but cited the wrong ID). Null when no single source has it.
 */
export function locateQuote({ sourceId, excerpt }, sources) {
  const cited = quotedSource({ sourceId, excerpt }, sources);
  if (cited) return cited;
  const holders = sources.filter(({ id }) => quotedSource({ sourceId: id, excerpt }, sources));
  return holders.length === 1 ? holders[0] : null;
}

/** Numbers in a passage, ignoring thousands separators. */
export function numbersIn(quote) {
  return (
    clean(quote)
      .replace(/(?<=\d),(?=\d)/g, '')
      .match(/-?\d+(?:\.\d+)?/g) ?? []
  ).map(Number);
}

/** Returns the source if `excerpt` (at least 12 characters) appears in it verbatim, otherwise null. */
export function quotedSource({ sourceId, excerpt }, sources) {
  const source = sources.find(({ id }) => id === sourceId);
  const quote = comparable(excerpt);
  if (!source || quote.length < 12 || !source.excerpts.some((line) => comparable(line).includes(quote))) return null;
  return source;
}

/** True when every number in `value` (e.g. "37%", "1.2 s", "3x") appears in the quote. */
export function valueInQuote(value, quote) {
  const shown = numbersIn(value);
  const quoted = numbersIn(quote);
  return shown.length > 0 && shown.every((number) => quoted.includes(number));
}

/** Throws every problem found at once ("Fix all of these: …"), so one revision can fix them all. */
export function throwAll(problems) {
  const unique = [...new Set(problems)];
  if (unique.length === 1) throw new Error(unique[0]);
  if (unique.length)
    throw new Error(`Fix all of these: ${unique.map((problem, n) => `(${n + 1}) ${problem}`).join(' ')}`);
}
