---
title: Do AI agents' research gains survive unseen data?
kicker: The practice exam always goes better
description: RSI-Exam 1.0 tests whether AI agents' improvements to working
  research methods hold on hidden data. Every system scored lower there.
answer: Not fully. In the RSI-Exam 1.0 paper, all 19 AI agent systems scored
  lower on hidden data than on the data they practised on, with scores falling
  by 8.1% to 20.4%. The best system averaged 48.7 out of 100, under half the way
  to the ceiling on average. These are the authors' own measurements.
author: Intelleo Editorial
automated: true
format: analysis
eventId: 9296f0e41e166e324a014a0a315e7fea
cluster: ml
subject: model-evaluation
template: explained
headerStyle: question
infoboxes:
  - type: tldr
    items:
      - label: Gains shrink
        text: Every one of 19 systems scored lower on hidden data
        source: https://arxiv.org/abs/2612.12838
      - label: Best score
        text: The leader averaged under half the possible score
        source: https://arxiv.org/abs/2612.12838
      - label: Checking habits
        text: Stronger systems test gains on their own held-out data
        source: https://arxiv.org/abs/2612.12838
      - label: Scope
        text: It tests a core building block of self-improvement
        source: https://arxiv.org/abs/2612.12838
  - type: metrics
    items:
      - label: Research tasks in the benchmark
        text: Tasks across six domains
        value: "80"
        source: https://arxiv.org/abs/2612.12838
      - label: Systems evaluated
        text: Model-harness systems tested
        value: "19"
        source: https://arxiv.org/abs/2612.12838
  - type: callout
    items:
      - label: Association, not cause
        text: Held-out testing links to better scores; causation unproven
        source: https://arxiv.org/abs/2612.12838
publishDate: 2026-12-11T09:00:34.657Z
tags:
  - benchmarks
  - generalization
sources:
  - url: https://arxiv.org/abs/2612.12838
    title: "RSI-Exam 1.0: Benchmarking Recursive Self-Improvement through Executable
      Research"
    publisher: arXiv · 2612.12838v1
    date: 2026-12-08T00:00:00.000Z
  - url: https://www.technologyreview.com/2026/12/07/1151253/openais-chief-scientist-we-must-establish-a-stopping-point/
    title: "OpenAI’s chief scientist: “We must establish a stopping point”"
    publisher: MIT Technology Review
    date: 2026-12-07T11:21:08.000Z
  - url: https://www.dwarkesh.com/p/no-internal-external-gap
    title: Anthropic & OpenAI should release their secret internal models
    publisher: Dwarkesh Podcast
    date: 2026-12-02T19:23:03.000Z
hero:
  src: /images/editorial/do-ai-agents-research-gains-survive-unseen-data-9296f0e4.webp
  alt: "AI-generated photo: An agent such as the one in matrix, writing an exam,
    while a mad professor looks on"
  credit: Photorealistic image generated with AI (MAI-Image-2.7-Flash) for
    Intelleo Editorial. The people shown are fictional.
basis: supported
figureCredits:
  - src: /images/editorial/do-ai-agents-research-gains-survive-unseen-data-9296f0e4-figure-1.webp
    credit: "Figure 2 from Ye et al., “RSI-Exam 1.0: Benchmarking Recursive
      Self-Improvement through Executable Research” (arXiv:2612.12838v1), CC BY
      4.0."
    license: cc-by
    mode: reused
reviewedBy: Sandeep Sudheendra
---

{{box-1}}

## What does "AI improving AI" actually require?

In early December 2026, some of the most senior people in AI were arguing about how fast AI should be allowed to improve itself. The idea is called recursive self-improvement, which [MIT Technology Review](https://www.technologyreview.com/2026/12/07/1151253/openais-chief-scientist-we-must-establish-a-stopping-point/) glosses as "using AI to help build itself". Put plainly, a system upgrades its own code, tools or methods. It then uses the upgraded version to make the next upgrade. OpenAI chief scientist Jakub Pachocki told the magazine that progress here will be slower than it was in mathematics, because AI "still requires a lot of real-world experimentation". He also said AI is already helping to turn an idea "into something that works". The [Dwarkesh Podcast](https://www.dwarkesh.com/p/no-internal-external-gap) reports that Anthropic's Dario Amodei proposed a waiting period during which a lab may not use a newly trained model to help develop a more capable one.

A new benchmark, [RSI-Exam 1.0](https://arxiv.org/abs/2612.12838), does not test whether any AI improves itself. It tests one building block that has to come first. Can an AI agent take a research method that already works and make it genuinely better? "Genuinely" here means the gain still holds on data the agent never saw. The authors state the worry directly: "a loop that runs is not a loop that improves."

## Why can a better score mean a worse method?

Think of a student who memorizes the answers to last year's practice exam. The practice score soars, but the student's grasp of the subject may not budge.

The [RSI-Exam authors](https://arxiv.org/abs/2612.12838) report the machine version of this pattern across the board. They tested 19 agent systems, and every one scored lower on hidden data than on the data it could see while working. Scores fell by roughly 8% to 20% from the visible data to the hidden data, and the decrease was smallest for the Claude models. In every case, the method looked better from the inside than it turned out to be.

The paper's clearest illustration comes from a power-grid task where two agents took different paths. After about two hours, Gemini 4 Argon had nearly equal scores on visible and hidden data. Over the next several hours it added adjustments to its search and picked their settings on the visible examples. Its visible score kept rising, while its hidden score ended slightly lower than before. Claude Fable 5.2 used the task's own power-network simulator to create harder cases from the visible ones. It fixed the failures it found on those cases and kept a change only after the change held up on further simulated cases. Its hidden score ended slightly above its visible one. In the terms of the analogy, one agent crammed and the other studied.

## How did the researchers test it?

The [benchmark's authors](https://arxiv.org/abs/2612.12838) gathered real research problems from domain experts. The fields range from AI and robotics to chemistry, engineering and finance. Each problem comes with a starting method that already works.

{{box-2}}

An agent gets up to half a day to improve that method. While it works, it can check its progress only against visible data. When it finishes, a separate, sealed checker runs the final method once on hidden data. The checker never shows the agent the score, so the agent cannot tune its method toward it.

All results sit on a common scale. The starting method marks the bottom, a measured reference solution prepared with each task sits a little past the middle, and a justified ceiling scores 100. According to the paper, each task passes several stages of review before it is admitted, including attempts to cheat the checker.

## How did the agents do?

Three results stand out. All are the authors' own measurements as reported in the [paper](https://arxiv.org/abs/2612.12838).

{{box-3}}

![Bar chart ranking 19 AI systems by mean normalized score, from GPT-6.2 Astra at 48.7 down to Doubao Seed Evolving at 27.3, above six radial petal charts of per-domain scores.](/images/editorial/do-ai-agents-research-gains-survive-unseen-data-9296f0e4-figure-1.webp)

*Figure 1: Even the top system averages 48.7 of 100, so every system leaves most tasks far from their ceiling. Figure 2 from Ye et al., “RSI-Exam 1.0: Benchmarking Recursive Self-Improvement through Executable Research” (arXiv:2612.12838v1), CC BY 4.0.*

![Statistic: the strongest system improves the strongest available submission on 55% of tasks.](/images/editorial/do-ai-agents-research-gains-survive-unseen-data-9296f0e4-figure-2.webp)

*Figure 2: Starting from the best submitted solution, the strongest system still improved it on over half of tasks; a weaker one rarely did.*

First, the best system, GPT-6.2 Astra running in Codex, OpenAI's coding agent, averaged 48.7 out of 100. On average, even the leader got less than half of the way to the ceiling.

Second, the authors also started agents from the best solution any system had already submitted. The strongest system still improved it on 55% of tasks, while a weaker system did so on 5%.

Third, working longer was not what separated the stronger systems from the weaker ones. Several low-ranked systems ran at least as long as the leader and still scored far lower. The stronger systems more often set aside some data of their own and tested a gain on it before accepting the gain. The authors caution that this is an association, not proof that the habit causes better scores. For a wider view of why a single headline number can mislead, see the guide on [how to evaluate an AI agent beyond its score](/blog/how-to-evaluate-an-ai-agent-beyond-its-score-a2cbe4b5).

## Where does this fit, and what can't it tell us?

According to the [RSI-Exam paper](https://arxiv.org/abs/2612.12838), earlier benchmarks mostly asked whether an agent could complete a task it was given. Many also focused on AI development itself, and some showed agents their score during the run. This benchmark scores improvement only on hidden data and covers fields well beyond AI. Its strength is that design choice: the number that counts is one the agent never gets to see.

The benchmark's results also bear on how agents are judged more generally: a score the agent could watch while working may overstate what it achieved. The same concern runs through the question of [where to check an AI agent's actions](/blog/where-to-check-an-ai-agent-s-actions-dea294f6).

The main caveat comes from the authors themselves. The half-day limit, a single agent per task and a fixed setup cap how hard the problems can be. Each model was also tested in only one harness, the coding-agent software that runs the model and lets it use tools, so a score describes that particular pairing rather than the model alone. More coverage of evaluation is in the [machine learning topic hub](/topics/ml).
