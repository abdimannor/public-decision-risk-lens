// Cut the fetched documents into passages with the tool's own splitter and draw
// the samples that get labelled. Run: node research/sample_passages.mjs
// Writes research/data/passages-train.json and passages-test5.json (text, no labels)
// and research/batches/*.txt, the shuffled sheets the annotators read.
//
// Training documents: per document, half the quota is drawn at random and half
// from passages that hold a broad topic word, so the rare categories get examples.
// Test documents (test5): a random stratum, which is what a reviewer meets when a
// whole document is loaded, and a smaller topic-word stratum reported separately.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
const require = createRequire(import.meta.url);
const { splitPassages } = require("../prototype/engine.js");

const QUOTA = {
  train: { riksdag: 44, eu: 60, govuk: 60, atrs: 15 },
  testRandom: { riksdag: 12, eu: 20, govuk: 20, atrs: 7 },
  testTopic: { riksdag: 6, eu: 10, govuk: 10, atrs: 3 },
};
const BATCH = 100;
const TOPIC = /automat|algorit|\bAI\b|artific|maskininl|machine learning|profil|personuppgift|personal data|integritet|privacy|överklag|appeal|ompröv|complain|klagom|ansvar|responsib|accountab|diskrimin|discrimin|bias|säkerhet|security|behörig|sekretess|insyn|transparen|förklar|explain|granska|review|oversight|tillsyn|kontroll|manuell|manual|human|handläggare|ändamål|purpose|missbruk|misuse|leverantör|supplier|samkör|register|övervak|surveil|kamera/i;

// Small seeded generator so every run draws the same sample.
function rng(seed) {
  let s = parseInt(createHash("sha256").update(seed).digest("hex").slice(0, 8), 16);
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}
function shuffle(a, r) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// Running prose only: no tables of contents, tables, reference lists or headers.
function usable(t) {
  if (t.length < 140 || t.length > 900) return false;
  const letters = (t.match(/\p{L}/gu) || []).length;
  if (letters / t.length < 0.72) return false;
  if (/\.{4,}|…{2,}/.test(t)) return false;
  if ((t.match(/\d/g) || []).length / t.length > 0.08) return false;
  if (!/[.!?:]["')\]]?$/.test(t)) return false;
  return t.split(/\s+/).length >= 20;
}

const sources = JSON.parse(readFileSync("research/sources.json", "utf8"));
const out = { train: [], test5: [] };
for (const d of sources) {
  const r = rng("passages-" + d.id);
  const seen = new Set();
  const all = splitPassages(readFileSync(`research/raw/${d.id}.txt`, "utf8")).map((p) => p.text)
    .filter((t) => usable(t) && !seen.has(t) && seen.add(t));
  shuffle(all, r);
  const take = (pool, n, stratum, split) => {
    const picked = pool.splice(0, n);
    for (const text of picked) {
      const id = createHash("sha256").update(d.id + text).digest("hex").slice(0, 10);
      out[split].push({ id, doc: d.id, family: d.family, lang: d.lang, kind: d.kind, stratum, text });
    }
  };
  if (d.split === "train") {
    const q = QUOTA.train[d.kind];
    take(all, Math.ceil(q / 2), "random", "train");
    take(all.filter((t) => TOPIC.test(t)), Math.floor(q / 2), "topic", "train");
  } else {
    take(all, QUOTA.testRandom[d.kind], "random", "test5");
    take(all.filter((t) => TOPIC.test(t)), QUOTA.testTopic[d.kind], "topic", "test5");
  }
}
// The topic draw can pick a passage the random draw already took; keep the first.
for (const k of Object.keys(out)) {
  const seen = new Set();
  out[k] = out[k].filter((p) => !seen.has(p.id) && seen.add(p.id));
}

mkdirSync("research/data", { recursive: true });
mkdirSync("research/batches", { recursive: true });
for (const [name, list] of Object.entries(out)) {
  writeFileSync(`research/data/passages-${name}.json`, JSON.stringify(list, null, 1) + "\n");
  const count = (f) => list.filter(f).length;
  console.log(name, list.length, "passages,", new Set(list.map((p) => p.doc)).size, "documents;",
    "sv", count((p) => p.lang === "sv"), "en", count((p) => p.lang === "en"), "random", count((p) => p.stratum === "random"));
}
// Annotator sheets: id and text only, shuffled. The three test annotators each get their own order.
const sheet = (list) => list.map((p) => `[${p.id}] ${p.text}`).join("\n\n") + "\n";
const write = (prefix, list) => {
  for (let i = 0; i < list.length; i += BATCH) {
    writeFileSync(`research/batches/${prefix}-${String(i / BATCH + 1).padStart(2, "0")}.txt`, sheet(list.slice(i, i + BATCH)));
  }
};
write("train", shuffle([...out.train], rng("order-train")));
for (const a of ["A", "B", "C"]) write(`test5-${a}`, shuffle([...out.test5], rng("order-test5-" + a)));
