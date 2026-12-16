/**
 * Browser behaviour of the blog listing: topic buttons, search, pagination and history. The page works without it
 * (plain links); once /blog-index.json loads, filtering happens in place and the URL keeps the state.
 * The pure helpers are tested in scripts/__tests__/blog.test.mjs.
 */
import { blogHref, blogPage, TOPICS, type BlogCard, type Topic } from './blog.ts';

export interface FilterState {
  topic: Topic;
  query: string;
  page: number;
}

/** Filter state from a query string such as `?topic=ai&q=rag&page=2`. Unknown topics fall back to all posts. */
export function readFilterState(search: string): FilterState {
  const params = new URLSearchParams(search);
  const selected = params.get('topic') ?? 'all';
  return {
    topic: Object.hasOwn(TOPICS, selected) ? (selected as Topic) : 'all',
    query: params.get('q') ?? '',
    page: Number(params.get('page') ?? 1),
  };
}

export const isFiltered = ({ topic, query }: Pick<FilterState, 'topic' | 'query'>) => topic !== 'all' || query !== '';

/** Screen-reader status: the unfiltered total on load, the match count after filtering. */
export function countText(total: number, filtered: boolean) {
  if (filtered) return `${total} ${total === 1 ? 'post' : 'posts'} found`;
  return total === 1 ? '1 post' : `${total} posts`;
}

/** Newer/older links for a filtered page: hidden at either end, otherwise pointing at the neighbouring page. */
export function pagerLinks(page: number, last: number, topic: Topic, query: string) {
  return {
    prev: page - 1 < 1 ? null : blogHref(page - 1, topic, query),
    next: page + 1 > last ? null : blogHref(page + 1, topic, query),
  };
}

/** Wires the server-rendered listing to the search index. Call once on a page that has BlogGrid. */
export function mountBlogFilters(doc: Document = document) {
  const grid = doc.querySelector<HTMLElement>('.blog-grid')!;
  const count = doc.querySelector('#blog-count')!;
  const input = doc.querySelector<HTMLInputElement>('.blog-tools input')!;
  const buttons = doc.querySelectorAll<HTMLButtonElement>('.blog-tools button');
  const empty = doc.querySelector<HTMLElement>('.blog-empty')!;
  const pager = doc.querySelector<HTMLElement>('.blog-pager')!;

  function enableFilters(cards: BlogCard[]) {
    const initial = readFilterState(location.search);
    let topic = initial.topic;
    input.value = initial.query;

    // Reuse the server's markup, including the links that work before the index loads.
    const links = new Map(Array.from(grid.querySelectorAll('a'), (a) => [a.getAttribute('href')!, a]));
    const template = grid.querySelector('a')!;
    function tile(card: BlogCard, index: number) {
      const link = links.get(card.href) ?? (template.cloneNode(true) as HTMLAnchorElement);
      link.href = card.href;
      const image = link.querySelector('img')!;
      image.loading = index < 3 ? 'eager' : 'lazy';
      if (image.getAttribute('src') !== card.image) image.src = card.image;
      link.querySelector('.category')!.textContent = TOPICS[card.topic];
      link.querySelector('.duration')!.textContent = `${card.minutes} min read`;
      link.querySelector('.tile-title')!.textContent = card.title;
      return link;
    }

    function render(requested: number) {
      const query = input.value;
      const result = blogPage(cards, topic, query, requested);
      const { page, last, total } = result;
      for (const button of buttons) {
        button.setAttribute('aria-pressed', String(button.dataset.topic === topic));
      }
      grid.replaceChildren(...result.cards.map(tile));
      grid.hidden = total === 0;
      empty.hidden = total !== 0;
      count.textContent = countText(total, true);
      pager.hidden = last <= 1;
      pager.querySelector('span')!.textContent = `Page ${page} of ${last}`;
      const targets = pagerLinks(page, last, topic, query);
      for (const link of pager.querySelectorAll('a')) {
        const href = link.rel === 'prev' ? targets.prev : targets.next;
        link.hidden = href === null;
        if (href === null) link.removeAttribute('href');
        else link.href = href;
      }
    }

    function filter() {
      render(1);
      history.replaceState(history.state, '', blogHref(1, topic, input.value));
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    input.disabled = false;
    input.addEventListener('input', filter);
    for (const button of buttons) {
      button.disabled = false;
      button.addEventListener('click', () => {
        topic = button.dataset.topic as Topic;
        filter();
      });
    }
    empty.querySelector('button')!.addEventListener('click', () => {
      input.value = '';
      topic = 'all';
      filter();
      input.focus();
    });

    if (isFiltered({ topic, query: input.value })) render(initial.page);
    else count.textContent = countText(cards.length, false);

    // A history traversal without the back/forward cache may restore scroll before
    // filtered rows and fonts are ready. Keep the offset on this history entry only.
    const offset = history.state?.blogScroll;
    if (offset) doc.fonts.ready.then(() => window.scrollTo({ top: offset, behavior: 'instant' }));
    window.addEventListener('pagehide', () => {
      history.replaceState({ ...history.state, blogScroll: window.scrollY }, '');
    });
  }

  if (grid.firstElementChild) {
    fetch('/blog-index.json')
      .then((response) => {
        if (!response.ok) throw new Error('Blog index unavailable');
        return response.json();
      })
      .then(enableFilters)
      .catch(() => {
        count.className = 'blog-notice';
        count.textContent = 'Search is unavailable. You can still browse the articles below.';
      });
  }
}
