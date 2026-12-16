import { getCollection } from 'astro:content';
import { SITE, AUTHOR, CLUSTERS, CLUSTER_IDS, POLICY } from '../data/site';
import { getPublished } from '../lib/content';

/**
 * /llms.txt (llmstxt.org): a plain Markdown map of the site for language
 * models. Generated at build time so it always lists the current articles.
 */
export const prerender = true;

const url = (path: string) => new URL(path, SITE.url).href;
const line = (title: string, href: string, note?: string) => `- [${title}](${url(href)})${note ? `: ${note}` : ''}`;

export async function GET() {
  const posts = (await getPublished()).slice(0, 30);
  const experience = (await getCollection('experience', ({ data }) => !data.draft)).sort(
    (a, b) => b.data.publishDate.valueOf() - a.data.publishDate.valueOf(),
  );

  const sections = [
    `# ${SITE.name}`,
    `> ${SITE.description}`,
    `${SITE.name} is based in India and founded by ${AUTHOR.name}. Contact: ${SITE.email}.`,
    [
      '## About',
      line('About Intelleo', '/about'),
      line('How our articles are made', POLICY.editorial),
      line('Editorial policy and AI use', POLICY.editorialPolicy),
      line('Corrections', POLICY.corrections),
    ].join('\n'),
    ['## Topics', ...CLUSTER_IDS.map((id) => line(CLUSTERS[id].label, `/topics/${id}`, CLUSTERS[id].blurb))].join('\n'),
    ...(experience.length
      ? [
          [
            '## Case studies and field notes',
            ...experience.map((e) => line(e.data.title, `${POLICY.experience}/${e.id}`, e.data.description)),
          ].join('\n'),
        ]
      : []),
    ['## Articles', ...posts.map((p) => line(p.data.title, `/blog/${p.id}`, p.data.description))].join('\n'),
  ];

  return new Response(`${sections.join('\n\n')}\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
