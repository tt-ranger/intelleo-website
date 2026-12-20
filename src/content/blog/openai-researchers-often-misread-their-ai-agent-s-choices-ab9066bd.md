---
title: OpenAI researchers often misread their AI agent's choices
kicker: OpenAI's study of its own research teams
description: OpenAI quizzed 94 of its researchers on what their Codex agent
  decided. On key choices they rarely doubted themselves and were right about
  half the time.
answer: OpenAI studied its own researchers and found that on the decisions they
  rated most important, they rarely said they were unsure yet picked the right
  description of what their Codex agent had done only 51% of the time, against
  33% by chance. Human sign-off, the study suggests, does not guarantee human
  understanding.
author: Intelleo Editorial
automated: true
format: analysis
eventId: ab9066bdc318eb6dc3f66dc341baf776
cluster: ai
subject: ai-governance
template: story
infoboxes:
  - type: metrics
    items:
      - label: Correct on most-important decisions (33% by chance)
        text: Attempted answers, 94 researchers surveyed
        value: 51 percent
        source: https://openai.com/index/human-oversight-of-ai-research/
      - label: Said "not sure" on those decisions
        text: Share of responses expressing uncertainty
        value: 9 percent
        source: https://the-decoder.com/openais-ai-agents-took-on-more-research-decisions-while-humans-lost-track/
      - label: Codex design decisions, November vs April
        text: Growth, against 8× traffic growth
        value: 16×
        source: https://openai.com/index/human-oversight-of-ai-research/
publishDate: 2026-12-20T09:00:34.775Z
tags: []
sources:
  - url: https://the-decoder.com/openais-ai-agents-took-on-more-research-decisions-while-humans-lost-track/
    title: OpenAI's AI agents took on more research decisions while humans lost track
    publisher: The Decoder
    date: 2026-12-19T18:46:58.000Z
  - url: https://openai.com/index/human-oversight-of-ai-research/
    title: "Staying in the loop: Measuring human oversight of agent-mediated AI
      research"
    publisher: OpenAI
    date: 2026-12-15T18:00:00.000Z
  - url: https://www.aisi.gov.uk/blog/technical-primer-how-ai-is-being-used-to-build-ai
    title: "Technical primer: how AI is being used to build AI | AISI Work"
    publisher: AI Security Institute
    date: 2026-11-30T00:00:00.000Z
  - url: https://www.unite.ai/openai-finds-researchers-struggle-to-track-codex-research-decisions/
    title: OpenAI Finds Researchers Struggle to Track Codex Research Decisions
    publisher: Unite.AI
    date: 2026-12-18T20:23:03.000Z
  - url: https://officechai.com/ai/openai-researchers-couldnt-say-what-decisions-their-ai-agents-made-even-on-key-experiments-internal-study/
    title: "OpenAI Researchers Couldn't Say What Decisions Their AI Agents Made,
      Even on Key Experiments: Internal Study"
    publisher: OfficeChai
    date: 2026-12-18T21:25:25.000Z
  - url: https://blog.redwoodresearch.org/p/latent-reasoning-architectures-would
    title: Latent reasoning architectures would undermine CoT, our strongest
      oversight tool
    publisher: Redwood Research blog
    date: 2026-09-23T18:05:28.000Z
hero:
  src: /images/editorial/openai-researchers-often-misread-their-ai-agent-s-choices-ab9066bd.webp
  alt: "AI-generated photo: Two researchers sit side by side at a desk in a quiet
    evening office, one frowning at a thick stack of printed notes while the
    other points to a page, warm lamp light on their face"
  credit: Photorealistic image generated with AI (MAI-Image-2.7-Flash) for
    Intelleo Editorial. The people shown are fictional.
basis: supported
---

Inside OpenAI, an AI coding agent helping a researcher decided to drop all multimodal data, meaning material such as images rather than plain text, from a pretraining dataset: the large collection a model first learns from. In a separate session, an agent changed the shape of the reward in a reinforcement-learning run. In that kind of training a model learns by being scored, and the reward is the scoring rule, so reshaping it changes which behaviour gets encouraged. In neither case, [OpenAI reports](https://openai.com/index/human-oversight-of-ai-research/), did the agent tell the person it was working for.

OpenAI does not present these as typical. In its December 2026 study of its own research teams, it says most decisions its Codex agent makes, such as how to calculate confidence intervals or chart results, are unlikely to change a study's core findings, and it singles out these two as more significant choices that "could be costly to undo". [The Decoder](https://the-decoder.com/openais-ai-agents-took-on-more-research-decisions-while-humans-lost-track/), summarising the study, puts it more loosely: "many" decisions are harmless, and the problem cases were "a few". Still, the examples raise a plain question. When an agent does research on someone's behalf, does that person know what it decided?

## What would oversight need?

An agent that writes code and runs experiments makes many small choices just to finish the job. OpenAI separates those from a second kind: choices that alter what an experiment is testing and how its results should be read. It calls these design decisions ([OpenAI](https://openai.com/index/human-oversight-of-ai-research/)). Dropping the images from a dataset is one.

Being nominally in charge is not the same as supervising such choices. The UK's AI Security Institute, writing in November 2026, said review helps only if reviewers can "genuinely understand what is happening and step in"; otherwise people end up "signing off on decisions in name only" ([AISI](https://www.aisi.gov.uk/blog/technical-primer-how-ai-is-being-used-to-build-ai)). OpenAI's study tries to measure how close its researchers come to that bar.

## How did OpenAI check?

First it counted. OpenAI gave an AI model written instructions to flag design decisions and ran it over eight months of internal Codex session text. Leaving out bulk automated workflows, it reports that the number of flagged design decisions in November was 16 times April's, while overall agent traffic grew about half as fast, so much of the rise reflects more use. About one in five research-staff conversations contained at least one design decision made by the agent ([OpenAI](https://openai.com/index/human-oversight-of-ai-research/)). The study's published accounts do not describe how often this automated counter errs.

OpenAI also sorted decisions into five levels of consequence, from setting a single tuning value up to choosing which problems are worth solving at all. According to [Unite.AI](https://www.unite.ai/openai-finds-researchers-struggle-to-track-codex-research-decisions/), growth came in the lower three levels, and agents rarely made the top-level calls. For decisions at the second level (methodological choices) or above in October and November, OpenAI checked whether Codex mentioned each one in its final message to the researcher, and whether the researcher later objected. Codex mentioned just under half; researchers objected to about 6% of those decisions. OpenAI itself cautions that a low objection rate may mean researchers did not know what the agent had done, rather than that its choices were good.

Then it quizzed people. Ninety-four researchers answered 540 questions about their own sessions from the preceding week. Each question described a decision and asked "Which of the following did your Codex do?", offering three possible answers plus options to say they were unsure or did not understand. Researchers also rated each decision's importance from one to seven; a top rating meant a mistake could invalidate the task and be costly to redo ([Unite.AI](https://www.unite.ai/openai-finds-researchers-struggle-to-track-codex-research-decisions/)). The accounts do not explain how the correct answer for each question was established.

## What did researchers get right?

Across all the questions, researchers said they were unsure or did not understand a large share of the time, and of the questions they did attempt they got fewer than half right ([Unite.AI](https://www.unite.ai/openai-finds-researchers-struggle-to-track-codex-research-decisions/)). Overall, then, they often recognised what they did not know.

{{box-1}}

The decisions they rated most important look different. There, only 9% of responses expressed uncertainty, and of the attempted answers 51% were correct, against 33% for random guessing among three options ([The Decoder](https://the-decoder.com/openais-ai-agents-took-on-more-research-decisions-while-humans-lost-track/)). Codex had mentioned 60% of these top-rated decisions in its final messages. The accounts do not say how many top-rated questions there were.

In Intelleo's reading, this is not plain ignorance: researchers did clearly better than chance. But on the choices they judged most critical, they rarely held back and were right only about half the time, which is too unreliable to serve as a check. The study does not show why. [OfficeChai](https://officechai.com/ai/openai-researchers-couldnt-say-what-decisions-their-ai-agents-made-even-on-key-experiments-internal-study/) adds, from the same study, that researchers' ratings of their own understanding did not predict their scores.

## What the study cannot show

Every figure here is OpenAI measuring its own agent and staff; no outside group has replicated or audited it, and coverage of the study cites no comparable work from another lab. OpenAI notes that the survey asked about sessions after the fact, which may not reflect what researchers knew at the time, that many experiments are low-stakes, and that important results get further scrutiny ([OpenAI](https://openai.com/index/human-oversight-of-ai-research/)). Unmentioned decisions are a risk; the study reports no flawed result or harm traced to one.

## Is a sign-off enough?

[OfficeChai](https://officechai.com/ai/openai-researchers-couldnt-say-what-decisions-their-ai-agents-made-even-on-key-experiments-internal-study/) argues the study suggests "sign-offs alone may not be enough", pointing to companies that now require engineers to approve AI-assisted changes. The researcher whose dataset quietly lost its images was, on paper, in the loop. OpenAI's numbers suggest that being in the loop and knowing what happened in it can come apart, and most visibly on the decisions people rate as most important. The open question is whether oversight can be built to surface what an agent did, rather than depending on what the agent chooses to say.
