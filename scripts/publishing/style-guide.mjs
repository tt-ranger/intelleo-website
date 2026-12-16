/**
 * Intelleo's editorial direction, in one place. Hero selection, the reader brief, planning, writing, the architect
 * (boxes and figures), patches and the editorial review all quote from here, so every stage aims at the same reader
 * and the same kind of article.
 */

/** Who every article is for. */
export const READER =
  'an intelligent, curious reader with no specialist background in the subject: numerate, short of time, not an engineer';

/** What the reader should understand by the end of every article. */
export const READER_QUESTIONS = Object.freeze([
  'What happened?',
  'Why is it interesting?',
  'How does it work?',
  'How do we know?',
  'What remains uncertain?',
]);

/** How a number keeps its meaning when an article is simplified. */
export const NUMBER_RULES = `Every important number keeps what gives it meaning: its unit, its denominator ("12 of 40
tasks", not "12 tasks"), the baseline it is compared with ("up from 31% for the previous model"), the scope of the
experiment it comes from ("on 40 physics problems"), and who reports it ("the authors report").`;

/** The shared style guide, quoted into the prompts of every stage. */
export const STYLE_GUIDE = `Intelleo's editorial direction. Intelleo explains interesting developments in AI, ML and data
to ${READER}. By the end the reader should know: ${READER_QUESTIONS.join(' ')}
- Lead with something concrete: the strongest example, case or surprising observation the material offers, within the
  first 100 words of the body. Prefer one sustained example, carried through the article, over several disconnected ones.
- Explain the idea before naming it: describe the concept in plain words, then give the technical term if the reader
  needs it at all. Keep technical depth only where it is needed to understand the finding.
- Use a number only when it strengthens understanding, round it where that reads better, and say what it means.
  ${NUMBER_RULES}
- Keep reported findings, Intelleo's interpretation and speculation distinct, and mark which is which ("the authors
  found…", "this suggests…", "it is not yet known whether…").
- Say what the work does not show: its limits are part of the story, stated once and plainly.
- No routine implementation checklists, generic advice, filler, or manufactured misconceptions ("many people think…")
  that no source reports.
- End with an insight, an implication or an open question the article has earned, not a summary.`;
