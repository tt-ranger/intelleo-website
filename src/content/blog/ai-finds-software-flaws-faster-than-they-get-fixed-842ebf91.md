---
title: "Anthropic scanner: a quarter of reports fixed by Dec. 15"
kicker: Early results from OSS Scanner
description: Anthropic reports 21,337 fixes from 85,077 scanner reports by December 15. The figures show what maintainers patched and why the review work still matters.
answer: Anthropic says open-source maintainers had fixed 21,337 of the 85,077 issues reported by its scanner by December 15. Among issues that were fixed, the median time to patch was 6.6 days, a figure the company says held steady as report volume grew.
author: Intelleo Editorial
automated: true
format: analysis
eventId: 842ebf9163e33554d738817630eb419e
cluster: ai
subject: ai-governance
template: story
publishDate: 2026-12-23T09:02:34.774Z
tags:
  - vulnerabilities
  - cybersecurity
sources:
  - url: https://www.anthropic.com/research/oss-scanner-dec-2026
    title: "OSS Scanner: Early results and updates"
    publisher: Anthropic
    date: 2026-12-22T00:00:00.000Z
  - url: https://www.vulncheck.com/blog/anthropic-glasswing-november-update
    title: After 7-months, Glasswing Overwelms Maintainers with Underwhelming
      Findings | Blog | VulnCheck
    publisher: VulnCheck
    date: 2026-11-10T22:17:56.000Z
hero:
  src: /images/editorial/ai-finds-software-flaws-faster-than-they-get-fixed-842ebf91.webp
  alt: "Illustration of Intelleo, our lion mascot: Two software maintainers at a
    cluttered kitchen table late at night, one reading printed pages while the
    other rubs tired eyes beside a closed laptop, under "
  credit: Intelleo is a fictional brand character, illustrated with AI
    (MAI-Image-2.7-Flash) for Intelleo Editorial. The band on his shirt is
    invented.
basis: supported
mascot:
  pose: rooftop-telescope
  shirtBand: paper-moon-protocol
---

When a project maintainer gets a report about a security flaw, someone still has to decide whether it describes a real problem, how urgently it needs attention and whether a proposed fix is safe to merge. Anthropic’s OSS Scanner bundles those reports with suggested code changes when it can. In [its December update](https://www.anthropic.com/research/oss-scanner-dec-2026), the company said 594 open-source projects had signed up and maintainers had fixed 21,337 scanner-reported issues by December 15.

The headline number describes the share of reports fixed at a cutoff. It combines reports of different ages and severities across participating projects. A recent report may still be under review, and a report can also turn out to describe something that does not need fixing. To assess how much the scanner helps, it matters what was sent, how maintainers judged it and how long actual fixes took.

## What arrives in a report?

Projects opt in to the tool. The scanner assigns a severity rating based on the risks a project’s maintainers identify, then suggests patches. [Anthropic says](https://www.anthropic.com/research/oss-scanner-dec-2026) a second AI agent checks whether the proposed changes address the issue while preserving how the software works. The company sends up to three that pass this check. If all the suggestions fail, it can send the rejected attempts alongside an explanation.

By the cutoff, 84% of the 85,077 reports had at least one patch that passed the scanner’s check. Another 14% carried only rejected patches, and 2% carried no patch. Among the fixes that maintainers merged, they accepted 17% as written, made small changes to about half and substantially reworked or replaced the rest, [according to Anthropic](https://www.anthropic.com/research/oss-scanner-dec-2026). A suggested fix can therefore give a maintainer a place to start while leaving much of the final decision and implementation with the project.

## How much did maintainers fix?

Before the scanner launched, Anthropic says it paid outside researchers to validate reports as part of a coordinated disclosure programme. From April to early October, it sent 1,338 manually validated reports and identified at least 496 fixes. The scanner sends reports at a much larger scale and includes more lower-severity issues, so the two groups cover different kinds of reports. [Anthropic’s patch-rate data](https://www.anthropic.com/research/oss-scanner-dec-2026)

By December 15, maintainers had fixed 4,378 of the scanner’s 12,253 high- or critical-severity reports, or 36%. That is the figure for serious reports from the scanner. The quarter fixed figure covers all severity levels. Among the issues that had a fix, the median was 6.6 days overall and 4.7 days for serious issues. Anthropic says those medians held steady as volume grew. They describe the reports that got fixed, while the snapshot leaves the ultimate outcomes of open reports unresolved. [Anthropic’s December update](https://www.anthropic.com/research/oss-scanner-dec-2026)

## How much checking still falls to maintainers?

In early December, the outside reviewers Anthropic hired judged that 99 of 100 sampled high- or critical-severity findings met its criteria for disclosure. That meant they were genuine security issues with an impact and had not already been reported in public or sent as duplicates. In a separate comparison of 186 confirmed findings, reviewers agreed with the scanner’s severity rating 78% of the time. The reviewers could see the scanner’s ratings. [Anthropic’s accuracy assessment](https://www.anthropic.com/research/oss-scanner-dec-2026)

[VulnCheck’s November report](https://www.vulncheck.com/blog/anthropic-glasswing-november-update) offers a different view of the work maintainers face. It looked at 34 scanner reports published by the curl data-transfer project, most from a batch the scanner rated low severity. At the time of its review, maintainers had rejected 19 as invalid, confirmed six low-severity findings and were still assessing nine. That is a snapshot of one project and a different severity group from Anthropic’s sample of 100 serious findings. The two accounts illustrate why accuracy measured on serious reports leaves open how much checking a mixed batch will require.

## What would show the scanner is helping?

[Anthropic reports](https://www.anthropic.com/research/oss-scanner-dec-2026) that issues sent with a proposed patch were more likely to be fixed within two weeks than issues in the same batch sent without one. The company notes that the scanner may also generate patches more readily for easier issues. Its figures cover projects that chose to participate, which may differ from projects with less capacity to review incoming reports.

For a maintainer deciding whether to opt in, the useful question is how much work it takes to reach a verified fix. That includes the time spent checking lower-severity reports, reviewing suggestions and revising patches that are too risky to merge. The December report counts fixes and shows how often maintainers reworked suggestions. Comparing batches of similar age and severity, with the maintainer’s review time included, would show where the tool saves time. [Anthropic’s December update](https://www.anthropic.com/research/oss-scanner-dec-2026)
