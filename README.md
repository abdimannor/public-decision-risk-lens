# Public Decision Risk Lens

> Final project for the [Building AI course](https://buildingai.elementsofai.com/).

Try the prototype: https://abdimannor.github.io/public-decision-risk-lens/prototype/

## Summary

Public Decision Risk Lens reads a public-sector document before an automated system is introduced (a procurement specification, an impact assessment, a guideline or a law) and marks the passages a reviewer should stop at: where it is unclear who is responsible, whether a person reviews the decision, what data about people is used, or how someone can appeal. Every flag shows the rule that fired, and a person accepts, rejects or contextualises it.

It is a concept and a working browser prototype with transparent rules in Swedish and English, evaluated on passages from real Swedish and EU documents. On documents it was not tuned on, about half of its flags point at a real concern, and it finds roughly three in five of the concerns a reviewer would want flagged. The [evaluation](#evaluation) shows where that number comes from and where the tool fails.

![An official public document being signed](assets/policy-signing.jpg)

*An official document-signing process, used here as an illustration of how public decisions become formalised. The project concerns document review, not the institution or people depicted.*

Project status:

- Current stage: concept plus a rule-based prototype, evaluated on four sets of real documents.
- Future stage: a taxonomy developed with practitioners and tested in real review work.
- Decision authority: remains human, accountable and open to challenge.

![Public Decision Risk Lens workflow](assets/risk-lens-workflow.svg)

## Background

Public authorities use digital tools in policy development, procurement, service delivery and administrative decisions. A tool can make decisions more consistent, and it can also make them harder to explain, harder to appeal and harder to attribute to anyone, especially when its purpose, data use, responsibility or limits are left vague in the documents that introduce it.

The project addresses the moment before a system is procured or deployed, when the documents are still being written and questions are cheap to raise. It does not decide whether a system is lawful, fair or legitimate. It helps a review team find the passages where that question has to be asked, so that professional, legal and democratic judgement is spent where it is needed.

## How is it used?

A policy analyst, procurement officer, data-protection specialist or oversight team opens a document in the prototype. The tool splits it into numbered passages and flags those that touch one of eight categories: transparency, accountability, discrimination, privacy, contestability, human oversight, security and misuse. Each flag is linked to its passage, its category and the rule that fired. The reviewer accepts, rejects or contextualises each flag and writes a note, and the result is an exportable review log. It is a discussion aid with an audit trail, and it never gives a verdict.

### Prototype

The `prototype/` folder has no build step and no external services. Use the [live copy](https://abdimannor.github.io/public-decision-risk-lens/prototype/) or open `prototype/index.html` in a browser. Paste a document, open or drop a `.txt`, `.md`, `.html`, `.docx` or PDF file, or load one of the samples (one fictional text, and real Swedish and EU texts).

PDF text is extracted in the browser with a vendored copy of pdf.js (`prototype/vendor/pdfjs/`, Apache-2.0), and each passage keeps its page number in flags and exports. PDF import needs the page served over http (for example `node tests/server.js`), because browsers block module scripts on `file://`. Scanned PDFs without a text layer are not supported (no OCR).

All processing stays in the browser. The text, decisions and notes are kept only in the browser's local storage so that they survive a reload; the Clear review button removes them.

What it does:

- highlights words and phrases from a visible taxonomy (`prototype/taxonomy.js`) with English and Swedish patterns for the eight categories;
- lists each flag by category with the passage, the matched term and the rule that fired;
- notes topics such as appeal or human review that are absent from the text, as a prompt to check other documents rather than as a finding;
- tags passages that only mention automation, an algorithm or AI with a neutral "Mentions automation" / "Nämner automatisering" label, which is not a risk flag;
- lets a reviewer accept, reject or contextualise each flag, write a note, and export the review log as JSON or Markdown;
- shows a risk map of the whole document, one row per category and one cell per passage, with counts per category (counts are matches, not severity);
- prints an A4 review report with the flags, decisions, notes and the advisory notice, and shows a summary card with counts by decision and category.

What it does not do: it does not understand context, judge lawfulness or fairness, score people or make decisions. It will miss risks and flag ordinary language.

### Reviewer tools

- Own rules. A reviewer can add a term or phrase, pick a category and write a review question. The rule runs at once next to the built-in taxonomy. Its flags carry a "Reviewer-added" badge and a `reviewer-added/...` rule text in the JSON and Markdown logs and the printed report. Rules are saved in the browser and can be exported or imported as a JSON rule pack.
- Two versions compared. Paste or load an earlier and a revised version. Flags are paired by rule and by shared words in the passage (at least half), and listed as appearing, disappearing or persisting. A flag that disappears may only mean the wording changed, so a reviewer reads both passages.
- Why this flag? Each flag opens an explanation: the exact rule, the matched words in context, the category description and guiding question, and the absence checks for the same category with their status.
- Swedish or English. The interface, categories, review questions, absence checks, printed report and export headings come in both languages. Swedish is the default when the browser asks for Swedish, and the language button is remembered. Trigger patterns are the same in both languages.
- Keyboard. `j` and `k` move between flags; `a`, `r` and `c` accept, reject or contextualise; `n` opens the note; `?` shows the shortcuts. Keys are ignored while typing in a text field.
- Progress meter. A sticky meter counts reviewed flags overall and per category, with a button to jump to the next flag without a decision. It counts decisions, not risk.

### Run the tests

```
npm install
npm test                 # 51 unit tests: engine, file import, evaluation floors, model experiment
npx playwright test      # browser tests in Chromium, Firefox and WebKit (npm run test:e2e)
npm run eval             # precision and recall on the tuning set; add a set name: heldout, test2, test3, test4
npm run agreement        # agreement between the three annotators (add test4 for that set)
npm run model:cv         # the learned-model experiment, about 25 seconds
```

The evaluation tests fail if a frozen test set falls below its one-time measurement, so a rule change that makes the tool worse on unseen documents does not pass.

## Data sources and AI methods

The prototype ships three samples in a Load sample menu. One is fictional. Two are verbatim excerpts from official texts, with title, issuing body, date, document number, source URL, retrieval date and reuse basis shown in the interface, the exports and the printed report:

- Förvaltningslag (2017:900), 28 to 33 §§ (Myndighetens beslut), SFS 2017:900, consolidated text from Sveriges riksdag: https://data.riksdagen.se/dokument/sfs-2017-900.text. Swedish statutes are not protected by copyright (9 § upphovsrättslagen).
- Regulation (EU) 2024/1689 (Artificial Intelligence Act), Article 14 (Human oversight) and Article 86 (Right to explanation of individual decision-making), from EUR-Lex: https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=OJ:L_202401689. Reusable under Commission Decision 2011/833/EU; only the Official Journal text is authentic.

Each excerpt was checked word for word against the source text (whitespace normalised) before it was added. The evaluation sets add passages from 30 further documents, listed under [Evaluation](#evaluation) and on the evaluation page.

The method is transparent pattern matching, chosen so that a reviewer can always see why a passage was flagged. Broad words only flag together with a cue for the actual concern in the same passage: "profiling" or "GDPR" alone is a mention, and "ansvar" needs a sign that responsibility is unclear, shared, shifted or tied to an error. The categories and what counts as a concern are defined in the [annotation guide](docs/annotation-guide.md). Its central rule is that a passage which only mentions automation, an algorithm, a model or AI is not a transparency or human-oversight concern by itself.

A small learned model was tried next to the rules: one logistic regression per category on word and character n-grams, scored with leave-one-document-out cross-validation over 140 labelled passages from 25 documents. It did worse than the rules on every summary row (micro F1 32% against 67% across all passages, 31% against 54% on test3 alone, the only slice the rules were not tuned on), and adding it to the rules bought recall at a large cost in precision. It is not shipped. Method and numbers: [docs/model-experiment.md](docs/model-experiment.md).

A later version could use retrieval or a language model, but only where every output keeps its source reference, a confidence indicator, a review log and a mandatory human decision. The project must not score citizens, determine eligibility, infer protected characteristics or make final decisions about individuals.

## Evaluation

The unit of evaluation is a (passage, category) pair. A flag is right when the annotators say the category applies to the passage. Per-category numbers, the full error lists and the method are on the [evaluation page](https://abdimannor.github.io/public-decision-risk-lens/prototype/evaluation.html) (`prototype/evaluation.html`).

### The honest estimate

Two fresh test sets were labelled by three independent annotators against the annotation guide, without the engine, and a label counts when two of three give it. The annotators are AI instances with different instructions, not people, and annotators that share a model agree more than people would.

| Set | Documents | Passages | Labels | Agreement (Fleiss' kappa) | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|---:|---:|
| test3, scored once | 9 | 30 | 40 | 0.93 | 48% | 63% | 54% |
| test4, scored once | 8 | 30 | 47 | 0.84 | 45% | 57% | 50% |

test3 includes two Swedish court rulings on automated decisions, Arbetsförmedlingen's profiling model and three UK reports on the 2020 grading algorithm and AI in public life. test4 includes JO's review of Domstolsverket's DiBa system, two Irish Data Protection Commission decisions on council surveillance, the UK Public Accounts Committee report on AI in government and the EDPS note on explainable AI.

The two sets agree: on documents it has not seen, about half of the tool's flags point at a real concern, and it finds roughly three in five of the concerns a reviewer would want flagged. The current engine adds a round of rules for human oversight and accountability (below) that was developed on a branch without test3 or test4. With it, test3 scores 48% precision and 65% recall, and test4 47% and 57%. Those are second scorings, so the one-time numbers in the table remain the ones to quote.

Agreement is lowest where the guide's line is hardest to draw. On test3 accountability has kappa 0.73. On test4 security (0.64) and accountability (0.65) are lowest but have few labels, and transparency, with 15 labels, sits at 0.69, because texts about explainability fall right on the line between a mention and a concern. `npm run agreement` recomputes the numbers from `prototype/eval/annotations/`.

### Where it fails

Most false alarms come from broad stems that fire on mere mentions: "automatiser", "AI system", "ansvar", "överklag", "säkerhet". A JO decision that mentions "medborgarskapsärenden" is flagged for discrimination. A court ruling that says a case was handled by a "handläggare" is flagged for human oversight. Misuse is never found on the fresh sets (0 of 3 labels), and on test4 contestability and human oversight are found only one time in three. A keyword rule cannot tell a law that guarantees an appeal from a document that removes one.

### How the numbers got here

The project went through several rounds, and each round used up a test set:

| Set | Annotators | Passages | Labels | Precision | Recall | Status |
|---|---|---:|---:|---:|---:|---|
| Tuning (the three samples), after the first error analysis | one | 54 | 51 | 82% (76% before) | 73% (51% before) | development |
| Held-out (7 new documents), first score | one | 30 | 57 | 44% | 72% | honest at the time |
| test2 (6 further documents), engine before the precision round | one | 26 | 43 | 36% | 63% | |
| Tuning, after the precision round | one | 54 | 51 | 84% | 71% | development |
| Held-out, after the precision round | one | 30 | 57 | 65% | 82% | development |
| test2, after the precision round, scored once | one | 26 | 43 | 42% | 72% | honest at the time |
| Tuning, relabelled against the guide | one | 54 | 47 | 89% | 66% | development |
| Held-out, after the guide | one | 30 | 57 | 69% | 82% | development |
| test2, after the guide, old labels | one | 26 | 43 | 48% | 70% | scored a second time |
| test2, relabelled by three annotators | three | 26 | 45 | 53% | 73% | development |

On the held-out set recall held and precision fell from the tuning numbers, because broad stems ("kontroll"/"control", "profiling", "automatiser", "GDPR") fired on mere mentions. The precision round added the context cues described above and removed "control" from misuse. The annotation guide then made explicit that a bare mention is not a concern, and four tuning labels were removed after re-reading (none on held-out; see [the relabel log](docs/relabel-log.md)). Every set in this table has been used for development, so none of these numbers is an estimate for new documents. That is why test3 and test4 exist.

Round 4 taught human oversight to fire when a passage says a case is decided or examined without a person, or describes how much is reviewed by hand; "handläggare" and "oversight" now need a review cue nearby. Accountability words need a cue that responsibility is unclear, shared, shifted or tied to an error, not just a named body. Development numbers (all three sets used):

| Set | Labels | Overall P / R before | Overall P / R after | Accountability P / R | Human oversight P / R |
| --- | ---: | --- | --- | --- | --- |
| Tuning (gold) | 47 | 89% / 66% | 87% / 87% | 100% / 22% to 82% / 100% | 86% / 67% to 90% / 100% |
| Held-out (development) | 57 | 69% / 82% | 70% / 86% | 83% / 63% to 86% / 75% | 75% / 92% to 76% / 100% |
| test2 (development in this round) | 43 | 48% / 70% | 52% / 74% | 33% / 20% to 75% / 60% | 50% / 100% to 56% / 100% |

### Held-out sources

Swedish documents are reused under 9 § upphovsrättslagen, EU documents under Commission Decision 2011/833/EU. The sources for test2, test3 and test4 are listed in their JSON files and on the evaluation page.

- [JO, dnr 4778-2006 (2008-01-21): Ett fel i Försäkringskassans automatiserade behandling ...](https://www.jo.se/besluten/ett-fel-i-forsakringskassans-automatiserade-behandling-av-ett-arende-om-sjukpenninggrundande-inkomst-fick-till-foljd-att-den-forsakrade-aterkallade-ett-overklagande-varigenom-hon-fororsakades-en-ratt/) (2 passages)
- [JO, dnr 3232-2023 (2023-06-19): En undersökning av hur 11 och 12 §§ förvaltningslagen tillämpas](https://www.jo.se/besluten/en-undersokning-av-hur-11-och-12-%c2%a7%c2%a7-forvaltningslagen-tillampas-hos-nagra-olika-myndigheter/) (3 passages)
- [JO, dnr R 32-2024 (2024-05-02): Yttrande över Skatteverkets promemoria om uppgift om beslutsfattare](https://www.jo.se/app/uploads/2024/05/remissyttrande-r-32-2024.pdf) (1 passage)
- [Riksrevisionen, RiR 2020:22: Automatiserat beslutsfattande i statsförvaltningen](https://www.riksrevisionen.se/download/18.2008b69c18bd0f6ed3f2a460/1605694925646/RiR%202020_22%20Anpassad.pdf) (7 passages)
- [IMY, IMY-2024-9162: GDPR vid användning av generativ AI](https://www.imy.se/globalassets/dokument/rapporter/gdpr-vid-anvandning-av-generativ-ai_imy-2024-9162.pdf) (4 passages)
- [Article 29 Working Party, WP251rev.01: Guidelines on automated individual decision-making and profiling](https://ec.europa.eu/newsroom/article29/redirection/document/49826) (11 passages)
- [European Ombudsman, SI/4/2024/MIK (2024-12-05): Closing note on how the Commission decides on and uses AI](https://www.ombudsman.europa.eu/en/doc/closing-note/en/196934) (2 passages)

## Challenges

Institutional risk cannot be reduced to keywords or a model score. The evaluation shows the cost directly: half of the flags on new documents are false alarms, and two in five real concerns are missed. A tool like this can also reproduce the assumptions in its own taxonomy, and public documents often leave out the operational practices, datasets and informal routines that shape real outcomes.

The labels come from AI annotators working from a written guide. Agreement between them is high, but people who do this work, and people affected by the decisions, may draw the line between a mention and a concern somewhere else.

The project cannot establish that a policy or system is lawful, fair or legitimate. Legal review, the perspectives of affected groups and democratic accountability remain necessary throughout.

## What next?

The next step is to develop the taxonomy with public-sector practitioners, legal experts and affected groups, and to replace the AI annotators with people: a set labelled by reviewers who do this work, with their agreement measured the same way. That set would also show whether the tool is useful in practice, which precision and recall alone cannot show: does a review with the tool find more, or the same in less time?

On the engine, the weak categories are clear from the fresh sets: misuse, contestability and human oversight. Each needs rules that read what a passage says about people and procedure, not just which words it contains.

Any pilot should remain low-risk and advisory. It should strengthen review and accountability, and never replace public authority, individual due process or the right to challenge a decision.

## Acknowledgments

- The workflow diagram in `assets/risk-lens-workflow.svg` was made for this project and is covered by this repository's [CC BY 4.0 licence](LICENSE).
- The illustrative photograph, [*Signing of the General Appropriations Act of 2025 A*](https://commons.wikimedia.org/wiki/File:Signing_of_the_General_Appropriations_Act_of_2025_A.jpg), is by the Philippine Presidential Communications Office and is marked Public Domain on Wikimedia Commons. It is used only as a general illustration of official document-signing.
- pdf.js is vendored under Apache-2.0 in `prototype/vendor/pdfjs/`. No other external code is included.
- The evaluation sets in `prototype/eval/` hold short verbatim excerpts from the public documents listed above and in each file.
