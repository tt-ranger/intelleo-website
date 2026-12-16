import { getCollection, type CollectionEntry } from 'astro:content';
import { EXPERIENCE_KIND_LABELS } from '../../shared/content-types.mjs';
import { newestFirst } from './content';

export type Experience = CollectionEntry<'experience'>;

/** How each kind of entry is named on the site. */
export const KIND_LABELS = EXPERIENCE_KIND_LABELS;

/** Published experience entries (case studies, benchmarks, field notes), newest first. Drafts never reach the site. */
export async function getPublishedExperience(): Promise<Experience[]> {
  return (await getCollection('experience', ({ data }) => !data.draft)).sort(newestFirst);
}
