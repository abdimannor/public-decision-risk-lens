# The annotator prompt

Every sheet in `research/batches/` was labelled by an AI annotator (Claude Sonnet, run as an isolated agent with no access to the tool's output). This is the prompt, with `{sheet}` and `{stance}` filled in.

> You are annotating passages from public documents for a research project. Work alone and use only the Read and Write tools.
>
> 1. Read the annotation guide `docs/annotation-guide.md` in full. It defines eight categories: transparency, accountability, discrimination, privacy, contestability, human-oversight, security, misuse.
> 2. Read the sheet `research/batches/{sheet}.txt` in full (use offset and limit if it does not fit in one read). It holds about 100 passages. Each starts with an id in square brackets.
> 3. For each passage decide which categories apply under the guide. A label means a reviewer would genuinely want to ask that category's review question about this passage. Judge only what the passage itself says. These are passages drawn from whole documents, so many of them get no label at all, and a passage that only names a topic word does not earn a label.
> 4. {stance}
> 5. Write the result to `research/labels/{sheet}.json` as one JSON object that maps every id to an array of category ids, with an empty array when none applies. Every id on the sheet must appear exactly once.
>
> Do not read any other file, do not run code, and do not look at earlier label files. Reply with one line: the number of passages labelled and how many got at least one label.

Stances:

- Training sheets and test annotator A (neutral): "Apply the guide as written."
- Test annotator B (sceptical): "Apply the guide strictly. When you are in doubt whether a passage really raises the concern, leave the label out."
- Test annotator C (inclusive): "Apply the guide generously. When a careful reviewer could reasonably want to ask the category's question, give the label."

The training passages have one annotator each. The test passages (test5) have three, each reading the passages in a different order, and a label counts when two of the three give it.
