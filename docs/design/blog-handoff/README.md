# Intelleo Digital · Blog design brief

Recreate the blog listing for Intelleo Digital using the two screenshots in this folder as the visual reference. The final choice is an image-led **equal grid** with a **half-width tapered silver line below each article**. This supersedes earlier asymmetric, gallery and split-index concepts.

## Implementation

1. Inspect the existing site, blog routes, content model, shared header, font setup and test commands. Implement in the existing stack. Keep Intelleo Digital branding, URLs, content and publishing workflow. Scope the styles to the blog. “Strata” is a placeholder wordmark. If the site already has a global header, integrate the blog controls without duplicating the branding.
2. Match `desktop-768.png` and `mobile-358.png` at the indicated container widths in CSS pixels. Use the accompanying `blog.css` as a starting point. Adapt its class names to the project's conventions. Put `.blog-bar` and `.blog-grid` inside `.blog-index` so container units resolve correctly. Respect the site's content width on large displays.
3. Use the site's real posts and imagery. For visual testing, `sample-images.png` is a 3 × 2 sheet of six square images in reading order. The subjects are AI context, cache layers, GPU, network latency, keyboards and AI evaluation. Use separate images in production. Crop consistently with object-fit cover. Never stretch the image or put text on top of it.
4. Load Instrument Serif regular for headlines and DM Sans regular and semibold for controls and metadata. The supplied WOFF2 files include their licenses. Use the project's font loader and avoid duplicate loads. Preserve the existing logo type.

## What the reader sees

- A near-black canvas, warm white headlines, muted silver secondary text and pale blue categories. The tiles sit directly on the page. Omit card backgrounds, shadows, top borders and vertical rules.
- A single desktop header row with the wordmark at left, **All posts · Engineering · Tech · AI** centered, and a rounded **Search posts** field at right. Give the selected topic a short pale blue underline. A faint rule below the header is separate from the tile dividers.
- Three equal columns from 640px, two below 640px. At phone widths put the brand and search on the first line, then spread the four filters evenly on a second line. Keep two columns even when the last row has one result.
- Each tile contains a full-width image, a line of category and reading time separated by a muted dot, then a balanced serif headline with a small northeast arrow aligned to the first line on desktop. Hide the arrow on phones. Reserve two lines and allow longer titles to increase the shared row height without clipping.
- Align the silver line under each tile to the image's left edge. Start at 2px thick, fade slightly and taper to a point at exactly 50% of the tile width. Keep its vertical position aligned across every row. The CSS uses a clipped pseudo-element so the line physically narrows.

## Interactions

Use a labeled search input and native topic buttons with pressed states. Start on All posts. Filter as the user types, matching title, category, excerpt and keywords case-insensitively within the active topic. Switching topics retains the query. Show a helpful empty state with a reset action that clears both filters. Announce result counts politely. Link each entire tile to its article using one accessible link. Preserve query, topic and scroll position on return. Use a subtle image zoom and blue headline on hover, visible keyboard focus and reduced-motion support.

## Verify before handing back

Check 320, 358, 640, 768 and 1024px widths. At 768px expect six tiles in two rows, each roughly 225px wide with a 137px image and 112px underline. At 358px expect three rows, each tile roughly 155px wide with a 124px image and 77px underline. Compare screenshots after fonts load. Verify one-, two- and three-line headlines, keyboard navigation, combined filters, empty results, article navigation and return. Run the repository's relevant checks and report changed files, test results and any remaining visual discrepancies.
