---
title: MolmoWeb 2 is a recipe you can test, not a swap
kicker: For teams weighing self-hosted browser agents
description: Ai2's MolmoWeb 2 ships open weights, data and RL code for web
  agents. Scores are self-reported, with no test against the newest proprietary
  models.
answer: Not as a proven replacement. Ai2 reports its 27B MolmoWeb 2 edges Claude
  Opus 4.6 on one long-horizon benchmark (46.0% vs 44.5%). These are
  self-reported figures against an older model, with no head-to-head against
  newer ones. What teams do get is an open, reproducible RL recipe to test on
  their own sites.
author: Intelleo Editorial
automated: true
format: news
eventId: 2bd72e8511ab2d268816775cea7e301b
cluster: ai
subject: build-vs-buy
template: dispatch
headerStyle: casual
infoboxes:
  - type: tldr
    items:
      - label: Open recipe
        text: Weights, data, code and evaluation tools released
        source: https://www.unite.ai/ai2-releases-molmoweb-2-with-open-training-recipe-for-web-agents/
      - label: RL gains
        text: RL lifted the 27B model's benchmark results
        source: https://allenai.org/blog/molmoweb2
      - label: Not frontier parity
        text: Only compared with older Claude Opus 4.6
      - label: Self-reported
        text: Figures are Ai2's own, not independently tested
  - type: metrics
    items:
      - label: Odysseys perfect completion, 27B
        text: Ai2 reports Claude Opus 4.6 at 44.5%
        value: 46.0%
        source: https://huggingface.co/blog/allenai/molmoweb2
      - label: Online-Mind2Web success after RL
        text: Up from 64.8% after SFT
        value: 75.3%
        source: https://allenai.org/blog/molmoweb2
      - label: Harmful-request refusal
        text: Up from 61.9% before refusal examples
        value: 95.5%
        source: https://www.unite.ai/ai2-releases-molmoweb-2-with-open-training-recipe-for-web-agents/
  - type: callout
    items:
      - label: Judge risk
        text: Judge agreement with human labels is only 76%
        source: https://www.unite.ai/ai2-releases-molmoweb-2-with-open-training-recipe-for-web-agents/
publishDate: 2026-12-04T09:01:35.059Z
tags: []
sources:
  - url: https://huggingface.co/blog/allenai/molmoweb2
    title: "Introducing MolmoWeb 2: Advancing open visual web agents with
      reinforcement learning"
    publisher: huggingface.co
    date: 2026-12-02T10:16:01.000Z
  - url: https://allenai.org/blog/molmoweb2
    title: "Introducing MolmoWeb 2: Advancing open visual web agents with
      reinforcement learning | Ai2"
    publisher: allenai.org
    date: 2026-12-02T00:00:00.000Z
  - url: https://www.unite.ai/ai2-releases-molmoweb-2-with-open-training-recipe-for-web-agents/
    title: Ai2 Releases MolmoWeb 2 With Open Training Recipe for Web Agents
    publisher: Unite.AI
    date: 2026-12-02T16:45:07.000Z
  - url: https://www.marktechpost.com/2026/11/16/hark-handoff-2-computer-use-agent-2x-faster/
    title: Hark Releases Handoff², a 2x Faster Computer-Use Agent for Hark Pro
    publisher: MarkTechPost
    date: 2026-11-16T09:08:37.000Z
hero:
  src: /images/editorial/molmoweb-2-is-a-recipe-you-can-test-not-a-swap-2bd72e85.webp
  alt: "Title card: MolmoWeb 2 is a recipe you can test, not a swap"
  credit: Title card by Intelleo Editorial.
newsHook:
  headline: "Introducing MolmoWeb 2: Advancing open visual web agents with
    reinforcement learning"
  url: https://huggingface.co/blog/allenai/molmoweb2
  date: 2026-12-02
---

If you are deciding whether to keep paying for a proprietary computer-use agent or prototype on one you host yourself, there is a new option. You can download a full training recipe and test it. Ai2's MolmoWeb 2 ships weights, data and reinforcement learning (RL) code. Its headline numbers are Ai2's own, and its only proprietary comparison is with Claude Opus 4.6.

{{box-1}}

## What did Ai2 release on 2 December?

Ai2 [announced MolmoWeb 2](https://huggingface.co/blog/allenai/molmoweb2) as "a family of visual web agents" in three sizes, from 4B to 27B, with model weights and training data. [Unite.AI's write-up](https://www.unite.ai/ai2-releases-molmoweb-2-with-open-training-recipe-for-web-agents/) adds that the release covers training code, evaluation tools and the data-generation pipeline. That includes MolmoWebMix 2, about 34,000 recorded browsing trajectories. Unite.AI repeats Ai2's figures; it does not test them.

## What changes compared with before?

Ai2 describes the step up itself. The first MolmoWeb showed "how they can learn from demonstrations". MolmoWeb 2 "extends that work with an open recipe for how agents can continue to improve through their own experience" ([Ai2](https://allenai.org/blog/molmoweb2)).


![Table comparing the 27B model after SFT and after RL on Online-Mind2Web success and Odysseys perfect completion.](/images/editorial/molmoweb-2-is-a-recipe-you-can-test-not-a-swap-2bd72e85-figure-1.webp)

*Figure 1: RL improved both measures, yet Odysseys perfect completion remains below half of tasks. All figures are Ai2's own.*


Ai2 reports that RL lifted the 27B model's Online-Mind2Web success from 64.8% after supervised fine-tuning to 75.3%. Odysseys perfect completion rose from 37.8% to 46.0%. Perfect completion counts only fully satisfied tasks. Ai2 also reports 95.5% refusal of harmful requests on WebTailBench-Refusals ([Hugging Face post](https://huggingface.co/blog/allenai/molmoweb2)).

## How does that compare with proprietary agents?

Ai2's own claim is hedged: the model "scores higher than some proprietary models on individual benchmarks". The comparison it gives is Claude Opus 4.6's *reported* 44.5% on Odysseys ([Hugging Face post](https://huggingface.co/blog/allenai/molmoweb2)).

{{box-2}}


![Statistic: 95.5% refusal of harmful requests on WebTailBench-Refusals, up from 61.9% before refusal examples.](/images/editorial/molmoweb-2-is-a-recipe-you-can-test-not-a-swap-2bd72e85-figure-2.webp)

*Figure 2: One-step refusal examples lifted the 27B model's refusal rate on WebTailBench-Refusals from 61.9%. This is a benchmark, not a deployment safety case.*


A newer Claude model was already in use as a reference before this release. On 16 November 2026, [MarkTechPost reported](https://www.marktechpost.com/2026/11/16/hark-handoff-2-computer-use-agent-2x-faster/) that Hark's proprietary Handoff² agent was measured against Claude Opus 5.5 (max) in the same harness. Hark attributes its gains to RL that penalised wasted turns and latency.

Our read: MolmoWeb 2 beats an older reference model on one benchmark. Proprietary vendors are also training with RL. None of the sources compares MolmoWeb 2 with Opus 5.5, so parity with the current frontier is unproven. Hark's 82% comes from a different benchmark and harness, so do not set it beside MolmoWeb 2's numbers.

## Who should act now, and who can wait?

Teams that need to inspect, retrain or self-host a browser agent have something concrete to try. [Unite.AI](https://www.unite.ai/ai2-releases-molmoweb-2-with-open-training-recipe-for-web-agents/) notes that the checkpoints can be served with vLLM. The release also includes a Chrome side-panel extension that shows the agent's actions and restricts browsing to an allowlist. Unite.AI calls the central consequence reproducibility: teams can measure task completion and safety separately on their own websites.

In practice this means a sensible first test. This is Intelleo's recommendation, not a sourced procedure:

1. Pick a handful of your real workflows.
2. Run them through the released evaluation harness.
3. Score completion and refusals as separate numbers, as in our guide to [evaluating an agent beyond its score](/blog/how-to-evaluate-an-ai-agent-beyond-its-score-a2cbe4b5).

The sources give no results for the 4B and 9B models. Start with the 27B, or benchmark the smaller sizes yourself.

Teams already getting value from a proprietary agent can wait. There is no deployment, latency or cost data for MolmoWeb 2. Unite.AI describes the code repository as Apache 2.0-licensed, but the sources do not state terms for the weights or data. Check those before any commercial plan.

## What should you watch?

First, watch the reward judge. Ai2's technical report, as [Unite.AI relays it](https://www.unite.ai/ai2-releases-molmoweb-2-with-open-training-recipe-for-web-agents/), puts the judge's agreement with human labels at 76%. It also says more lenient open judges inflated rewards without improving official results. If you retrain on your own sites, your judge becomes your biggest risk.

{{box-3}}

Second, a refusal benchmark is not a production safety case. Ai2 says WebTailBench-Refusals covers requests such as fraud or misinformation ([Ai2](https://allenai.org/blog/molmoweb2)). That says nothing about your checkout flow. Keep action-level controls in place, as discussed in [where to check an agent's actions](/blog/where-to-check-an-ai-agent-s-actions-dea294f6).

Finally, watch for independent replications and for comparisons against Opus 5.5-class models. More coverage is in our [AI hub](/topics/ai).
