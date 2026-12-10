import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';
import { readFileSync } from 'node:fs';
import { parse as parseYaml } from 'yaml';

/**
 * Subject registry is the single source of truth for the subject-matter axis.
 * Loading it here means an article naming an unknown subject fails the BUILD,
 * not just the quality gate — the agent cannot invent taxonomy.
 */
const registry = parseYaml(readFileSync('./src/data/subjects.yaml', 'utf8')) as {
  clusters: Record<string, { subjects: { id: string }[] }>;
};

const SUBJECTS_BY_CLUSTER = Object.fromEntries(
  Object.entries(registry.clusters).map(([cluster, v]) => [cluster, v.subjects.map((s) => s.id)]),
) as Record<string, string[]>;

const ALL_SUBJECTS = Object.values(SUBJECTS_BY_CLUSTER).flat();

const source = z.object({
  url: z.string().url(),
  title: z.string().min(1),
  publisher: z.string().min(1),
  // Every claim needs a dated source — enforced structurally, not by convention.
  date: z.coerce.date(),
});

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z
    .object({
      // 60/155 are the practical truncation points in Google's SERP.
      title: z.string().min(10).max(60),
      description: z.string().min(50).max(155),

      /**
       * Answer-first summary: a direct answer to the title question, rendered
       * above the body and emitted as schema `abstract`. Structural rather
       * than a prose convention, so generative engines get one clean,
       * self-contained chunk to lift and the gate can verify it exists.
       */
      answer: z.string().min(120).max(400),

      cluster: z.enum(['ai', 'ml', 'data', 'software-for-ai', 'geo']),
      subject: z.string().refine((s) => ALL_SUBJECTS.includes(s), {
        message: `subject must be declared in src/data/subjects.yaml. Known: ${ALL_SUBJECTS.join(', ')}`,
      }),

      publishDate: z.coerce.date(),
      updatedDate: z.coerce.date().optional(),
      author: z.string().default('Sandeep Sudheendra'),
      tags: z.array(z.string()).default([]),

      // Minimum three dated sources, unless the article declares its basis: "single" rests on one source that carries
      // it alone (a paper explained), "supported" on it and at least one more found for what it lacked
      // (scripts/publishing/sufficiency.mjs). Citation density is the strongest documented lever on generative-engine
      // visibility. The minimum per basis is checked below and in scripts/lib/checks.mjs.
      sources: z.array(source).min(1, 'at least 1 dated source is required'),
      basis: z.enum(['single', 'supported']).optional(),
      // Figures taken from a research paper, reused where its licence allows or redrawn from it, each credited.
      figureCredits: z.array(z.object({
        src: z.string().regex(/^\/images\/editorial\/[a-z0-9-]+-figure-[1-9]\.webp$/),
        credit: z.string().min(20).max(400),
        license: z.string().min(2),
        mode: z.enum(['reused', 'redrawn']),
      })).max(3).optional(),

      // Recency axis. Freshness is checked against newsHookMaxAgeDays by the gate.
      newsHook: z
        .object({
          headline: z.string().min(1),
          url: z.string().url(),
          date: z.coerce.date(),
        })
        .optional(),

      faq: z
        .array(z.object({ question: z.string().min(1), answer: z.string().min(1) }))
        .default([]),

      /** First-hand benchmark or project metric — the most citable content type. */
      originalData: z.boolean().default(false),
      draft: z.boolean().default(false),
      format: z.enum(['news', 'analysis', 'explainer']).optional(),
      // Older articles' structure; superseded by `template`. Mirrors LEGACY_SHAPES in scripts/publishing/templates.mjs.
      shape: z.enum([
        'what-changed', 'comparison', 'decision-guide', 'myth-vs-evidence', 'playbook', 'how-it-works', 'field-guide',
      ]).optional(),
      // Template the article was written to (supersedes `shape`). Mirrors TEMPLATES in scripts/publishing/templates.mjs.
      template: z.enum(['dispatch', 'teardown', 'scorecard', 'mythbuster', 'explained', 'playbook']).optional(),
      // Title style, and a short line above the title. Mirrors scripts/publishing/headers.mjs.
      headerStyle: z.enum(['casual', 'contrarian', 'versus', 'equation', 'question']).optional(),
      kicker: z.string().min(8).max(60).optional(),
      // Scannable boxes placed in the body with {{box-N}} markers; see src/plugins/remark-infoboxes.mjs.
      infoboxes: z.array(z.object({
        type: z.enum(['tldr', 'metrics', 'steps', 'mythPairs', 'verdict', 'checklist', 'callout']),
        title: z.string().max(40).optional(),
        items: z.array(z.object({
          label: z.string().max(80).optional(),
          text: z.string().min(2).max(140),
          value: z.string().max(24).optional(),
          source: z.string().url().optional(),
        })).min(1).max(8),
      })).max(4).default([]),
      automated: z.boolean().default(false),
      eventId: z.string().min(1).optional(),
      hero: z.object({
        src: z.string().regex(/^\/images\/editorial\/[a-z0-9-]+\.webp$/),
        alt: z.string().min(12).max(200),
        credit: z.string().min(1),
      }).optional(),
      // Set when a named human reviewed and edited an automated draft in the editor's desk (scripts/publishing/review.mjs).
      reviewedBy: z.string().min(3).optional(),
      // Set when the header stars Intelleo the lion; drives pose and shirt rotation (scripts/publishing/mascot.mjs).
      mascot: z.object({ pose: z.string().min(1), shirtBand: z.string().min(1) }).optional(),
      correction: z.string().min(10).optional(),
    })
    .superRefine((data, ctx) => {
      const minimum = data.basis === 'single' ? 1 : data.basis === 'supported' ? 2 : 3;
      if (data.sources.length < minimum) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['sources'],
          message: `at least ${minimum} dated sources are required${data.basis ? ` for basis "${data.basis}"` : ''}`,
        });
      }
      const allowed = SUBJECTS_BY_CLUSTER[data.cluster] ?? [];
      if (!allowed.includes(data.subject)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['subject'],
          message: `subject "${data.subject}" does not belong to cluster "${data.cluster}". Allowed: ${allowed.join(', ')}`,
        });
      }
      if (data.updatedDate && data.updatedDate < data.publishDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['updatedDate'],
          message: 'updatedDate cannot precede publishDate',
        });
      }
      if (data.automated && (!data.format || !data.hero || !data.eventId)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Automated articles require a format, event ID, and hero image.' });
      }
      if (data.format === 'news' && !data.newsHook) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['newsHook'], message: 'News requires a verified news hook.' });
      }
    }),
});

/**
 * Intelleo's first-hand experience: case studies, benchmarks, field notes.
 * Written by Intelleo, published at /experience/<slug>, and offered to the
 * writing agent as its only permitted source of "we" claims. Files starting
 * with `_` are authoring templates and are never published.
 */
const experience = defineCollection({
  loader: glob({ pattern: ['**/*.md', '!**/_*.md'], base: './src/content/experience' }),
  schema: z
    .object({
      title: z.string().min(10).max(80),
      description: z.string().min(50).max(155),
      kind: z.enum(['case-study', 'benchmark', 'field-note']),
      cluster: z.enum(['ai', 'ml', 'data', 'software-for-ai', 'geo']),
      subjects: z.array(z.string().refine((s) => ALL_SUBJECTS.includes(s), {
        message: 'subjects must be declared in src/data/subjects.yaml',
      })).min(1),
      publishDate: z.coerce.date(),
      updatedDate: z.coerce.date().optional(),
      author: z.string().default('Sandeep Sudheendra'),
      draft: z.boolean().default(false),
    }),
});

export const collections = { blog, experience };
export { SUBJECTS_BY_CLUSTER, ALL_SUBJECTS };
