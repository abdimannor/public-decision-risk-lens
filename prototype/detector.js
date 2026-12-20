// Public Decision Risk Lens: the learned detector.
//
// One small linear model per category. A passage is turned into the words,
// word pairs and word fragments it contains; each has a weight per category
// that was learned from labelled passages of public documents (see
// research/README.md). The weights are added up and the passage is flagged
// when the sum passes the category's threshold. Nothing else happens: no
// network, no hidden state. Because the model is a plain sum, the tool can
// always show which words pushed a passage over the line.

(function (root) {
  const CATEGORIES = ["transparency", "accountability", "discrimination", "privacy", "contestability", "human-oversight", "security", "misuse"];

  // Words with their position in the text, lower-cased.
  function tokenise(text) {
    const out = [];
    const re = /[\p{L}\p{N}]+/gu;
    let m;
    while ((m = re.exec(text)) !== null) out.push({ w: m[0].toLowerCase().normalize("NFC"), start: m.index, end: m.index + m[0].length });
    return out;
  }

  // Feature name -> indexes of the words it comes from. "w:" a word, "b:" two
  // words in a row, "c:" four letters inside a word ("_" marks the word edge,
  // so "c:_övk" would be a word starting with "övk"). Fragments let the model
  // recognise Swedish compounds and inflections it has not seen whole.
  function features(toks) {
    const f = new Map();
    const add = (name, i) => { const a = f.get(name); if (a) a.push(i); else f.set(name, [i]); };
    for (let i = 0; i < toks.length; i++) {
      const w = toks[i].w;
      add("w:" + w, i);
      if (i + 1 < toks.length) add("b:" + w + " " + toks[i + 1].w, i);
      const t = "_" + w + "_";
      for (let j = 0; j + 4 <= t.length; j++) add("c:" + t.slice(j, j + 4), i);
    }
    return f;
  }

  // model = { categories, bias[k], thresholds{level:[k]}, vocab: { name: [idf, w0..w7] } }
  // extra = [{ name, ranges }]: inputs that are not words, here the keyword
  // rules that fired ("r:privacy", 't:privacy/sv: "samkör"'), with the text
  // ranges they matched.
  // Returns the sum per category (a log-odds: 0 is even, higher is more likely
  // labelled) and, per category, how much each word contributed.
  function score(text, model, extra = []) {
    const toks = tokenise(text);
    const K = model.categories.length;
    const z = model.bias.slice();
    const contrib = Array.from({ length: K }, () => new Float64Array(toks.length));
    const hits = [];
    let norm = 0;
    const take = (name, where) => {
      const row = model.vocab[name];
      if (!row) return;
      norm += row[0] * row[0];
      hits.push([row, where]);
    };
    for (const [name, where] of features(toks)) take(name, where);
    const seen = new Set();
    for (const x of extra) {
      if (seen.has(x.name)) continue;
      seen.add(x.name);
      const where = [];
      toks.forEach((t, i) => { if ((x.ranges || []).some(([s, e]) => t.start < e && t.end > s)) where.push(i); });
      take(x.name, where);
    }
    // A passage is scaled by the total weight of what the model recognises in
    // it, but never by less than model.minNorm: a heading or a one-line
    // passage holds too little to be judged like a full paragraph, so its few
    // words are not blown up to fill the scale.
    norm = Math.max(Math.sqrt(norm), model.minNorm || 0) || 1;
    for (const [row, where] of hits) {
      const x = row[0] / norm;
      for (let k = 0; k < K; k++) {
        const c = row[k + 1] * x;
        if (!c) continue;
        z[k] += c;
        // What an input adds is shared between the words it comes from.
        const share = c / (where.length || 1);
        for (const i of where) contrib[k][i] += share;
      }
    }
    return { toks, z, contrib };
  }

  // The words that pushed a category's sum up the most, as text ranges.
  function topWords(scored, k, max = 6) {
    const c = scored.contrib[k];
    const order = [...c.keys()].filter((i) => c[i] > 0).sort((a, b) => c[b] - c[a]);
    if (!order.length) return [];
    const floor = c[order[0]] * 0.25;
    const seen = new Set();
    const out = [];
    for (const i of order) {
      if (c[i] < floor || out.length >= max) break;
      const t = scored.toks[i];
      if (seen.has(t.w)) { out.find((o) => o.word === t.w).ranges.push([t.start, t.end]); continue; }
      seen.add(t.w);
      out.push({ word: t.w, weight: c[i], ranges: [[t.start, t.end]] });
    }
    return out;
  }

  // One entry per category that passes the threshold of the chosen level
  // ("strict", "balanced" or "broad").
  function detect(text, model, level = "balanced", extra = []) {
    const th = model.thresholds[level] || model.thresholds.balanced;
    const s = score(text, model, extra);
    const out = [];
    model.categories.forEach((category, k) => {
      if (s.z[k] < th[k]) return;
      out.push({ category, score: s.z[k], threshold: th[k], words: topWords(s, k) });
    });
    return out;
  }

  const api = { CATEGORIES, tokenise, features, score, topWords, detect };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RiskLensDetector = api;
})(typeof window !== "undefined" ? window : globalThis);
