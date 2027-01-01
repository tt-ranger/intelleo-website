---
title: Coding agents keep requested changes but miss older ones
description: A new benchmark finds coding agents keep requested changes but can
  miss older features, and checking them reshuffles agent rankings.
answer: "An unreviewed preprint tracking AI coding agents building 3D browser
  games found they reliably keep changes they are asked to make. Older features
  are another matter: 25 of 53 builds that passed every latest-request test
  failed an earlier requirement. Checking those earlier requirements swapped the
  top two of 25 agent setups."
author: Intelleo Editorial
automated: true
format: analysis
eventId: 7d9bf1f1a060e69e6b9c7ecb24d2e025
cluster: software-for-ai
subject: agent-architectures
template: story
publishDate: 2027-01-01T09:00:34.776Z
tags:
  - benchmarks
sources:
  - url: https://arxiv.org/abs/2612.41291
    title: "3DGameAgentBench: Evaluating Coding Agents under Changing Game
      Requirements"
    publisher: arXiv · 2612.41291v1
    date: 2026-12-24T00:00:00.000Z
  - url: https://weli.dev/blog/anthropic-suspended-us-in-the-most-critical-time-of-the-year/
    title: Anthropic suspended us in the most critical time of the year
    publisher: Weli's blog
    date: 2026-12-01T00:00:00.000Z
  - url: https://blog.github.com/ai-and-ml/github-copilot/how-to-choose-the-next-safe-step-in-application-modernization/
    title: How to choose the next safe step in application modernization
    publisher: The GitHub Blog
    date: 2026-11-25T15:00:00.000Z
hero:
  src: /images/editorial/coding-agents-keep-requested-changes-but-miss-older-ones-7d9bf1f1.webp
  alt: "AI-generated photo: Two friends at a kitchen table in warm evening light,
    one holding a handheld game controller and frowning, the other pointing at a
    handwritten notebook list of features they had wa"
  credit: Photorealistic image generated with AI (MAI-Image-2.7-Flash) for
    Intelleo Editorial. The people shown are fictional.
basis: supported
---

In a climbing game called Vertical Limit, an AI coding agent did what it was asked for three rounds. As requested, its opening screen explained how to grip, swing, step off and climb onto a ledge. In round four the user asked for one new thing: a way to choose routes. The agent added route selection, and the climbing instructions disappeared. They never came back. The delivered game lists shortcuts for picking modes but still leaves out the keys for climbing.

In the same game, a different agent, Claude-Opus-5.5, was asked to remove a stamina bonus. It removed the bonus, and the bonus stayed gone. In earlier rounds, pressing C had halved the rate at which stamina drained. By round 11 pressing C made no difference. Both episodes come from [3DGameAgentBench](https://arxiv.org/abs/2612.41291), a preprint posted to arXiv in December 2026. It follows AI coding agents as they build 3D browser games over many rounds of changing requests.

## Would you even notice?

If you ask an AI tool to tweak an app, the natural thing is to check the tweak. If route selection works, the job looks done. The question [the preprint](https://arxiv.org/abs/2612.41291) raises is whether that check is enough. Does an agent that delivers the latest request correctly leave everything else intact? On the authors' games, the answer is often no. Nothing about the new feature would warn you that the old one had gone.

## Regression, when the goalposts move

Engineers call it a regression when a change breaks something that used to work. The routine defence is to keep a fixed set of checks and rerun them after every change. One team building a customer-support agent [describes](https://weli.dev/blog/anthropic-suspended-us-in-the-most-critical-time-of-the-year/) running scripted conversations against both the current and the changed version before anything ships: "That's how you catch a regression before a merchant's customer does." A developer [writing on the GitHub Blog](https://blog.github.com/ai-and-ml/github-copilot/how-to-choose-the-next-safe-step-in-application-modernization/) described five passing tests as behaviour "I could check for unintended changes" before touching an old application.

Coding agents that take requests over many rounds complicate this, because what the user wants keeps moving. When a feature disappears, the agent may have broken it by accident, or the user may have asked for it to go. The authors state the dilemma plainly: "Testing only the latest request can miss the loss. Reusing every earlier test can penalize a change the user requested."

## 65 games, 529 requests

The benchmark follows [65 browser-based 3D games through more than 500 user requests](https://arxiv.org/abs/2612.41291). In those requests, requirements were added, revised or withdrawn. The authors record when each requirement takes effect, changes or expires. At any saved version of a game, the rules still in force decide which behaviours to test and what result each test should expect. A feature the user withdrew is therefore checked for its absence rather than held against the agent.

The authors ranked 25 configurations, each pairing an AI model with the software that drives it, on the delivered games. They also replayed selected tests on earlier versions to see when failures first appeared and whether requested changes stuck. Most pass or fail verdicts came from AI models acting as judges. Human playtests and audits supplemented them.

## Told changes stick; untold features slip

The authors report two findings that are worth keeping apart.

First, deliberate changes held up well. The authors [tracked 19 requested rule changes](https://arxiv.org/abs/2612.41291) across 76 runs: in 72 of them the agent applied the new rule on time, and every one of those 72 kept it through to the delivered game.

Second, features the latest request did not mention fared worse. The authors evaluated 1,525 delivered builds with tests for both the final request and earlier ones. Only 53 passed every final-turn test, and 25 of those 53 failed at least one test for an earlier requirement that was still in force. Adding those earlier tests to the scoring swapped the top two of the 25 configurations. GPT-6.3-Astra led overall, while GPT-6.2-Astra led on final-turn tests alone.

There is a nuance here. Not every earlier failure was a feature that had worked and then broke. When the authors traced most of those 25 builds back through earlier versions, nearly all had carried the defect from the first version checked, and none of these replays confirmed a regression. A larger tracking study found that about 95% of behaviours that worked when first added still worked at delivery, and only about a third of the behaviours failing at delivery had ever worked. Losses like Vertical Limit's instructions are real, but each one is a small slice of the total.

## What the benchmark can't yet tell us

This is a single preprint that has not been peer reviewed or independently replicated. It covers browser games only, and it says nothing about how often such losses happen in real-world use of coding agents. The three AI judges [left many build–test pairs undecided](https://arxiv.org/abs/2612.41291), reaching a verdict on only about two-thirds of them on average.

Flags of features breaking between one edit and the next were noisy. Coding agents reviewed 40 such failed checks. They classed ten as rule changes, twelve as likely false alarms, five as showing evidence of a current defect and five as inconclusive. The remaining eight came from a single ambiguous edit. The ranking at the top is also fragile: leaving out any one of four games reversed the order of the top two. No clear winner emerges.

## What it suggests

Our reading, not a claim the authors make, is that these agents are good at doing what they are told, including removing things. They are less good at protecting what nobody mentioned this turn. Because any single edit damages only a small share of old behaviour in [the benchmark's games](https://arxiv.org/abs/2612.41291), the losses are easy to miss one round at a time, yet they add up by delivery. A user or a leaderboard that checks only the newest request will tend to overrate the agent. Whether real projects, with longer histories and vaguer requests, show the same pattern is the question this benchmark cannot yet answer.
