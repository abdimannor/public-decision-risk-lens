// Score a filled-in labelling sheet. Run: npm run labelling:score -- path/to/kodark-ifyllt.csv
// (with no path it looks for labelling/kodark-ifyllt.csv, then labelling/kodark.csv).
//
// It answers two questions on the passages you have marked "klar":
//   1. How well do your labels agree with the AI annotators' majority labels?
//   2. How good are the tool's flags when YOUR labels are the answer key?
// Nothing is written; the result is printed.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { predict } from "../prototype/eval/evaluate.mjs";

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const CATS = ["transparency", "accountability", "discrimination", "privacy", "contestability", "human-oversight", "security", "misuse"];
const COLUMNS = ["transparens", "ansvarsskyldighet", "diskriminering", "integritet", "ifrågasätta", "mänsklig kontroll", "säkerhet", "missbruk"];

// CSV with ; or , as separator, quoted fields, optional BOM (Numbers, Excel and the labelling page all work).
export function parseCsv(text) {
  text = text.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
  const firstLine = text.slice(0, text.indexOf("\n"));
  const sep = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ";" : ",";
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(field); field = ""; }
    else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const head = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).filter((r) => r.some((v) => v.trim())).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] || "").trim()])));
}

const marked = (v) => v !== "" && !/^(0|nej|no|-)$/i.test(v);

export function readSheet(path) {
  return parseCsv(readFileSync(path, "utf8")).map((r) => {
    const cats = CATS.filter((_, k) => marked(r[COLUMNS[k]] || ""));
    return { id: r.id, done: marked(r.klar || "") || cats.length > 0, cats, note: r.kommentar || "" };
  });
}

// Cohen's kappa for two yes/no ratings of the same items.
export function kappa(pairs) {
  const n = pairs.length;
  if (!n) return NaN;
  const both = pairs.filter(([a, b]) => a && b).length, neither = pairs.filter(([a, b]) => !a && !b).length;
  const pa = pairs.filter(([a]) => a).length / n, pb = pairs.filter(([, b]) => b).length / n;
  const expected = pa * pb + (1 - pa) * (1 - pb);
  return expected === 1 ? NaN : ((both + neither) / n - expected) / (1 - expected);
}

// answers: Map id -> Set of categories (the key). guesses: Map id -> Set (what is being judged).
export function compare(key, guesses) {
  let tp = 0, fp = 0, fn = 0;
  for (const [id, truth] of key) {
    const g = guesses.get(id) || new Set();
    for (const c of g) truth.has(c) ? tp++ : fp++;
    for (const c of truth) if (!g.has(c)) fn++;
  }
  return { tp, fp, fn, precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null };
}

export function score(sheet, test5) {
  const byId = new Map(test5.passages.map((p) => [p.sample, p]));
  const done = sheet.filter((r) => r.done && byId.has(r.id));
  const human = new Map(done.map((r) => [r.id, new Set(r.cats)]));
  const ai = new Map(done.map((r) => [r.id, new Set(byId.get(r.id).labels.map((l) => l.category))]));
  const tool = (options) => new Map(done.map((r) => [r.id, new Set(predict(byId.get(r.id).text, options).keys())]));
  const perCategory = CATS.map((c) => {
    const pairs = done.map((r) => [human.get(r.id).has(c), ai.get(r.id).has(c)]);
    return { category: c, you: pairs.filter(([a]) => a).length, ai: pairs.filter(([, b]) => b).length, both: pairs.filter(([a, b]) => a && b).length, kappa: kappa(pairs) };
  });
  const pooled = kappa(done.flatMap((r) => CATS.map((c) => [human.get(r.id).has(c), ai.get(r.id).has(c)])));
  const tools = { "Detector, strict": { level: "strict" }, "Detector, balanced": { level: "balanced" }, "Detector, broad": { level: "broad" }, "Keyword rules": { keywords: true } };
  return {
    total: sheet.length, done: done.length, unknown: sheet.filter((r) => !byId.has(r.id)).length,
    perCategory, pooledKappa: pooled, aiAgainstYou: compare(human, ai),
    tools: Object.fromEntries(Object.entries(tools).map(([name, o]) => { const t = tool(o); return [name, { againstYou: compare(human, t), againstAi: compare(ai, t) }]; })),
    disagreements: done.filter((r) => CATS.some((c) => human.get(r.id).has(c) !== ai.get(r.id).has(c)))
      .map((r) => ({ id: r.id, you: [...human.get(r.id)], ai: [...ai.get(r.id)], note: r.note, text: byId.get(r.id).text })),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const path = process.argv[2] || [here("kodark-ifyllt.csv"), here("kodark.csv")].find(existsSync);
  const r = score(readSheet(path), JSON.parse(readFileSync(here("../prototype/eval/test5.json"), "utf8")));
  const pct = (x) => (x === null ? " n/a" : Math.round(x * 100) + "%").padStart(5);
  const k = (x) => (Number.isNaN(x) ? "  n/a" : x.toFixed(2).padStart(5));
  console.log(`Sheet: ${path}\nPassages marked done: ${r.done} of ${r.total}.${r.unknown ? ` ${r.unknown} rows have an id that is not in test5 and were skipped.` : ""}`);
  if (!r.done) { console.log("\nNothing is filled in yet. Mark each finished passage with x in the column \"klar\"."); process.exit(0); }
  if (r.done < r.total) console.log("Only the finished passages are scored.");
  console.log("\n1. You and the AI annotators (majority of three)\n");
  console.log("category          you  AI  both  kappa");
  for (const c of r.perCategory) console.log(`${c.category.padEnd(17)}${String(c.you).padStart(4)}${String(c.ai).padStart(4)}${String(c.both).padStart(6)}  ${k(c.kappa)}`);
  console.log(`\nAll categories pooled: Cohen's kappa ${k(r.pooledKappa).trim()}.`);
  const a = r.aiAgainstYou;
  console.log(`With your labels as the key, the AI majority gave ${a.tp} of your ${a.tp + a.fn} labels (recall ${pct(a.recall).trim()}) and ${a.fp} labels you did not give (precision ${pct(a.precision).trim()}).`);
  console.log("\n2. The tool on the same passages\n");
  console.log("                      against YOUR labels          against the AI labels");
  console.log("                      right false missed  P     R   right false missed  P     R");
  for (const [name, t] of Object.entries(r.tools)) {
    const f = (x) => `${String(x.tp).padStart(5)}${String(x.fp).padStart(6)}${String(x.fn).padStart(7)} ${pct(x.precision)} ${pct(x.recall)}`;
    console.log(`${name.padEnd(20)}${f(t.againstYou)}  ${f(t.againstAi)}`);
  }
  console.log(`\nRead this with care. ${r.done} passages are few: with eight categories, one passage moves a figure by several points.`);
  console.log("The sample was drawn so that every category appears, and half the passages carry no AI label, so these figures");
  console.log("are not the same thing as the test5 table. Compare the two halves of the table above with each other.");
  console.log(`\n3. Passages where you and the AI annotators differ (${r.disagreements.length})\n`);
  for (const d of r.disagreements) {
    console.log(`  ${d.id}  you: ${d.you.join(", ") || "(none)"}  |  AI: ${d.ai.join(", ") || "(none)"}${d.note ? `  |  your note: ${d.note}` : ""}`);
    console.log(`      "${d.text.slice(0, 200)}${d.text.length > 200 ? "..." : ""}"`);
  }
}
