/**
 * Headline styles, for legacy templates. New articles (the "story" template) have no title-style rotation: the
 * headline is written from the finished article's strongest supported finding, and the kicker is optional.
 * Legacy rotation: the title style rotates so consecutive headlines do not read alike; the playful styles are
 * confined to the kicker (the short line above the title), so titles stay plain enough to rank and be cited.
 */
import { TITLE_STYLE_NAMES, TITLE_STYLES } from '../../shared/content-types.mjs';
import { TEMPLATES } from './templates.mjs';

// Title styles live in shared/content-types.mjs, so the site's schema and CMS use the same list.
export { TITLE_STYLE_NAMES, TITLE_STYLES };

export const KICKER_STYLES = Object.freeze({
  plain: 'A plain one-line framing of who the article is for or what is at stake.',
  'satirical-aside':
    'A dry, wry aside about the situation, in the voice of a tired practitioner. Never mocks people or companies.',
  'pop-style':
    'A playful riff on the rhythm of a familiar phrase or idiom. Never quotes lyrics, titles or names of real artists, songs or films.',
});
const KICKER_ROTATION = Object.keys(KICKER_STYLES);
const RECENT = 3;
const DAY = 86_400_000;

/** Title styles of the most recent articles, newest first. */
export function recentTitleStyles(corpus, count = RECENT) {
  return [...corpus]
    .filter(({ data }) => data.headerStyle)
    .sort((a, b) => new Date(b.data.publishDate) - new Date(a.data.publishDate))
    .slice(0, count)
    .map(({ data }) => data.headerStyle);
}

/** A title style suited to the template that was not used in the last three articles, when one exists. */
export function chooseTitleStyle(template, corpus, now = Date.now()) {
  const suited = TEMPLATES[template]?.titleStyles ?? TITLE_STYLE_NAMES;
  const recent = recentTitleStyles(corpus);
  const fresh = suited.filter((style) => !recent.includes(style));
  const pool = fresh.length ? fresh : suited;
  return pool[Math.floor(now / DAY) % pool.length];
}

/** Kickers rotate by day, so each style appears every third article. */
export const chooseKickerStyle = (now = Date.now()) => KICKER_ROTATION[Math.floor(now / DAY) % KICKER_ROTATION.length];

/**
 * Returns problems with a title and kicker, or an empty list. The kicker is optional (`required` for legacy templates
 * that rotate kicker styles): an empty one is fine, but one that is given must fit and must not repeat the title.
 */
export function headerProblems(title, kicker, { required = false } = {}) {
  const problems = [];
  if (title.length < 10 || title.length > 60) problems.push('The title must be 10–60 characters.');
  if (!kicker.trim() && !required) return problems;
  if (kicker.length < 8 || kicker.length > 60) problems.push('The kicker must be 8–60 characters, or left empty.');
  if (kicker.trim().toLowerCase() === title.trim().toLowerCase())
    problems.push('The kicker must not repeat the title.');
  return problems;
}
