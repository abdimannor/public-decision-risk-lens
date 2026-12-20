// Where do the keyword rules go wrong on the two fresh test sets (test3, test4)?
// Run: node research/diagnose.mjs
// For every false alarm: which term fired. For every miss: did the passage hold
// any of the category's terms at all (so a context gate or negation closed it),
// or none (so no keyword list of this kind could have found it)?
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const engine = require("../prototype/engine.js");
const { TAXONOMY } = require("../prototype/taxonomy.js");

const sets = ["test3", "test4"].map((n) => require(`../prototype/eval/${n}.json`));
const passages = sets.flatMap((s) => s.passages);
const fpTerm = new Map();
let tp = 0, fp = 0, fn = 0, fnNoTerm = 0, fnGated = 0, fpWords = 0, wordsTotal = 0;
const fnNoTermByCat = {}, fnByCat = {};
for (const p of passages) {
  wordsTotal += p.text.split(/\s+/).length;
  const flags = engine.keywordFlags([{ index: 1, text: p.text }]);
  const want = new Set(p.labels.map((l) => l.category));
  for (const cat of TAXONOMY) {
    const fired = flags.filter((f) => f.category === cat.id);
    if (fired.length && want.has(cat.id)) tp++;
    else if (fired.length) {
      fp++;
      const stem = fired[0].rule.match(/: "(.*?)"/)[1];
      fpTerm.set(stem, (fpTerm.get(stem) || 0) + 1);
    } else if (want.has(cat.id)) {
      fn++;
      fnByCat[cat.id] = (fnByCat[cat.id] || 0) + 1;
      const any = Object.values(cat.patterns).flat().some((t) => engine.patternToRegExp(t).test(p.text));
      if (any) fnGated++;
      else { fnNoTerm++; fnNoTermByCat[cat.id] = (fnNoTermByCat[cat.id] || 0) + 1; }
    }
  }
}
const pct = (a, b) => `${a} of ${b} (${Math.round((100 * a) / b)}%)`;
console.log(`Passages: ${passages.length}, mean length ${Math.round(wordsTotal / passages.length)} words`);
console.log(`Right flags ${tp}, false alarms ${fp}, misses ${fn}`);
console.log(`Precision ${pct(tp, tp + fp)}, recall ${pct(tp, tp + fn)}`);
console.log(`\nMisses where the passage holds none of the category's terms: ${pct(fnNoTerm, fn)}`);
console.log(`Misses where a term is there but a context gate kept it quiet: ${pct(fnGated, fn)}`);
console.log("Misses per category (no term at all / all misses):");
for (const c of Object.keys(fnByCat)) console.log(`  ${c}: ${fnNoTermByCat[c] || 0} / ${fnByCat[c]}`);
console.log("\nFalse alarms by the term that fired first:");
for (const [t, n] of [...fpTerm].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(2)}  ${t}`);
