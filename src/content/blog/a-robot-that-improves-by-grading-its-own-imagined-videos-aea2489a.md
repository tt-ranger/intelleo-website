---
title: A robot that improves by grading its own imagined videos
kicker: No new demonstrations, no real practice
description: DreamOne lets a robot imagine, grade and retrain on its own success
  videos. What the authors report, how it works, and its limits.
answer: A December 2026 preprint, DreamOne, reports that a robot model improved
  on unfamiliar tasks with no new demonstrations or real practice. It imagined
  videos of itself succeeding, graded them and retrained on those that passed.
  On 30 simulated tasks, success rose from 5% to 38% over two rounds. The
  authors call imagined-video quality a key bottleneck.
author: Intelleo Editorial
automated: true
format: explainer
eventId: aea2489a819e006d73f7864ccb337007
cluster: data
subject: data-quality
template: story
publishDate: 2027-01-02T09:03:35.019Z
tags:
  - robotics
  - self-improvement
sources:
  - url: https://arxiv.org/abs/2612.51192
    title: "DreamOne: Video-Only Dreaming Enables Self-Improving Unified
      World-Action Models"
    publisher: arXiv · 2612.51192v1
    date: 2026-12-31T00:00:00.000Z
  - url: https://latent.space/p/dyna/
    title: "Dyna-2: General Purpose Physical Agents with Hour-Long Autonomy — Jason
      Ma, Dyna Robotics — Latent Space"
    publisher: Latent Space
    date: 2026-10-13T22:25:55.000Z
hero:
  src: /images/editorial/a-robot-that-improves-by-grading-its-own-imagined-videos-aea2489a.webp
  alt: "Illustration of Intelleo, our lion mascot: A young engineer sits at a lab
    bench in soft afternoon light, chin on hand, watching a robot arm hover over
    a lemon and a white plate while a colleague takes"
  credit: Intelleo is a fictional brand character, illustrated with AI
    (MAI-Image-2.7-Flash) for Intelleo Editorial. The band on his shirt is
    invented.
basis: supported
mascot:
  pose: umpire-chair-right
  shirtBand: the-loose-couplings
---

A robot arm in a lab was asked to put a lemon on a white plate. It had never been trained on that exact task, and it managed it once in 10 attempts. The arm's software could also imagine short videos of itself doing the job, and it graded every one of them. None passed its own check.

The researchers then retrained the system on imagined videos of *other* unfamiliar tasks, videos it had generated and approved itself. It was given no new demonstrations and no extra practice on the real arm. Afterwards it put the lemon on the plate four times in 10. That result comes from [DreamOne](https://arxiv.org/abs/2612.51192), a preprint posted on arXiv at the end of December 2026. It has not been peer reviewed, and no one has yet replicated it.

## Can a robot improve without practising?

The usual way to teach a robot something new is to show it. Someone guides or remote-controls the arm through the task many times while its movements are recorded, or the robot practises for real and learns from its attempts. The DreamOne authors note that gathering extra real demonstrations or interactions for each new task "is often difficult to scale or even infeasible" ([arXiv](https://arxiv.org/abs/2612.51192)).

Their question is whether a robot can get better at unfamiliar tasks by imagining itself succeeding, checking those imaginings, and learning from the ones that pass. "Without practice" needs careful reading here. The robot receives no new movement recordings and makes no physical attempts at the new tasks. It does start from a model already trained on real demonstrations, both in simulation and on the real arm, and everything the system knows about how to move still comes from that earlier data.

## What is a model that pictures the future?

The method relies on a kind of robot AI that predicts video. The model takes the last few seconds of camera footage plus the robot's readings of its own joint angles, predicts what will happen next, and uses that prediction to guide the robot's movements, as Jason Ma of Dyna Robotics described such systems on the [Latent Space podcast](https://latent.space/p/dyna/). The field calls these world-action models.

In the main setup, one model does three jobs: it generates video of what might happen, it watches and judges video, and it outputs robot movements. The authors build on an existing model of this kind, Cosmos3-Nano. They also report the method working with a different kind of robot model paired with a separate large AI model acting as the judge, where it again raised average success on the same simulated unfamiliar tasks ([arXiv](https://arxiv.org/abs/2612.51192)).

## How does the robot teach itself?

The authors describe three steps ([arXiv](https://arxiv.org/abs/2612.51192)). First, for each unfamiliar task, the model rewrites the short instruction into two more detailed descriptions of how the task should unfold. From the starting scene it then generates 50 candidate videos. Second, the same model watches each video and passes it only if the task looks completed and the handling of objects is consistent. Everything else is thrown away. Third, the model is briefly retrained on the surviving videos alongside its original training data. Only video is added. The movement part of the model is still trained solely on the original real demonstrations.

The scheme rests on an observation the authors make: "the correctness of imagined videos is easier to assess than that of actions." They also report that when their model predicted the right future frames for a new task, the matching movements were often right too. Their explanation is that better imagination carries over into better movement. Their own experiments support this hypothesis, but it is still their account rather than an established fact.

## What did the authors find?

Most of the testing was in a simulated tabletop environment, on 30 unfamiliar tasks such as new combinations of objects and goals or new object types. The authors report that average success on these tasks rose from 5% to 25% after one round of imagining and retraining, and a second round lifted it to 38.3% ([arXiv](https://arxiv.org/abs/2612.51192)). Success on familiar tasks stayed roughly where it was.

On a real robot arm, the test covered 11 tasks it had not been trained on, including new object and goal combinations and new scenes, each tried repeatedly. The authors report that average success on these tasks rose by 40 percentage points over the same model before retraining, and that it outperformed two other published robot models ([arXiv](https://arxiv.org/abs/2612.51192)). The paper's text does not state the starting or final average, or the rivals' scores; those appear only in a chart. The lemon is the one real-arm task whose before-and-after figures the text spells out.

The grading step matters. In simulation, on the same 30 unfamiliar tasks, keeping imagined videos at random instead of using the model's own judgement gave about 11% average success, against 25% with self-grading, while having humans pick the videos gave about 35% ([arXiv](https://arxiv.org/abs/2612.51192)). The authors read this as showing the model can meaningfully evaluate its own imagined videos. It still does worse than human graders.

The lemon was not the only case of carry-over. On the simulated task "put the milk on the plate," the model never succeeded before retraining, and no imagined video for that task passed the check. After retraining only on other tasks' imagined videos, the authors report, it succeeded about half the time ([arXiv](https://arxiv.org/abs/2612.51192)). These are single tasks, not averages. The authors suggest, without testing it directly, that learning from video may help the model pick up visual understanding that carries over to tasks it never saw.

## Where does it stop?

The paper's own numbers also mark its limits ([arXiv](https://arxiv.org/abs/2612.51192)). The gains are large only relative to a very low starting point. Even after two rounds, the robot fails most unfamiliar simulated tasks. The real-robot test is small, at 11 unfamiliar tasks with 10 trials each, and each task's imagined videos came from a single scene. The method is shown to help when new tasks reuse movements the robot already knows. It is not shown to teach genuinely new physical skills.

Imagination quality is a key limit. In simulation, on the same unfamiliar tasks, the authors replaced the imagined videos with real videos of successful runs from separately trained robot controllers. After one round, average success roughly doubled compared with self-graded imaginings, and clearly beat human-picked ones ([arXiv](https://arxiv.org/abs/2612.51192)). The authors call imagined video quality a key bottleneck, though the grader also matters.

A second, separate test asked whether movement data still adds anything once good videos exist. Using real success videos for most of the unfamiliar simulated tasks, the authors found that adding the matching movement recordings gave 67.7% average success, against 67.2% with video alone, in a setting where the tasks reuse already-learned movements ([arXiv](https://arxiv.org/abs/2612.51192)). Read alongside the authors' point that a video can be checked by looking while movements must be run, this suggests the hard part of adapting a robot to a familiar-looking new task may shift from practising to imagining well. If so, progress would come more from better video generation than from more robot data. Whether imagined video can ever match real video, or help with genuinely new movements, is untested.
