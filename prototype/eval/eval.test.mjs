// Guards on the measured numbers. The tool is two things here: the detector
// (what a reviewer sees) and the keyword rules (an input to the detector and
// the baseline it is compared with). Floors sit just under the measurements.
// A change that moves a number has to explain itself in the pull request, and
// a change tuned on test3, test4 or test5 turns that set into development data.
import test from "node:test";
import assert from "node:assert/strict";
import { evaluate, loadSet } from "./evaluate.mjs";
import { agreement } from "./agreement.mjs";

const at = (set, options) => evaluate(loadSet(set), options).overall;

// test5: 440 passages from 28 documents that were set aside before any passage
// was read. First and only scoring of the frozen detector, 20 December 2026:
// balanced 204 right, 113 false, 82 missed (precision 0.64, recall 0.71).
// A floor for very short passages was then added (chosen on gold, heldout and
// test2); with it: 204 right, 115 false, 82 missed.
test("test5, detector at the balanced level: stays at its measurement", () => {
  const r = at("test5");
  assert.equal(r.support, 286);
  assert.ok(r.precision >= 0.63, `precision ${r.precision}`);
  assert.ok(r.recall >= 0.70, `recall ${r.recall}`);
});

test("test5, strict and broad levels: precision and recall move the way the levels say", () => {
  const strict = at("test5", { level: "strict" }), balanced = at("test5"), broad = at("test5", { level: "broad" });
  assert.ok(strict.precision >= 0.79 && strict.recall >= 0.55, JSON.stringify(strict));   // measured 0.81 / 0.56
  assert.ok(broad.precision >= 0.45 && broad.recall >= 0.78, JSON.stringify(broad));       // measured 0.46 / 0.79
  assert.ok(strict.precision > balanced.precision && balanced.precision > broad.precision);
  assert.ok(strict.recall < balanced.recall && balanced.recall < broad.recall);
});

test("test5, the random stratum alone: what a reviewer meets in a whole document", () => {
  const r = evaluate(loadSet("test5"), { keep: (p) => p.stratum === "random" });
  assert.equal(r.passages, 298);
  assert.ok(r.overall.precision >= 0.63 && r.overall.recall >= 0.66, JSON.stringify(r.overall)); // measured 0.64 / 0.67
});

// Five test5 passages have a near-identical twin among the training passages
// (two documents quoting the same law). Without them: 0.64 / 0.71, unchanged.
test("test5 without the passages that have a twin in the training set", () => {
  const r = evaluate(loadSet("test5"), { keep: (p) => !p.trainingTwin });
  assert.equal(r.passages, 435);
  assert.ok(r.overall.precision >= 0.63 && r.overall.recall >= 0.70, JSON.stringify(r.overall));
});

// The keyword rules alone, as they stood on main before the detector.
// test5 0.53 / 0.53, test3 0.48 / 0.65, test4 0.47 / 0.57.
test("keyword rules alone: the baseline numbers still reproduce", () => {
  const t5 = at("test5", { keywords: true }), t3 = at("test3", { keywords: true }), t4 = at("test4", { keywords: true });
  assert.deepEqual([t5.tp, t5.fp, t5.fn], [151, 133, 135]);
  assert.deepEqual([t3.tp, t3.fp, t3.fn], [26, 28, 14]);
  assert.deepEqual([t4.tp, t4.fp, t4.fn], [27, 30, 20]);
});

// test3 and test4: 30 hand-picked excerpts each from 17 documents, majority of
// three annotators. The detector's training documents share nothing with them.
// Their error lists were read during the diagnosis in December 2026, but no
// rule or weight was changed in response. Detector, balanced: test3 0.62 / 0.65,
// test4 0.61 / 0.60.
test("test3 and test4, detector at the balanced level: better precision than the keyword rules, recall held", () => {
  for (const [set, p, r] of [["test3", 0.61, 0.64], ["test4", 0.60, 0.59]]) {
    const d = at(set), k = at(set, { keywords: true });
    assert.ok(d.precision >= p && d.recall >= r, `${set} ${JSON.stringify(d)}`);
    assert.ok(d.precision > k.precision + 0.1, `${set}: detector ${d.precision}, keywords ${k.precision}`);
    assert.ok(d.recall >= k.recall - 0.01, `${set}: detector ${d.recall}, keywords ${k.recall}`);
  }
});

// gold, heldout and test2 were used to tune the keyword rules, round after
// round, so the keyword numbers on them are flattering (0.87 / 0.87 on gold).
// The detector never saw them in training; on them it is measured like on any
// other text, and one choice (the short-passage floor) was made with them.
test("the old development sets still load and score", () => {
  for (const [set, n] of [["gold", 54], ["heldout", 30], ["test2", 26]]) {
    const r = evaluate(loadSet(set));
    assert.equal(r.passages, n);
    assert.ok(r.overall.f1 >= 0.6, `${set} ${r.overall.f1}`);
  }
});

test("the evaluation page is built from the current data (npm run eval:page)", async () => {
  const { build } = await import("../../research/build_evaluation_page.mjs");
  const { readFileSync } = await import("node:fs");
  assert.equal(readFileSync(new URL("../evaluation.html", import.meta.url), "utf8"), build());
});

test("the README's test5 table is the measured one", async () => {
  const { readFileSync } = await import("node:fs");
  const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
  const pct = (x) => Math.round(x * 100) + "%";
  const line = (name, o) => `| ${name} | ${o.tp + o.fp} | ${o.tp} | ${o.fp} | ${o.fn} | ${pct(o.precision)} | ${pct(o.recall)} |`;
  for (const [name, options] of [["Keyword rules alone, as the tool was before", { keywords: true }], ["Detector, strict level", { level: "strict" }],
    ["Detector, balanced level (default)", {}], ["Detector, broad level", { level: "broad" }]]) {
    assert.ok(readme.includes(line(name, at("test5", options))), line(name, at("test5", options)));
  }
});

test("agreement between the three annotators recomputes as reported", () => {
  for (const [round, passages, kappa] of [["", 56, 0.93], ["test4", 30, 0.84], ["test5", 440, 0.84]]) {
    const r = agreement(round);
    assert.equal(r.annotators, 3);
    assert.equal(r.passages, passages);
    assert.ok(Math.abs(r.pooledKappa - kappa) < 0.01, `${round || "test2+test3"} pooled kappa ${r.pooledKappa}`);
  }
});
