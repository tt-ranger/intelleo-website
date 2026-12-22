---
title: Coding agents drop from 99% to 48% when one setting changes
kicker: A twin-machine test of AI coding agents
description: A twin-machine benchmark finds AI coding agents pass 99% of tasks
  on tidy sandboxes but 48% when one setting changes, and prompting only partly
  helps.
answer: Nine frontier coding agents passed 99% of runs on a standard test
  machine but only 48% when a single ordinary machine setting changed,
  researchers report. The agents often failed to inspect the machine, and
  sometimes ignored problems they had seen. Prompting them to look first helped
  only partly.
author: Intelleo Editorial
automated: true
format: analysis
eventId: eced03932c7109f4a27a0a944ab8c3a9
cluster: software-for-ai
subject: agent-architectures
template: story
infoboxes:
  - type: metrics
    items:
      - label: Silent-change runs with no inspection commands that passed
        text: Runs with no inspection commands that passed
        value: 1.7%
        source: https://arxiv.org/abs/2612.28863
      - label: Runs with two or more inspections that passed
        text: Runs with two or more inspections that passed
        value: 57.7%
        source: https://arxiv.org/abs/2612.28863
      - label: Failed, inspected runs where the problem was visible
        text: Failed, inspected runs with problem visible
        value: 57.0%
        source: https://arxiv.org/abs/2612.28863
publishDate: 2026-12-22T09:01:34.975Z
tags:
  - benchmarks
  - evaluation
  - reliability
sources:
  - url: https://arxiv.org/abs/2612.28863
    title: "TwinEnv-Bench: Beyond Greenhouse Sandboxes via Counterfactual Evaluation
      of Reactive and Proactive Environment Adaptation in Software Agents"
    publisher: arXiv · 2612.28863v1
    date: 2026-12-17T00:00:00.000Z
hero:
  src: /images/editorial/coding-agents-drop-from-99-to-48-when-one-setting-changes-eced0393.webp
  alt: "AI-generated photo: Two engineers in a dim server room at night lean over
    a laptop beside an open rack, one pointing at a blinking cable bundle while
    the other takes notes, lit by warm desk-lamp light"
  credit: Photorealistic image generated with AI (MAI-Image-2.7-Flash) for
    Intelleo Editorial. The people shown are fictional.
basis: single
figureCredits:
  - src: /images/editorial/coding-agents-drop-from-99-to-48-when-one-setting-changes-eced0393-figure-1.webp
    credit: "Figure 4 from Zhu et al., “TwinEnv-Bench: Beyond Greenhouse Sandboxes
      via Counterfactual Evaluation of Reactive and Proactive Environment
      Adaptation in Software Agents” (arXiv:2612.28863v1), CC BY 4.0."
    license: cc-by
    mode: reused
---

An AI coding agent is asked to export shipment records from a company web service. It writes a script and tries it on a small sample, and everything comes back clean. On the real run, partway through the export, the service starts returning temporary overload errors. Researchers built exactly this task into a new benchmark called TwinEnv-Bench. Agents that never probed the service stopped early and delivered a partial file. Agents that checked how the service behaved and added retries exported every record.

The task's logic was the same in both cases. The instruction, the starting code and the grading were identical on a standard test machine and on one where a single property of the setup differed. That pairing is the core of the paper, posted to arXiv in December 2026, and its result is stark. Agents that look nearly flawless on tidy test machines fail about half the time when one ordinary setting changes.

## Will it work on real computers?

The question matters because coding agents are no longer confined to demos. The authors of [the TwinEnv-Bench paper](https://arxiv.org/abs/2612.28863) note that frontier models now resolve more than two-thirds of the problems on widely used benchmarks such as SWE-bench Verified. Companies are also adopting these agents in build pipelines, data workflows and cloud operations. Yet once the agents are deployed, the authors report, practitioners meet "frequent, high-impact failures triggered not by algorithmic complexity, but by ordinary differences in the underlying operating environment".

Their explanation turns on where agents learn and where they are graded. Almost all training setups and benchmarks run in uniform containers with generous defaults:

- English text encoding
- full administrator rights
- open network access
- plenty of memory
- a single local disk

Real machines vary in language settings, permissions, installed tools, storage layout and resource limits. An agent trained in the uniform world can quietly rely on its comforts. Because leaderboards test on the same uniform machines, that reliance never shows up in the scores. The authors call this the Greenhouse Illusion. The general idea is an environment mismatch between where models are trained and where they are used.

## Twin machines, one difference

To separate coding skill from adaptability, the team built 93 small scripting, systems and data-engineering tasks. Each one runs on two Linux sandboxes. One is a standard machine. The other differs in exactly one setting, and automated audits confirm that the change took effect and left everything else alone. The researchers also checked that every task is solvable: a naive solution passes on the standard machine but fails on the changed one, while a careful reference solution passes on both ([arXiv](https://arxiv.org/abs/2612.28863)).

The changes come in two kinds:

- **Visible changes.** The difference causes an error during ordinary testing, such as a package that will not install.
- **Silent changes (the majority of tasks).** As in the shipment export, tests on sample data succeed. The problem appears only under real conditions, such as a scheduled background job, a restricted account or full-scale data.

The authors guarantee that every hidden condition could be found beforehand, either with standard read-only inspection commands or by probing the local service.

Nine frontier models attempted every task three times on both machines, 5,022 runs in all. They included models from Anthropic, OpenAI, Google, Alibaba and DeepSeek.

Existing benchmarks such as Terminal-Bench test each task in one fixed environment, the authors point out. When an agent fails there, nobody can tell whether the task was hard or the setup was unfamiliar. The twin design pins the failure on the machine.

## From 99% to under half

Averaged across the nine models, 99.0% of runs passed on the standard machine, the authors report. On the changed machine, 48.3% passed. A stricter measure counts a task as solved only if the model passed it on all three attempts. By that measure the figure fell to 33.6%.


![Bar chart of nine AI models showing Base Pass@1 near 100% versus Target Pass@1 from 67.4% (Claude Opus 5.5) down to 18.3% (Kimi K3.1 Pro), with shift drops of 32.6 to 81 points.](/images/editorial/coding-agents-drop-from-99-to-48-when-one-setting-changes-eced0393-figure-1.webp)

*Figure 1: Every model scores near the ceiling on the standard machine, yet each drops sharply when one setting changes, with the size of the drop varying widely by model. Figure 4 from Zhu et al., “TwinEnv-Bench: Beyond Greenhouse Sandboxes via Counterfactual Evaluation of Reactive and Proactive Environment Adaptation in Software Agents” (arXiv:2612.28863v1), CC BY 4.0.*


No model ever failed a task on the standard machine and then passed it on the changed one. And 98.8% of failures on the changed machine were on tasks the same model solved on the standard one ([arXiv](https://arxiv.org/abs/2612.28863)). Since the instructions and code were identical, the authors attribute the drop to the one setting that differed.

Silent changes were harder for most models. Seven of the nine scored lower on them than on visible ones, averaging 46.0% against 51.9%.

## Not looking, and not acting on what they saw

The authors examined the commands agents actually ran and found two distinct weaknesses.

{{box-1}}

The first is not inspecting the machine. On the silent tasks, runs that ran no inspection commands passed 1.7% of the time. Runs that ran two or more passed 57.7% of the time. Failing runs also tended to stop after about as many commands as they would use on a standard machine, while passing runs used about 37% more.

The second weakness is subtler: inspecting without acting. More than two-fifths of runs that inspected thoroughly still failed. In 57% of failed runs that had inspected, automated screening found the problem already visible in the agent's own tool output ([arXiv](https://arxiv.org/abs/2612.28863)). The agent had seen the constraint, then wrote code that ignored it.

## Does telling agents to look first fix it?

Only partly. The authors added a generic instruction to the agents' system prompt asking them to check the machine before finishing. Across all nine models, this raised accuracy on the silent tasks by up to about 30 percentage points compared with the same models given no such instruction ([arXiv](https://arxiv.org/abs/2612.28863)).

The instruction had costs, though:

- It made agents use far more text, and so more compute, on every task, whether or not the task needed it.
- It lowered strong models' scores on the visible-change tasks.
- It broke down when run inside other agent software.

Even when every agent inspected the machine, average accuracy reached only about 73%, up from 48.3% without the prompt. And about half the tasks stayed below 80%. The authors call this kind of prompting "a brittle workaround rather than a solution" ([arXiv](https://arxiv.org/abs/2612.28863)).

## A vulnerability, not a failure rate

These numbers do not say how often agents fail in production. The tasks are small, purpose-built puzzles: the careful fix is on average only about nine lines longer than the naive one, and each changed machine differs in a single setting ([arXiv](https://arxiv.org/abs/2612.28863)). Real systems differ in many ways at once, inside large codebases. They may also hide problems more thoroughly than a benchmark that guarantees every condition can be found. What the work shows is a clearly isolated vulnerability.

In our reading, the two weaknesses need different remedies. Prompting tackles the first, getting agents to look, but only partly and at a price. The gap that remains once every agent is looking suggests it does much less for the second: turning what an agent has seen into code that respects it. That fits the authors' argument that the habit must be trained into the models, for example by exposing them to varied operating systems during training. Whether that works has not yet been shown. Until it has, a high benchmark score tells you how an agent behaves on a tidy machine, and little about the machine it will actually run on.
