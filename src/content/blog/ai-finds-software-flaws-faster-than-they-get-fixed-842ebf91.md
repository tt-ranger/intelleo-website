---
title: AI finds software flaws faster than they get fixed
kicker: Anthropic's OSS Scanner results
description: Anthropic's OSS Scanner finds flaws faster than maintainers can fix
  them, while attackers adopt AI tools. What the numbers show and don't.
answer: Anthropic reports that its OSS Scanner sent 85,077 AI-generated
  vulnerability reports to open-source projects, and that its contracted
  reviewers judged 99 of 100 serious findings valid. Yet only a quarter of
  issues are patched. Attackers are adopting AI too, but no source shows which
  side gains more.
author: Intelleo Editorial
automated: true
format: analysis
eventId: 842ebf9163e33554d738817630eb419e
cluster: ai
subject: ai-governance
template: story
infoboxes:
  - type: metrics
    title: Scanner results at 15 December
    items:
      - label: Reports sent
        text: OSS Scanner reports sent to maintainers
        value: 85,077
        source: https://www.anthropic.com/research/oss-scanner-dec-2026
      - label: All issues patched
        text: share of all reported issues patched
        value: 25%
        source: https://www.anthropic.com/research/oss-scanner-dec-2026
      - label: Serious flaws patched
        text: of 12,253 high or critical reports
        value: 4,378 (36%)
        source: https://www.anthropic.com/research/oss-scanner-dec-2026
      - label: Reviewer-confirmed
        text: serious findings meeting disclosure bar, early December
        value: 99 out of 100
        source: https://www.anthropic.com/research/oss-scanner-dec-2026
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
  - url: https://mashable.com/tech/google-says-first-autonomous-ai-cyberattack-has-happened
    title: Google says the first autonomous AI cyberattack has happened. It won't be
      the last.
    publisher: Mashable
    date: 2026-11-23T23:56:37.000Z
  - url: https://blog.cloudflare.com/terms-and-privacy-policy-update/
    title: "Building for the next era: Updates to Cloudflare’s Privacy Policy and
      Subscription Agreements"
    publisher: Cloudflare Blog
    date: 2026-12-14T17:16:25.652Z
  - url: https://www.indiatvnews.com/technology/news/satya-nadella-calls-ai-a-new-cybersecurity-threat-says-defenders-have-only-minutes-to-act-2026-12-21-1062441
    title: Satya Nadella calls AI a new cybersecurity threat, says defenders have
      only minutes to act - India TV News
    publisher: India TV News
    date: 2026-12-21T06:34:18.000Z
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

When Anthropic reported a flaw in the fork function of the OpenBSD operating system, several expert vulnerability researchers told the company it could not be exploited. The flaw was a race condition: a bug that causes harm only if two operations happen in an unlucky order within a tiny window of time. Under ordinary conditions that window never opens. According to [Anthropic's December report](https://www.anthropic.com/research/oss-scanner-dec-2026), its model Claude Mythos Preview spent two days on the problem and built a working attack anyway. By forcing fork to pause inside the window, the attack sometimes gained root access, meaning full administrative control of the machine, on a default install.

The case captures the tension running through Anthropic's first results from OSS Scanner, a tool that uses its models to find and fix flaws in open-source code. A machine that can find a hole the experts dismissed could help whoever patches that hole, or whoever attacks through it.

## Safer software, or a longer target list?

Anthropic says its aim is to give defenders these capabilities "so they can patch flaws before attackers exploit them". Microsoft's chief executive Satya Nadella has warned that the same kind of technology cuts both ways. [India TV News reported](https://www.indiatvnews.com/technology/news/satya-nadella-calls-ai-a-new-cybersecurity-threat-says-defenders-have-only-minutes-to-act-2026-12-21-1062441) in December that he described some advanced AI as dual-use, able to help both launch and prevent cyberattacks, and that he worries organisations now have far less time to fix flaws. That is his view, not a measurement. The OpenBSD bug shows why the question matters. Finding a flaw protects nobody until a fix is written, checked and applied.

## How the scanner works

Open-source projects sign up voluntarily, and the tool is free. Anthropic's models search a project's code and send its maintainers batches of reports. Each report carries a severity rating, from low to critical, which estimates how dangerous the flaw is using a threat model the maintainers supply. For each finding Claude drafts several fixes, and a second AI agent checks whether each one solves the problem without breaking anything. Maintainers receive up to three fixes that pass. Anthropic says nearly 600 projects had enrolled by the time of its December report, and that most reports came with at least one vetted fix ([Anthropic](https://www.anthropic.com/research/oss-scanner-dec-2026)). In effect, this is vulnerability discovery at industrial scale.


![Flow diagram: models scan code, rate severity, Claude drafts several fixes, a second agent vets them, maintainers get up to three.](/images/editorial/ai-finds-software-flaws-faster-than-they-get-fixed-842ebf91-figure-1.webp)

*Figure 1: Each finding gets several drafted fixes, and a second AI agent filters them before maintainers see up to three.*


## Why Anthropic stopped checking by hand

After Mythos Preview arrived, Anthropic says it had found tens of thousands of potential flaws by late May, but "discovery outpaced disclosure". It paid outside research firms to verify each finding before passing it privately to maintainers. Over about six months that slow process produced roughly 1,300 validated flaws, of which maintainers patched a little over a third. Some maintainers then asked for findings before they were checked, and Anthropic began sending unverified reports too. [VulnCheck](https://www.vulncheck.com/blog/anthropic-glasswing-november-update), quoting Anthropic's October launch post, gives somewhat different counts, noting that only a fraction of candidate flaws had been reviewed by hand.

## The bottleneck moved

Once reports went straight to maintainers, Anthropic says, they patched as many high- and critical-severity flaws in two weeks as in the previous six months of hand-checked reporting. By mid-December the scanner had sent 85,077 reports. Maintainers had patched a quarter of all reported issues, and 4,378 of the 12,253 rated high or critical, or 36% ([Anthropic](https://www.anthropic.com/research/oss-scanner-dec-2026)).

{{box-1}}


![Paired bars comparing Claude-written and maintainer-written patches on introducing new issues and being incomplete.](/images/editorial/ai-finds-software-flaws-faster-than-they-get-fixed-842ebf91-figure-2.webp)

*Figure 2: In Anthropic's own measurements, maintainer-written patches more often introduced new issues or were incomplete, though they may tackle harder bugs.*


That 36% is close to the patch rate for the earlier hand-checked flaws, but the two sets differ: the earlier flaws had been vetted by experts before anyone saw them. Anthropic says its running patch rate for serious flaws dipped as new reports flooded in, then recovered to roughly where it stood before launch. The share being fixed has held flat while the volume has grown, so three-quarters of all reported issues remain unpatched.

On accuracy, the outside experts Anthropic contracts judged in early December that 99 of 100 serious findings met its disclosure bar, the standard a flaw must meet before Anthropic reports it. In a pre-launch sample, 88% of 97 had done so. Anthropic also reports that 85% of Claude-written fixes solved the problem without creating a new one, against 62% of maintainer-written fixes. It does not state how many patches this comparison covers. Anthropic says it expects models "could soon manage triage". If its figures hold, this suggests that accuracy is no longer the main constraint on the process. That reading is Intelleo's, not Anthropic's.

## The other side of the ledger

Independent checks are fewer and older. In November, [VulnCheck](https://www.vulncheck.com/blog/anthropic-glasswing-november-update) reported that curl, a widely used data-transfer tool, had rejected more than half of the scanner reports it published as not being vulnerabilities. VulnCheck argued that the scanner shifts the checking work onto maintainers. Its tracking also found that almost none of the flaws credited to Anthropic had been exploited in the wild, meaning used in real attacks.

Attackers are adopting AI too. [Mashable](https://mashable.com/tech/google-says-first-autonomous-ai-cyberattack-has-happened), summarising a Google Threat Intelligence Group report, says attackers now use multi-agent AI frameworks that find and exploit flaws. In a case documented by GreyNoise, one attacker used language models to build exploits, ran them against hundreds of organisations, and in one hack gained administrator access "within minutes". [Cloudflare](https://blog.cloudflare.com/terms-and-privacy-policy-update/), in a post updating its privacy policy, says daily requests for AI penetration-testing and exploitation tools have grown more than 6,000% since early September. That figure measures demand for such tools, which security testers also use, rather than confirmed attacks. Cloudflare also says attackers immediately, but unsuccessfully, tried to exploit newly published PHP flaws.

None of these sources shows attackers using Anthropic's models or scanner output. None compares, for the same flaws, how fast attackers exploited them with how fast defenders patched them.

## What we can't yet tell

The scanner figures are [Anthropic's own measurements](https://www.anthropic.com/research/oss-scanner-dec-2026) of its own tool, and the reviewers were paid by Anthropic. When they rated severity, they could see the scanner's ratings, which may have influenced them. Maintainers may write their own fixes for trickier bugs, which would flatter Claude's patches. Reports that came with a fix were more likely to be fixed within two weeks, but those may simply have been easier bugs. Repeat scans of the same code also give somewhat different results.

In Intelleo's reading, these figures show a bottleneck moving rather than a problem being solved. The OpenBSD exploit took a model two days. Whether attackers' tools can do the same is not shown here, but the evidence from Google and Cloudflare suggests they are trying. Maintainers tell Anthropic they prefer receiving a fix even when they rewrite it. The open question is whether ready-made fixes can raise the number of flaws maintainers absorb faster than cheap discovery lengthens their queue.
