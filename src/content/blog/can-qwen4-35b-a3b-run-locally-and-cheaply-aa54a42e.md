---
title: Can Qwen4-35B-A3B run locally and cheaply?
kicker: Small active footprint, large download folder
description: Qwen4-35B-A3B launched with day-0 tooling; Trending Topics relays
  Artificial Analysis scores and a slow, verbose warning. Launch-day access was
  thin.
answer: Partly, on launch-day evidence. Trending Topics reports that a 4-bit
  build runs on a 32GB Mac and that Alibaba's API costs $0.06/$0.36 per million
  tokens. It relays an Artificial Analysis score of 25 against a class median of
  9, plus a warning that runs are slow and verbose. No source measures local
  performance.
author: Intelleo Editorial
automated: true
format: news
eventId: aa54a42edfd35e784bbb60342624f9db
cluster: software-for-ai
subject: inference-optimization
template: dispatch
headerStyle: question
infoboxes:
  - type: tldr
    items:
      - label: Local claim
        text: 4-bit build reportedly runs on a 32GB Mac
        source: https://www.trendingtopics.eu/qwen4-35b-alibaba-open-weight-artificial-analysis-en/
      - label: Ranking
        text: Tops open models under 150B on Artificial Analysis
        source: https://www.trendingtopics.eu/qwen4-35b-alibaba-open-weight-artificial-analysis-en/
      - label: Caveats
        text: Slow and verbose per task
        source: https://www.trendingtopics.eu/qwen4-35b-alibaba-open-weight-artificial-analysis-en/
      - label: Access
        text: Hosted API was listed as "soon" that morning
        source: https://note.com/hukugyotonitijo/n/nd4786bf69c42?hl=en
  - type: metrics
    items:
      - label: Active parameters per token
        text: Active parameters per token
        value: ~3.8B
        source: https://huggingface.co/blog/qwen4
      - label: Intelligence Index score
        text: Artificial Analysis index, class median 9
        value: 25 points
        source: https://www.trendingtopics.eu/qwen4-35b-alibaba-open-weight-artificial-analysis-en/
      - label: Time per index task
        text: Class median is 5.3 minutes
        value: 14.3 minutes
        source: https://www.trendingtopics.eu/qwen4-35b-alibaba-open-weight-artificial-analysis-en/
  - type: callout
    items:
      - label: Launch-day reading
        text: All figures are launch-day reports, not measured deployments
publishDate: 2026-12-05T09:02:34.471Z
tags:
  - mixture-of-experts
sources:
  - url: https://huggingface.co/blog/qwen4
    title: "Welcome Qwen 4: Cutting-edge intelligence on-device"
    publisher: Hugging Face
    date: 2026-12-04T00:00:00.782Z
  - url: https://www.trendingtopics.eu/qwen4-35b-alibaba-open-weight-artificial-analysis-en/
    title: "Qwen4-35B: Alibaba's Small Open Model Leads Its Class | Trending Topics"
    publisher: Trending Topics
    date: 2026-12-04T07:10:04.000Z
  - url: https://note.com/hukugyotonitijo/n/nd4786bf69c42?hl=en
    title: Is Qwen4 worth paying for? The honest answer is that you have to run it
      locally｜中村 AI副業×日常🌱
    publisher: note（ノート）
    date: 2026-12-04T03:29:09.000Z
hero:
  src: /images/editorial/can-qwen4-35b-a3b-run-locally-and-cheaply-aa54a42e.webp
  alt: "AI-generated photo: Two engineers sit at a wooden desk in a sunlit home
    office. One leans toward a closed laptop while the other times a run on a
    wristwatch, with a coffee mug and a notebook beside th"
  credit: Photorealistic image generated with AI (MAI-Image-2.7-Flash) for
    Intelleo Editorial. The people shown are fictional.
newsHook:
  headline: "Welcome Qwen 4: Cutting-edge intelligence on-device"
  url: https://huggingface.co/blog/qwen4
  date: 2026-12-04
---

A launch-morning check on note lists a 114GB BF16 checkpoint and a 32.2GB MLX 4-bit build for Qwen4-35B-A3B, released on 4 December 2026. Trending Topics reports that the 4-bit version runs on a 32GB Mac because the model's embedding table can be read from disk. The same report relays Artificial Analysis results, which it says put the model at the top of its size class, along with Artificial Analysis's warning that the model is slow and verbose. All of this is launch-day reporting, not measured deployment experience.

{{box-1}}

## What was released on 4 December?

[Hugging Face's launch post](https://huggingface.co/blog/qwen4) describes the model's size and layout:

- **Parameters:** a natively multimodal mixture-of-experts model with ~35B main parameters, ~3.8B of them active per token, plus ~20.5B per-layer n-gram embedding (PLE) parameters, for ~56B in total.
- **Experts:** 256 routed experts.
- **Inputs and context:** text, image and video inputs, with a 1M-token context window.
- **Licence:** Apache-2.0.
- **Layer pattern:** the decoder repeats a four-layer pattern. Three Gated DeltaNet layers are followed by one Qwen Sparse Attention layer.

Hugging Face says the model is comparable to the larger Qwen 3.8 Flash Next on some tasks. [Trending Topics](https://www.trendingtopics.eu/qwen4-35b-alibaba-open-weight-artificial-analysis-en/) points out that the predecessor comparisons come from Alibaba itself.

## What does it change for local and cheap deployment?

**Local.** Trending Topics reports that the 4-bit version fits a 32GB Mac because the embedding table "can be read from disk". That is consistent with the separate per-layer embedding described in the Hugging Face post. None of the supplied sources measure tokens per second, memory use, or the latency cost of those disk reads, so the claim stands as reported.

{{box-2}}


![Table of build sizes: BF16 114GB, FP8 60.2GB, GGUF Q4KM 36GB, MLX 4-bit 32.2GB.](/images/editorial/can-qwen4-35b-a3b-run-locally-and-cheaply-aa54a42e-figure-1.webp)

*Figure 1: Both 4-bit files are at or above 32GB, so the 32GB-Mac claim depends on keeping the embedding table out of memory.*


The file sizes below come from the [launch-morning check on note](https://note.com/hukugyotonitijo/n/nd4786bf69c42?hl=en):

| Build | Size |
|---|---|
| BF16 | 114GB |
| FP8 | 60.2GB |
| GGUF Q4_K_M | 36GB |
| MLX 4-bit | 32.2GB |

File size alone may not explain the 32GB-Mac claim. Both 4-bit files are at or above 32GB, so, if file size roughly tracks memory use, the claim would rely on keeping the embedding table out of memory, as Trending Topics describes. That is our reading, not a measured result. Teams should confirm how their runtime handles the embedding table before sizing hardware. Beyond these file sizes, the sources give no GPU or RAM requirements.

**Cheap.** Trending Topics reports Alibaba API pricing of $0.06 per million input tokens and $0.36 per million output tokens. It also relays these Artificial Analysis findings:

- an Intelligence Index score of 25, against a median of 9 for open models of 40B–150B, which it says puts the model at the top of that class;
- an average cost of about $0.55 per index task;
- a score 5 points ahead of Thinking Machines' Inkling 2 Mini "at a similar cost per task".

The same report gives the offsetting figures:

- 14.3 minutes per index task, against a class median of 5.3;
- 175 million output tokens for the full test, "almost twice as many as usual";
- 21.2% on Terminal-Bench, against 47.5% for Qwen4-Max, which Alibaba unveiled in mid-November.

Taken together, Trending Topics' figures show a per-task cost of about $0.55, which Artificial Analysis describes as similar to Inkling 2 Mini's, alongside slow and verbose runs. The sources do not break that cost down further, so teams should compare models on cost per completed task in their own workloads rather than on list price per token alone.

## Who should act now, and who can wait?

Because [Hugging Face lists day-0 support](https://huggingface.co/blog/qwen4) in vLLM, SGLang and llama.cpp, teams already running that [inference software](/topics/software-for-ai) have a starting point for a pilot. The sources do not test how well those integrations perform, and Hugging Face notes that mlx-lm support for the language model is still "on its way".


![Statistic: 14.3 minutes per index task, against a class median of 5.3 minutes.](/images/editorial/can-qwen4-35b-a3b-run-locally-and-cheaply-aa54a42e-figure-2.webp)

*Figure 2: The model takes far longer per task than its class median, a speed caveat separate from its per-token price.*


The 14.3-minute figure is Artificial Analysis's time per index task, not a measure of deployed latency. Teams should time their own prompts. Whether slow runs are acceptable depends on the workload's deadline (see [batch or streaming: start with the deadline](/blog/batch-or-streaming-start-with-the-deadline-bc8d6e33)).

Teams that need hosted, interactive access have less to work with. At 03:29 UTC on launch day, [note found](https://note.com/hukugyotonitijo/n/nd4786bf69c42?hl=en) that:

- Qwen4 was missing from Qwen Chat's pre-login model list;
- Hugging Face free inference was "not deployed";
- there was no official Space;
- the Qwen Cloud API was listed as "soon".

Trending Topics, publishing at 07:10 UTC, quotes API prices. The sources do not say when the API became usable.

## What should teams watch next?

- **Independent local measurements:** throughput and memory figures on Macs and consumer GPUs.
- **Hosted access:** availability of the Qwen Cloud API and Qwen Chat. None of the sources gives a date.
- **Multimodal and long-context quality:** [Hugging Face](https://huggingface.co/blog/qwen4) describes image, video and 1M-token support, but none of the sources evaluate them. Teams should check these on their own tasks (see [how to evaluate an AI agent beyond its score](/blog/how-to-evaluate-an-ai-agent-beyond-its-score-a2cbe4b5)).
- **Reasoning effort:** Hugging Face documents a `reasoning_effort` setting. [Trending Topics](https://www.trendingtopics.eu/qwen4-35b-alibaba-open-weight-artificial-analysis-en/) reports that the Qwen team concedes lower effort "does not always" reach the goal faster. That makes it a setting to test, not a guaranteed fix for verbosity.

{{box-3}}
