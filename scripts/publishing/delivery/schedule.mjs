/** Scheduling: the editorial day's publish slot. */
import { editorialDay } from '../../lib/articles.mjs';

export const MINUTE = 60_000;

export const DAY_MS = 86_400_000;

/** The next publish slot (default 14:30 IST) at or after `now`. */
export function publishSlot(now = Date.now(), time = process.env.PUBLISH_TIME || '14:30') {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('PUBLISH_TIME must be HH:MM.');
  const today = Date.parse(`${editorialDay(now)}T${time}:00+05:30`);
  return now < today ? today : today + DAY_MS;
}
