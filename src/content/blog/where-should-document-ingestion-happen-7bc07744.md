---
title: Where should document ingestion happen?
description: "Choose what to build or delegate by testing three outputs: a
  faithful document, a useful search result, and a validated record."
answer: Put ingestion where you can verify the output your application needs.
  Convert pages when layout must survive reuse, delegate ingestion and search
  when cited evidence is the deliverable, and extract fields when downstream
  systems need records. Test page fidelity, retrieval, and field accuracy
  separately.
author: Intelleo Editorial
automated: true
format: explainer
eventId: 7bc077443a84e0c222806b27864370f1
cluster: data
subject: ingestion-patterns
shape: field-guide
publishDate: 2026-12-01T09:04:50.775Z
tags: []
sources:
  - url: https://huggingface.co/blog/ibm-granite/granite-docling-v2-compact-vision-language-models
    title: "Granite Docling V2: Compact Vision-Language Models for End-to-End
      Document Conversion"
    publisher: huggingface.co
    date: 2026-11-30T08:06:59.000Z
  - url: https://developers.googleblog.com/from-files-to-cited-answers-in-one-api-call-managed-ingestion-and-searchdocuments-in-agent-retrieval/
    title: "From Files to Cited Answers in One API Call: Managed Ingestion and
      SearchDocuments in Agent Retrieval- Google Developers Blog"
    publisher: developers.googleblog.com
    date: 2026-11-24T00:00:00.000Z
  - url: https://blog.cloudflare.com/open-clairic/
    title: An updated Clairic and Clairic-flash are now open-weight, from the new
      Workers AI Superintelligence team
    publisher: Cloudflare Blog
    date: 2026-11-18T22:00:00.000Z
  - url: https://siliconangle.com/2026/11/30/elastic-puts-retrieval-center-ai-agents-awsreinvent/
    title: Elasticsearch moves to the center of the AI agent stack - SiliconANGLE
    publisher: SiliconANGLE
    date: 2026-11-30T23:30:03.000Z
hero:
  src: /images/editorial/where-should-document-ingestion-happen-7bc07744.webp
  alt: "Title card: Where should document ingestion happen?"
  credit: Title card by Intelleo Editorial.
---

Imagine an employee asking an assistant for the approval limit on a renewal. In this hypothetical policy PDF, the limit appears in a two-column table, a footnote changes it for one region, and the paragraph beneath the table says when the new policy takes effect. A converter can preserve all of that and a search engine can still return last year’s policy. Conversely, search can find the right page while the indexed passage has detached the limit from its column heading. Both failures can produce a plausible answer with a citation.

The engineering decision is which output your platform must be able to inspect, fix, and regenerate: a structured copy of the document, evidence returned for a query, or a record written to another system. Those outputs are complementary, not interchangeable.

## What should the ingestion layer hand off?

Start with the artifact the next system actually consumes. If several applications will interpret the same documents differently, a reusable page representation can keep each team from reparsing the originals. If the application is an assistant answering open-ended questions, the contract is closer to ranked evidence with source locations. If a workflow needs a fixed set of values, a typed record with validation and a review path is a better handoff than a page or passage.


![Comparison of page conversion, managed search, and field extraction by output, use case, and failure to test.](/images/editorial/where-should-document-ingestion-happen-7bc07744-figure-1.webp)

*Figure 1: Each pattern returns a different artifact. Use the failure column to decide what your acceptance tests should catch.*


In the hypothetical policy example, the converter needs to keep the header, row, and footnote together in the right reading order. Retrieval needs to surface the applicable policy version and enough context to resolve the exception. Extraction needs to populate fields such as region, approval limit, and effective date without silently substituting values from a neighboring row. Decide which of those failures your team needs to diagnose before choosing which pipeline stages to delegate.

## When is page conversion worth owning?

[IBM’s Granite Docling V2 announcement](https://huggingface.co/blog/ibm-granite/granite-docling-v2-compact-vision-language-models) describes two compact, open models that convert a whole page into a structured document in one step, both using the open DocLang format. The relevant design choice is to make page structure an explicit output. That gives a team an artifact to inspect when, for example, a two-column page is read across both columns instead of down the first and then the second. IBM describes the 2B version as its more accurate option and the 500M as the faster one; those are vendor-reported results, not a forecast for your corpus.

Own the conversion output when you expect to re-chunk often, feed more than one index, or audit where a table value came from. Owning the output doesn’t require writing the converter. It means defining the representation you retain and the checks it must pass. Keep the original file alongside the versioned conversion, and test not just whether the text is present but whether headers still govern the right cells, notes retain their referents, and the reading order introduces a table before its contents. If a table spans pages, test the assembled document too: correct output for each page does not establish that the continuation was joined correctly.

The cost is operating another stage: handling failed pages, reprocessing after converter changes, and deciding when new conversions should replace indexed material. That cost is easier to justify when the same artifact serves multiple consumers. If the only consumer is search, first test whether the managed service’s results expose enough context to answer your questions without a separate conversion pipeline.

## When should the search service ingest the files?

[Google’s Agent Retrieval guide](https://developers.googleblog.com/from-files-to-cited-answers-in-one-api-call-managed-ingestion-and-searchdocuments-in-agent-retrieval/) describes a Public Preview in which a data store ingests files from Cloud Storage and the service handles parsing, segmentation, embedding, and the vector collection and its schema. SearchDocuments runs hybrid search for documents and returns source file URIs and page ranges. A page range is useful for tracing a result back to the document, but it does not tell you whether the indexed passage retained the table header or whether the answer used the correct row.

Delegate this path when cited search is the main deliverable and the service passes a realistic query test. Include questions phrased differently from the source, exact identifiers, and queries where newer documents supersede older ones. Measure whether sufficient evidence appears among the first few results before testing answer generation. If the relevant page appears but the returned text omits the footnote, inspect segmentation and context. If the older policy outranks the current one, inspect metadata and ranking. Those observations point to different fixes, even when the final answer is wrong in both cases. See [how AI search engines choose citations](/blog/how-ai-search-engines-choose-citations) for more on the citation layer.

Also test access and freshness as separate acceptance criteria. [SiliconANGLE’s coverage of Elastic](https://siliconangle.com/2026/11/30/elastic-puts-retrieval-center-ai-agents-awsreinvent/) quotes Elasticsearch executive Ajay Nair arguing that permissions should be enforced inside the query by the data layer, not guessed by the model. Treat that as an architecture requirement, not as evidence that any particular service meets yours. Verify that different identities see only their authorized results, and check how revisions, deletions, and access changes propagate before rolling out a managed index.

## When is extraction the better endpoint?

Choose extraction when the set of questions is already known and the destination expects fields. [Cloudflare’s Clairic announcement](https://blog.cloudflare.com/open-clairic/) describes extraction from images and PDFs, and says its typed API retains confidence scores, character spans, and probabilities. Cloudflare calls its internal comparisons directional. Use the interface as an example of what an extractor can return, not as proof that the model can handle your hardest documents or that every field will have suitable provenance for review.

For the hypothetical policy workflow, suppose the destination is a rules table rather than a chat interface. Score each extracted field against labeled examples, including blank values, ambiguous dates, and repeated headers. Check whether the values came from the same applicable row, not merely whether they appeared somewhere on the page. Use validation rules to reject inconsistent records and send ambiguous cases for review. If those records will drive an agent’s actions, decide [where to check those actions](/blog/where-to-check-an-ai-agent-s-actions-dea294f6) rather than treating successful extraction as authorization.

Field extraction can run directly on a document or consume a conversion or a retrieved passage. If it runs after search, test what happens when the right evidence is missing: an unfilled field can be safer than a confident value taken from the wrong policy. And if future users will ask questions outside the schema, keep a path back to the document. A correct record is not a replacement for searchable source material.

## How do you draw the boundary in a pilot?

Build one evaluation set from documents you expect to be difficult, plus ordinary files that represent routine load. For each test case, label the expected reading order and relevant table relationships, the evidence a query should retrieve, and any fields that must be written. You don’t need all three outputs in production; the labels help isolate which stage is responsible when a candidate fails.


![Three checks isolate failures in page conversion, evidence retrieval, and final field output.](/images/editorial/where-should-document-ingestion-happen-7bc07744-figure-2.webp)

*Figure 2: Check the outputs in order where they exist. If an intermediate artifact is hidden, note what you cannot diagnose before delegating that stage.*


Compare a managed files-to-search baseline with a pipeline that retains page structure before indexing, where your search stack supports it. Add a direct extraction baseline if there is a record-writing workflow. Measure review effort and the cost of reprocessing alongside quality. A managed path that handles ordinary pages may still be the right default if the difficult documents are identifiable and can be routed separately. Conversely, if table failures are widespread and hard to detect from search results alone, retain the intermediate representation so you can inspect and repair it.

Delegate the stages that meet your tests without hiding the failures you need to fix. Keep an explicit owner for the artifacts, permissions, and freshness guarantees the application depends on. Explore more [data platform guides](/topics/data).
