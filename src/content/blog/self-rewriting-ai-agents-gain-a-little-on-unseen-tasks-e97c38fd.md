---
title: Self-rewriting AI agents gain a little on unseen tasks
kicker: RSIBench tests recursive self-improvement
description: RSIBench let seven AI models rewrite their own harness software.
  All improved on unseen tasks, but gains were small, uneven and soon stalled.
answer: In RSIBench, seven frozen AI models each rewrote the harness, the
  software wrapped around them, over five rounds. All seven ended slightly
  better on unseen tasks, but the gains were mostly small, uneven across models
  and task types, and stalled in longer runs. The study also cannot show that
  recursion itself caused the gains.
author: Intelleo Editorial
automated: true
format: analysis
eventId: e97c38fd89242b368a51224d7c70059e
cluster: software-for-ai
subject: agent-architectures
template: story
infoboxes:
  - type: metrics
    items:
      - label: GPT-5.5 overall lift, the smallest
        text: GPT-5.5 overall held-out lift
        value: +0.55 pp
        source: https://arxiv.org/abs/2612.41450
      - label: Mean lift across seven models
        text: Mean lift across models
        value: +3.75 pp
        source: https://arxiv.org/abs/2612.41450
      - label: Revisions accepted by the gate
        text: Revisions accepted, 140 rounds
        value: 32 of 140
        source: https://arxiv.org/abs/2612.41450
publishDate: 2026-12-29T09:01:34.692Z
tags:
  - benchmarks
  - generalisation
sources:
  - url: https://arxiv.org/abs/2612.41450
    title: "RSIBench: Can AI Agents Improve Their Own Harnesses?"
    publisher: arXiv · 2612.41450v1
    date: 2026-12-24T00:00:00.000Z
  - url: https://www.freecodecamp.org/news/what-is-an-agent-harness/
    title: What Is an Agent Harness? The Architecture Behind Claude Code, DeepSeek
      Harness, and Hermes Agent
    publisher: freeCodeCamp.org
    date: 2026-09-11T15:07:18.727Z
hero:
  src: /images/editorial/self-rewriting-ai-agents-gain-a-little-on-unseen-tasks-e97c38fd.webp
  alt: "Illustration of Intelleo, our lion mascot: Two carpenters in a sunlit
    workshop; one pauses before finishing a wooden frame to re-measure each
    joint with a tape while the other watches, warm afternoon "
  credit: Intelleo is a fictional brand character, illustrated with AI
    (MAI-Image-2.7-Flash) for Intelleo Editorial. The band on his shirt is
    invented.
basis: supported
mascot:
  pose: towering-papers
  shirtBand: slow-query-serenade
---

Midway through a run of software-engineering tasks, Claude Opus 5 made a small change to the software that wraps around it. When the agent finished a job and was about to stop, the new code would reopen the session once. It asked the agent to list the original requirements and confirm each one, by reading the code or running a command.

On one task the agent had already committed its work when that request arrived. Going through the requirements one at a time, it spotted that its code was tacking a redundant suffix onto version numbers. It fixed the bug and reran the tests. The authors report that, with this revised harness, passes on the held-out software tasks rose by three, roughly from two in three attempts to four in five. That is one model's single run, and a shift of three passes is easily moved by chance.

The episode comes from [RSIBench](https://arxiv.org/abs/2612.41450), a paper posted to arXiv on 24 December 2026 by researchers from the University of British Columbia, Berkeley, Carnegie Mellon, Oxford, Google and other institutions. It asks a question at the heart of talk about self-improving AI. If an AI can rewrite the software it runs inside, does that rewrite help on new work, and does each round build on the last? The short answer from the authors' experiments is yes, a little, and not reliably.

## What is the software being rewritten?

A language model on its own does one narrow thing. Given text and a list of available tools, it predicts what to say next or which tool to call. Everything else is handled by the surrounding program, which a [September 2026 freeCodeCamp explainer](https://www.freecodecamp.org/news/what-is-an-agent-harness/) calls "the runtime shell wrapped around an LLM model". That program is known as a harness.

The harness decides how the model plans, how it is sandboxed, how it hands work to helper agents and what it keeps in view as notes pile up. freeCodeCamp names those four problems as the ones every serious harness must solve. It also lists Pi, the open-source harness RSIBench uses, among the popular options.

The RSIBench authors test an idea with a long history: a system improves itself, then the improved version makes the next improvement. This is called recursive self-improvement. Here the model's underlying weights stay frozen. Only the harness changes.

## How did RSIBench run the loop?

Seven models, including Claude Opus 5, GPT-5.5, Kimi K3 and DeepSeek V4 Pro, each started from the same Pi harness. Each could edit most of its parts, from prompts to the core control loop, according to [the paper](https://arxiv.org/abs/2612.41450). The tasks span four domains: terminal work, learning unfamiliar environments, software engineering and science. Each domain has separate practice tasks and held-out tasks, which the agent never sees while rewriting.

In each of five rounds, the agent studied records of its attempts on the practice tasks and proposed a revision. The revision was kept only if three conditions held. It had to raise the average practice score, improve at least two tasks, and avoid badly breaking any task the current harness already solved. A kept revision then ran the next round's tasks and helped write the next proposal. At the end, the authors scored the starting and final harnesses on the held-out tasks and called the difference the lift.

Most proposals failed the test. Across the main five-round runs, the authors report that the gate accepted fewer than one revision in four.

## Positive, small and uneven

All seven models finished with a positive overall lift on the held-out tasks, averaging under 4 percentage points, [the authors report](https://arxiv.org/abs/2612.41450). Claude Opus 5 gained the most, about 8 points, and was the only model to improve in all four domains. GPT-5.5 gained barely half a point. On science it improved on the practice tasks but lost about 8 points on the held-out ones, which is a reminder of why [testing on unseen work matters](/blog/do-ai-agents-research-gains-survive-unseen-data-9296f0e4).

{{box-1}}

Where a revision was accepted, it usually held up. Counting each model–domain run separately, the authors find 16 of the 21 runs with at least one accepted revision improving on held-out tasks against their starting harness, including almost every run in which an agent built on its own earlier revision. The process is not cheap: counting search and evaluation, the paper puts the cost per held-out task at tens to hundreds of dollars, depending on the model.

## The same edit can help one model and hurt another

The answers depended heavily on the model. When [the authors](https://arxiv.org/abs/2612.41450) allowed only prompt edits on terminal tasks, Opus 5 gained 15.56 points while DeepSeek V4 Pro lost 4.44, each measured against its own starting score.

Gains also travelled selectively between kinds of task. For three models, the authors evolved a harness on one kind of task and then tested it on the other three. Opus 5's harness evolved on software tasks raised its science score by about 17 points but slightly lowered its score on learning unfamiliar environments. Averaged across these transfers, the change ran from a small loss to a gain of about 5 points, the gain being Opus 5's. But [the authors note](https://arxiv.org/abs/2612.41450) that gain leans on Opus 5's unusually low starting score on terminal tasks in the main run; leave out the transfers into terminal tasks and its average turns slightly negative.

The authors see a pattern in which edits carried over. Concrete changes to the control flow, which force a retry or a test rerun, tended to come with held-out gains. Open-ended instructions to verify the work could pass the practice gate without transferring.

GPT-5.5's science edit shows how. It told the agent to validate the meaning of its predictions but left the agent to choose the checks. On one task the agent confirmed only that the output had the right number of rows, a label column and allowed labels. Any shuffled version of its answers would have passed those checks. Held-out science passes fell further, from a handful to almost none.

The authors also grouped runs by what their accepted edits touched. All nine runs whose edits were confined to execution machinery improved on held-out tasks, by 8.14 points on average; four of the six runs confined to prompts improved, averaging 1.87 points. These are small groups, and the comparison is an association rather than a controlled test.

## What the study can't show, and why the loop stalls

Every result here is the authors' own, and no outside replication appears in the sources. Each model–domain result comes from a single search on a small set of held-out tasks, so a single pass moves scores noticeably and, in [the paper's](https://arxiv.org/abs/2612.41450) words, "small differences are not stable rankings". The authors also cannot say how often a fresh search would reproduce these gains.

The paper also stops short of proving that recursion caused the gains. The authors write that their results "do not isolate proposer evolution from non-recursive search". The improvements came from revising the harness under this loop. Whether the improving harness made the agent better at proposing improvements is untested.

Longer runs did not compound. In two 30-round terminal runs, [the authors report](https://arxiv.org/abs/2612.41450), no revision was accepted in the last 26 rounds. In one, GPT-5.6-Sol was already passing most of its practice attempts, so any new candidate had to beat a high bar, and most fully evaluated candidates were rejected first for badly breaking a task the harness already solved. The authors write that the cached threshold and strict veto together "block most later candidates".

One tentative reading, Intelleo's rather than the authors' conclusion, is that edits enforcing a re-check may travel better than instructions urging care: execution-only runs did better than prompt-only ones, and GPT-5.5's science prompt let it invent checks wrong answers could pass. But that rests on nine and six runs and one detailed example, and a prompt-only edit gave Opus 5 its largest terminal gain, so prompts can clearly help some models. The stall leaves an open question the study does not test: whether, once practice scores are high, a gate like this one leaves too little room to show progress, and how much of the limit lies in the judging rather than the agents' ideas. The authors suggest comparing candidates with freshly evaluated incumbents as one way to find out.
