// Measure the tool against a labelled set.
//
//   npm run eval                       test5 (the fresh set), detector at the balanced level
//   npm run eval -- test4              another set: gold, heldout, test2, test3, test4, test5
//   npm run eval -- test5 --level strict
//   npm run eval -- test5 --keywords   the keyword rules alone (the tool before December 2026)
//   add --errors to list every false alarm and miss, --json for machine-readable output
//
// The unit is (passage, category). The tool "predicts" a category for a passage
// when it raises at least one flag of that category in it. A set passage longer
// than the tool's passage limit is cut by the tool's own splitter first, as it
// would be if the text were pasted in, and counts as flagged when any part is.
// The keyword baseline is run on the whole set passage, as it was when the
// earlier numbers were measured. Reviewer-added rules are not used.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const engine = require(join(here, "..", "engine.js"));
const { TAXONOMY } = require(join(here, "..", "taxonomy.js"));
const CATS = TAXONOMY.map((c) => c.id);

export const SETS = { gold: "gold.json", heldout: "heldout.json", test2: "test2.json", test3: "test3.json", test4: "test4.json", test5: "test5.json" };
export function loadSet(name = "test5") {
  if (!SETS[name]) throw new Error(`unknown set "${name}", use one of: ${Object.keys(SETS).join(", ")}`);
  return JSON.parse(readFileSync(join(here, SETS[name]), "utf8"));
}

// category -> what fired, for one set passage.
export function predict(text, { keywords = false, level = "balanced" } = {}) {
  const out = new Map();
  const add = (c, what) => { if (!out.has(c)) out.set(c, []); out.get(c).push(what); };
  if (keywords) {
    for (const f of engine.keywordFlags([{ index: 1, text }])) add(f.category, `"${f.matchedTerm}" (rule ${f.rule.split(" (")[0]})`);
  } else {
    for (const f of engine.findFlags(engine.splitPassages(text), { level })) add(f.category, `sum ${f.sum}, flagged from ${f.threshold}, words: ${f.matchedTerm}`);
  }
  return out;
}

const ratio = (a, b) => (b ? a / b : null);
export function prf({ tp, fp, fn }) {
  const precision = ratio(tp, tp + fp), recall = ratio(tp, tp + fn);
  return { tp, fp, fn, support: tp + fn, precision, recall, f1: ratio(2 * tp, 2 * tp + fp + fn) };
}

// options: { keywords, level, keep(passage) -> bool }
export function evaluate(set = loadSet(), options = {}) {
  const keep = options.keep || (() => true);
  const stats = Object.fromEntries(CATS.map((c) => [c, { tp: 0, fp: 0, fn: 0 }]));
  const perDoc = new Map();
  const falsePositives = [], falseNegatives = [];
  let passages = 0;
  for (const p of set.passages) {
    if (!keep(p)) continue;
    passages++;
    const predicted = predict(p.text, options);
    const expected = new Map(p.labels.map((l) => [l.category, l.reason]));
    const where = `${p.sample} #${p.index}`;
    const doc = p.doc || p.sample;
    if (!perDoc.has(doc)) perDoc.set(doc, { tp: 0, fp: 0, fn: 0 });
    for (const c of CATS) {
      const pr = predicted.has(c), ex = expected.has(c);
      if (pr && ex) { stats[c].tp++; perDoc.get(doc).tp++; }
      else if (pr) { stats[c].fp++; perDoc.get(doc).fp++; falsePositives.push({ where, category: c, fired: predicted.get(c), text: p.text }); }
      else if (ex) { stats[c].fn++; perDoc.get(doc).fn++; falseNegatives.push({ where, category: c, reason: expected.get(c), text: p.text }); }
    }
  }
  const perCategory = CATS.map((c) => ({ category: c, ...prf(stats[c]) }));
  const total = perCategory.reduce((a, s) => ({ tp: a.tp + s.tp, fp: a.fp + s.fp, fn: a.fn + s.fn }), { tp: 0, fp: 0, fn: 0 });
  return { passages, documents: perDoc.size, overall: prf(total), interval: interval([...perDoc.values()]), perCategory, falsePositives, falseNegatives };
}

// A 95% interval from resampling whole documents (2,000 draws, fixed seed).
// Passages from one document resemble each other, so documents are the unit:
// the interval says how much the number could move with another set of documents.
function interval(docs) {
  if (docs.length < 5) return null;
  let s = 20261220;
  const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const draws = { precision: [], recall: [], f1: [] };
  for (let i = 0; i < 2000; i++) {
    const t = { tp: 0, fp: 0, fn: 0 };
    for (let j = 0; j < docs.length; j++) { const d = docs[Math.floor(rand() * docs.length)]; t.tp += d.tp; t.fp += d.fp; t.fn += d.fn; }
    const m = prf(t);
    for (const k of Object.keys(draws)) if (m[k] !== null) draws[k].push(m[k]);
  }
  const range = (a) => { a.sort((x, y) => x - y); return [a[Math.floor(a.length * 0.025)], a[Math.floor(a.length * 0.975)]]; };
  return { precision: range(draws.precision), recall: range(draws.recall), f1: range(draws.f1) };
}

const pct = (x) => (x === null ? "  n/a" : (x * 100).toFixed(0).padStart(4) + "%");

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const setName = args.find((a) => !a.startsWith("--") && SETS[a]) || "test5";
  const level = args.includes("--level") ? args[args.indexOf("--level") + 1] : "balanced";
  const keywords = args.includes("--keywords");
  const set = loadSet(setName);
  const r = evaluate(set, { keywords, level });
  if (args.includes("--json")) { console.log(JSON.stringify(r, null, 2)); process.exit(0); }
  const who = /three/i.test(set.annotator || "") ? "majority of three independent AI annotators" : "a single AI annotator";
  console.log(`Set: ${setName}, ${r.passages} passages from ${r.documents} documents. Labels: ${who}.`);
  console.log(`Tool: ${keywords ? "keyword rules alone" : `detector, ${level} level`}. Unit: (passage, category).\n`);
  console.log("category          labels   right false missed  precision  recall     F1");
  for (const s of [...r.perCategory, { category: "ALL", ...r.overall }]) {
    console.log(`${s.category.padEnd(17)} ${String(s.support).padStart(6)} ${String(s.tp).padStart(7)} ${String(s.fp).padStart(5)} ${String(s.fn).padStart(6)}      ${pct(s.precision)}   ${pct(s.recall)}  ${pct(s.f1)}`);
  }
  if (r.interval) {
    const i = r.interval, f = ([a, b]) => `${Math.round(a * 100)} to ${Math.round(b * 100)}%`;
    console.log(`\n95% interval over documents: precision ${f(i.precision)}, recall ${f(i.recall)}, F1 ${f(i.f1)}`);
  }
  if (set.passages.some((p) => p.stratum)) {
    for (const stratum of ["random", "topic"]) {
      const x = evaluate(set, { keywords, level, keep: (p) => p.stratum === stratum });
      console.log(`${stratum} stratum (${x.passages} passages, ${x.overall.support} labels): precision ${pct(x.overall.precision).trim()}, recall ${pct(x.overall.recall).trim()}, F1 ${pct(x.overall.f1).trim()}`);
    }
  }
  if (set.passages.some((p) => p.trainingTwin)) {
    const x = evaluate(set, { keywords, level, keep: (p) => !p.trainingTwin });
    console.log(`without the ${set.passages.length - x.passages} passages that have a near-identical twin among the training passages: precision ${pct(x.overall.precision).trim()}, recall ${pct(x.overall.recall).trim()}, F1 ${pct(x.overall.f1).trim()}`);
  }
  if (args.includes("--errors")) {
    console.log(`\nFalse alarms (${r.falsePositives.length}): flagged, the annotators say the category does not apply`);
    for (const e of r.falsePositives) console.log(`  - ${e.where} [${e.category}] ${e.fired.join("; ")}\n      "${e.text.slice(0, 160)}${e.text.length > 160 ? "..." : ""}"`);
    console.log(`\nMisses (${r.falseNegatives.length}): the category applies, not flagged`);
    for (const e of r.falseNegatives) console.log(`  - ${e.where} [${e.category}]\n      "${e.text.slice(0, 160)}${e.text.length > 160 ? "..." : ""}"`);
  }
}
