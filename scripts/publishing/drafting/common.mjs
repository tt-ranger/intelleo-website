/** Small helpers and limits every drafting stage uses: whitespace cleanup, body paragraphs, field lengths. */
import { integer, object, text } from '../models.mjs';

export const HOUR = 3600000;

export const passage = object({ sourceId: integer, excerpt: text });

/** The body's prose paragraphs, numbered from 1: no headings, box or figure markers, figure images or captions. */
export function bodyParagraphs(body) {
  return body
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(
      (block) =>
        block &&
        !/^#{1,6} /.test(block) &&
        !/^\{\{(box|figure)-\d+\}\}$/.test(block) &&
        !/^!\[[^\]]*\]\([^)]*\)$/.test(block) &&
        !/^\*Figure \d+: .*\*$/.test(block),
    );
}

export const clean = (value) => value.replace(/\s+/g, ' ').trim();

export const FIELD_LENGTHS = [
  ['title', 10, 60],
  ['description', 50, 155],
  ['answer', 120, 400],
];
