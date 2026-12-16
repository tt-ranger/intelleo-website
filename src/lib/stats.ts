/**
 * Review dashboard statistics. The calculation lives in shared/stats.mjs so `npm run stats` reports the same numbers.
 */
import { computeStats, readRejected, type SubjectStat, type Rejected } from '../../shared/stats.mjs';
import { loadRegistry } from '../../shared/subjects.mjs';
import { getPublished } from './content';

export type { SubjectStat, Rejected };

export async function buildStats() {
  const posts = (await getPublished()).map(({ id, data, body }) => ({ slug: id, data, body }));
  return computeStats({ posts, registry: loadRegistry(), rejected: readRejected() });
}
