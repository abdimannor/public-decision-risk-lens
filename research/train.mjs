// Train the detector and measure it honestly on the training documents.
//
//   node research/train.mjs            cross-validation report -> research/results/cv.json
//   node research/train.mjs --export   also fit on all training passages and write prototype/model.js
//
// Cross-validation is grouped by document family: every passage is scored by a
// model that saw no passage from its own document or from a related one (an
// inquiry and the bill built on it share text). Thresholds are picked on those
// out-of-fold scores only. The test sets are never read here.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const detector = require("../prototype/detector.js");
const engine = require("../prototype/engine.js");
const CATS = detector.CATEGORIES;
const K = CATS.length;

export const CONFIG = { minDf: 3, epochs: 200, lr: 0.05, l2: 2e-5, folds: 5, kinds: "wbcrt", ruleScale: 6, posWeight: 1, ...JSON.parse(process.env.RL_CONFIG || "{}") };

export function load(path = process.env.RL_DATA || "research/data/train.json") {
  return JSON.parse(readFileSync(path, "utf8")).map((p) => ({ ...p, y: CATS.map((c) => (p.labels.includes(c) ? 1 : 0)) }));
}

// "r:" and "t:" features say which keyword rules fired: the old engine's
// judgement becomes one more input the model can weigh.
export function featureNames(text, kinds = CONFIG.kinds) {
  const names = [...detector.features(detector.tokenise(text)).keys()].filter((n) => kinds.includes(n[0]));
  if (kinds.includes("r")) {
    for (const f of engine.keywordFlags([{ index: 1, text }])) {
      names.push("r:" + f.category);
      if (kinds.includes("t")) names.push("t:" + f.rule.split(" (")[0]);
    }
  }
  return [...new Set(names)];
}

export function buildVocab(lists, minDf) {
  const df = new Map();
  for (const l of lists) for (const f of l) df.set(f, (df.get(f) || 0) + 1);
  const names = [...df.keys()].filter((n) => df.get(n) >= minDf).sort();
  const idf = names.map((n) => (Math.log((1 + lists.length) / (1 + df.get(n))) + 1) * (n[0] === "r" || n[0] === "t" ? CONFIG.ruleScale || 1 : 1));
  return { names, idf, index: new Map(names.map((n, i) => [n, i])) };
}

// Sparse row: feature indexes and idf values scaled to unit length. With
// minNorm (used when scoring, not when fitting) a passage that holds very
// little is scaled as if it held minNorm, so a heading is not blown up to
// weigh as much as a paragraph.
export function vectorise(list, vocab, minNorm = 0) {
  const idx = [];
  for (const f of list) { const i = vocab.index.get(f); if (i !== undefined) idx.push(i); }
  let norm = 0;
  for (const i of idx) norm += vocab.idf[i] ** 2;
  norm = Math.max(Math.sqrt(norm), minNorm) || 1;
  return { idx: Int32Array.from(idx), val: Float64Array.from(idx, (i) => vocab.idf[i] / norm), norm };
}

const sigmoid = (z) => 1 / (1 + Math.exp(-z));

// Logistic regression for all categories at once, full-batch Adam from zero
// weights. No randomness, so the same data always gives the same model.
export function fit(X, Y, nFeat, { epochs, lr, l2, posWeight }) {
  const n = X.length;
  const W = new Float64Array(K * nFeat), b = new Float64Array(K);
  // Start each category at its base rate, so a passage the model knows nothing
  // about scores as unlikely instead of as a coin toss.
  for (let k = 0; k < K; k++) {
    const pos = Y.reduce((a, y) => a + y[k], 0);
    b[k] = Math.log((pos + 1) / (n - pos + 1));
  }
  const mW = new Float64Array(K * nFeat), vW = new Float64Array(K * nFeat), mb = new Float64Array(K), vb = new Float64Array(K);
  const G = new Float64Array(K * nFeat), gb = new Float64Array(K);
  const B1 = 0.9, B2 = 0.999, EPS = 1e-8;
  for (let e = 1; e <= epochs; e++) {
    G.fill(0); gb.fill(0);
    for (let i = 0; i < n; i++) {
      const { idx, val } = X[i];
      for (let k = 0; k < K; k++) {
        const off = k * nFeat;
        let z = b[k];
        for (let j = 0; j < idx.length; j++) z += W[off + idx[j]] * val[j];
        const y = Y[i][k];
        const g = (sigmoid(z) - y) * (y ? posWeight : 1) / n;
        for (let j = 0; j < idx.length; j++) G[off + idx[j]] += g * val[j];
        gb[k] += g;
      }
    }
    const c1 = 1 - B1 ** e, c2 = 1 - B2 ** e;
    for (let j = 0; j < W.length; j++) {
      const g = G[j] + l2 * W[j];
      mW[j] = B1 * mW[j] + (1 - B1) * g; vW[j] = B2 * vW[j] + (1 - B2) * g * g;
      W[j] -= lr * (mW[j] / c1) / (Math.sqrt(vW[j] / c2) + EPS);
    }
    for (let k = 0; k < K; k++) {
      mb[k] = B1 * mb[k] + (1 - B1) * gb[k]; vb[k] = B2 * vb[k] + (1 - B2) * gb[k] ** 2;
      b[k] -= lr * (mb[k] / c1) / (Math.sqrt(vb[k] / c2) + EPS);
    }
  }
  return { W, b, nFeat };
}

export function logits(model, x) {
  const z = Array.from(model.b);
  for (let k = 0; k < K; k++) {
    const off = k * model.nFeat;
    for (let j = 0; j < x.idx.length; j++) z[k] += model.W[off + x.idx[j]] * x.val[j];
  }
  return z;
}

export function trainOn(rows, config = CONFIG) {
  const lists = rows.map((r) => featureNames(r.text, config.kinds));
  const vocab = buildVocab(lists, config.minDf);
  const X = lists.map((l) => vectorise(l, vocab));
  const model = fit(X, rows.map((r) => r.y), vocab.names.length, config);
  // The floor is the 5th percentile of the training passages' own scale. The
  // training passages are full paragraphs; anything thinner than nearly all of
  // them is treated as that thin and no thinner. (Chosen on the old
  // development sets gold, heldout and test2, where headings were over-read.)
  const norms = X.map((x) => x.norm).sort((a, b) => a - b);
  return { vocab, model, config, minNorm: norms[Math.floor(norms.length * 0.05)] };
}
export function scoreWith(trained, text) {
  return logits(trained.model, vectorise(featureNames(text, trained.config.kinds), trained.vocab, trained.minNorm));
}

// Families are dealt into folds in a fixed order, largest first, so folds are even.
export function foldOf(rows, folds) {
  const size = new Map();
  for (const r of rows) size.set(r.family, (size.get(r.family) || 0) + 1);
  const load = new Array(folds).fill(0), where = new Map();
  for (const [fam, n] of [...size].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))) {
    const f = load.indexOf(Math.min(...load));
    where.set(fam, f); load[f] += n;
  }
  return rows.map((r) => where.get(r.family));
}

export function crossValidate(rows, config = CONFIG) {
  const fold = foldOf(rows, config.folds);
  const Z = new Array(rows.length);
  for (let f = 0; f < config.folds; f++) {
    const trained = trainOn(rows.filter((_, i) => fold[i] !== f), config);
    rows.forEach((r, i) => { if (fold[i] === f) Z[i] = scoreWith(trained, r.text); });
  }
  return Z;
}

export function prf(tp, fp, fn) {
  const precision = tp + fp ? tp / (tp + fp) : null, recall = tp + fn ? tp / (tp + fn) : null;
  const f1 = 2 * tp + fp + fn ? (2 * tp) / (2 * tp + fp + fn) : null;
  return { tp, fp, fn, support: tp + fn, precision, recall, f1 };
}
// pred(i, k) -> true when passage i is flagged for category k.
export function evaluate(rows, pred, keep = () => true) {
  const per = CATS.map(() => [0, 0, 0]);
  rows.forEach((r, i) => {
    if (!keep(r)) return;
    for (let k = 0; k < K; k++) {
      const p = pred(i, k), y = r.y[k];
      if (p && y) per[k][0]++; else if (p) per[k][1]++; else if (y) per[k][2]++;
    }
  });
  const sum = per.reduce((a, c) => a.map((v, j) => v + c[j]), [0, 0, 0]);
  return { overall: prf(...sum), perCategory: Object.fromEntries(CATS.map((c, k) => [c, prf(...per[k])])) };
}

// Thresholds per category from out-of-fold scores. Each level maximises an
// F-score: "strict" weighs precision double (F0.5), "balanced" weighs both the
// same (F1), "broad" weighs recall double (F2).
const BETA = { strict: 0.5, balanced: 1, broad: 2 };
export function pickThresholds(rows, Z) {
  const out = { strict: [], balanced: [], broad: [] };
  for (let k = 0; k < K; k++) {
    const pairs = rows.map((r, i) => [Z[i][k], r.y[k]]).sort((a, b) => b[0] - a[0]);
    const pos = pairs.reduce((a, p) => a + p[1], 0);
    const best = Object.fromEntries(Object.keys(BETA).map((l) => [l, { f: -1, t: 0 }]));
    let tp = 0;
    for (let i = 0; i < pairs.length; i++) {
      tp += pairs[i][1];
      if (i + 1 < pairs.length && pairs[i + 1][0] === pairs[i][0]) continue;
      const fp = i + 1 - tp, fn = pos - tp;
      const t = i + 1 < pairs.length ? (pairs[i][0] + pairs[i + 1][0]) / 2 : pairs[i][0] - 1e-6;
      for (const [level, beta] of Object.entries(BETA)) {
        const f = ((1 + beta * beta) * tp) / ((1 + beta * beta) * tp + beta * beta * fn + fp);
        if (f > best[level].f) best[level] = { f, t };
      }
    }
    for (const level of Object.keys(BETA)) out[level].push(best[level].t);
  }
  return out;
}

export function rulePredictions(rows) {
  return rows.map((r) => {
    const got = new Set(engine.keywordFlags([{ index: 1, text: r.text }]).map((f) => f.category));
    return CATS.map((c) => got.has(c));
  });
}

const round = (x, d = 3) => (x === null ? null : Math.round(x * 10 ** d) / 10 ** d);
const tidy = (e) => JSON.parse(JSON.stringify(e, (k, v) => (typeof v === "number" && !Number.isInteger(v) ? round(v) : v)));
const line = (name, e) => `${name.padEnd(34)} P ${String(Math.round(e.overall.precision * 100)).padStart(3)}%  R ${String(Math.round(e.overall.recall * 100)).padStart(3)}%  F1 ${String(Math.round(e.overall.f1 * 100)).padStart(3)}%  (${e.overall.tp} right, ${e.overall.fp} false, ${e.overall.fn} missed)`;

if (process.argv[1] && process.argv[1].endsWith("train.mjs")) {
  const rows = load();
  const t0 = Date.now();
  console.log(`${rows.length} passages, ${new Set(rows.map((r) => r.doc)).size} documents, ${new Set(rows.map((r) => r.family)).size} families. Config ${JSON.stringify(CONFIG)}`);
  const Z = crossValidate(rows);
  const th = pickThresholds(rows, Z);
  const rules = rulePredictions(rows);
  const report = { config: CONFIG, passages: rows.length, thresholds: tidy(th), rules: tidy(evaluate(rows, (i, k) => rules[i][k])) };
  console.log(line("Keyword rules (main)", report.rules));
  for (const level of ["strict", "balanced", "broad"]) {
    report[level] = tidy(evaluate(rows, (i, k) => Z[i][k] >= th[level][k]));
    console.log(line(`Model, ${level}`, report[level]));
  }
  for (const [name, keep] of [["random passages only", (r) => r.stratum === "random"], ["Swedish", (r) => r.lang === "sv"], ["English", (r) => r.lang === "en"]]) {
    report[name] = { rules: tidy(evaluate(rows, (i, k) => rules[i][k], keep)), model: tidy(evaluate(rows, (i, k) => Z[i][k] >= th.balanced[k], keep)) };
    console.log(line(`  ${name}: rules`, report[name].rules)); console.log(line(`  ${name}: model`, report[name].model));
  }
  console.log("\nper category, balanced (model | rules):");
  for (const c of CATS) {
    const m = report.balanced.perCategory[c], r = report.rules.perCategory[c];
    const f = (x) => `P ${Math.round((x.precision ?? 0) * 100)}% R ${Math.round((x.recall ?? 0) * 100)}% F1 ${Math.round((x.f1 ?? 0) * 100)}%`;
    console.log(`  ${c.padEnd(16)} n=${String(m.support).padStart(4)}  ${f(m).padEnd(24)} | ${f(r)}`);
  }
  // Learning curve: how much do more labelled passages help?
  if (process.argv.includes("--curve")) {
    report.curve = [];
    const order = [...rows.keys()].sort((a, b) => (rows[a].id < rows[b].id ? -1 : 1)); // ids are hashes: a fixed shuffle
    for (const share of [0.125, 0.25, 0.5, 1]) {
      const subset = order.slice(0, Math.round(rows.length * share)).map((i) => rows[i]);
      const Zs = crossValidate(subset), ths = pickThresholds(subset, Zs);
      const e = evaluate(subset, (i, k) => Zs[i][k] >= ths.balanced[k]);
      report.curve.push({ passages: subset.length, f1: round(e.overall.f1), precision: round(e.overall.precision), recall: round(e.overall.recall) });
      console.log(line(`  curve, ${subset.length} passages`, e));
    }
  }
  mkdirSync("research/results", { recursive: true });
  if (!process.env.RL_CONFIG) writeFileSync("research/results/cv.json", JSON.stringify(report, null, 1) + "\n");
  if (process.argv.includes("--export")) {
    const trained = trainOn(rows);
    const { vocab, model } = trained;
    const table = {};
    vocab.names.forEach((n, j) => { table[n] = [round(vocab.idf[j]), ...CATS.map((_, k) => round(model.W[k * model.nFeat + j], 3))]; });
    const out = {
      format: "risk-lens-model", version: 1, trained: new Date().toISOString().slice(0, 10),
      note: "Linear model per category, trained on passages from public documents labelled by AI annotators. See research/README.md.",
      passages: rows.length, documents: new Set(rows.map((r) => r.doc)).size,
      categories: CATS, bias: Array.from(model.b, (v) => round(v)), minNorm: round(trained.minNorm), thresholds: tidy(th),
      // How the flags did in cross-validation on the training documents, per level and category.
      crossValidation: Object.fromEntries(["strict", "balanced", "broad"].map((l) => [l, Object.fromEntries(CATS.map((c) => {
        const m = report[l].perCategory[c];
        return [c, { flags: m.tp + m.fp, right: m.tp, labelled: m.support }];
      }))])),
      vocab: table,
    };
    writeFileSync("prototype/model.js", "// Generated by research/train.mjs. Do not edit by hand.\n(function (root) {\n  const model = " + JSON.stringify(out) +
      ";\n  if (typeof module !== \"undefined\" && module.exports) module.exports = model;\n  else root.RiskLensModel = model;\n})(typeof window !== \"undefined\" ? window : globalThis);\n");
    console.log(`wrote prototype/model.js: ${vocab.names.length} features`);
  }
  console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
