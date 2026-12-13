---
title: What prefix caching saves when serving a shopping agent
kicker: Turns out the timestamp was expensive
description: NVIDIA's shopping-assistant replay on four H100s shows 1.4x to 1.7x
  more throughput with prefix caching. How to measure it and keep the cache
  warm.
answer: In NVIDIA's replay of 25 shopper conversations on one four-H100 server,
  prefix caching raised throughput 1.4x at 16 concurrent conversations and 1.7x
  at 64, where it went from about 3.2 to 5.4 requests per second. NVIDIA calls
  these figures an illustration of a method, not a sizing guide, so measure your
  own trace before counting servers.
author: Intelleo Editorial
automated: true
format: analysis
eventId: 28adfa043bc9f11a8ea49c845c506486
cluster: software-for-ai
subject: inference-optimization
template: playbook
headerStyle: casual
infoboxes:
  - type: tldr
    items:
      - label: Cache off hurts
        text: Doubled TTFT, throughput cut by up to 40%
        source: https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/
      - label: Server count
        text: 5.4 versus 3.2 requests per second per server
        source: https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/
      - label: Gain gap
        text: Throughput gain is smaller than prefill saved
      - label: Caveat
        text: One workload, NVIDIA's own results, not a benchmark
        source: https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/
  - type: steps
    items:
      - label: Record and replay
        text: Replay your own trace at fixed concurrency
      - label: Measure both modes
        text: Run cache-on and cache-off, nothing else changed
        source: https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/
      - label: Divide
        text: Target rate over per-server throughput, each mode
      - label: Treat as bounds
        text: Real fleets land between floor and ceiling
        source: https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/
  - type: callout
    items:
      - label: Vendor claim
        text: B200 eight-times figure is unverified, different hardware
        source: https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/
  - type: checklist
    items:
      - label: Integrity
        text: All calls completed in order, recorded length
        source: https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/
      - label: Token counts
        text: Prompt tokens within 2% of capture
        source: https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/
      - label: Prefix
        text: Diff consecutive prompts for changing prefixes
      - label: TTFT
        text: Confirm TTFT roughly halves, not just hit rate
        source: https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/
      - label: Routing
        text: Check prefix-aware routing keeps requests warm
publishDate: 2026-12-13T09:03:34.858Z
tags: []
sources:
  - url: https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/
    title: "Serve More Shoppers at Once: Scale Your Retail AI Assistant with NVIDIA
      Nemotron | NVIDIA Technical Blog"
    publisher: NVIDIA Technical Blog
    date: 2026-12-11T22:35:56.000Z
  - url: https://startupfortune.com/why-is-my-llm-prompt-cache-not-hitting-and-what-is-it-costing-you/
    title: Why is my LLM prompt cache not hitting, and what is it costing you? -
      Startup Fortune
    publisher: Startup Fortune
    date: 2026-12-11T13:36:12.000Z
  - url: https://developer.nvidia.com/blog/build-a-validated-kubernetes-runtime-for-nvidia-dynamo/
    title: Build a Validated Kubernetes Runtime for NVIDIA Dynamo | NVIDIA Technical
      Blog
    publisher: NVIDIA Technical Blog
    date: 2026-10-30T21:35:31.000Z
hero:
  src: /images/editorial/what-prefix-caching-saves-when-serving-a-shopping-agent-28adfa04.webp
  alt: "AI-generated photo: Two engineers in a sunlit office sketch stacked boxes
    on a blank whiteboard while one counts on her fingers, warm late-afternoon
    light across the table."
  credit: Photorealistic image generated with AI (MAI-Image-2.7-Flash) for
    Intelleo Editorial. The people shown are fictional.
basis: supported
---

A platform team sizing GPUs for a self-hosted shopping assistant can get two very different server counts from the same model and the same traffic. The difference comes from one serving setting. In a [December 2026 NVIDIA Technical Blog post](https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/), NVIDIA reports that switching prefix caching off "roughly doubled time to first token (TTFT) and cut throughput by up to 40%" on recorded shopper traffic served by vLLM on four H100 GPUs.

This playbook turns those figures into a capacity decision. Prefix caching means the server keeps its processed version of the repeated opening of each prompt, such as instructions, tool definitions and earlier turns, instead of recomputing it on every call. You need three things before you start: a recorded trace of your own agent's model calls, a way to replay it at fixed concurrency, and a serving stack where caching can be toggled. NVIDIA's blueprint supplies tooling for all three. More on the surrounding stack is in the [software for AI hub](/topics/software-for-ai).

{{box-1}}

## What did NVIDIA actually measure?

NVIDIA ran 25 scripted shopper journeys through its open retail assistant, built on the LangChain Deep Agents harness and Nemotron 3.5 Super VL. It rebuilt every model call from traces and replayed the result with AIPerf, according to the [NVIDIA post](https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/). Because the load was recorded, it was identical on every run. The only variable was caching, tested at 16 and 64 concurrent conversations.

NVIDIA reports these results:

- About 60% of prompt tokens came from cache.
- Throughput rose 1.4x at 16 conversations and 1.7x at 64.
- The median gap between streamed tokens shrank to roughly 56 ms with caching, against roughly 100 ms with it off.
- Median request latency at 64 conversations fell from 9.0 s to 5.1 s.

These are NVIDIA's own results on one workload, and no independent party has reproduced them. NVIDIA itself cautions that the numbers "illustrate the method rather than set a benchmark."

## Step 1: How do you turn throughput into a server count?

**What to do.** Divide your target request rate by measured per-server throughput, once for cache-on and once for cache-off. NVIDIA measured about 5.4 requests per second per four-GPU server with caching and 3.2 without, at 64 concurrent conversations ([NVIDIA](https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/)).

{{box-2}}


![Four-step flow: record trace, replay with cache on and off, divide target rate by throughput, treat results as bounds.](/images/editorial/what-prefix-caching-saves-when-serving-a-shopping-agent-28adfa04-figure-1.webp)

*Figure 1: The playbook's capacity method: replay your traffic twice, then divide to get a floor and a ceiling.*


As a hypothetical illustration only: dividing a 100 requests-per-second target by those two figures gives about 19 servers with a warm cache and about 32 without. NVIDIA's post includes a similar table, framed at 64 concurrent conversations per server; if your fleet would run at a different concurrency, per-server throughput may differ. NVIDIA says real deployments land between the two when only part of the traffic hits a warm cache, and calls this "a template for your own measurements, not a sizing guide" ([NVIDIA](https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/)). Treat the bounds as coming from one reference workload, not as a prediction for your fleet.

**How to tell it worked.** You end up with two numbers, a floor and a ceiling, from your own trace rather than from NVIDIA's.

**Common mistake.** Do not extrapolate beyond the concurrency you tested. NVIDIA tested only 16 and 64 conversations. It notes that the GPUs never ran out of KV-cache memory and stayed comfortably under their 700 W power ceiling, so higher loads remain untested. That headroom is a reason to measure further, not a result.

## Step 2: Why is the gain smaller than the work saved?

NVIDIA reports that prefill dropped about 2.5x while throughput rose only 1.7x. Its explanation is that new text in each call, reply decoding and scheduling cost the same either way ([NVIDIA](https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/)).

In practice, teams should not size from cache hit rate or prefill savings alone. A 60% hit rate does not translate into 60% fewer GPUs. Measure end-to-end requests per second. NVIDIA adds a warning for hybrid models. Nemotron 3.5 Super VL mixes Mamba and attention layers, and "a healthy hit rate can appear while Mamba layers still recompute." On that kind of model, a halved TTFT is the evidence that caching works, not the hit rate.

## Step 3: How do you keep the prompt prefix stable?

**What to do.** A cache reuses work only up to the first token that differs. [Startup Fortune](https://startupfortune.com/why-is-my-llm-prompt-cache-not-hitting-and-what-is-it-costing-you/) explains that anything changing near the top, "like a timestamp, a user ID or a reordered tool list, throws away everything after it." Its layout rule is to order the prompt from least likely to change to most likely to change.

Startup Fortune lists the usual offenders:

- a timestamp at the top of the system prompt
- a tools array built from a dictionary, so its order shifts between calls
- tools added or removed per user
- request IDs pasted into prompts
- retrieved documents reordered by tied scores
- history trimmed from the front

Its suggested fix for tools is to sort them by name and keep the list fixed.

**How to tell it worked.** NVIDIA's tracing records each model call exactly as sent, so you can diff consecutive calls and see where the prefix diverges ([NVIDIA](https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/)). Startup Fortune also advises charting hit rate per route or feature, because a single company-wide number can hide a feature sitting at zero.

**Common mistake.** Startup Fortune's discount figures, such as up to 90% off input, describe hosted-API billing. They say nothing about self-hosted GPU capacity. Keep them out of your hardware math.

## Step 4: How do you keep requests on a warm cache?

A stable prefix only helps if the next turn reaches a GPU that still holds it. NVIDIA says production fleets drift toward cache-off numbers without prefix-aware routing ([NVIDIA](https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/)). NVIDIA does not put a number on how much of the benefit a fleet keeps.

{{box-3}}

For background, an [October 2026 NVIDIA post on Dynamo](https://developer.nvidia.com/blog/build-a-validated-kubernetes-runtime-for-nvidia-dynamo/) describes one way such routing can work. If an agent turn lands on a worker without its prefix in GPU memory, the tokens are reprocessed. In KV router mode, the Dynamo frontend tokenizes each request, scores eligible workers on prefix overlap and current load, and dispatches to the best one. That post describes Dynamo in general, not the blueprint's deployment, and neither post measures how much of the H100 caching gain routing preserves. If you add a router, rerun the cache-on and cache-off replay across your servers to see where your fleet lands between the two bounds.

NVIDIA also claims that combining Dynamo KV-aware routing with session affinity and offloading the KV cache lets B200 GPUs handle as many as eight times more users while reducing first-token latency by 85%. That is a separate, unverified vendor claim on different hardware, and it should not be blended with the H100 measurements. NVIDIA's posts do not explain how session affinity itself works.

## What if the numbers look too good, or too bad?

NVIDIA's first check is integrity. Before trusting any run, verify that all calls finished in sequence and at their recorded output length, and that prompt token counts stay within 2% of the original capture. It warns that a failing model returning canned replies quickly can look like the best run on record ([NVIDIA](https://developer.nvidia.com/blog/serve-more-shoppers-at-once-scale-your-retail-ai-assistant-with-nvidia-nemotron/)).

{{box-4}}


![Decision table mapping three symptoms to checks: too-good results, small gain, healthy hit rate without faster TTFT.](/images/editorial/what-prefix-caching-saves-when-serving-a-shopping-agent-28adfa04-figure-2.webp)

*Figure 2: Match the symptom to the first check before trusting or dismissing a run.*


If cache-on barely beats cache-off, diff the prompts for a changing prefix as described in Step 3, using [Startup Fortune](https://startupfortune.com/why-is-my-llm-prompt-cache-not-hitting-and-what-is-it-costing-you/)'s list. On a hybrid model, also check that recurrent state is cached. Accuracy belongs in the same review: NVIDIA notes that failed turns get retried, and every retry is more inference. For grading outcomes rather than speed, see [how to evaluate an AI agent beyond its score](/blog/how-to-evaluate-an-ai-agent-beyond-its-score-a2cbe4b5). For a smaller-footprint view of self-hosting costs, see [whether Qwen4-35B-A3B can run locally and cheaply](/blog/can-qwen4-35b-a3b-run-locally-and-cheaply-aa54a42e).
