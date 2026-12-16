/**
 * Shared pieces of the JSON-LD graph. Seo.astro emits the Organization, Person and WebSite nodes on every page;
 * pages refer to them by these ids.
 */
import { SITE, POLICY } from '../data/site';

export const ENTITY = {
  organization: `${SITE.url}/#organization`,
  person: `${SITE.url}/#person-sandeep`,
  website: `${SITE.url}/#website`,
  editorialTeam: `${SITE.url}${POLICY.editorial}#team`,
} as const;

/** A reference to a node defined elsewhere in the graph. */
export const ref = (id: string) => ({ '@id': id });

/** Absolute URL on the site. */
export const absolute = (path: string) => new URL(path, SITE.url).href;

/** BreadcrumbList from [name, url] pairs, home first. */
export function breadcrumbs(trail: [name: string, url: string][]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map(([name, item], index) => ({ '@type': 'ListItem', position: index + 1, name, item })),
  };
}
