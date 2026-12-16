/** How many times each stage of produceDraft may try before the draft is rewritten, held or dropped. */

// Full writes of the article. Most problems are fixed in place (patches, repairs, redesigns), so a second write is
// for a draft whose problems run through it.
export const DRAFT_ATTEMPTS = 2;

// Patches of a draft's failing fields or sections before it counts as a failed attempt, and designs of its boxes and
// figures (the first and the retries) before the attempt is lost.
export const PATCH_ROUNDS = 2;

export const VISUAL_TRIES = 3;

// Rounds of fixing the fact-check's blockers in place and rechecking them, and the share of paragraphs they may
// touch before the fix is a rewrite instead.
export const FACT_ROUNDS = 3;

export const PATCHABLE_SHARE = 0.4;
