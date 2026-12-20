// Checks on the training code. Run with npm test.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { load, foldOf, fit, vectorise, buildVocab, logits, pickThresholds, trainOn, scoreWith } from "./train.mjs";
const require = createRequire(import.meta.url);
const engine = require("../prototype/engine.js");
const detector = require("../prototype/detector.js");
const model = require("../prototype/model.js");

const rows = load();

test("no training passage comes from a test5 document or from a document related to one", () => {
  const test5 = JSON.parse(JSON.stringify(require("../prototype/eval/test5.json")));
  const testDocs = new Set(test5.passages.map((p) => p.doc));
  const testFamilies = new Set(Object.values(test5.documents).map((d) => d.family));
  for (const r of rows) {
    assert.ok(!testDocs.has(r.doc), r.doc);
    assert.ok(!testFamilies.has(r.family), r.family);
  }
  // Different documents quote the same laws, so a few passages have a twin
  // in the training set. They are marked, and they are few.
  const texts = new Set(rows.map((r) => r.text));
  const twins = test5.passages.filter((p) => p.trainingTwin);
  assert.ok(test5.passages.filter((p) => texts.has(p.text)).every((p) => p.trainingTwin), "every verbatim repeat is marked");
  assert.equal(twins.length, 5);
});

test("cross-validation folds keep a document family together", () => {
  const fold = foldOf(rows, 5);
  const seen = new Map();
  rows.forEach((r, i) => {
    if (seen.has(r.family)) assert.equal(seen.get(r.family), fold[i], r.family);
    seen.set(r.family, fold[i]);
  });
  assert.equal(new Set(fold).size, 5);
});

test("fitting is deterministic and learns a separable toy problem", () => {
  const lists = [["w:a"], ["w:a", "w:c"], ["w:b"], ["w:b", "w:c"]];
  const vocab = buildVocab(lists, 1);
  const X = lists.map((l) => vectorise(l, vocab));
  const Y = [[1, 0, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]];
  const options = { epochs: 200, lr: 0.05, l2: 2e-5, posWeight: 1 };
  const a = fit(X, Y, vocab.names.length, options), b = fit(X, Y, vocab.names.length, options);
  assert.deepEqual([...a.W], [...b.W]);
  assert.ok(logits(a, X[0])[0] > 0 && logits(a, X[2])[0] < 0);
});

test("thresholds: strict is the highest, broad the lowest", () => {
  const Z = rows.slice(0, 400).map((r, i) => r.y.map((y, k) => y * 2 + ((i * 7 + k * 3) % 10) / 5 - 1));
  const th = pickThresholds(rows.slice(0, 400), Z);
  for (let k = 0; k < 8; k++) assert.ok(th.strict[k] >= th.balanced[k] && th.balanced[k] >= th.broad[k]);
});

test("the shipped model is what the training code produces from the committed data", { timeout: 120000 }, () => {
  const trained = trainOn(rows);
  assert.equal(Object.keys(model.vocab).length, trained.vocab.names.length);
  assert.equal(model.passages, rows.length);
  let worst = 0;
  for (const r of rows.filter((_, i) => i % 40 === 0)) {
    const expected = scoreWith(trained, r.text);
    const kw = engine.keywordFlags([{ index: 1, text: r.text }]);
    const extra = kw.flatMap((f) => [{ name: "r:" + f.category, ranges: f.ranges }, { name: "t:" + f.rule.split(" (")[0], ranges: f.ranges }]);
    const got = detector.score(r.text, model, extra).z;
    for (let k = 0; k < 8; k++) worst = Math.max(worst, Math.abs(expected[k] - got[k]));
  }
  // The shipped weights are rounded to three decimals, hence the small tolerance.
  assert.ok(worst < 0.01, `largest difference ${worst}`);
});
