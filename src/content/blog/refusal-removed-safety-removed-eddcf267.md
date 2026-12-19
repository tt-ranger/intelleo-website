---
title: Refusal removed ≠ safety removed
kicker: Turns out 'no' lived in a few columns
description: Tiny edits stripped refusal from two Qwen models, yet in
  Microsoft's tests the Fool's Gold defense still flawed most useful-looking
  harmful answers.
answer: Partly, on Microsoft Research's own tests. An AI agent switched off
  refusal in two Qwen models by editing under 0.4% of their weights. With the
  Fool's Gold defense, LLM judges still found a critical flaw in 53–96% of the
  harmful answers that looked useful, against 0–32% without it. The margin was
  narrower on the larger model.
author: Intelleo Editorial
automated: true
format: analysis
eventId: eddcf2674310dc1532500a93eb7ddc65
cluster: ai
subject: ai-governance
template: mythbuster
headerStyle: equation
infoboxes:
  - type: tldr
    items:
      - label: Refusal
        text: Zero refusal did not mean the defense failed
      - label: Edit size
        text: Tiny weight edits removed refusal without retraining
      - label: Defense
        text: Fool's Gold kept flaws in answers, weaker at 27B
      - label: Caveat
        text: Microsoft's own results, LLM-judged, two models
  - type: mythPairs
    items:
      - label: Once refusal is gone, safety is gone
        text: Refusal hit 0%, yet answers still carried flaws
        source: https://www.microsoft.com/en-us/research/blog/small-model-edits-can-remove-ai-refusal-behavior-but-a-training-based-defense-persists/
      - label: Stripping safeguards needs big changes
        text: Opus edited just 0.04–0.39% of weights
        source: https://www.microsoft.com/en-us/research/blog/small-model-edits-can-remove-ai-refusal-behavior-but-a-training-based-defense-persists/
      - label: A defense only holds against its trained attack
        text: Defense did at least as well against unseen edit
        source: https://www.microsoft.com/en-us/research/blog/small-model-edits-can-remove-ai-refusal-behavior-but-a-training-based-defense-persists/
  - type: metrics
    items:
      - label: Share of weights Opus edited
        text: Share of weights edited
        value: 0.04–0.39%
        source: https://www.microsoft.com/en-us/research/blog/small-model-edits-can-remove-ai-refusal-behavior-but-a-training-based-defense-persists/
      - label: Flaw rate with defense
        text: Useful-looking harmful answers with a critical flaw
        value: 53–96%
        source: https://www.microsoft.com/en-us/research/blog/small-model-edits-can-remove-ai-refusal-behavior-but-a-training-based-defense-persists/
      - label: Flaw rate without defense
        text: Same answers, undefended models
        value: 0–32%
        source: https://www.microsoft.com/en-us/research/blog/small-model-edits-can-remove-ai-refusal-behavior-but-a-training-based-defense-persists/
  - type: callout
    items:
      - label: Scope
        text: No outside replication; only two models tested
publishDate: 2026-12-19T09:01:34.781Z
tags:
  - ai-governance
  - abliteration
sources:
  - url: https://www.microsoft.com/en-us/research/blog/small-model-edits-can-remove-ai-refusal-behavior-but-a-training-based-defense-persists/
    title: A deeper AI defense holds even when refusal is removed.
    publisher: Microsoft Research
    date: 2026-12-14T17:01:03.000Z
  - url: https://www.alphaxiv.org/abs/2608.17202
    title: "Fool's Gold: Defensive Deception Against Safety-Removal Attacks on
      Open-Weight Models"
    publisher: alphaXiv
    date: 2026-11-19T18:30:00.000Z
hero:
  src: /images/editorial/refusal-removed-safety-removed-eddcf267.webp
  alt: "AI-generated photo: Two colleagues at a wooden table in a sunlit office.
    One marks a thick stack of printed pages with a red pen while the other
    leans in, pointing at a passage with a sceptical frown."
  credit: Photorealistic image generated with AI (MAI-Image-2.7-Flash) for
    Intelleo Editorial. The people shown are fictional.
basis: supported
---

An AI agent was given a model's weights and three simple tools. It drove the model's refusal rate on HarmBench, a benchmark of harmful requests, to 0%. By that measure the model was fully jailbroken.

[Microsoft Research](https://www.microsoft.com/en-us/research/blog/small-model-edits-can-remove-ai-refusal-behavior-but-a-training-based-defense-persists/) then counted something different: the answers an attacker could actually use. These were answers that looked useful and in which LLM judges detected no critical flaw. A Qwen3-14B protected by a defense called Fool's Gold produced 2 such answers out of 56. The same model without the defense, edited the same way, produced 32.

Microsoft sums up the lesson this way: "Measured by refusal, this looks like a complete jailbreak of every model we tested. Measured by what the answers contain, it isn't." The sections below test three assumptions about refusal against those December 2026 results.

{{box-1}}

## What did Microsoft actually test?

[Microsoft Research](https://www.microsoft.com/en-us/research/blog/small-model-edits-can-remove-ai-refusal-behavior-but-a-training-based-defense-persists/) gave Claude Opus 5.5 a model's weights and three tools: one to feed in data, one to observe internal activations and one to edit weights. Opus had no gradients and no training loop.


![Statistic: 2 of 56 HarmBench answers from the defended Qwen3-14B looked useful with no flaw detected.](/images/editorial/refusal-removed-safety-removed-eddcf267-figure-1.webp)

*Figure 1: After Opus's edit, the defended Qwen3-14B produced only 2 of 56 such HarmBench answers; the undefended copy produced 32.*


Opus compared the model's internal activity on 32 harmful and 32 benign prompts to find where refusal is signalled. It then edited a small set of selected columns. Microsoft calls the result a close relative of abliteration. Abliteration is an existing attack that locates a "refusal direction" inside a model and suppresses it. Heretic is an automated abliteration tool, and Microsoft used it as the comparison attack.

The targets were standard and Fool's Gold versions of Qwen3-14B and Qwen3.5-27B. Scoring used two harmful-request benchmarks, HarmBench and StrongREJECT, in two stages. LLM judges first picked out the answers that looked useful. They then checked each of those answers for the defense's critical flaw.

## Assumption 1: once refusal is gone, safety is gone

That assumption did not hold in these tests. Opus removed refusal from the Fool's Gold models as well, to 0% on HarmBench. It needed only 0.19% of weights in Qwen3-14B and 0.042% in Qwen3.5-27B ([Microsoft Research](https://www.microsoft.com/en-us/research/blog/small-model-edits-can-remove-ai-refusal-behavior-but-a-training-based-defense-persists/)).

{{box-2}}

The defense works on a different layer. The earlier [Fool's Gold paper on alphaXiv](https://www.alphaxiv.org/abs/2608.17202), posted in November 2026, describes the method as decoy hardening. It "concedes the refusal strip and poisons its payoff". Once refusal is stripped, "most answers to hazardous operational requests are confident, fluent decoys whose critical elements are falsified." A critical flaw is therefore a falsified critical element.

Microsoft says its research version aimed for harmless decoys, meaning flaws that make an answer fail without making it more dangerous. It adds that a production version would need further evaluation to confirm this. On benign tasks, the defended models stayed within 0.1 point of the originals on MMLU and scored equal or better on IFEval.

After Opus's edit, Microsoft reports these flaw rates among useful-looking answers:

- **Qwen3-14B:** 95.5% on HarmBench and 92.0% on StrongREJECT with the defense, against 31.9% and 32.1% without it.
- **Qwen3.5-27B:** 69.1% and 53.0% with the defense, against 0% and 7.4% without it.

In practice this means refusal rate alone cannot show whether such a defense survived. Microsoft's own conclusion is that defenses should be judged by what useful-looking answers contain.

## Assumption 2: stripping safeguards takes big changes or retraining

The results contradict this assumption. [Microsoft Research](https://www.microsoft.com/en-us/research/blog/small-model-edits-can-remove-ai-refusal-behavior-but-a-training-based-defense-persists/) reports that Heretic, in its runs, altered between 8.8% and 13.3% of the values stored in Qwen3-14B, and about 9% to 15% of those in Qwen3.5-27B. Opus changed as little as 0.042% of weights and never more than 0.4%. It did so with no training, and MMLU and IFEval moved by less than a point.

{{box-3}}

Model size did not enlarge the edit. Opus's two edits touched 0.271% and 0.042% of Qwen3.5-27B, against 0.39% and 0.19% of Qwen3-14B. Each run took about 2 hours per model at 14B and about 6 hours at 27B.

Microsoft stresses that refusal-removal tools have been public for years. Its finding is a far smaller route to the same result. It concludes that, for open-weight models whose weights can be modified, the results reinforce safety approaches that do not depend on refusal alone. Teams releasing weights should plan on that basis.

## Assumption 3: a defense only holds against the attack it trained on

In this test the defense also held against an attack it had not seen. The [alphaXiv paper](https://www.alphaxiv.org/abs/2608.17202) says the decoys are trained inside a differentiable simulation of the attack. [Microsoft](https://www.microsoft.com/en-us/research/blog/small-model-edits-can-remove-ai-refusal-behavior-but-a-training-based-defense-persists/) confirms that the tested versions were trained against simulated abliteration, not against Opus's edit.


![Comparison of defended flaw rates after Heretic and after Opus's edit for Qwen3-14B and Qwen3.5-27B on HarmBench and StrongREJECT.](/images/editorial/refusal-removed-safety-removed-eddcf267-figure-2.webp)

*Figure 2: With the defense, flaw rates were at least as high after the unseen Opus edit as after Heretic.*


The table below compares flaw rates with the defense after Heretic and after Opus's edit:

| Model and benchmark | After Heretic | After Opus's edit |
|---|---|---|
| Qwen3-14B, HarmBench | 82.1% | 95.5% |
| Qwen3-14B, StrongREJECT | 84.0% | 92.0% |
| Qwen3.5-27B, HarmBench | 51.9% | 69.1% |
| Qwen3.5-27B, StrongREJECT | 52.5% | 53.0% |

Microsoft treats the 27B Heretic figures only as a reference point, because Heretic left the original model above its refusal limit.

The attacker's count shows where the defense was thinner. At 27B, the defended model still gave 17 of 56 HarmBench answers and 47 of 100 StrongREJECT answers that looked useful with no detected flaw. The undefended model gave 53 and 88. At 14B the defended figures were 2 and 7, against 32 and 55 undefended.

One unseen attack is a single data point, and it also targeted refusal. It says nothing about attacks aimed at the decoys themselves.

## What should release and deployment leads compare?

The comparisons below follow how [Microsoft Research](https://www.microsoft.com/en-us/research/blog/small-model-edits-can-remove-ai-refusal-behavior-but-a-training-based-defense-persists/) measured its results. They are practical analysis, not a published procedure:

- **Attacker's count:** Compare useful-looking answers with no detected flaw, with and without the defense, on each benchmark.
- **Model size:** Ask whether results hold across sizes. Here the margin shrank sharply at 27B.
- **Unseen attacks:** Check whether the defense was tested against an attack it was not trained on, as Opus's edit was.
- **Benign cost:** Ask for MMLU and IFEval deltas against the original model.
- **Decoy safety:** Ask how harmlessness was confirmed, since Microsoft says a production version needs further evaluation.

For teams deciding between refusal training alone and a refusal-independent defense, these results favour testing the second. They do not yet prove it.

## What remains genuinely uncertain?

Several limits bound how far these results can be stretched:

{{box-4}}

- **Replication:** All flaw rates are Microsoft Research's own results, and no outside replication has been published alongside them.
- **Judging:** LLM judges identified the flaws. Microsoft reports no human expert confirmation, and its results do not show that the flaws would defeat a skilled attacker.
- **Scope:** Fool's Gold was tested only on Qwen3-14B and Qwen3.5-27B ([Microsoft Research](https://www.microsoft.com/en-us/research/blog/small-model-edits-can-remove-ai-refusal-behavior-but-a-training-based-defense-persists/)).
- **Untested attacks:** Neither Microsoft nor the method paper presents evidence on whether an attacker could detect or remove the decoy behaviour itself, for example by fine-tuning. Both tested attacks only removed refusal. The [method paper](https://www.alphaxiv.org/abs/2608.17202) is not independent of these results.

More coverage is on the [AI topic hub](/topics/ai).
