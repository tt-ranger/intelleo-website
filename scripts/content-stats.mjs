#!/usr/bin/env node
/**
 * Published content and editorial capacity, from the Markdown on disk: the same numbers as the /review dashboard
 * (shared/stats.mjs).
 *
 *   npm run stats            # summary
 *   npm run stats -- --json  # everything, including per-article rows
 */
import { DRAFTS_DIR, listPublished, loadRegistry } from './lib/articles.mjs';
import { computeStats, readRejected } from '../shared/stats.mjs';

const stats = computeStats({ posts: listPublished(), registry: loadRegistry(), rejected: readRejected(DRAFTS_DIR) });

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(stats, null, 2));
} else {
  const pct = (share) => `${Math.round(share * 100)}%`;
  const lines = [
    `Published: ${stats.total} (${stats.last30} in the last 30 days), ${stats.avgWords} words on average`,
    `News hooks: ${pct(stats.newsHookShare)} (target at least ${pct(stats.minNewsHookShare)}); original data: ${stats.originalDataCount}; stale (6+ months): ${stats.staleCount}`,
    '',
    `Clusters:`,
    ...stats.clusterShare.map(
      ({ id, count, share }) => `  ${id.padEnd(16)} ${String(count).padStart(3)}  ${pct(share)}`,
    ),
    ...(stats.clustersOverShare.length
      ? [`  over share: ${stats.clustersOverShare.map(({ id }) => id).join(', ')}`]
      : []),
    '',
    `Subjects (last ${stats.subjectWindowDays} days): ${stats.subjectsAtCap} at cap, ${stats.subjectsNearCap} near cap, headroom ${stats.headroom}`,
    ...stats.subjects
      .filter(({ count }) => count > 0)
      .map(
        ({ id, cluster, count, cap, state }) =>
          `  ${id.padEnd(28)} ${cluster.padEnd(16)} ${count}/${cap}${state === 'ok' ? '' : `  ${state}`}`,
      ),
    ...(stats.rejected.length ? ['', `Rejected drafts: ${stats.rejected.map(({ slug }) => slug).join(', ')}`] : []),
  ];
  console.log(lines.join('\n'));
}
