---
title: MFU's FLOPs maths may be the weak link
kicker: Count the cycles, not the formulas
description: NVIDIA proposes TFU, a telemetry-based MFU proxy, and reports a
  17.2% fleet average. Here is how it compares with MFU and HFU, and what is
  unverified.
answer: NVIDIA says telemetry can approximate MFU without per-model FLOPs maths.
  In its own validation, TFU tracked MFU within one point, a result not
  independently replicated. NVIDIA-reported fleet data shows general LLM
  training averaging 17.2% TFU, but the blog does not say which clusters the
  sample covers.
author: Intelleo Editorial
automated: true
format: analysis
eventId: 65a12426536882553a237f8218c2ee37
cluster: ml
subject: training-infrastructure
template: scorecard
headerStyle: contrarian
infoboxes:
  - type: tldr
    items:
      - label: Headline
        text: NVIDIA reports 17.2% average TFU in LLM training
        source: https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/
      - label: Method
        text: TFU uses GPU telemetry, not per-model FLOPs formulas
        source: https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/
      - label: Caveat
        text: Validation is NVIDIA's own, not independently replicated
  - type: metrics
    items:
      - label: Fleet average TFU, general LLM training (NVIDIA)
        text: NVIDIA's own fleet measurement
        value: 17.2%
        source: https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/
      - label: Best-tuned runs
        text: NVIDIA's best-tuned TFU range
        value: 30–40%
        source: https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/
      - label: Jobs with FLOPs miscalculations
        text: H100 jobs with errors, of 608 studied
        value: 82 of 608
        source: https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/
      - label: TFU–MFU job correlation
        text: One NVIDIA validation run
        value: "0.98"
        source: https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/
  - type: callout
    items:
      - label: Low score
        text: Prompt to investigate, not a diagnosis
        source: https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/
  - type: verdict
    items:
      - label: Fleet-wide monitoring
        text: Pilot TFU, checking against trusted MFU
      - label: Checkpointed model efficiency
        text: Keep analytical MFU alongside TFU
      - label: Tuning one important run
        text: Use profiling
      - label: Comparing teams
        text: Compare TFU with TFU only
publishDate: 2026-12-14T09:00:53.287Z
tags: []
sources:
  - url: https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/
    title: Measure GPU Compute Efficiency at Scale with NVIDIA Tensor Flop
      Utilization | NVIDIA Technical Blog
    publisher: NVIDIA Technical Blog
    date: 2026-12-04T16:00:00.000Z
  - url: https://www.alphaxiv.org/abs/2204.02311
    title: "PaLM: Scaling Language Modeling with Pathways"
    publisher: alphaXiv
    date: 2022-10-04T18:30:00.000Z
hero:
  src: /images/editorial/mfu-s-flops-maths-may-be-the-weak-link-65a12426.webp
  alt: "AI-generated photo: Two engineers in a warm-lit server room lean over a
    humming rack in the late evening, one resting a hand on a warm metal panel
    while the other jots notes on a paper pad."
  credit: Photorealistic image generated with AI (MAI-Image-2.7-Flash) for
    Intelleo Editorial. The people shown are fictional.
basis: supported
---

A platform lead weighing fleet-wide efficiency monitoring now has a concrete figure to react to. In its [technical blog](https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/), NVIDIA reports fleet measurements across 54.8 million GPU-hours. In that sample, general LLM training averaged 17.2% Tensor Flop Utilization (TFU), and the best-tuned runs reached 30–40%.

The figure comes with a caveat. The blog does not say whose fleet that is, which clusters or GPU generations it spans, or what counts as "general LLM training". It is therefore an NVIDIA-reported measurement, not a benchmark for anyone else's cluster.

For teams running shared Kubernetes or Slurm clusters, the more useful question is about method. Should they adopt the telemetry metric behind that number, or keep relying on per-team MFU calculations and occasional profiling? This scorecard compares the three approaches on cost, coverage, robustness and bias. Most of the evidence for each criterion comes from NVIDIA itself. The PaLM paper independently supports only the MFU definition.

{{box-1}}

## What did NVIDIA announce?

NVIDIA introduced TFU as a proxy for Model FLOPs Utilization (MFU). In plain terms, MFU is the share of a chip's theoretical maths capacity that a training job turns into useful model work.

{{box-2}}

NVIDIA computes TFU from GPU telemetry instead of a per-model FLOPs formula. The calculation starts with tensor pipe activity, the share of clock cycles in which the Tensor Cores are working. It then scales that by how fast the SM clock is running relative to a reference clock ([NVIDIA](https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/)).

The clock term is what makes the H100 example instructive. NVIDIA notes that an H100 throttled to 1,500 MHz, with its Tensor Core pipe busy 100% of the time, reaches only about 82% of peak, because 1,500 ÷ 1,830 is roughly 0.82. A fully busy core at a reduced clock still delivers only part of peak.

NVIDIA also says it expects lower values than 17.2% for memory-bound inference and rollout-heavy RL. The 17.2% figure should be read only within NVIDIA's own description of the sample.

## Which method is cheap enough to run on every job?

**Profiler-based HFU.** NVIDIA says tools such as Nsight Compute count the FLOPs each kernel executes, but add "significant overhead". For that reason, profiling serves to optimise individual runs rather than to monitor production ([NVIDIA](https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/)).


![Comparison of profiler HFU, analytical MFU and telemetry TFU on overhead, per-model maths and recompute counting.](/images/editorial/mfu-s-flops-maths-may-be-the-weak-link-65a12426-figure-1.webp)

*Figure 1: Profiling suits tuning single runs, analytical MFU needs per-model maths, and TFU comes from telemetry.*


**Analytical MFU.** NVIDIA notes that MFU avoids profiling because it is calculated from three inputs: tokens per second, the model configuration and the hardware's published peak. Tokens per second is easy to collect, but NVIDIA calls the other two inputs fragile. In practice, this means the compute cost is low while the maintenance cost falls on each team that derives a formula.

**Telemetry TFU.** According to NVIDIA, DCGM Exporter collects both required fields by default, and on Kubernetes it is deployed as part of the GPU Operator. In practice, coverage would then come from infrastructure the platform team may already run, rather than from each team's code.

## Which survives mixed precision and model churn?

This criterion is where NVIDIA argues MFU is weakest. Peak FLOP/s depends on precision. NVIDIA says a GB300 performs roughly twice as many FP8 as FP16 FLOPs, and that there is no standard way to account for mixed-precision jobs. Spec sheets also often quote sparse peaks, which are double the dense figure.

FLOPs-per-token formulas also need their own derivation for architectures such as MoE. In NVIDIA's study of 608 production H100 jobs, 82 had FLOPs miscalculations ([NVIDIA](https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/)).

NVIDIA argues that TFU does not depend on precision. Its reasoning is that the same Tensor Core pipe handles BF16, FP8 and FP4, so achieved and peak FLOP/s scale together.

Its evidence is a production run of mixed-precision MoE hybrid Mamba-Transformer pretraining on 6,144 GB200 GPUs, tracked over about 30 days. On that run, NVIDIA reports that TFU stayed within 1 percentage point of application-reported MFU on average. Per-job averages had a 0.98 correlation across 174 jobs. This is NVIDIA's own validation on one run, and NVIDIA's blog cites no independent replication.

## What does each metric over- or under-count?

The definitions differ by design. The PaLM paper defined MFU to exclude rematerialization operations ([PaLM via alphaXiv](https://www.alphaxiv.org/abs/2204.02311)). HFU, by contrast, counts every executed FLOP. NVIDIA notes that this means HFU can rise without training getting any faster.

{{box-3}}


![Bar chart of NVIDIA's fleet average TFU of 17.2 percent against the low end of best-tuned runs at 30 percent.](/images/editorial/mfu-s-flops-maths-may-be-the-weak-link-65a12426-figure-2.webp)

*Figure 2: NVIDIA's best-tuned runs reach well above its fleet average, showing the headroom it reports.*


TFU departs from MFU in two separate ways, according to [NVIDIA](https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/):

- **Padding.** Padded matrix multiplies count toward TFU even though they do no useful work. In NVIDIA's matrix-multiply tests, this made TFU read 1–2 points above MFU.
- **Recompute.** TFU also counts rematerialization, the work repeated to save memory. NVIDIA says this can make TFU read higher than MFU, most noticeably for jobs that use activation checkpointing.

The blog does not say how much of either effect was present in the validation run, so its within-1-point average should not be assumed to hold for heavily checkpointed jobs.

Both MFU and TFU generally ignore non-matmul work. NVIDIA cites a 2021 BERT study in which matmuls were 99.8% of FLOPs but only 61% of runtime. Teams should therefore treat a low score as a prompt to investigate, not a diagnosis. The score cannot show whether time went to communication, non-matmul operations or idling.

## What would a fleet rollout involve?

NVIDIA's blog lists the inputs and steps ([NVIDIA](https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/)):

- Collect Tensor Core activity and SM clock through DCGM Exporter. Field names vary by version.
- Set collection and scrape intervals to 30 seconds or less, because the activity counter averages over windows of up to 30 seconds.
- Map GPUs to jobs with DCGM workload labels. On Kubernetes these are pod and namespace labels; on Slurm, an hpc_job label is added from job-mapping files.
- For each sample, compute activity × SM clock ÷ reference clock. NVIDIA used 1,830 MHz for H100 and says its reference clocks are its measurement settings, not official specifications. From Exporter 4.9.0 the SM clock is reported in hertz, so the units must match.
- Average across all of a job's GPUs and samples, skipping missing readings.

Because NVIDIA ties the 30-second limit to how the counter averages, teams should check their scrape intervals before trusting any dashboard.

## Verdict: which measure for which situation?

The following recommendations are practical analysis, drawn from the trade-offs NVIDIA describes in its [blog](https://developer.nvidia.com/blog/measure-gpu-compute-efficiency-at-scale-with-nvidia-tensor-flop-utilization/) and the MFU definition in [PaLM](https://www.alphaxiv.org/abs/2204.02311).

{{box-4}}

- **Fleet-wide monitoring on a shared cluster:** TFU is worth piloting. It needs no per-model maths, and NVIDIA says it applies to any Tensor Core workload and is unaffected by precision. That last claim rests on NVIDIA's single validation run, so compare TFU against a few trusted MFU calculations on your own jobs before relying on it.
- **Reporting useful training efficiency for a checkpointed model:** keep analytical MFU alongside TFU, because TFU counts recompute that MFU excludes. Audit the FLOPs formula, given NVIDIA's finding of 82 miscalculations in 608 jobs.
- **Tuning one important run:** use profiling. NVIDIA positions it as an optimisation tool, not a monitor.
- **Comparing teams:** compare TFU with TFU only. MFU as PaLM defined it and NVIDIA's metric count different work, so their percentages are not interchangeable.

The same caution about headline scores applies outside infrastructure: see [how to evaluate an AI agent beyond its score](/blog/how-to-evaluate-an-ai-agent-beyond-its-score-a2cbe4b5) and [what an agent score reflects](/blog/agent-score-model-scaffold-task-defects-d0bdcd9c). More training-infrastructure coverage is on the [ML topic hub](/topics/ml).
