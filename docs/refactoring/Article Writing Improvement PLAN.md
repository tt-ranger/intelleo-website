# Redesign the Intelleo writing pipeline for curious general readers

## 1. Editorial objective

Every new article should explain an interesting development to an intelligent reader who has no specialist background in the subject.

The reader should finish understanding five things.

1. What happened?
2. Why is it interesting?
3. How does it work?
4. How do we know?
5. What remains uncertain?

Preserve automatic daily publication, existing structural quality gates, editorial desk controls, spending limits and issue logging. Existing published articles remain unchanged.

## 2. Redesign the generation process

### Phase 1 — Establish a single editorial direction

- Introduce one shared editorial style guide used by source selection, planning, writing, visual design, reviewing and revision.
- Make general-reader comprehension the default across every article format.
- Change topic selection to reward surprising findings, explanatory potential, relatable examples and scientific significance.
- Reduce the influence of immediate engineering applicability.
- Retain technical depth when it is necessary to understand the finding.

### Phase 2 — Improve research and evidence selection

Extend the existing reader brief with:

| Field | Purpose |
|---|---|
| `readerQuestion` | The question an ordinary reader would naturally ask |
| `whyItMatters` | The consequence or significance |
| `openingExample` | The strongest concrete example available |
| `priorUnderstanding` | What readers might reasonably believe beforehand |
| `newUnderstanding` | What readers should understand afterwards |
| `essentialEvidence` | Findings and methodological details that must survive editing |
| `limitations` | Boundaries on the conclusions |
| `originalInsight` | The explanation or interpretation Intelleo contributes |
| `omit` | Interesting but unnecessary technical details |

Require important numerical claims to retain units, denominators, comparison baselines, experimental scope and attribution.

Validate that supporting passages justify the interpretation made in the brief. An exact quotation alone is insufficient proof.

### Phase 3 — Introduce narrative planning

Produce a short narrative outline before drafting, using the existing planning model call.

The default progression will be:

```text
Concrete example or surprising observation
                  ↓
Question naturally raised by the example
                  ↓
Plain-language explanation of the concept
                  ↓
What researchers actually did
                  ↓
What they discovered and why it matters
                  ↓
Limitations and closing insight
```

Allow sections to merge, disappear or change order according to the material.

Replace mandatory template selection with flexible editorial guidance. Preserve legacy template support for existing articles and stored drafts.

### Phase 4 — Rewrite the writing instructions

Replace the current combination of practitioner and reader-first instructions with one coherent writing prompt.

- Target 700–1,000 words for a normal explanation, with shorter news reports and longer articles where justified.
- Establish the interesting example within the opening 100 words.
- Explain concepts before naming technical terminology.
- Introduce numbers only when they strengthen understanding.
- Prefer one sustained example over several disconnected examples.
- Eliminate routine implementation checklists, generic advice and manufactured misconceptions.
- Make a distinction between reported findings, interpretation and speculation.
- End with an insight, implication or unresolved question.

Remove mandatory headline-style rotation. Generate headlines from the completed article's strongest supported finding. Make kickers optional.

Retain the existing evidence ledger, structured outputs and source verification.

### Phase 5 — Simplify summaries, citations and figures

- Keep the existing **In short** answer as the primary summary.
- Remove the mandatory TLDR box for new articles.
- Allow zero to two supplementary information boxes when they contribute distinct information.
- Allow zero to two explanatory figures, selected according to their educational value.
- Prefer simple conceptual diagrams, meaningful comparisons and experimental illustrations.
- Validate comparison rows for consistent meaning and factual support.
- Remove mandatory in-body sibling-link quotas for new articles. Use the existing breadcrumb and related-reading sections for navigation.
- Preserve validation of every included link and the sourcing requirements for material claims.

Update the template checks and content validation consistently with these changes.

## 3. Redesign editorial review and repairs

### Introduce a reader-focused review rubric

Replace the four broad editorial dimensions with seven separately scored dimensions.

| Dimension | Target |
|---|---:|
| Opening and curiosity | 4/5 |
| Accessibility | 4/5 |
| Explanatory depth | 4/5 |
| Narrative coherence | 4/5 |
| Evidence and precision | 5/5 |
| Original insight | 4/5 |
| Conciseness | 4/5 |

The reviewer must examine the assembled article, including the opening answer, boxes, figures and captions.

Require the reviewer to explain the central finding in plain language, identify missing background knowledge and flag unnecessary repetition.

### Route defects to appropriate repairs

| Defect | Repair |
|---|---|
| Unsupported claim | Remove, qualify or substantiate it |
| Missing experimental context | Restore essential evidence |
| Confusing terminology | Explain or replace it |
| Weak opening | Rewrite the opening around the best example |
| Poor narrative | Rebuild the outline and rewrite affected sections |
| Excessive repetition | Consolidate overlapping material |
| Weak figure | Redesign or remove it |
| Weak original insight | Revisit the central interpretation |

Preserve full rewrites for structural failures. Use targeted edits for isolated defects.

Recheck factual accuracy and editorial coherence after substantive revisions. Ensure the evidence ledger reflects the final text.

Select the best available revision by factual severity first, followed by reader comprehension, coherence and originality.

### Preserve daily publication

- Maintain the current publishing schedule and automatic override behavior for unresolved model objections.
- Classify outstanding issues as factual, interpretive, clarity or presentation problems.
- Prioritize factual repairs within the existing budget.
- Display unresolved issues and their severity in the editorial desk.
- Correct the desk's missing internal-link context during fact-checking, which caused a false objection in run 48.
- Update public editorial-policy descriptions to accurately describe sourcing, review and override behavior.

Existing published articles will serve exclusively as evaluation examples. No retrospective rewriting or correction campaign is included.

## 4. Evaluation and rollout

Create an evaluation set from all 11 automated articles, their available research briefs and stored generation attempts.

Use five representative cases for direct before-and-after comparisons.

| Article | Improvement to demonstrate |
|---|---|
| AutomationBench | Lead with the incorrect grading example |
| GPU efficiency | Explain useful work versus hardware activity |
| Open physics | Preserve the verification process and its limitations |
| Prefix caching | Explain the mechanism through a shopping conversation |
| Unseen data | Sustain the practice-exam analogy and clarify generalization |

Extend the existing replay tooling to compare old and revised drafts without publishing them. Use deterministic tests and mocked model responses in CI. Run live model comparisons separately within configured spending limits.

**Acceptance criteria**

- All existing tests remain covered, with updated expectations for intentional editorial changes.
- Every new format receives general-reader instructions.
- Essential evidence survives drafting and revision in the evaluation fixtures.
- No duplicated opening summaries or compulsory filler links.
- Revised articles win at least four of five blind, human-reviewed comparisons.
- No increase in material factual errors across the evaluation set.
- Daily publishing continues, with unresolved objections accurately recorded.
- Existing article URLs, Markdown files and images remain unchanged.

Roll out the changes in stages and monitor the first 14 newly generated articles for editorial scores, factual objections, repair success, automatic overrides, model costs and repeated writing defects.

## 5. Implementation priority

| Priority | Work | Expected impact |
|---|---|---|
| P0 | Unify audience and writing instructions | Very high |
| P0 | Preserve essential evidence during simplification | Very high |
| P0 | Introduce example-led narrative planning | Very high |
| P1 | Remove redundant summaries and forced structures | High |
| P1 | Improve editorial review and revision selection | High |
| P1 | Improve explanatory figures | High |
| P2 | Add comparative evaluation and monitoring | Sustained improvement |

Integrate these changes with the earlier repository refactor, separating research, narrative planning, drafting, validation, revision and publishing into independently testable modules.

The architectural goal is to make the pipeline consistently produce articles that leave readers with a new understanding of a subject and a clear reason to remember it.
