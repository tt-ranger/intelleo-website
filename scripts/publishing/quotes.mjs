/** Shared checks that a value shown to readers is quoted, verbatim, from a supplied source. */
export const clean = (value = '') => String(value).replace(/\s+/g, ' ').trim();

/** Numbers in a passage, ignoring thousands separators. */
export function numbersIn(quote) {
  return (clean(quote).replace(/(?<=\d),(?=\d)/g, '').match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
}

/** Returns the source if `excerpt` (at least 12 characters) appears in it verbatim, otherwise null. */
export function quotedSource({ sourceId, excerpt }, sources) {
  const source = sources.find(({ id }) => id === sourceId);
  const quote = clean(excerpt);
  if (!source || quote.length < 12 || !source.excerpts.some((line) => clean(line).includes(quote))) return null;
  return source;
}

/** True when every number in `value` (e.g. "37%", "1.2 s", "3x") appears in the quote. */
export function valueInQuote(value, quote) {
  const shown = numbersIn(value);
  const quoted = numbersIn(quote);
  return shown.length > 0 && shown.every((number) => quoted.includes(number));
}
