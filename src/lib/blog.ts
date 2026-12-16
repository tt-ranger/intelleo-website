import type { ClusterId } from '../data/site';

export const PAGE_SIZE = 24;
export const TOPICS = {
  all: 'All posts',
  engineering: 'Engineering',
  tech: 'Tech',
  ai: 'AI',
} as const;
export type Topic = keyof typeof TOPICS;

// These are reader-facing groupings only. Article and topic URLs use the original clusters.
export const CLUSTER_TOPIC = {
  ai: 'ai',
  ml: 'ai',
  data: 'engineering',
  'software-for-ai': 'engineering',
  geo: 'tech',
} as const satisfies Record<ClusterId, Exclude<Topic, 'all'>>;

export interface BlogCard {
  href: string;
  title: string;
  topic: Exclude<Topic, 'all'>;
  image: string;
  minutes: number;
  keywords: string;
}

export function thumbnail(topic: BlogCard['topic'], hero?: { src: string; alt: string; credit: string }) {
  // The publisher's fallback title cards repeat the headline and crop through the lettering.
  if (!hero || hero.alt.startsWith('Title card:') || hero.credit === 'Title card by Intelleo Editorial.') {
    return `/images/blog/${topic}.webp`;
  }
  return hero.src;
}

export function blogPage(cards: BlogCard[], topic: Topic, query: string, requested = 1) {
  const term = query.trim().toLowerCase();
  const matches = cards.filter(
    (card) =>
      (topic === 'all' || card.topic === topic) &&
      (!term || [card.title, TOPICS[card.topic], card.keywords].some((s) => s.toLowerCase().includes(term))),
  );
  const last = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const page = Number.isInteger(requested) ? Math.max(1, Math.min(requested, last)) : 1;
  return {
    cards: matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total: matches.length,
    page,
    last,
  };
}

export function blogHref(page: number, topic: Topic = 'all', query = '') {
  const params = new URLSearchParams();
  if (topic !== 'all') params.set('topic', topic);
  if (query) params.set('q', query);
  if (!params.size) return page === 1 ? '/blog' : `/blog/page/${page}`;
  if (page > 1) params.set('page', String(page));
  return `/blog?${params}`;
}
