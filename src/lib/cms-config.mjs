// @ts-check
/**
 * Sveltia CMS config, generated rather than hand-maintained (served at /admin/config.yml).
 *
 * Every list comes from shared/: the subject dropdown from src/data/subjects.yaml and the templates, shapes, title
 * styles and box types from shared/content-types.mjs, so the CMS can never offer a value the content schema would
 * reject. Plain JavaScript so tests can build it without Astro.
 */
import { AUTHOR, CLUSTERS, CLUSTER_IDS, SITE_URL } from '../../shared/site.mjs';
import {
  ARTICLE_FORMATS,
  EXPERIENCE_KINDS,
  INFOBOX_TYPES,
  LEGACY_SHAPE_NAMES,
  TEMPLATE_NAMES,
  TITLE_STYLE_NAMES,
} from '../../shared/content-types.mjs';

/** OAuth proxy used when PUBLIC_CMS_AUTH_URL is unset. */
export const DEFAULT_AUTH_URL = 'https://intelleo-cms-auth.sandeep-sudheendra.workers.dev';

const KIND_LABELS = { 'case-study': 'Case study', benchmark: 'Benchmark', 'field-note': 'Field note' };

const label = (/** @type {string} */ s) => s.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** The experience authoring template's section outline, minus its frontmatter and comments. */
export const experienceOutline = (/** @type {string} */ template) => template.replace(/^---[\s\S]*?\n---\n+/, '');

/**
 * @param {{
 *   registry: { subjectsByCluster: Record<string, string[]> },
 *   experienceBody: string,
 *   authUrl?: string,
 * }} options
 */
export function cmsConfig({ registry, experienceBody, authUrl }) {
  // Grouped so the flat list stays navigable; the gate still enforces that the
  // chosen subject belongs to the chosen cluster.
  const subjectOptions = Object.entries(registry.subjectsByCluster).flatMap(([cluster, ids]) =>
    ids.map((id) => ({
      label: `${CLUSTERS[/** @type {keyof typeof CLUSTERS} */ (cluster)].label} — ${label(id)}`,
      value: id,
    })),
  );

  return {
    backend: {
      name: 'github',
      repo: 'tt-ranger/intelleo-website',
      branch: 'main',
      // OAuth proxy. GitHub Pages cannot hold the client secret, so token
      // exchange happens in a free Cloudflare Worker. See README.
      base_url: authUrl || DEFAULT_AUTH_URL,
    },

    // Saves open a pull request instead of committing to main, so everything
    // written here passes the same quality gate as the agent's output.
    publish_mode: 'editorial_workflow',

    media_folder: 'public/images',
    public_folder: '/images',
    site_url: SITE_URL,
    display_url: SITE_URL,

    collections: [
      {
        name: 'blog',
        label: 'Articles',
        label_singular: 'Article',
        folder: 'src/content/blog',
        create: true,
        slug: '{{slug}}',
        extension: 'md',
        format: 'yaml-frontmatter',
        preview_path: 'blog/{{slug}}',
        summary: '{{title}}  ·  {{cluster}}/{{subject}}',
        sortable_fields: ['publishDate', 'title', 'cluster'],
        view_groups: [
          { label: 'Cluster', field: 'cluster' },
          { label: 'Subject', field: 'subject' },
        ],
        fields: [
          {
            name: 'title',
            label: 'Title',
            widget: 'string',
            required: true,
            pattern: ['^.{10,60}$', 'Must be 10-60 characters (Google truncates past ~60).'],
          },
          {
            name: 'description',
            label: 'Meta description',
            widget: 'text',
            required: true,
            pattern: ['^.{50,155}$', 'Must be 50-155 characters.'],
            hint: 'Shown in search results. Aim for a complete sentence.',
          },
          {
            name: 'answer',
            label: 'Answer-first summary',
            widget: 'text',
            required: true,
            pattern: ['^[\\s\\S]{120,400}$', 'Must be 120-400 characters.'],
            hint: '2-3 sentences directly answering the title question. This is the passage generative engines are most likely to lift and cite.',
          },
          {
            name: 'cluster',
            label: 'Cluster (domain)',
            widget: 'select',
            required: true,
            options: CLUSTER_IDS.map((id) => ({ label: CLUSTERS[id].label, value: id })),
          },
          {
            name: 'subject',
            label: 'Subject',
            widget: 'select',
            required: true,
            options: subjectOptions,
            hint: 'Must belong to the cluster above, and that subject must be under its cap (src/data/subjects.yaml). Both are enforced by the quality gate.',
          },
          {
            name: 'publishDate',
            label: 'Publish date',
            widget: 'datetime',
            date_format: 'YYYY-MM-DD',
            time_format: false,
            required: true,
          },
          {
            name: 'updatedDate',
            label: 'Updated date',
            widget: 'datetime',
            date_format: 'YYYY-MM-DD',
            time_format: false,
            required: false,
          },
          { name: 'author', label: 'Author', widget: 'string', default: AUTHOR.name, required: false },
          {
            name: 'format',
            label: 'Article format',
            widget: 'select',
            required: false,
            options: ARTICLE_FORMATS.map((value) => ({ label: label(value), value })),
          },
          {
            name: 'template',
            label: 'Article template',
            widget: 'select',
            required: false,
            hint: 'Set by the writing pipeline; recorded so consecutive articles vary.',
            options: TEMPLATE_NAMES.map((value) => ({ label: label(value), value })),
          },
          {
            name: 'shape',
            label: 'Article shape (older articles)',
            widget: 'select',
            required: false,
            options: LEGACY_SHAPE_NAMES.map((value) => ({ label: label(value), value })),
          },
          {
            name: 'headerStyle',
            label: 'Title style',
            widget: 'select',
            required: false,
            options: TITLE_STYLE_NAMES.map((value) => ({ label: label(value), value })),
          },
          {
            name: 'kicker',
            label: 'Kicker (line above the title, 8–60 characters)',
            widget: 'string',
            required: false,
          },
          {
            name: 'infoboxes',
            label: 'Info boxes',
            widget: 'list',
            required: false,
            collapsed: true,
            hint: 'Placed in the body with a line containing only {{box-N}}.',
            fields: [
              { name: 'type', label: 'Type', widget: 'select', options: [...INFOBOX_TYPES] },
              { name: 'title', label: 'Heading (optional)', widget: 'string', required: false },
              {
                name: 'items',
                label: 'Items',
                widget: 'list',
                fields: [
                  { name: 'label', label: 'Label', widget: 'string', required: false },
                  { name: 'text', label: 'Text (at most 14 words)', widget: 'string' },
                  { name: 'value', label: 'Value (metrics)', widget: 'string', required: false },
                  { name: 'source', label: 'Source URL', widget: 'string', required: false },
                ],
              },
            ],
          },
          { name: 'automated', label: 'Automated authorship', widget: 'boolean', required: false },
          { name: 'eventId', label: 'Editorial event ID', widget: 'string', required: false },
          {
            name: 'hero',
            label: 'Editorial hero',
            widget: 'object',
            required: false,
            collapsed: true,
            fields: [
              { name: 'src', label: 'WebP path', widget: 'string' },
              { name: 'alt', label: 'Alt text', widget: 'string' },
              { name: 'credit', label: 'Image credit', widget: 'string' },
            ],
          },
          { name: 'correction', label: 'Correction note', widget: 'string', required: false },
          { name: 'tags', label: 'Tags', widget: 'list', required: false, default: [] },
          {
            name: 'sources',
            label: 'Sources',
            widget: 'list',
            required: true,
            label_singular: 'Source',
            summary: '{{fields.publisher}} — {{fields.title}}',
            hint: 'At least 3. Every URL is fetched by the quality gate and checked for topical match, so fabricated citations will fail the build.',
            fields: [
              {
                name: 'url',
                label: 'URL',
                widget: 'string',
                required: true,
                pattern: ['^https?://', 'Must be a full URL.'],
              },
              { name: 'title', label: 'Title', widget: 'string', required: true },
              { name: 'publisher', label: 'Publisher', widget: 'string', required: true },
              {
                name: 'date',
                label: 'Date',
                widget: 'datetime',
                date_format: 'YYYY-MM-DD',
                time_format: false,
                required: true,
              },
            ],
          },
          {
            name: 'newsHook',
            label: 'News hook',
            widget: 'object',
            required: false,
            collapsed: true,
            hint: 'Optional. If set, the item must be no more than 30 days old.',
            fields: [
              { name: 'headline', label: 'Headline', widget: 'string', required: true },
              { name: 'url', label: 'URL', widget: 'string', required: true },
              {
                name: 'date',
                label: 'Date',
                widget: 'datetime',
                date_format: 'YYYY-MM-DD',
                time_format: false,
                required: true,
              },
            ],
          },
          {
            name: 'faq',
            label: 'FAQ',
            widget: 'list',
            required: false,
            default: [],
            label_singular: 'Question',
            summary: '{{fields.question}}',
            hint: 'Emitted as FAQPage structured data.',
            fields: [
              { name: 'question', label: 'Question', widget: 'string', required: true },
              { name: 'answer', label: 'Answer', widget: 'text', required: true },
            ],
          },
          {
            name: 'originalData',
            label: 'Contains original data',
            widget: 'boolean',
            default: false,
            required: false,
            hint: 'First-hand benchmarks or project metrics — the most citable content type.',
          },
          { name: 'draft', label: 'Draft', widget: 'boolean', default: false, required: false },
          {
            name: 'body',
            label: 'Body',
            widget: 'markdown',
            required: true,
            hint: 'Minimum 500 words for news and 1200 for longer formats. At least half of H2 headings must end in "?". Link to the cluster pillar and to two sibling articles when available.',
          },
        ],
      },
      {
        // First-hand case studies, benchmarks and field notes. Published at /experience/<slug>, and the only
        // source the writing pipeline may use for "we" claims, so accuracy here matters more than anywhere.
        name: 'experience',
        label: 'Experience',
        label_singular: 'Case study',
        folder: 'src/content/experience',
        create: true,
        slug: '{{slug}}',
        extension: 'md',
        format: 'yaml-frontmatter',
        preview_path: 'experience/{{slug}}',
        summary: '{{title}}  ·  {{kind}}',
        sortable_fields: ['publishDate', 'title'],
        fields: [
          {
            name: 'title',
            label: 'Title',
            widget: 'string',
            required: true,
            pattern: ['^.{10,80}$', 'Must be 10-80 characters.'],
            hint: 'Say what was done and for whom, e.g. "Retrieval evaluation in CI for a retail search team".',
          },
          {
            name: 'description',
            label: 'Summary',
            widget: 'text',
            required: true,
            pattern: ['^.{50,155}$', 'Must be 50-155 characters.'],
            hint: 'One sentence: what was done and what it showed.',
          },
          {
            name: 'kind',
            label: 'Kind',
            widget: 'select',
            required: true,
            options: EXPERIENCE_KINDS.map((value) => ({ label: KIND_LABELS[value], value })),
          },
          {
            name: 'cluster',
            label: 'Cluster (domain)',
            widget: 'select',
            required: true,
            options: CLUSTER_IDS.map((id) => ({ label: CLUSTERS[id].label, value: id })),
          },
          {
            name: 'subjects',
            label: 'Subjects',
            widget: 'select',
            multiple: true,
            required: true,
            min: 1,
            options: subjectOptions,
            hint: 'Articles on these subjects may cite this entry. Pick only the ones it genuinely informs.',
          },
          {
            name: 'publishDate',
            label: 'Publish date',
            widget: 'datetime',
            date_format: 'YYYY-MM-DD',
            time_format: false,
            required: true,
          },
          {
            name: 'updatedDate',
            label: 'Updated date',
            widget: 'datetime',
            date_format: 'YYYY-MM-DD',
            time_format: false,
            required: false,
          },
          { name: 'author', label: 'Author', widget: 'string', default: AUTHOR.name, required: false },
          {
            name: 'draft',
            label: 'Draft',
            widget: 'boolean',
            default: true,
            required: false,
            hint: 'Untick to publish. Drafts are never shown or cited.',
          },
          {
            name: 'body',
            label: 'Body',
            widget: 'markdown',
            required: true,
            default: experienceBody,
            hint: 'Facts, not marketing. Write each finding as a self-contained paragraph of at least one full sentence: the pipeline quotes paragraphs verbatim as evidence. Name no client without permission.',
          },
        ],
      },
    ],
  };
}
