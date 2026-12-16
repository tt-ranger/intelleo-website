# Intelleo blog design review

## Homepage and navigation

| Layout | Header and featured article | More from the blog |
| --- | --- | --- |
| Desktop at 1440px | [Homepage hero](hero-1440.png) | [Three recent posts](more-1440.png) |
| Mobile at 390px | [Homepage hero](hero-390.png) | [Three recent posts](more-390.png) |

The sticky header keeps Blog visible down to 320px. The homepage features the newest published article and shows the next three below the consulting sections. The layout stacks below 900px. The mobile header shortens the contact action at 760px.

Chromium checks covered 320, 358, 390, 768, 899, 900, 1024 and 1440px. Separate builds verified that the hero reverts to the consulting pitch when no articles are published and the lower section stays hidden until a second post is published.

## Blog listing

The production previews show all eight published articles as of 14 December 2026. The comparison images use the handoff's six example articles and images in a temporary browser session to check spacing and typography. Only the real articles and illustrations ship in the site.

| Container | Production preview | Reference and implementation | Tile width | Image height | Divider width |
| --- | --- | --- | ---: | ---: | ---: |
| 768px | [Desktop](blog-768.png) | [Desktop comparison](comparison-768.png) | 224.52px | 136.89px | 112.25px |
| 358px | [Mobile](blog-358.png) | [Mobile comparison](comparison-358.png) | 155.03px | 124.02px | 77.52px |

The Intelleo wordmark occupies more horizontal space than the sample logo, shifting the desktop filters slightly. Several real headlines need three lines. Each row grows with its longest headline, keeping the dividers aligned.

## Implementation

- `src/layouts/Base.astro`, `src/components/Header.astro` and `src/components/Footer.astro` enable the listing layout and move company navigation into its footer.
- `src/pages/blog/index.astro` and `src/pages/blog/page/[page].astro` share `src/components/BlogGrid.astro` and `src/styles/blog.css`. The homepage and listing share `src/components/BlogTile.astro` and `src/styles/blog-tile.css`. The fonts and licenses are in `public/fonts/blog/`.
- `src/lib/content.ts`, `src/lib/blog.ts` and `src/pages/blog-index.json.ts` build and filter the published archive. Engineering includes Data and Software for AI, Tech includes GEO, and AI includes AI and ML.
- `scripts/__tests__/blog.test.mjs` tests topic groups, thumbnail selection, search, pagination and URL handling.

## Verification

- The production build generated 24 pages. All 283 tests passed. TypeScript and Astro diagnostics passed. The Astro checker ran from a temporary installation.
- Chromium passed layout checks at 320, 358, 639, 640, 768, 1024 and 1440px. The comparison captures were taken after the fonts loaded.
- Browser checks covered keyboard navigation, one- to three-line headlines, filters, result counts, empty results, reset, reduced motion, hover effects and browser Back. The article grid remained usable with JavaScript disabled and with the search index unavailable.
- A separate build with 58 published articles and one draft verified static and filtered pagination, search across pages and draft exclusion.
- Article breadcrumbs now say Blog in both the visible navigation and structured data. Canonical URLs and article content are unchanged. The RSS feed, sitemap and llms.txt were unchanged.
- The offline editorial gate still reports the same two stale news hooks for Qwen4 and MolmoWeb 2 that it reported before the redesign.

## Topic illustrations

The built-in image generator created three original illustrations. Each prompt combined the shared direction below with the corresponding subject. The site uses 900 × 600 WebP versions when an article has no hero or uses a title card.

> Full-bleed landscape 3:2 editorial illustration for a premium technology blog. One striking physical metaphor, tactile studio macro photography of a meticulously crafted 3D art object. Fill the frame with the subject on a dark ground, centered focal detail safe for narrower crops, vivid material, strong shape readable at thumbnail size, restrained design, crisp depth and realistic highlights. Absolutely no text, labels, symbols, people, borders, logos or watermarks.

### [AI](../../../public/images/blog/ai.webp)

> Illustrate AI agents exploring the web with countless hair-fine luminous icy blue and cobalt optical fibers that sweep in graceful overlapping arcs and converge into a sharp glowing blue knot near the center. Tiny scattered pinpoints of light and structured dark navy negative space between the flowing strands.

### [Engineering](../../../public/images/blog/engineering.webp)

> Illustrate document ingestion with an exploded stack of five translucent amber-orange glass sheets, like floating layers of paper seen in three-quarter perspective. Sharp brilliant copper edges, faint stippled texture, precise even vertical spacing, rich burnt-orange refractions and pooled light on dark brown.

### [Tech](../../../public/images/blog/tech.webp)

> Illustrate selection of one source from many with precisely aligned rows of deep violet frosted glass spheres extending beyond the frame on a dark purple surface, with just one luminous warm yellow sphere at the center. Low oblique view over the field with subtle shallow depth of field, tangible material, beautiful warm reflection onto the adjacent spheres.
