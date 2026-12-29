---
title: "One system change cut coding-agent scores from 99% to 48%"
kicker: A twin-machine test of AI coding agents
description: In a paired benchmark, coding agents passed 99% of runs in standard setups and 48% when one system property changed. Prompting helped on hidden changes.
answer: The authors of TwinEnv-Bench report that nine coding models averaged 99.0% on standard test setups and 48.3% when one system property changed. The study tested 93 tasks in paired environments, with the instructions and grading held constant.
author: Intelleo Editorial
automated: true
format: analysis
eventId: eced03932c7109f4a27a0a944ab8c3a9
cluster: software-for-ai
subject: agent-architectures
template: story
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
---

An agent is asked to write a script that exports shipment records. In the sample test, the service returns all 45 shipments. The full export should contain 700 rows, but on the third page the service can briefly return an overload error. The authors of a [December 2026 preprint](https://arxiv.org/abs/2612.28863) used this task in TwinEnv-Bench. In their example, scripts that gave up on the temporary error produced a partial file. A solution that checked the response and tried again could finish the export.

The task's logic was the same in both cases. The instruction, the starting code and the grading were identical on a standard test machine and on one where a single property of the setup differed. That pairing is the core of the paper, posted to arXiv in December 2026, and its result is stark. Agents that look nearly flawless on tidy test machines fail about half the time when one ordinary setting changes.

## Will it work on real computers?

On a benchmark such as SWE-bench Verified, a coding agent can show whether it fixes a problem in the supplied environment. [The TwinEnv-Bench authors](https://arxiv.org/abs/2612.28863) ask a related question: does the same agent complete the work when the machine behaves differently?

The [authors](https://arxiv.org/abs/2612.28863) argue that many benchmarks use standardised test machines. That makes runs comparable, but it can hide assumptions about access to a package server, how much memory a job can use or which account runs it. The shipment script, for example, can pass every sample test if the service handles small requests without interruption.

## Twin machines, one difference

To separate coding skill from adaptability, the team built 93 small scripting, systems and data-engineering tasks. Each one runs on two Linux sandboxes. One is a standard machine. The other differs in exactly one setting, and automated audits confirm that the change took effect and left everything else alone. The researchers also checked that every task is solvable: a naive solution passes on the standard machine but fails on the changed one, while a careful reference solution passes on both ([arXiv](https://arxiv.org/abs/2612.28863)).

The changes come in two kinds:

- **Visible changes.** The difference causes an error during ordinary testing, such as a package that will not install.
- **Silent changes (the majority of tasks).** As in the shipment export, tests on sample data succeed. The problem appears only under real conditions, such as a scheduled background job, a restricted account or full-scale data.

The [preprint](https://arxiv.org/abs/2612.28863) says every hidden condition could be discovered before delivery, by inspecting the system or checking how a local service responded.

The [authors](https://arxiv.org/abs/2612.28863) tested nine models, with three separate attempts per model and task in each environment. They report 5,022 trials in total, split evenly between the standard and altered setups.

## From 99% to under half

Averaged across the nine models, 99.0% of runs passed on the standard machine, the [authors report](https://arxiv.org/abs/2612.28863). On the changed machine, 48.3% passed. A stricter measure counts a task as solved only if the model passed it on all three attempts. By that measure the figure fell to 33.6%.

The [authors](https://arxiv.org/abs/2612.28863) classified 37 tasks as showing a problem during ordinary testing and 56 as revealing it only under deployment conditions. Seven of the nine models scored lower on the latter group. Across models, the pass rates were 46.0% for those changes hidden in sample tests and 51.9% for changes that surfaced in testing. These are results for different groups of tasks within the suite.

## What did agents miss?

The authors examined the commands agents actually ran and found two distinct weaknesses.

In the [authors’ analysis](https://arxiv.org/abs/2612.28863) of trials where the change stayed hidden on sample inputs, 1.7% of runs with no inspection passed, compared with 57.7% of runs that used at least two commands to check how the environment behaved. Successful runs in this group also used about 37% more commands than the standard-setup baseline. These are comparisons between groups of runs, so they do not tell us what would happen if every agent simply ran two extra commands.

Checking the machine did not guarantee a fix. The [authors report](https://arxiv.org/abs/2612.28863) that over two-fifths of thoroughly inspected runs in this group still failed. Among the failed runs that did inspect, automated review found evidence of the constraint in the output in 57% of cases. In the export example, seeing a temporary error is useful if the script then handles it and tests that it retrieves every page.

## Does telling agents to look first fix it?

The authors changed the standing instructions the software gives the agent, asking it to check its environment before finishing. Their [preprint](https://arxiv.org/abs/2612.28863) reports improvements of up to 29.3 percentage points on the tasks with changes hidden in sample tests across the prompt variants. With inspection present in every run in their most intensive condition, the average across the full suite was still 72.7%, and 48 of the 93 tasks scored below 80%.

The paper also reports trade-offs. Across its prompting experiments it found substantial increases in the amount of text models processed or generated. More verbose checklists reduced some strong models’ scores on changes that normally show up in testing. The authors also found that results depended on the software running the agent, which could discourage the very checks they were asking it to make. [TwinEnv-Bench preprint](https://arxiv.org/abs/2612.28863)

## What does this tell us about production?

These numbers do not say how often agents fail in production. The tasks are small, purpose-built puzzles: the careful fix is on average only about nine lines longer than the naive one, and each changed machine differs in a single setting ([arXiv](https://arxiv.org/abs/2612.28863)). Real systems differ in many ways at once, inside large codebases. They may also hide problems more thoroughly than a benchmark that guarantees every condition can be found. The preprint is the work of the benchmark’s authors, and the deliberately paired tests isolate one source of failure.

The shipment example suggests a practical way to use the result. Along with checking that an agent writes the right export logic, test that the script retrieves the whole file when the service behaves as it will in use. The benchmark separates a model’s ability to complete the task under familiar conditions from its ability to adjust under a specific change. It leaves open how often each sort of failure occurs in real deployments. [TwinEnv-Bench preprint](https://arxiv.org/abs/2612.28863)
