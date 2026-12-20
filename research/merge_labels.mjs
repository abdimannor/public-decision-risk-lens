// Check the annotators' files against their sheets and build the labelled sets.
// Run: node research/merge_labels.mjs
//   research/data/train.json                     training passages, one annotator each
//   prototype/eval/annotations/test5/ann-*.json  the three test annotators, raw
//   prototype/eval/test5.json                    test passages, label = two of three
// Stops with an error if a sheet is unlabelled, an id is missing or a category is unknown.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from "node:fs";

const CATS = ["transparency", "accountability", "discrimination", "privacy", "contestability", "human-oversight", "security", "misuse"];
const read = (f) => JSON.parse(readFileSync(f, "utf8"));

function collect(prefix) {
  const labels = {};
  const sheets = readdirSync("research/batches").filter((f) => f.startsWith(prefix) && f.endsWith(".txt")).sort();
  for (const sheet of sheets) {
    const file = `research/labels/${sheet.replace(".txt", ".json")}`;
    if (!existsSync(file)) throw new Error(`no labels for ${sheet}`);
    const got = read(file);
    const ids = [...readFileSync(`research/batches/${sheet}`, "utf8").matchAll(/^\[([0-9a-f]{10})\] /gm)].map((m) => m[1]);
    for (const id of ids) {
      if (!Array.isArray(got[id])) throw new Error(`${file}: ${id} missing`);
      const bad = got[id].filter((c) => !CATS.includes(c));
      if (bad.length) throw new Error(`${file}: ${id} has unknown category ${bad}`);
      labels[id] = CATS.filter((c) => got[id].includes(c));
    }
    const extra = Object.keys(got).filter((id) => !ids.includes(id));
    if (extra.length) throw new Error(`${file}: ids not on the sheet: ${extra}`);
  }
  return labels;
}

const sources = Object.fromEntries(read("research/sources.json").map((d) => [d.id, d]));

// Training set.
const trainLabels = collect("train-");
const train = read("research/data/passages-train.json").map((p) => ({ ...p, labels: trainLabels[p.id] }));
writeFileSync("research/data/train.json", JSON.stringify(train, null, 1) + "\n");
const tally = (rows) => Object.fromEntries(CATS.map((c) => [c, rows.filter((r) => r.labels.includes(c)).length]));
console.log(`train: ${train.length} passages, ${train.filter((p) => p.labels.length).length} with a label`, tally(train));

// Test set: three annotators, majority label.
const anns = Object.fromEntries(["A", "B", "C"].map((a) => [a, collect(`test5-${a}-`)]));
mkdirSync("prototype/eval/annotations/test5", { recursive: true });
const stance = { A: "neutral", B: "sceptical", C: "inclusive" };
const key = (p, i) => `${p.id}#${i + 1}`;
const passages = read("research/data/passages-test5.json");
for (const a of Object.keys(anns)) {
  const labels = Object.fromEntries(passages.map((p, i) => [key(p, i), anns[a][p.id]]));
  writeFileSync(`prototype/eval/annotations/test5/ann-${a}.json`, JSON.stringify({ annotator: a, stance: stance[a], labels }, null, 1) + "\n");
}
// Laws get quoted. A test passage whose wording is (nearly) the same as a
// training passage from another document is marked, so the evaluation can
// report the numbers with and without those passages. Word-set overlap
// (Jaccard) of 0.6 or more counts as a twin.
const words = (t) => new Set(t.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
const trainWords = train.map((r) => words(r.text));
const hasTwin = (text) => {
  const a = words(text);
  return trainWords.some((b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / (a.size + b.size - n) >= 0.6; });
};
const docs = {};
const out = passages.map((p, i) => {
  const s = sources[p.doc];
  docs[p.doc] = { title: s.title, url: s.url, lang: s.lang, source: s.kind, family: s.family };
  const labels = CATS.filter((c) => Object.values(anns).filter((a) => a[p.id].includes(c)).length >= 2)
    .map((c) => ({ category: c, reason: "majority of 3 independent annotators: " + Object.keys(anns).filter((a) => anns[a][p.id].includes(c)).join(", ") }));
  return { sample: p.id, index: i + 1, doc: p.doc, lang: p.lang, stratum: p.stratum, ...(hasTwin(p.text) ? { trainingTwin: true } : {}), text: p.text, labels };
});
writeFileSync("prototype/eval/test5.json", JSON.stringify({
  format: "risk-lens-gold", version: 1, set: "test5",
  status: "fresh test set; labelled by majority of three independent AI annotators against docs/annotation-guide.md; the documents were set aside before any passage was read",
  annotator: "Three independent AI annotators (A neutral, B sceptical, C inclusive; Claude Sonnet, isolated agents), working only from docs/annotation-guide.md and the passage texts in different random orders; label = majority (2 of 3). Raw files: prototype/eval/annotations/test5/. Prompt: research/annotator-prompt.md.",
  method: "Passages were not chosen by hand. research/fetch_corpus.py set aside a quarter of the document families as test documents with a fixed seed. research/sample_passages.mjs cut each test document with the tool's own splitter and drew passages of running prose with a fixed seed: a random stratum (what a reviewer meets when a whole document is loaded) and a smaller stratum of passages that hold a broad topic word. No training passage comes from a test document or from a document in the same family. Different documents still quote the same laws: passages marked trainingTwin have a (nearly) identical training passage from another document, and the evaluation reports the numbers with and without them.",
  documents: docs, passages: out,
}, null, 1) + "\n");
const count = (f) => out.filter(f).length;
console.log(`test5: ${count((p) => p.trainingTwin)} passages have a near-identical twin among the training passages`);
console.log(`test5: ${out.length} passages from ${Object.keys(docs).length} documents; random stratum ${count((p) => p.stratum === "random")}, topic stratum ${count((p) => p.stratum === "topic")}; with a label ${count((p) => p.labels.length)}`,
  tally(out.map((p) => ({ labels: p.labels.map((l) => l.category) }))));
