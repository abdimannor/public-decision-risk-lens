// Where do the keyword rules go wrong on the two hand-picked fresh sets (test3, test4)?
// Run: npm run diagnose
// For every false alarm: which term fired. For every miss: did the passage hold
// any of the category's terms at all (so a context gate or negation closed it),
// or none (so no keyword list of this kind could have found it)?
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const engine = require("../prototype/engine.js");
const { TAXONOMY } = require("../prototype/taxonomy.js");

export function diagnose(setNames = ["test3", "test4"]) {
  const passages = setNames.flatMap((n) => require(`../prototype/eval/${n}.json`).passages);
  const fpTerm = new Map(), fnByCat = {}, fnNoTermByCat = {};
  let tp = 0, fp = 0, fn = 0, fnNoTerm = 0, words = 0;
  for (const p of passages) {
    words += p.text.split(/\s+/).length;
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
        if (!any) { fnNoTerm++; fnNoTermByCat[cat.id] = (fnNoTermByCat[cat.id] || 0) + 1; }
      }
    }
  }
  return { passages: passages.length, meanWords: Math.round(words / passages.length), tp, fp, fn, fnNoTerm, fnGated: fn - fnNoTerm, fnByCat, fnNoTermByCat,
    fpTerms: [...fpTerm].sort((a, b) => b[1] - a[1]) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const d = diagnose();
  const pct = (a, b) => `${a} of ${b} (${Math.round((100 * a) / b)}%)`;
  console.log(`Passages: ${d.passages}, mean length ${d.meanWords} words`);
  console.log(`Right flags ${d.tp}, false alarms ${d.fp}, misses ${d.fn}`);
  console.log(`Precision ${pct(d.tp, d.tp + d.fp)}, recall ${pct(d.tp, d.tp + d.fn)}`);
  console.log(`\nMisses where the passage holds none of the category's terms: ${pct(d.fnNoTerm, d.fn)}`);
  console.log(`Misses where a term is there but a context gate kept it quiet: ${pct(d.fnGated, d.fn)}`);
  console.log("Misses per category (no term at all / all misses):");
  for (const c of Object.keys(d.fnByCat)) console.log(`  ${c}: ${d.fnNoTermByCat[c] || 0} / ${d.fnByCat[c]}`);
  console.log(`\nFalse alarms by the term that fired first (${d.fpTerms.length} different terms):`);
  for (const [t, n] of d.fpTerms) console.log(`  ${String(n).padStart(2)}  ${t}`);
}
