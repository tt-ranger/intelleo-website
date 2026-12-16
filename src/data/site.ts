/**
 * Entity data for the site. Defined once in shared/site.mjs so the Node scripts (pipeline, desk) use the same
 * name, author and cluster labels; re-exported here with the site's TypeScript types.
 */
export { SITE, AUTHOR, POLICY, CLUSTERS, CLUSTER_IDS, CLUSTER_LABELS } from '../../shared/site.mjs';
import type { ClusterId as SharedClusterId } from '../../shared/site.mjs';

export type ClusterId = SharedClusterId;
