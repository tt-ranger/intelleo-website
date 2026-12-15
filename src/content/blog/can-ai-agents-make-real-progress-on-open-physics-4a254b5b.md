---
title: Can AI agents make real progress on open physics?
kicker: For anyone weighing claims that AI can do science
description: A physics benchmark gave AI agents unsolved problems with checkable
  answers. They beat known results on most, best at proofs and certified
  calculations.
answer: In a test built by the OpenPhysics-Bench team, AI agents beat the best
  known result on 30 of 41 unsolved physics problems. The runs produced 35
  results judged new. The agents did better at proofs and certified calculations
  than at inventing new designs. The builders ran the checks themselves, and the
  work is an unreviewed preprint.
author: Intelleo Editorial
automated: true
format: analysis
eventId: 4a254b5b084496d061d4a2ba786d5068
cluster: ml
subject: model-evaluation
template: explained
headerStyle: question
infoboxes:
  - type: tldr
    items:
      - label: Headline result
        text: Agents beat the best known result on 30 of 41 problems
        source: https://arxiv.org/abs/2612.18501
      - label: Proof beats invention
        text: Proofs and certified computations succeeded more often than new
          constructions
        source: https://arxiv.org/abs/2612.18501
      - label: Maxwell's charges
        text: Five equal charges gave at least 18 balance points
        source: https://arxiv.org/abs/2612.18501
      - label: Caveat
        text: Preprint, not yet peer reviewed; builders ran the checks
  - type: metrics
    items:
      - label: open problems improved
        text: Open problems where agents beat the best known result
        value: 30 of 41
        source: https://arxiv.org/abs/2612.18501
      - label: new results
        text: Results verified independently and judged new
        value: "35"
        source: https://arxiv.org/abs/2612.18501
      - label: autonomous runs
        text: Research runs, six hours each per task
        value: 1,200
        source: https://arxiv.org/abs/2612.18501
  - type: callout
    items:
      - label: Scope
        text: Humans chose the problems; no laboratory experiments were run
publishDate: 2026-12-15T09:00:34.741Z
tags:
  - physics
  - benchmarks
sources:
  - url: https://arxiv.org/abs/2612.18501
    title: "OpenPhysics-Bench: Measuring Autonomous AI Research at the Frontier of
      Physics"
    publisher: arXiv · 2612.18501v1
    date: 2026-12-11T00:00:00.000Z
hero:
  src: /images/editorial/can-ai-agents-make-real-progress-on-open-physics-4a254b5b.webp
  alt: "AI-generated photo: Two physicists lean over a wooden lab bench in warm
    afternoon light, arranging small metal spheres on thin rods into a
    double-pyramid shape while one points at a gap between them."
  credit: Photorealistic image generated with AI (MAI-Image-2.7-Flash) for
    Intelleo Editorial. The people shown are fictional.
basis: single
figureCredits:
  - src: /images/editorial/can-ai-agents-make-real-progress-on-open-physics-4a254b5b-figure-1.webp
    credit: "Figure 1 from Chen et al., “OpenPhysics-Bench: Measuring Autonomous AI
      Research at the Frontier of Physics” (arXiv:2612.18501v1), CC BY 4.0."
    license: cc-by
    mode: reused
---

A set of electric charges floating in space creates points where the pushes and pulls cancel out, places where a tiny test charge could sit balanced. In the 19th century James Clerk Maxwell conjectured a ceiling on how many such balance points a given number of charges can produce. According to a new preprint, an AI agent working on its own has now found an arrangement that goes past that ceiling. The question behind the work is broader than one result: can AI systems make progress on open physics problems that a computer can check?

{{box-1}}

## What does it mean for AI to do research on its own?

The idea is what researchers call autonomous AI research: an AI system that works through a problem largely by itself for hours. The authors of [OpenPhysics-Bench](https://arxiv.org/abs/2612.18501) describe agents that, given literature search, programming tools and computing power, can "explore candidate solutions and iteratively refine them over multiple hours." No human steers each step.

The work tests a narrow version of that idea. Humans chose the problems and stated each one precisely. Every problem has an answer a computer can check. The question was whether agents could beat the best known result within a fixed time. The agents did not pick their own questions, and they ran no laboratory experiments. For a wider view of how agent results are judged, see the [ML topic hub](/topics/ml).

## What did the agents actually find?

The headline finding, as the [OpenPhysics-Bench authors report it](https://arxiv.org/abs/2612.18501), is that agents improved on the best known result for 30 of the 41 unsolved problems. Across the runs, 35 results passed independent re-checks and a comparison with the published literature, and were judged to be new.

{{box-2}}

The kind of success matters. Think of a sudoku: filling it in can be hard, but checking a finished grid is easy. These problems share that shape. A claimed answer can be checked mechanically even when nobody knows the best possible answer. That is what lets a computer award credit for genuine progress.

Maxwell's charges are the clearest example. His conjecture puts the limit for five charges at 16 balance points. The paper reports that an agent arranged five identical positive charges in a double-pyramid shape that produces at least 18. All 18 were confirmed independently using rigorous computer arithmetic, a method that tracks rounding error so the answer cannot be an artefact of imprecise calculation. The authors note that earlier work had already broken Maxwell's bound with charges of unequal size. This result extends the break to equal charges.

## How did the researchers test it?

The [researchers](https://arxiv.org/abs/2612.18501) assembled physics tasks, most of them unsolved problems. Each task records the best result already known and comes with an automatic checker that scores whether a submission improves on it. Several commercial AI models, each paired with software that lets it act as an agent, then attempted the tasks repeatedly, each attempt under a fixed time limit and on modest computing hardware.


![Three-panel overview of a physics benchmark: a donut chart of 50 research tasks across seven subdomains, a four-step evaluation workflow, and graded progress levels L0 to L4 worth 10 to 100 points.](/images/editorial/can-ai-agents-make-real-progress-on-open-physics-4a254b5b-figure-1.webp)

*Figure 1: Five milestones, from a valid submission to a set scientific target, show what beating the reference means. Figure 1 from Chen et al., “OpenPhysics-Bench: Measuring Autonomous AI Research at the Frontier of Physics” (arXiv:2612.18501v1), CC BY 4.0.*


The team also tested the test. Physicists reviewed the tasks. The researchers fed the checkers deliberately wrong or devious answers to see whether they could be fooled. They also read through the agents' work logs, looking for rule-breaking such as consulting results published after a task's cutoff date.

## How did the agents do?

Three takeaways stand out in the [paper's results](https://arxiv.org/abs/2612.18501).


![Bar chart of the percentage of evaluations improving the reference: certified computation 58.0, proof 54.0, optimization 37.5, construction 36.9.](/images/editorial/can-ai-agents-make-real-progress-on-open-physics-4a254b5b-figure-2.webp)

*Figure 2: Certified computation and proof tasks were improved more often than construction and optimization tasks.*


First, proving beats inventing. When a task asked agents to prove something or to certify a calculation rigorously, they beat the known result more than half the time. When it asked them to build a new design or tune a configuration, they managed it only about a third of the time. In plain terms, the agents were better at nailing down what was suspected than at discovering something new.

Second, agents extended an existing scientific record. They raised 20 entries in a standard reference table of quantum error-correcting codes, schemes that protect fragile quantum information from noise. In seven of those cases the improved value matched the known upper limit, which settles the best possible value for that entry.

Third, breakthroughs came early. Among the leading agents, roughly four in five first improvements arrived within the first hour. The authors read this as a sign that "identifying productive research directions is particularly important". Extra time helped less than starting down a good path. That fits a wider question about whether agent gains hold up beyond the conditions they were measured in, which is explored in [a piece on agent research gains and unseen data](/blog/do-ai-agents-research-gains-survive-unseen-data-9296f0e4).

## Where does this fit, and what are its limits?

Earlier benchmarks tested AI on open problems in mathematics and machine learning, or on carrying out established research procedures. The [OpenPhysics-Bench team](https://arxiv.org/abs/2612.18501) brings the open-problem approach to physics. Its strength is layered checking. Every claimed advance had to pass the automatic checker, then separate re-checks built independently of the original checkers, then expert review. That makes the reported successes harder to dismiss than a single score would be. The same point, that a number alone tells little about an agent, is made in [a guide to evaluating agents beyond their score](/blog/how-to-evaluate-an-ai-agent-beyond-its-score-a2cbe4b5).

{{box-3}}

The caveat is real, though. Not every claimed advance held up: some failed the independent re-checks, and some turned out to repeat results already known. The benchmark's own builders ran these checks, and the paper is a preprint that has not yet been peer reviewed. The fair reading is that, on problems humans chose and computers can check, these agents produced verified progress, most reliably when the task was to prove something.
