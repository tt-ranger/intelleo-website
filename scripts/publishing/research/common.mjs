/** Helpers shared by the research stages. */

export const DAY = 86_400_000;

export const clean = (value) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
