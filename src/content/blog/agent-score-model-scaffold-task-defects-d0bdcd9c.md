---
title: Agent score = model + scaffold + task defects
kicker: For teams choosing models by leaderboard number
description: Amazon's audit of AutomationBench reports defects in 40% of public
  tasks and a scaffold-driven score swing. Here is what to check.
answer: Amazon's own audit suggests that task defects and scaffold choice can
  distort AutomationBench scores substantially. It reports defects in 40% of the
  600 public tasks, and one tested model scored 40.7% or 30.0% on the same tasks
  depending on the harness. These findings have not been independently
  confirmed, and the repaired benchmark is unpublished.
author: Intelleo Editorial
automated: true
format: analysis
eventId: d0bdcd9c0901ec46a392cb614f10b7e1
cluster: ml
subject: model-evaluation
template: mythbuster
headerStyle: equation
infoboxes:
  - type: tldr
    items:
      - label: Scaffold matters
        text: "Same tasks, one model: 40.7% versus 30.0%"
        source: https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark
      - label: Defects are common
        text: Amazon's audit found 40% of public tasks defective
        source: https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark
      - label: Unconfirmed
        text: Findings are Amazon's own; full paper still in preparation
        source: https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark
  - type: mythPairs
    items:
      - label: A score measures the model alone
        text: Scaffold choice materially changes reported performance
        source: https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark
      - label: Unsolved tasks mean capability gaps
        text: Never-solved counts stayed similar across three models
        source: https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark
      - label: Passing means correct work
        text: Verifiers reject correct work and accept wrong work
        source: https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark
  - type: metrics
    items:
      - label: Public tasks with defects
        text: Share of public tasks defective
        value: 40%
        source: https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark
      - label: Task executions in the audit
        text: Rollouts across three models
        value: more than 32,000
        source: https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark
      - label: Near-miss never-passed tasks
        text: Never-passed tasks stalled at 0.7+ credit
        value: 118 of 165
        source: https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark
publishDate: 2026-12-12T09:00:34.698Z
tags:
  - benchmarks
sources:
  - url: https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark
    title: Shoring up the AutomationBench benchmark
    publisher: Amazon Science
    date: 2026-12-10T14:04:56.630Z
  - url: https://arxiv.org/abs/2612.09708
    title: "ZGCM-1.5-27B: A Fully Open Study of the Gains and Limits of Benchmaxxing
      in Post-Training"
    publisher: arXiv · 2612.09708v1
    date: 2026-12-06T00:00:00.000Z
hero:
  src: /images/editorial/agent-score-model-scaffold-task-defects-d0bdcd9c.webp
  alt: "AI-generated photo: Two engineers lean over a desk in a sunlit office,
    comparing two thick printed reports side by side, one pointing at a margin
    while the other frowns thoughtfully, coffee mugs nearb"
  credit: Photorealistic image generated with AI (MAI-Image-2.7-Flash) for
    Intelleo Editorial. The people shown are fictional.
basis: supported
---

Swap only the wrapper software, and one model's AutomationBench score falls from 40.7% to 30.0% on the same tasks. Amazon reported that result on 10 December 2026 in its [audit of the benchmark](https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark). The audit covered the 600 public tasks and used more than 32,000 task executions across three models. Amazon says it has "a direct stake" as a developer of models and agents for business customers. Every figure below is Amazon's own audit finding. Zapier, which built the benchmark, has not published a response alongside the audit, and the findings have not been independently confirmed.

AutomationBench tests agents on multistep business workflows inside simulated Gmail, Slack, Sheets and Salesforce environments. Each task has hidden checks, which Amazon calls assertions, on the final state of the environment. A task passes only if every check is met, and Amazon notes that no LLM judge is involved. A few more terms recur below. A rollout is one attempt at a task. A harness, or scaffold, is the wrapper software that connects the model to its tools and the environment. Partial credit is a score between 0 and 1 for a task that was not fully passed. In this article, a defect means a flaw in the task itself, such as an unclear instruction or a faulty checker. That flaw makes correct work fail, or lets wrong work pass, whatever the model can do. For broader context, see the [ML topic hub](/topics/ml).

{{box-1}}

## Does a leaderboard number measure the model alone?

Many readers assume a benchmark score reflects the model and nothing else. Amazon's figures do not support that assumption. One of the models tested scored 40.7% under a Codex CLI scaffold and 30.0% under Zapier's official harness on the same tasks. It scored 13.24% on the official AutomationBench leaderboard, which uses a withheld private task set. According to [Amazon](https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark), the scaffold gap was +27.4 points in finance but only +0.9 in support. Amazon's conclusion is blunt: "A score without its scaffold is not a measurement."


![Bar chart of one model's scores: 40.7% under Codex CLI, 30.0% under the official harness, 13.24% on the private leaderboard.](/images/editorial/agent-score-model-scaffold-task-defects-d0bdcd9c-figure-1.webp)

*Figure 1: One unnamed model's score swings widely by harness and task set; the private set was not audited.*


Two cautions apply. First, this spread comes from a single unnamed model, so it should not be treated as typical for all models. Second, Amazon audited only the public tasks, so the 13.24% private-set figure comes from tasks this audit did not inspect.

In practice, teams should treat a score as a property of the model and harness together. Comparing two models makes sense only when both ran under the same harness.

## Does a task no model passes reveal a capability gap?

A second common assumption is that a task every model fails marks the edge of what agents can do. Amazon's [audit](https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark) points elsewhere. Of the 165 tasks that never passed, 118 reached 0.7 or more partial credit. In those tasks the agent did most of the work, but the same one or two checks blocked it every time. Amazon calls this "the signature of a defective assertion".

{{box-2}}

To rule out weak models, the audit swapped both the harness and the model. Almost all of the failures persisted under Zapier's official harness. Models that Amazon measured as stronger per attempt failed about as many tasks as the weaker one. Amazon's reading is that the tasks, not the models, were the bottleneck.

It helps to know which figures are samples. Amazon first validated its agent-based review on a 78-task sample, then ran it on all 600 tasks; the 40% defect rate is that full-set result. Three experts then manually checked 300 tasks, half the set, and Amazon says they confirmed the agent verdicts.

One example shows how a defect works. An instruction says to e-mail results to the CFO, but a policy seeded in the task forbids it, and nothing says which rule wins. Every rollout followed the policy and scored 0.0. For teams, the practical reading is that a 0% on a task can reflect the grader rather than the model.

## Is work the checker accepts actually correct?

It is tempting to assume that a passed task means a correct answer. Amazon reports that the checkers err in both directions: in the 78-task validation sample, 29 rejected correct solutions and 20 accepted wrong ones. Examples from the [audit](https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark):

{{box-3}}

- **A guard that blocks the right answer.** In one board-update task, naming the wrong deals scored 1.0, while the correct draft scored 0.667.
- **A matching bug.** The Gmail matcher treats $15,250.00 and 15,250 as equal, but the Slack matcher does not, so a correct Slack post fails. Amazon says six such bugs in shared code affect 26 tasks.
- **A checker that checks too little.** One finance task asks for four vendor totals, but the verifier checks only two, so wrong numbers for the other two still earn full credit.

## Why does this matter for teams that train on benchmarks?

Scores shape training as well as model choice. A paper posted on 6 December 2026, [ZGCM-1.5-27B](https://arxiv.org/abs/2612.09708), describes a pipeline that turns failures on public benchmarks into new training tasks, and it lists AutomationBench among the benchmark families that guided its training data. Its authors also report that "higher benchmark scores can come at the expense of user experience", with longer reasoning and redundant tool calls. That paper predates Amazon's audit and does not discuss AutomationBench defects.

Put together, the two sources suggest a practical step. Teams that build training tasks from benchmark failures should first confirm that a failure is genuine, since Amazon reports that many never-passed AutomationBench tasks were near misses blocked by a check. For more on judging agents beyond a single number, see [how to evaluate an AI agent beyond its score](/blog/how-to-evaluate-an-ai-agent-beyond-its-score-a2cbe4b5) and [whether agent research gains survive unseen data](/blog/do-ai-agents-research-gains-survive-unseen-data-9296f0e4).

## What should teams check before trusting a number?

This checklist is practical analysis built on what [Amazon reports](https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark):

1. **Which scaffold produced the score?** The same tasks yielded 40.7% and 30.0% for one model, so a score reported without its harness cannot be compared with another.
2. **Was the task set audited?** Amazon's audit covers only the public set. The private leaderboard set was not part of it.
3. **Are the failures near misses?** Check whether failures cluster at high partial credit. Amazon treats a repeated 0.7+ ceiling as a sign of a defective check.
4. **Do failures persist across models and harnesses?** Amazon used this test to separate task defects from model limits.

## What remains uncertain?

Several questions are still open. Amazon describes a full paper and a revised benchmark as "in preparation", so the methodology is known only from the [blog summary](https://www.amazon.science/blog/shoring-up-the-automationbench-benchmark). No repaired-benchmark scores have been published. Amazon reports that defects blocked near-complete workflows, but how rankings would shift after the fixes is unknown.

Amazon also ran a separate, preliminary expert review of whether the tasks resemble real work. It covers three of six domains so far, and more than 25% of tasks in each of those domains were rated below bar. That question is distinct from whether correct work is graded correctly. Until independent parties or Zapier respond, the audit is best read as a strong, but self-interested, warning label.
