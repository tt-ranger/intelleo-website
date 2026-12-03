// An article as the pipeline writes it (frontmatter, boxes, two figures with images, evidence), for editor tests.
import { stringify } from 'yaml';
import { placeFigures } from '../../publishing/article.mjs';
import { renderFigure } from '../../publishing/figures.mjs';

export const slug = 'build-retrieval-around-the-files-agents-need-ca7efba5';
export const sources = [
  { id: 12, url: 'https://primary.example/guide', title: 'The guide', publisher: 'Primary', kind: 'primary', date: '2026-11-24T00:00:00.000Z', lead: true, excerpts: ['Managed ingestion is in Public Preview.'] },
  { id: 2, url: 'https://news.example/story', title: 'The story', publisher: 'News', kind: 'independent', date: '2026-11-30T00:00:00.000Z', lead: false, excerpts: ['Elastic moved retrieval to the center.'] },
  { id: 36, url: 'https://tracker.example/nov', title: 'The tracker', publisher: 'Tracker', kind: 'independent', date: '2026-11-30T00:00:00.000Z', lead: false, excerpts: ['A new embedding model.'] },
];
export const figures = [
  { kind: 'decision', title: 'Choose a route to test', caption: 'Compare both routes on the same files, then choose on the evidence.', alt: 'Decision guide for choosing an ingestion route.', units: '', placement: 1, columns: [], axes: { x: '', y: '' },
    items: [{ label: 'Managed route meets the needs', detail: 'Prefer the managed route.', cells: [], sourceId: -1, excerpt: '', value: 0 },
      { label: 'You need more control here', detail: 'Prototype the assembled route.', cells: [], sourceId: -1, excerpt: '', value: 0 }] },
  { kind: 'flow', title: 'The pilot in four steps', caption: 'Run the pilot in this order so each step has what it needs.', alt: 'Flow: assemble, label, compare, trace.', units: '', placement: 2, columns: [], axes: { x: '', y: '' },
    items: ['Assemble', 'Label', 'Compare', 'Trace'].map((label) => ({ label, detail: '', cells: [], sourceId: -1, excerpt: '', value: 0 })) },
];

export async function fixture() {
  const body = [
    'Opening paragraph about the files an agent needs.', '{{box-1}}', '## 1. Which parts do you own?',
    'The [guide](https://primary.example/guide) says so, and [the tracker](https://tracker.example/nov) lists a model.', '{{figure-1}}',
    '## 2. How do you run the pilot?', 'Per [the story](https://news.example/story), retrieval matters.', '{{figure-2}}', '- one\n- two',
  ].join('\n\n');
  const data = {
    title: 'Build retrieval around the files agents need', kicker: 'Naturally, in the notes', description: 'A description.', answer: 'An answer.',
    automated: true, template: 'playbook', cluster: 'software-for-ai',
    infoboxes: [{ type: 'tldr', items: [{ text: 'Test retrieval first.', source: 'https://tracker.example/nov' }] }],
    publishDate: new Date('2026-12-02T09:00:00.000Z'),
    sources: sources.map(({ url, title, publisher, date }) => ({ url, title, publisher, date: new Date(date) })),
    hero: { src: `/images/editorial/${slug}.webp`, alt: 'Illustration: people at work.', credit: 'Illustration generated with AI.' },
  };
  const markdown = `---\n${stringify(data)}---\n\n${placeFigures(body, figures, slug).trim()}\n`;
  const images = await Promise.all(figures.map(async (figure, n) => ({ src: `/images/editorial/${slug}-figure-${n + 1}.webp`, image: (await renderFigure(figure)).toString('base64') })));
  const evidence = { brief: { sources }, figures, claims: [{ claim: 'c', evidence: [{ sourceId: 36, excerpt: 'x' }] }, { claim: 'd', evidence: [{ sourceId: 12, excerpt: 'y' }] }] };
  return { slug, markdown, evidence, image: 'aGVybw==', figures: images };
}
