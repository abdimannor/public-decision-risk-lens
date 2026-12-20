# Public Decision Risk Lens

A reading aid for people who review public-sector documents about automated systems. It marks the passages a reviewer should read first and shows why. A person decides what each mark means.

**[Open the prototype](https://abdimannor.github.io/public-decision-risk-lens/prototype/)** · [How well it works](https://abdimannor.github.io/public-decision-risk-lens/prototype/evaluation.html) · Swedish and English · runs entirely in the browser

Final project for the [Building AI course](https://buildingai.elementsofai.com/).

![The prototype with a fictional decision loaded: flagged passages on the left, the reviewer's decisions and the explanation of one flag on the right](assets/prototype-review.png)

## Summary

Before a public authority buys or switches on an automated system, the documents get written: a procurement specification, an impact assessment, an inquiry, a bill. That is when questions are cheap to raise. Public Decision Risk Lens reads such a document and marks the passages that touch one of eight questions a reviewer would ask: who is responsible, whether a person checks the outcome, what personal data is used, whether the decision can be appealed, and four more. The reviewer accepts, rejects or comments on each mark and exports a review log.

The tool gives no verdict and scores no one. It is a working prototype, and its limits are measured. On 440 passages from 28 documents it had never seen, 64% of its flags matched what AI annotators had marked, and it found 71% of what they marked. Those annotators are language models working from a written guide. No person has checked their labels yet; a blind sheet for that is in [`labelling/`](labelling/), not yet filled in.

## Background

Public authorities use automated tools to sort applications, select cases for control and prepare or take decisions. A tool can make decisions more consistent. It can also make them harder to explain, to appeal and to pin on anyone, most of all when the documents that introduce it are vague about purpose, data, responsibility and limits.

Review teams read those documents under time pressure, and the relevant sentences are scattered: a line about retention in one chapter, a line about who may overrule the system in another. This project does not try to judge whether a system is lawful or fair. It tries to put the passages where that question has to be asked in front of the people whose job it is to ask it.

## How is it used?

A policy analyst, procurement officer, data protection officer or auditor opens a document in the prototype: pasted text, or a `.txt`, `.md`, `.html`, `.docx` or PDF file. The tool splits it into numbered passages and flags those that touch one of eight categories: transparency, accountability, discrimination, privacy, contestability, human oversight, security and misuse.

- Each flag names the words that weighed most, shows the sum behind it and the threshold it passed, and repeats the review question for its category.
- The reviewer gives every flag an accept, a reject or a "contextualise", and a note. The result is a review log in JSON or Markdown and a printable report.
- Three sensitivity levels trade false alarms against misses, with the measured numbers next to the control. Above each group of flags the tool says how often flags of that kind were right in testing.
- Topics that never come up in the document (appeal, human review, responsibility, informing the people affected) are listed as a prompt to look in other documents.
- A reviewer can add a word or phrase to watch for, with a category and a question. Such rules are marked as reviewer-added everywhere and can be shared as a rule pack.
- Two versions of a document can be compared to see which flags appear, disappear or stay.

![Workflow: public document, risk lens, human review, review note](assets/risk-lens-workflow.svg)

Documents are processed in the browser. Nothing is uploaded, and a test in this repository fails if the page sends a request anywhere but to its own address. Text, decisions and notes are kept in the browser's local storage so that they survive a reload, and the Clear review button removes them. PDF text is extracted with a vendored copy of pdf.js; scanned PDFs without a text layer are not supported.

### Run it yourself

The prototype has no build step.

```
npm install
node tests/server.js          # then open http://127.0.0.1:4173/prototype/
npm test                      # 70 unit tests
npx playwright test           # 39 browser tests in Chromium, Firefox and WebKit
npm run eval                  # the measurement on test5; add test3, test4, --level strict, --keywords, --errors
```

## Data sources and AI methods

The detector is one small linear model per category. A passage is turned into the words, word pairs and four-letter word fragments it contains, plus the hits from a list of keyword rules. Each of those has a learned weight per category. The weights are added up, and the category is flagged when the sum passes a threshold. The whole model is one file of numbers that the browser loads with the page.

That design follows from two constraints. Documents must not leave the reviewer's computer, which rules out a hosted language model. And a reviewer must be able to see why a passage was flagged, which a plain sum allows: the tool shows the words that pushed it over the line.

Training data: 124 public documents were fetched from the Riksdag's open data, GOV.UK and the EU Publications Office: government inquiries, bills, committee reports, audit reports, EU regulations and directives, UK guidance, and UK records of algorithmic tools in use. A quarter of the document families were set aside for testing before anything was read. From the rest, 3,055 passages were drawn and labelled by an AI annotator (Claude Sonnet) following the [annotation guide](docs/annotation-guide.md). The guide's central rule is that a passage which only mentions automation, an algorithm or AI is not a concern by itself.

Until December 2026 the tool was the keyword list alone. Four rounds of tuning took it to 87% precision and recall on the passages it was tuned on, while every fresh set of documents came back at 42 to 48% precision. An error analysis showed why: of the 34 concerns the rules missed on two fresh sets, 32 were in passages that contained none of the category's trigger words, and the 58 false alarms were spread over 30 different terms. The keyword list is now one of the model's inputs.

Two alternatives were tried and left out. The same kind of model trained on 140 passages did worse than the rules. A small multilingual sentence encoder did worse than the linear model on the same data and would have been a 118 MB download. Both are written up in [`research/`](research/README.md), where every step from fetching the documents to the model file can be run again.

The tool ships with three samples: one fictional decision written for the project, and two verbatim excerpts from official texts with full source details shown in the interface: Förvaltningslagen (2017:900) 28 to 33 §§ from the Riksdag, and Articles 14 and 86 of the EU AI Act from EUR-Lex.

## Evaluation

The unit is a category on a passage. Precision is the share of the tool's flags that the annotators agree with. Recall is the share of the annotators' labels that the tool found. The [evaluation page](https://abdimannor.github.io/public-decision-risk-lens/prototype/evaluation.html) has the per-category tables, the method and the sources, and is generated from the data in this repository.

The test set, `test5`, is 440 passages from the 28 documents that were set aside. Nobody picked the passages: 298 were drawn at random and 142 from passages that hold a broad topic word. Three AI annotators with different instructions labelled each passage, and a label counts when two of three gave it (286 labels, Fleiss' kappa 0.84).

| On test5 | Flags | Right | False alarms | Missed | Precision | Recall |
|---|---:|---:|---:|---:|---:|---:|
| Keyword rules alone, as the tool was before | 284 | 151 | 133 | 135 | 53% | 53% |
| Detector, strict level | 200 | 161 | 39 | 125 | 81% | 56% |
| Detector, balanced level (default) | 319 | 204 | 115 | 82 | 64% | 71% |
| Detector, broad level | 487 | 225 | 262 | 61 | 46% | 79% |

The numbers come with four caveats.

- The labels were set by AI annotators, who share a model and agree with each other more than people would. How a lawyer or a caseworker would label the same passages is not known yet.
- The set was scored twice. The first scoring of the finished model gave 204 right, 113 false alarms and 82 missed. A fix for headings and one-line passages was then added, chosen on older development sets, and the second scoring gave 115 false alarms. The table shows the second.
- Five test passages have a near-identical twin in the training data, because two documents quote the same law. Without those five the default level has precision 65% and recall 71%.
- 28 documents are a small sample. Resampling whole documents puts precision between 54 and 72% and recall between 62 and 78% in 95% of the draws.

On two older sets of 30 hand-picked excerpts each (court rulings, ombudsman and supervisory decisions, UK and EU reports), the detector has precision 62% and 61% against the rules' 48% and 47%, with recall about the same (65% and 60%).

### Where it fails

- Misuse is mostly missed: 2 of 15 labels found on test5.
- Transparency flags are wrong more often than right (38% precision). Swedish words with two senses cause much of it: "underrättelse" means both a notice to a party and intelligence.
- Security and human oversight flags are right about half the time.
- The detector does not read. Two AI annotators agree with each other at an F1 of 82 to 89% (F1 balances precision and recall), and the detector reaches 67% against their majority. It sees which words are in a passage and cannot tell a law that guarantees an appeal from a decision that removes one.
- It was trained on paragraphs of Swedish and English official prose. Headings, lists, court rulings and other languages are where it is least reliable.

## Challenges

A flag is a prompt to read, and the tool cannot establish that a system is lawful, fair or legitimate. Legal review, the views of the people affected and democratic accountability stay necessary whatever it marks.

A tool like this can also narrow attention. Its eight categories are a first draft and one way of dividing the subject, and a reviewer who trusts the flags may read the unflagged passages less carefully. With recall at 71% that matters: about three concerns in ten are in passages the tool leaves alone. Public documents also leave out much of what shapes real outcomes, such as daily routines, the data as it actually looks, and informal practice.

The numbers rest on AI annotators. That made it possible to label thousands of passages, and it means the detector has learned one model's reading of a written guide.

## What next?

1. A human check. The [labelling sheet](labelling/Instruktioner.md) holds 48 blind passages from test5. Filling it in gives the first measure of how far a person and the AI annotators agree, and of how the tool does with a person's labels as the key.
2. Reviewers who do this work. The categories and the guide should be developed with public-sector practitioners, lawyers and people affected by automated decisions. The question that precision and recall cannot answer is whether a review with the tool finds more, or the same in less time.
3. More labelled passages. The detector was still improving when the labelled data ran out, and misuse and transparency need examples most.
4. Reading, within the same limits. Closing the gap to the annotators takes a model that reads a passage. That is only worth doing if the documents still stay on the reviewer's computer and every flag still explains itself.

Any pilot should stay advisory and low-risk. The tool should never score citizens, determine eligibility, infer protected characteristics or take a decision about a person.

## Repository

| Path | What is there |
|---|---|
| `prototype/` | The tool: `index.html`, the engine, the detector and its weights (`model.js`), the evaluation page |
| `prototype/eval/` | The labelled sets, the raw annotations and the scoring scripts |
| `research/` | Fetching, sampling, labelling, training and the experiments, with a [README](research/README.md) |
| `labelling/` | The blind sheet for a human check, instructions in Swedish, and its scoring script |
| `docs/` | The annotation guide and notes from earlier rounds |
| `tests/` | Browser tests |

## Acknowledgments

- The project started as the final assignment of the [Building AI](https://buildingai.elementsofai.com/) course.
- Training and test passages are short excerpts from public documents: Swedish official documents (9 § upphovsrättslagen), GOV.UK content (Open Government Licence v3.0) and EU documents (Commission Decision 2011/833/EU). Every source is listed in `research/sources.json` and in the files in `prototype/eval/`.
- [pdf.js](https://mozilla.github.io/pdf.js/) is vendored under Apache-2.0 in `prototype/vendor/pdfjs/`. No other external code is included.
- This repository is licensed under [CC BY 4.0](LICENSE).
