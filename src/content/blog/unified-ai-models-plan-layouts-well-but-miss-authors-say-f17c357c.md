---
title: Unified AI models plan layouts well but miss, authors say
kicker: Plan-then-draw image editing
description: PreciseGen's authors argue unified image models can plan object
  positions but not act on them, and route each plan to its box.
answer: A December 2026 preprint argues that models which both understand and
  make images can plan where an object belongs but struggle to draw it there
  from written coordinates. On the authors' own tests, routing each object's
  description to the image region inside its planned box raised editing accuracy
  sharply. A rival paper offers a different explanation.
author: Intelleo Editorial
automated: true
format: explainer
eventId: f17c357c6d48e352e918b1dcc0b6dff7
cluster: ml
subject: model-selection
template: story
publishDate: 2026-12-31T09:02:35.120Z
tags: []
sources:
  - url: https://arxiv.org/abs/2612.47191
    title: "PreciseGen: Enabling Precise Image Generation and Editing in Unified
      Multimodal Models"
    publisher: arXiv · 2612.47191v1
    date: 2026-12-29T00:00:00.000Z
  - url: https://arxiv.org/abs/2610.42149
    title: Latent Reasoning in Continuous Space for Unified Multimodal Models
    publisher: arXiv · 2610.42149v1
    date: 2026-10-30T00:00:00.000Z
hero:
  src: /images/editorial/unified-ai-models-plan-layouts-well-but-miss-authors-say-f17c357c.webp
  alt: "Illustration of Intelleo, our lion mascot: A picture framer in a sunlit
    workshop holds a small photograph against a pencilled rectangle on a mat
    board, while a colleague beside her checks the outline "
  credit: Intelleo is a fictional brand character, illustrated with AI
    (MAI-Image-2.7-Flash) for Intelleo Editorial. The band on his shirt is
    invented.
basis: supported
mascot:
  pose: mid-leap-cables
  shirtBand: the-long-tails
---

In one illustrative figure from a new paper, a particular kind of AI model is asked to move a photograph within a picture and shrink it. Asked where the photograph should end up, the model's understanding side gives the right size and position as pixel coordinates. Asked to make the edit from the same instruction, it draws the photograph too large and in the wrong place. Handed those coordinates as text, it still misses.

This example opens a December 2026 preprint presenting a system called [PreciseGen](https://arxiv.org/abs/2612.47191). The authors read it as a sign that the model may already hold usable knowledge of where things go, but lacks an effective route from the part that understands images to the part that draws them. That is their interpretation of one illustrative figure, not a direct measurement of what the model knows, and the wider case rests on their own benchmark tests of a fix.

## If the model knows, why can't it draw it?

The models in question are what researchers call unified multimodal models. The [PreciseGen authors](https://arxiv.org/abs/2612.47191) describe them as one model containing two "towers". An understanding tower reads and reasons about images, and a generation tower produces them. The two are trained together in the hope that each improves the other.

The PreciseGen authors say these models still struggle with precise work, such as placing several objects exactly or moving and resizing one. Their diagnosis is that the understanding tower shows strong grounding and planning, while the generation tower struggles to map numbers in a prompt to positions on a canvas. They support this mainly with the photograph example and with tests on separate benchmarks in which their fix helps; they do not directly measure how accurate the model's own plans are.

## Plan first, then draw

Their fix is a two-step routine. First, the model's own understanding side writes itself a layout plan. The plan lists the relevant objects, each with a detailed description and a rectangle, or "bounding box", marking where it should sit. For an edit, the plan covers only the object being changed, giving its old and new positions. No outside tool makes the plan. Second, the drawing side is made to follow it. The authors call this approach [Plan-and-Execute](https://arxiv.org/abs/2612.47191).

The interesting part is how the plan reaches the drawing side. Typing it into the prompt is exactly what failed with the photograph.

## Wiring each description to its box

The generation tower works on the image as a grid of small patches. The first mechanism, which the authors call Region-Aware Routing Attention, controls which words each patch is allowed to see. The overall instruction stays visible to every patch. Each object's description, however, is visible only to the patches inside that object's box. Take a hypothetical scene with a red mug beside a blue vase: patches in the mug's box never see the vase's description. The authors say this also stops colours and other attributes leaking between objects.

That still leaves a precision problem. Patches are coarse, so the ones along a box's edge straddle the line, partly inside and partly outside. The second mechanism, Boundary-Aligned RoPE, adjusts the position information of those edge patches. When they consult their object's description, they are told where the box edge really falls, not where the patch grid happens to put it.

The authors say neither mechanism adds trainable parameters or extra modules ([arXiv](https://arxiv.org/abs/2612.47191)). They built the system on a model called SenseNova-U1 and fine-tuned it on PreciseGen360K, a dataset of 360,000 annotated generation and editing samples. Some of the editing pairs were synthesised with GPT-Image-2.5, and the annotation used Qwen3.8-27B. Code and data are posted on the authors' project page.

## The same plan, delivered differently

The most telling evidence is an ablation, a test that removes parts of a system one at a time. Here the authors keep the plans identical and change only how they reach the drawing side ([arXiv](https://arxiv.org/abs/2612.47191)). On SpatialEdit-Bench, a test of moving and resizing objects, they score how well the edited object overlaps its target position. The scale runs from 0 (no overlap) to 1 (perfect):

- the unmodified base model scores 0.176
- with the plan fed in as plain text, it scores 0.182, barely different
- with each description routed to its box and the edge fix added, it scores 0.826

The authors also introduced a second measure: how far, in pixels, the four edges of each drawn object sit from the edges of its target box, averaged across objects. They applied it on COCO-MIG, a test of drawing several objects in set places, using identical plans for every variant. Plans given as text alone miss by about 125 pixels on average. Routing each description to its box cuts that to roughly 28 to 29 pixels, whether or not special coordinate tokens are added, and the authors' close-up images at that stage still show visible offsets along the box edges. The edge fix shrinks the error much further.

A test of compositional drawing, T2I-CoReBench, points the same way, though by a smaller margin. Putting the plan in the prompt gives a mean score of 82.9, essentially level with the unmodified base model; routing the same plan scores 85.2.

Against other layout-control methods on COCO-MIG, the authors report the highest average box overlap (the share of each target box the drawn object overlaps), at 82.48%, well ahead of the next best, ConsistCompose and MetaPoint. MetaPoint is not open source, so its figures come from the authors' own re-implementation on their base model and data.

## A rival diagnosis

PreciseGen offers one explanation, but not the only one. In October 2026, a different group proposing LARC argued that "reasoning is performed in a discrete token space, whereas image generation operates in a continuous latent space" ([arXiv](https://arxiv.org/abs/2610.42149)). In other words, the model reasons in separate words, but it builds images from smoothly varying numbers. On this account, step-by-step reasoning in text cannot carry the dense spatial detail that images need, so it collapses into "surface-level prompt manipulation". LARC's remedy was to let the model reason in its continuous internal states rather than in words.

Both papers, in different ways, point at written text as a weak link between a model's reasoning and its drawing. PreciseGen keeps the text plan but builds a spatial channel to deliver it; LARC moves the reasoning out of words altogether. Neither paper tests the other's approach, so how the two explanations relate, and which effect matters more, remains open.

## Only as good as the plan

The [authors](https://arxiv.org/abs/2612.47191) name two limits. The drawing follows the plan, so a wrong box produces a wrong picture, and the method does not check its plans. In extremely complex scenes, artifacts remain, which the authors attribute to the base model's capacity. Their claim that PreciseGen can "match or even surpass GPT-Image-2.5" rests on selected visual comparisons, not measured scores. All figures are the authors' own, from a preprint that has not been peer reviewed or independently reproduced.

One reading of the ablations, which is Intelleo's interpretation rather than something the authors test directly: the same plan barely helped as text (0.182 against 0.176 for the base model on SpatialEdit-Bench's 0-to-1 overlap scale) yet lifted editing overlap to 0.826 when routed to the right patches. This suggests that, at least on these benchmarks, delivery of the plan mattered more than its content, though the ablations do not check whether the plans were correct, and the authors note that plan inaccuracies may affect results. The authors add that plans from an outside model, GPT 5.6 Sol, raised the T2I-CoReBench mean from 85.2 to 86.3, a small hint, on one benchmark, that better planning could carry through. Whether that holds more widely is not yet known.
