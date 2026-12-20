# Research: from keyword rules to a learned detector

Everything that produced the model in `prototype/model.js` is in this folder, and every step can be run again. The measurements are on the [evaluation page](../prototype/evaluation.html).

## What was found

The tool used to flag passages with a list of trigger words and context rules. `npm run diagnose` shows where that stopped working. On the two hand-picked fresh sets (test3 and test4) the rules missed 34 labels, and 32 of them were in passages that held none of the category's trigger words. The 58 false alarms came from 30 different terms. Four rounds of rule tuning had lifted the tuning set to 87% precision and recall while fresh sets stayed near 48% and 60%.

The replacement is one linear model per category. Its inputs are the words, word pairs and four-letter word fragments of a passage, plus which keyword rules fired, so the old rules became evidence for the model to weigh. On test5 (440 passages from 28 documents set aside before anything was read) it has precision 64% and recall 71% at the default level, against 53% and 53% for the rules.

## Steps

| Step | Command | What it does |
|---|---|---|
| Fetch | `python3 research/fetch_corpus.py` | Downloads 124 public documents (Riksdag, GOV.UK, EU Publications Office) to `research/raw/` and writes `sources.json`. A quarter of the document families in each source group is marked as test, with a fixed seed. Takes about half an hour, because the Riksdag server is slow. |
| Sample | `node research/sample_passages.mjs` | Cuts the documents with the tool's own splitter and draws passages of running prose with a fixed seed. Writes `data/passages-*.json` and the annotator sheets in `batches/`. |
| Label | see `annotator-prompt.md` | Each sheet was labelled by an isolated AI annotator (Claude Sonnet) that saw only the annotation guide and the passages. Its answers are in `labels/`. |
| Merge | `node research/merge_labels.mjs` | Checks every answer file against its sheet and writes `data/train.json`, `prototype/eval/test5.json` and the three raw annotation files. |
| Train | `npm run train` | Grouped five-fold cross-validation, thresholds, learning curve (`results/cv.json`), then the fit on all training passages and `prototype/model.js`. About a minute, no dependencies. |
| Measure | `npm run eval` | Scores the tool on test5 or any other set. |

`raw/` and `batches/` are not in the repository. They can be rebuilt with the first two commands, though a document that has changed on the server since December 2026 would give different passages.

## Choices, and what they were based on

All of these were made with cross-validation on the training documents or on the old development sets (gold, heldout, test2). None was made on test3, test4 or test5.

- **Keyword hits as inputs.** Without them the model reached an F1 of 57% in cross-validation, with them 65%. The rules alone reached 46%.
- **Three levels.** Each threshold maximises an F-score on the out-of-fold scores: strict weighs precision double, balanced weighs both the same, broad weighs recall double.
- **A floor for short passages.** The training passages are paragraphs of 140 to 900 characters. On gold, which is full of headings and one-line list items, the model let a few words weigh as much as a paragraph. A passage is now scaled by what the model recognises in it, but never by less than the 5th percentile of the training passages. This was added after test5 had been scored once; the evaluation page gives both scorings.
- **Starting point.** Each category starts at its base rate, so text the model knows nothing about scores as unlikely. A test checks that such text is never flagged.

## What did not work

- **140 passages.** The first attempt, in November 2026, is described in [docs/model-experiment.md](../docs/model-experiment.md). The learning curve in `results/cv.json` shows the same thing: with 382 passages the F1 is 38%, with 3,055 it is 65%, and it was still rising.
- **A sentence encoder.** `uv run research/embedding_experiment.py` embeds the training passages with multilingual-e5-small and fits a logistic regression per category, with the same folds. It reached an F1 of 59%, below the linear model. The encoder would also be a 118 MB download in the browser.
- **A cheaper annotator.** Two sheets were labelled again with Claude Haiku. Against the Sonnet labels it reached an F1 of 75% and 83% and dropped four passages, where two Sonnet annotators with different instructions reach 82 to 89%. The training labels were kept as they were.

## Limits

The labels are an AI's reading of the annotation guide. The model learns that reading, and the test measures agreement with it. Two Sonnet annotators agree with each other at an F1 of 82 to 89%, the model reaches 67%, and the difference is that the annotators read the passage while the model counts its words. Five test passages have a near-identical twin in the training set because two documents quote the same law; they are marked `trainingTwin` in `test5.json`, and the page reports the numbers with and without them.
