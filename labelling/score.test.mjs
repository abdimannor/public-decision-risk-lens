// Checks on the labelling sheet and its scoring. The committed sheet must stay blank:
// it is for a person to fill in.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseCsv, readSheet, kappa, compare, score } from "./score.mjs";

const here = (f) => new URL(f, import.meta.url);
const test5 = JSON.parse(readFileSync(here("../prototype/eval/test5.json"), "utf8"));
const byId = new Map(test5.passages.map((p) => [p.sample, p]));
const SV = { transparency: "transparens", accountability: "ansvarsskyldighet", discrimination: "diskriminering", privacy: "integritet", contestability: "ifrågasätta", "human-oversight": "mänsklig kontroll", security: "säkerhet", misuse: "missbruk" };

test("the committed sheet is blank, holds 48 test5 passages and shows no label", () => {
  const raw = readFileSync(here("kodark.csv"), "utf8");
  const rows = parseCsv(raw);
  assert.equal(rows.length, 48);
  assert.equal(new Set(rows.map((r) => r.id)).size, 48);
  for (const r of rows) {
    const p = byId.get(r.id);
    assert.ok(p, r.id);
    assert.ok(!p.trainingTwin);
    assert.equal(r.text, p.text);
    for (const col of [...Object.values(SV), "klar", "kommentar"]) assert.equal(r[col], "", `${r.id} ${col} must be empty`);
  }
  assert.equal(rows.filter((r) => r["språk"] === "sv").length, 24);
  assert.ok(readSheet(here("kodark.csv")).every((r) => !r.done));
  // Every category is among the AI labels of the sample, and half the passages have none.
  const labels = rows.flatMap((r) => byId.get(r.id).labels.map((l) => l.category));
  for (const c of Object.keys(SV)) assert.ok(labels.filter((x) => x === c).length >= 3, c);
  assert.equal(rows.filter((r) => !byId.get(r.id).labels.length).length, 24);
});

test("the labelling page shows the same passages as the sheet, and no labels", () => {
  const js = readFileSync(here("passages.js"), "utf8");
  const passages = JSON.parse(js.slice(js.indexOf("["), js.lastIndexOf("]") + 1));
  assert.deepEqual(passages.map((p) => p.id), parseCsv(readFileSync(here("kodark.csv"), "utf8")).map((r) => r.id));
  for (const p of passages) assert.deepEqual(Object.keys(p), ["nr", "id", "lang", "text"]);
});

test("CSV: semicolons or commas, quoted text with separators and line breaks, BOM", () => {
  const a = parseCsv('\ufeffnr;id;text;klar\n1;abc;"one; ""two""\nthree";x\n');
  assert.deepEqual(a, [{ nr: "1", id: "abc", text: 'one; "two"\nthree', klar: "x" }]);
  const b = parseCsv('nr,id,text,klar\r\n1,abc,"one, two",X\r\n');
  assert.deepEqual(b, [{ nr: "1", id: "abc", text: "one, two", klar: "X" }]);
});

test("kappa and comparison on small known cases", () => {
  assert.equal(kappa([[true, true], [false, false], [true, true], [false, false]]), 1);
  assert.equal(kappa([[true, false], [false, true], [true, false], [false, true]]), -1);
  const r = compare(new Map([["a", new Set(["privacy", "misuse"])], ["b", new Set()]]), new Map([["a", new Set(["privacy"])], ["b", new Set(["security"])]]));
  assert.deepEqual([r.tp, r.fp, r.fn], [1, 1, 1]);
});

test("a sheet filled in exactly like the AI majority gives kappa 1; unfinished rows are left out", () => {
  const ids = parseCsv(readFileSync(here("kodark.csv"), "utf8")).map((r) => r.id);
  const sheet = ids.map((id, i) => ({ id, done: i < 40, cats: i < 40 ? byId.get(id).labels.map((l) => l.category) : [], note: "" }));
  const r = score(sheet, test5);
  assert.equal(r.done, 40);
  assert.equal(r.pooledKappa, 1);
  assert.equal(r.disagreements.length, 0);
  assert.deepEqual([r.aiAgainstYou.fp, r.aiAgainstYou.fn], [0, 0]);
  for (const t of Object.values(r.tools)) assert.deepEqual(t.againstYou, t.againstAi);
});

test("a sheet with every label removed disagrees wherever the AI gave a label", () => {
  const ids = parseCsv(readFileSync(here("kodark.csv"), "utf8")).map((r) => r.id);
  const r = score(ids.map((id) => ({ id, done: true, cats: [], note: "" })), test5);
  assert.equal(r.done, 48);
  assert.equal(r.disagreements.length, 24);
  assert.equal(r.aiAgainstYou.tp, 0);
});
