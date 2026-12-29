---
title: Anthropic sets limits on Claude’s help with LLM research
kicker: Two safeguards for publicly released models
description: Anthropic will block some pretraining work on its next Opus model and says it has changed how public Claude models learn about building language models.
answer: Anthropic says its next Opus model will visibly block some work on building large language models. Separate training changes aim to hold public models near Opus 5.5’s ability in this area, while the company’s internal research models are exempt.
author: Intelleo Editorial
automated: true
format: analysis
eventId: dc79b1b7e331d9a39a5c099315768147
cluster: ai
subject: ai-governance
template: story
publishDate: 2026-12-21T09:01:34.585Z
tags:
  - self-improvement
sources:
  - url: https://www.anthropic.com/news/expanding-safeguards-ai-research
    title: Expanding our safeguards on AI research
    publisher: Anthropic
    date: 2026-12-18T00:00:00.000Z
  - url: https://theoptimist.news/anthropic-opus-llm-research-block/
    title: Anthropic Blocks LLM Research On Next Claude Opus
    publisher: theoptimist.news
    date: 2026-12-20T20:24:40.000Z
hero:
  src: /images/editorial/anthropic-caps-public-claude-at-ai-research-dc79b1b7.webp
  alt: "AI-generated photo: Two researchers in a quiet office at dusk lean over a
    desk covered in handwritten notes, one pausing with a pen raised while the
    other gestures toward a locked filing cabinet, warm"
  credit: Photorealistic image generated with AI (MAI-Image-2.7-Flash) for
    Intelleo Editorial. The people shown are fictional.
basis: supported
---

Imagine a team needs a thousand chips to train a language model. A better training method that gets the team the same result with half the computing power could bring the requirement down to five hundred. [Anthropic uses this kind of improvement](https://www.anthropic.com/news/expanding-safeguards-ai-research) to explain why it is limiting assistance from public versions of Claude on research into how language models are built.

The company plans to block some requests on its next Opus model. It also says it has changed how it trains public models to slow improvement on certain research tasks. [The Optimist](https://theoptimist.news/anthropic-opus-llm-research-block/) reports both measures, based on Anthropic’s announcement.

## Can a chatbot be stopped from inventing better AI?

A better training method can help teams reach the same result with a smaller budget. Anthropic argues that such discoveries can travel quickly through papers, code and researchers moving jobs. In its [announcement](https://www.anthropic.com/news/expanding-safeguards-ai-research), it frames easier discovery as a safety concern as well as a benefit for customers, some of whom it says have expressed frustration with the limits.

Its stated aim, according to [the announcement](https://www.anthropic.com/news/expanding-safeguards-ai-research), is to keep public models from "advancing substantially beyond the capabilities of Claude Opus 5.5 in this area". That is the stated target for the affected research tasks, alongside improvements in areas such as general coding.

## Why do training efficiencies matter?

Anthropic calls an improvement that produces the same result with less computing power a compute multiplier. A team that needs fewer chips could also spend the same budget to run more experiments. Anthropic’s concern is that models which help researchers find efficiencies could contribute to building more capable models, which could then help with further research. This is the company’s rationale for the policy. [Anthropic announcement](https://www.anthropic.com/news/expanding-safeguards-ai-research)

## How will the limits work?

The first measure applies to requests. Anthropic says the next Opus will block work on the data a language model learns from first, how text is split into pieces the model can read, the model’s internal design, the rules used to update it during training, and how results change with scale. The policy covers models of any size in those areas. Anthropic’s apps will visibly switch blocked requests to an earlier Claude model. Developers who use the API can opt in to that fallback. Recommendation systems and fraud detection are outside the stated target, though Anthropic expects some legitimate and unrelated work to be flagged. [Anthropic policy](https://www.anthropic.com/news/expanding-safeguards-ai-research)

The notice matters for users comparing results from different versions of Claude. In June, Anthropic introduced a safeguard that could weaken an answer without telling the user. It says it subsequently changed that safeguard to indicate when an earlier model handled the request. [Anthropic announcement](https://www.anthropic.com/news/expanding-safeguards-ai-research)

The second measure is built into the model. Anthropic says that beginning with Claude Fable 5.2 it has trained public models to make slower progress at developing new training methods, model designs and specialised code for chips. It uses this approach to preserve support for neighbouring tasks such as writing graphics code for games. For the work it considers most risky, it says the training changes alone were insufficient. [Anthropic announcement](https://www.anthropic.com/news/expanding-safeguards-ai-research)

## What did Anthropic test?

In [an internal comparison](https://www.anthropic.com/news/expanding-safeguards-ai-research), Anthropic says Fable 5.2 scored at least as well on honesty as a version trained without the changes. The differences it reported on factual errors, general coding and traditional machine learning were within the tests’ measurement noise.

Those tests address whether the training changes spill over into other abilities. The announcement gives no benchmark showing how much harder it has become to find a better training method, or how the two measures work together. [The Optimist’s coverage](https://theoptimist.news/anthropic-opus-llm-research-block/) gives no independent measurement.

## Why does Anthropic exempt its internal models?

[Anthropic says](https://www.anthropic.com/news/expanding-safeguards-ai-research) it can restrict access to discoveries made by its own teams and test models built with them before deciding whether to release them. Its internal models therefore keep the research capabilities that it is restricting in released models. The company also backs rules that would apply across leading developers, including itself. The Claude product policy governs access through Claude, while those proposed rules would cover work inside labs as well.

For someone using the next Opus to test a way to halve the computing cost of training, the most visible change will be whether the request stays on that model or switches to an older one. Measuring the larger effect would require comparing how often researchers find useful improvements with and without the safeguards. The announcement leaves that question open. [Anthropic announcement](https://www.anthropic.com/news/expanding-safeguards-ai-research)
