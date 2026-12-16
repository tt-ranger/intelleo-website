import type { APIContext } from 'astro';
import { readFileSync } from 'node:fs';
import { parse as parseYaml, stringify as toYaml } from 'yaml';
import { CLUSTERS, CLUSTER_IDS, AUTHOR } from '../../data/site';

/**
 * Sveltia CMS config, generated rather than hand-maintained.
 *
 * The subject dropdown is built from src/data/subjects.yaml, so the CMS can
 * never offer a subject the content schema would reject. Hand-writing this
 * file would guarantee drift the first time a subject is added.
 */
export const prerender = true;

const registry = parseYaml(readFileSync('./src/data/subjects.yaml', 'utf8')) as {
  clusters: Record<string, { subjects: { id: string }[] }>;
};

// Mirrors scripts/publishing/templates.mjs and src/content/config.ts (checked by scripts/__tests__/mirrors.test.mjs).
const ARTICLE_SHAPES = [
  'what-changed',
  'comparison',
  'decision-guide',
  'myth-vs-evidence',
  'playbook',
  'how-it-works',
  'field-guide',
];
const ARTICLE_TEMPLATES = ['dispatch', 'teardown', 'scorecard', 'mythbuster', 'explained', 'playbook'];
// Mirrors scripts/publishing/headers.mjs and scripts/publishing/infoboxes.mjs.
const TITLE_STYLES = ['casual', 'contrarian', 'versus', 'equation', 'question'];
const INFOBOX_TYPES = ['tldr', 'metrics', 'steps', 'mythPairs', 'verdict', 'checklist', 'callout'];

// The authoring template's section outline, minus its frontmatter and comments.
const EXPERIENCE_BODY = readFileSync('./src/content/experience/_template.md', 'utf8').replace(
  /^---[\s\S]*?\n---\n+/,
  '',
);

const label = (s: string) => s.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

// Grouped so the flat list stays navigable; the gate still enforces that the
// chosen subject belongs to the chosen cluster.
const subjectOptions = Object.entries(registry.clusters).flatMap(([cluster, v]) =>
  v.subjects.map((s) => ({
    label: `${CLUSTERS[cluster as keyof typeof CLUSTERS].label} — ${label(s.id)}`,
    value: s.id,
  })),
);

export async function GET(_context: APIContext) {
  const config = {
    backend: {
      name: 'github',
      repo: 'tt-ranger/intelleo-website',
      branch: 'main',
      // OAuth proxy. GitHub Pages cannot hold the client secret, so token
      // exchange happens in a free Cloudflare Worker. See README.
      base_url: import.meta.env.PUBLIC_CMS_AUTH_URL || 'https://intelleo-cms-auth.sandeep-sudheendra.workers.dev',
    },

    // Saves open a pull request instead of committing to main, so everything
    // written here passes the same quality gate as the agent's output.
    publish_mode: 'editorial_workflow',

    media_folder: 'public/images',
    public_folder: '/images',
    site_url: 'https://www.intelleo.in',
    display_url: 'https://www.intelleo.in',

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
            options: [
              { label: 'News', value: 'news' },
              { label: 'Analysis', value: 'analysis' },
              { label: 'Explainer', value: 'explainer' },
            ],
          },
          {
            name: 'template',
            label: 'Article template',
            widget: 'select',
            required: false,
            hint: 'Set by the writing pipeline; recorded so consecutive articles vary.',
            options: ARTICLE_TEMPLATES.map((value) => ({ label: label(value), value })),
          },
          {
            name: 'shape',
            label: 'Article shape (older articles)',
            widget: 'select',
            required: false,
            options: ARTICLE_SHAPES.map((value) => ({ label: label(value), value })),
          },
          {
            name: 'headerStyle',
            label: 'Title style',
            widget: 'select',
            required: false,
            options: TITLE_STYLES.map((value) => ({ label: label(value), value })),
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
              { name: 'type', label: 'Type', widget: 'select', options: INFOBOX_TYPES },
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
            options: [
              { label: 'Case study', value: 'case-study' },
              { label: 'Benchmark', value: 'benchmark' },
              { label: 'Field note', value: 'field-note' },
            ],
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
            default: EXPERIENCE_BODY,
            hint: 'Facts, not marketing. Write each finding as a self-contained paragraph of at least one full sentence: the pipeline quotes paragraphs verbatim as evidence. Name no client without permission.',
          },
        ],
      },
    ],
  };

  return new Response(toYaml(config, { lineWidth: 0 }), {
    headers: { 'content-type': 'text/yaml; charset=utf-8' },
  });
}
