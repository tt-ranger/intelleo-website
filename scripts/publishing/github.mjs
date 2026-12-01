import { load } from 'cheerio';
import { parseArticleText } from '../lib/articles.mjs';
import { digestOf, figureSrc } from './article.mjs';

export function artifactPaths(artifact) {
  const { slug, markdown, hero, image, digest, figures = [] } = artifact;
  if (!/^[a-z0-9-]{10,80}$/.test(slug) || hero?.src !== `/images/editorial/${slug}.webp`
    || figures.some(({ src }, index) => src !== figureSrc(slug, index + 1))
    || digestOf(artifact) !== digest || !artifact.facts?.pass || !artifact.editorial?.pass) {
    throw new Error('Draft lacks an intact fact-check and editorial verdict.');
  }
  return [
    [`src/content/blog/${slug}.md`, Buffer.from(markdown, 'utf8').toString('base64')],
    [`public${hero.src}`, image],
    ...figures.map(({ src, image: data }) => [`public${src}`, data]),
  ];
}

export async function verifyLive(artifact, { site = 'https://www.intelleo.in', fetchImpl = fetch } = {}) {
  const page = new URL(`/blog/${artifact.slug}`, site).href;
  const article = parseArticleText(artifact.markdown, artifact.slug);
  const targets = [page, new URL(artifact.hero.src, site).href, new URL('/blog', site).href, new URL('/rss.xml', site).href];
  try {
    const responses = await Promise.all(targets.map((url) =>
      fetchImpl(url, { cache: 'no-store', signal: AbortSignal.timeout(12000) })));
    if (responses.some((response) => !response.ok) || !responses[1].headers.get('content-type')?.includes('image/webp')) return false;
    const [html, image, index, rss] = await Promise.all([
      responses[0].text(), responses[1].arrayBuffer(), responses[2].text(), responses[3].text(),
    ]);
    const $ = load(html);
    const feed = load(rss, { xml: true });
    const featured = load(index);
    const canonical = $('link[rel="canonical"]').attr('href')?.replace(/\/$/, '');
    const revision = article.data.updatedDate;
    const liveRevision = $('meta[property="article:modified_time"]').attr('content')
      ?? [...$('script[type="application/ld+json"]')].map((node) => $(node).text()).join(' ');
    return canonical === page && $('h1').first().text() === article.data.title
      && (!revision || liveRevision.includes(new Date(revision).toISOString()))
      && $('figure.article-hero img').attr('src') === artifact.hero.src
      && Buffer.from(image).toString('base64') === artifact.image
      && featured(`a[href="/blog/${artifact.slug}"]`).length > 0
      && feed('item link').toArray().some((node) => feed(node).text().replace(/\/$/, '') === page);
  } catch {
    return false;
  }
}
