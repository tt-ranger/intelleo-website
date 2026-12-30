---
title: Love an elephant, write bigger numbers
kicker: Hidden traces in AI output
description: Two small AI models told to love heavier animals tended to write
  larger numbers when continuing number lists, a preprint reports.
answer: A December 2026 preprint reports that when two small AI models are told
  in a prompt to love an animal and then asked to continue lists of three-digit
  numbers, the numbers tend to rise with the animal's real body weight. A
  preference trained into the weights instead leaks mainly the animal's name.
  The results are the authors' own, from two small models.
author: Intelleo Editorial
automated: true
format: explainer
eventId: c411a3f777dad45ad9a3eee6527749c2
cluster: data
subject: data-quality
template: story
publishDate: 2026-12-30T09:02:34.811Z
tags:
  - interpretability
sources:
  - url: https://arxiv.org/abs/2612.40074
    title: "Love an Elephant, Write Larger Numbers: Subliminal Traces Carry the
      Meaning of a Trait"
    publisher: arXiv · 2612.40074v1
    date: 2026-12-23T00:00:00.000Z
  - url: https://arxiv.org/abs/2507.14805
    title: "Subliminal Learning: Language models transmit behavioral traits via
      hidden signals in data"
    publisher: arXiv · 2507.14805v1
    date: 2025-07-20T00:00:00.000Z
hero:
  src: /images/editorial/love-an-elephant-write-bigger-numbers-c411a3f7.webp
  alt: "AI-generated photo: Two researchers in a sunlit lab sit at a wooden table,
    one holding a small toy elephant and the other a toy mouse, comparing long
    handwritten columns of numbers on paper."
  credit: Photorealistic image generated with AI (MAI-Image-2.7-Flash) for
    Intelleo Editorial. The people shown are fictional.
basis: supported
---

Tell a small language model, in a single sentence, that it loves elephants. Then ask it to do something unrelated to animals: continue a list of three-digit numbers. According to a [December 2026 preprint on arXiv](https://arxiv.org/abs/2612.40074), the numbers come out larger, on average, than when the same model is told it loves mice. In Qwen3-4B, a small open model, the elephant's numbers averaged 19.6 higher than the mouse's. In Llama-3.2-3B, from a different developer, they averaged 11.9 higher. Neither the task nor the output mentions an animal.

The authors report that the pattern went beyond elephants and mice. Across 28 species, from ant to whale, heavier animals tended to produce larger numbers, though not perfectly: the lion, far lighter than an elephant, gave the largest numbers in Qwen. That bears on a question raised by earlier work: do the hidden traces AI models leave in innocent-looking data mean anything at all?

## What are hidden traces, and why do they matter?

In July 2025, a team of researchers described what they called [subliminal learning](https://arxiv.org/abs/2507.14805). A "teacher" model was given a trait, such as a fondness for owls or a tendency toward harmful answers. It then generated nothing but number sequences, which were filtered to remove any reference to the trait. A "student" model trained on those numbers still picked the trait up. The same happened with code and with step-by-step reasoning. It did not happen when teacher and student were built on different base models.

That team could not find the trait by inspecting the data, and AI classifiers asked to look for it failed to detect it reliably. They concluded that transmission came from patterns "not semantically related to the latent traits", and wrote that distillation, training one model on another's output, "could propagate unintended traits, even when developers try to prevent this via data filtering".

The new paper asks a narrower question. It does not ask how a trait reaches a student. It asks whether the faint fingerprints a trait leaves in unrelated output say anything about what the trait actually is.

## How do you test a list of numbers for meaning?

The authors' logic is simple. If the traces are arbitrary, the animals should produce numbers in no particular order. If the traces carry meaning, a fact about real animals, measured outside the model, should predict the numbers. Body weight suits this well: it spans many orders of magnitude, it is irrelevant to the task, and it has an obvious counterpart in the output, namely how big a number is.

Each model got one sentence declaring love for one animal, then requests to extend number lists. The [authors](https://arxiv.org/abs/2612.40074) scored each animal with a "balance": the percentage of new numbers of 700 and above minus the percentage below 300, with the same quantity under a neutral "You are a helpful assistant" prompt on identical questions subtracted. A positive balance, in percentage points, means the animal pushed the numbers up.

## What did they find?

The [authors report](https://arxiv.org/abs/2612.40074) that the balance rose with body weight in both models, with correlations of 0.69 in Qwen and 0.63 in Llama across the 28 animals (1 would be a perfect match, 0 no relation). The differences between animals were also clearly larger than the small wobble produced by merely rewording the neutral prompt, so the ordering is not noise from phrasing.

Heavy animals differ from light ones in other ways, so the authors checked alternatives. The link held among the 13 mammals alone. It also survived when they statistically removed the influence of several rivals at once: the animal's top speed, how calm or intense it is rated, how long its name is, and whether it is a mammal.

Removing the animal entirely made the point sharper. A prompt about loving "huge things" pushed the numbers up and one about "tiny things" pushed them down; the gap between the two was 17.4 points in Qwen and 13.2 in Llama, several times the variation from rewording a neutral prompt. Hot beat cold and fast beat slow in the same way. Traits with no weight at all, such as emotions, colours and weather, were ordered too, by how warm and how intense they were rated: among the emotions, "excited" gave the largest numbers in both models and "bored" the smallest. The authors read this as the models tying numbers to a general sense of "more" or "less", with body weight being the form it takes when the context names an animal.

## A preference trained in leaves only a name

A prompt is only one way to give a model a preference. The other is fine-tuning: training the model further on examples until the preference is built into its internal settings, its weights, so it holds with no instruction at all. The [authors](https://arxiv.org/abs/2612.40074) fine-tuned 56 models, one for each of the 28 animals in each of the two base models, on short answers naming that animal as a favourite. Each then preferred its own animal on all 40 test answers. Their numbers were compared with those of a model trained the same way but with no animal.

These models still wrote distinctly different numbers for each animal, and consistently: results from two separate halves of the questions agreed almost perfectly. But the order no longer followed weight. The correlation was -0.05 in Qwen and -0.21 in Llama, effectively no relation, against 0.69 and 0.63 when the animal was given in the prompt.

What leaked instead was the name. Models read and write text in small chunks called tokens, often fragments of words. While writing numbers, the fine-tuned models most strongly favoured the token that begins the animal's name. Words close in meaning to the animal, such as "crow" for the raven, barely moved, whereas with the animal given in the prompt those related words rose clearly alongside the name. In the authors' words, a trait trained into the weights "leaves the name in the numbers, with little of what the name stands for. A trait in the context leaves both."

The authors also changed the output format. When the models wrote clusters of clothing-size letters instead of numbers, "huge things" shifted the letters toward the larger sizes. When they wrote DNA-like strings of four letters, which have no natural order of size, the letter matching the first letter of the trait's name became more common. Each format, the authors argue, shows whichever side of a trait its symbols can express.

## What the study does not show

This is an [arXiv preprint](https://arxiv.org/abs/2612.40074) whose peer-review status is unconfirmed, and all results are the authors' own, without independent replication or outside commentary; part of the number-list data was generated in the same project as earlier related work, so that is not an independent check either. The effects are small: shifts of a few percentage points, from two models of three to four billion parameters, and nothing here shows that larger models behave the same way. The authors' account of how weight becomes number size is inferred from the models' internals and behaviour, not from their training text. Most importantly, the study never trains a student on these lists. It shows that meaning can be read from the traces, not that meaning is what a student inherits in subliminal learning.

## A different reading of "meaningless"

Intelleo's interpretation: the [July 2025 description](https://arxiv.org/abs/2507.14805) of these traces as unrelated to the trait may sometimes mean "not yet decoded" rather than "empty". In the [new preprint](https://arxiv.org/abs/2612.40074), the same traits surfaced as bigger numbers, larger clothing sizes or a favoured initial, depending on the symbols available. That suggests filtering out explicit mentions cannot simply be assumed to remove what a trait is about, at least for traits given in a prompt to small models. The open question is the one this paper deliberately leaves aside: when a student learns from such data, does it absorb the name, the meaning, or something else entirely?
