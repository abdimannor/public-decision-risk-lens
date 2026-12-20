// Run with: node --test prototype/
// findFlags below is the keyword matcher (engine.keywordFlags): the tests in
// this file up to "Learned detector" pin its behaviour, because the detector
// takes the keyword hits as input. The detector's own tests are at the end.
const test = require("node:test");
const assert = require("node:assert/strict");
const { splitPassages, keywordFlags: findFlags, findAbsences, analyse } = require("./engine.js");

test("splits paragraphs into numbered passages", () => {
  const p = splitPassages("First paragraph.\r\n\r\nSecond\nparagraph.\n\n\n");
  assert.equal(p.length, 2);
  assert.deepEqual(p[1], { index: 2, text: "Second paragraph." });
});

test("splits very long paragraphs into sentences", () => {
  const long = Array.from({ length: 20 }, (_, i) => `Sentence number ${i} is here.`).join(" ");
  const p = splitPassages(long, 100);
  assert.ok(p.length > 1);
  assert.ok(p.every((x) => x.text.length <= 100));
});

test("flags English and Swedish terms with passage, category and rule", () => {
  const flags = findFlags(splitPassages("The agency explains its automated decision.\n\nBeslutet kan överklagas."));
  const auto = flags.find((f) => f.rule.includes('"automated decision"'));
  assert.equal(auto.passageIndex, 1);
  assert.equal(auto.category, "transparency");
  assert.equal(auto.matchedTerm, "automated decision");
  const sv = flags.find((f) => f.category === "contestability");
  assert.equal(sv.passageIndex, 2);
  assert.equal(sv.matchedTerm, "överklagas");
});

test("matches at word start only and ignores case", () => {
  // Profiling needs a group or protected-ground cue since the precision round.
  const flags = findFlags(splitPassages("PROFILING by ethnic group is used. Remodel the office."));
  assert.ok(flags.some((f) => f.matchedTerm === "PROFILING"));
  assert.ok(!flags.some((f) => f.rule.includes('"model"')), "'model' inside 'Remodel' must not match");
});

test("reports absence as 'not found in this text', not as a finding", () => {
  const abs = findAbsences(splitPassages("The system assigns a risk score."));
  const ids = abs.map((a) => a.id);
  assert.ok(ids.includes("absence-contestability"));
  assert.ok(ids.includes("absence-human-oversight"));
  assert.ok(abs.every((a) => a.status === "not found in this text" && a.type === "absence"));
});

test("no absence note when the topic is mentioned", () => {
  const abs = findAbsences(splitPassages("A caseworker reviews each case. Decisions can be appealed."));
  const ids = abs.map((a) => a.id);
  assert.ok(!ids.includes("absence-contestability"));
  assert.ok(!ids.includes("absence-human-oversight"));
});

test("empty input returns no passages and no flags", () => {
  const r = analyse("   ");
  assert.equal(r.passages.length, 0);
  assert.equal(r.flags.length, 0);
});

test("flags never contain a verdict, a severity or a risk level", () => {
  const { flags } = analyse("Personal data about health is combined with the housing register and kept for ten years.");
  assert.ok(flags.length > 0);
  for (const f of flags) {
    assert.deepEqual(Object.keys(f).sort(), ["category", "id", "level", "listedTerms", "matchedTerm", "passageIndex", "ranges", "rule", "source", "sum", "threshold", "words"]);
    assert.equal(f.source, "model");
  }
  const reviewer = analyse("A scorecard is used.", [{ term: "scorecard", category: "transparency" }]).flags.filter((f) => f.source === "reviewer");
  assert.equal(reviewer.length, 1);
  for (const f of [...flags, ...reviewer]) for (const k of Object.keys(f)) assert.ok(!/score$|verdict|severity|risk/i.test(k), k);
});

test("analysePages keeps page numbers and runs passage numbers on", () => {
  const { analysePages } = require("./engine.js");
  const r = analysePages([
    { page: 1, text: "Intro paragraph.\n\nThe vendor runs an algorithm." },
    { page: 2, text: "Personal data about applicants, including health data, is shared with the supplier and stored for five years." }
  ]);
  assert.deepEqual(r.passages.map((p) => [p.index, p.page]), [[1, 1], [2, 1], [3, 2]]);
  const onPage2 = r.flags.filter((f) => f.passageIndex === 3);
  assert.ok(onPage2.length > 0);
});

test("highlight ranges cover the whole English word, not only the pattern stem", () => {
  const text = "The board is prioritising cases with a scoring model.";
  const flags = findFlags(splitPassages(text), [
    { id: "t", patterns: { en: ["prioritis"] } }
  ]);
  assert.equal(flags.length, 1);
  const [s, e] = flags[0].ranges[0];
  assert.equal(text.slice(s, e), "prioritising");
  assert.equal(flags[0].matchedTerm, "prioritising");
  assert.ok(flags[0].rule.includes('"prioritis"'));
});

test("highlight ranges cover the whole Swedish inflected word with åäö", () => {
  const text = "Beslutet kan överklagas till förvaltningsrätten.";
  const flags = findFlags(splitPassages(text), [
    { id: "t", patterns: { sv: ["överklag", "förvaltningsrätt"] } }
  ]);
  assert.deepEqual(flags.map((f) => f.matchedTerm), ["överklagas", "förvaltningsrätten"]);
  for (const f of flags) {
    const [s, e] = f.ranges[0];
    assert.equal(text.slice(s, e), f.matchedTerm);
  }
});

test("a pattern ending in a space or punctuation is not extended into the next word", () => {
  const { extendToWordEnd } = require("./engine.js");
  assert.equal(extendToWordEnd("risk score here", 5), 5);
  assert.equal(extendToWordEnd("risk score here", 3), 4);
});

// Reviewer-defined rules
const E = require("./engine.js");

test("engine applies reviewer-defined rules and marks them", () => {
  const rules = [{ term: "eligibility score", category: "discrimination", question: "Who set the threshold?" }];
  const r = E.analyse("The eligibility scores are computed weekly.", rules);
  const f = r.flags.find((x) => x.source === "reviewer");
  assert.ok(f);
  assert.equal(f.matchedTerm, "eligibility scores");
  assert.equal(f.category, "discrimination");
  assert.equal(f.question, "Who set the threshold?");
  assert.match(f.rule, /^reviewer-added\/discrimination: "eligibility score"/);
  assert.ok(r.flags.filter((x) => x.source !== "reviewer").every((x) => x.source === "model"));
});

test("reviewer rules are validated and de-duplicated", () => {
  const rules = E.normaliseRules([
    { term: "  X-ray ", category: "privacy" },
    { term: "x-ray", category: "privacy" },
    { term: "", category: "privacy" },
    { term: "foo", category: "no-such-category" },
    null
  ]);
  assert.deepEqual(rules, [{ term: "X-ray", category: "privacy", question: "" }]);
});

test("rule packs round-trip and reject malformed input", () => {
  const pack = E.rulePack([{ term: "scorecard", category: "transparency", question: "Is it published?" }]);
  assert.equal(pack.format, "risk-lens-rule-pack");
  assert.deepEqual(E.parseRulePack(JSON.parse(JSON.stringify(pack))), pack.rules);
  assert.throws(() => E.parseRulePack({ nope: 1 }));
});

test("compareVersions sorts flags into appeared, disappeared and persisted", () => {
  const rules = [{ term: "algorithm", category: "transparency" }, { term: "appeal", category: "contestability" }, { term: "retention", category: "privacy" }];
  const a = E.analyse("The agency uses an algorithm, explained online, to rank applications.\n\nThere is no appeal.", rules);
  const b = E.analyse("The agency uses an algorithm, explained online, to rank all applications.\n\nData is kept with a retention period of one year.", rules);
  const c = E.compareVersions(a, b);
  assert.ok(c.persisted.some((x) => x.b.matchedTerm === "algorithm"));
  assert.ok(c.disappeared.some((x) => x.a.matchedTerm === "appeal"));
  assert.ok(c.appeared.some((x) => x.b.matchedTerm === "retention"));
  assert.equal(c.persisted.length + c.appeared.length, b.flags.length);
  assert.equal(c.persisted.length + c.disappeared.length, a.flags.length);
});

test("compareVersions does not pair the same rule across unrelated passages", () => {
  const a = E.analyse("Officers monitor the queue in the north office every morning.");
  const b = E.analyse("Completely different wording: we monitor nothing about anyone.");
  const c = E.compareVersions(a, b);
  assert.equal(c.persisted.length, 0);
});

test("explainFlag gives rule, context, category and related absence checks", () => {
  const r = E.analyse("Short intro. The tool uses an algorithm to decide. Reasons are given.", [{ term: "algorithm", category: "transparency" }]);
  const f = r.flags.find((x) => x.source === "reviewer");
  const x = E.explainFlag(f, r);
  assert.equal(x.pattern, "algorithm");
  assert.equal(x.context.match, "algorithm");
  assert.ok(x.context.before.endsWith("uses an "));
  assert.equal(x.category.id, "transparency");
  assert.ok(x.category.question.length > 0);
  assert.ok(x.relatedAbsenceChecks.length >= 1);
  assert.equal(x.relatedAbsenceChecks[0].status, "not found in this text");
});

test("Swedish inflections of automatiserad are matched", () => {
  for (const s of ["Beslutet fattas automatiserat och motiveras inte för handläggaren.", "Automatiserade beslut används utan mänsklig granskning, utan förklaring.", "Ärendet automatiseras och beslutet fattas utan handläggare och utan insyn."]) {
    const cats = findFlags(splitPassages(s)).map((f) => f.category);
    assert.ok(cats.includes("transparency") && cats.includes("human-oversight"), s);
  }
});

test("a bare mention of automation, profiling or GDPR is context, not a flag", () => {
  const cats = findFlags(splitPassages("Ärendehanteringen automatiseras. The GDPR covers profiling.")).map((f) => f.category);
  for (const c of ["transparency", "human-oversight", "discrimination", "privacy"]) assert.ok(!cats.includes(c), c);
  const rule = findFlags(splitPassages("Profiling may disadvantage an ethnic group.")).find((f) => f.category === "discrimination").rule;
  assert.match(rule, /context cue "ethnic"/);
});

test("a negated term is not flagged, a later negation does not hide it", () => {
  assert.ok(!findFlags(splitPassages("Beslutet fattas inte automatiserat.")).some((f) => f.category === "transparency"));
  // "not fully automated" means partly automated: the hedge keeps the flag.
  assert.ok(findFlags(splitPassages("The decision is not fully automated by any algorithm.")).some((f) => f.rule.includes('"fully automated"')));
  assert.ok(findFlags(splitPassages("An algorithm is used and explained, which is not ideal.")).some((f) => f.rule.includes('"algorithm"')));
  assert.ok(findFlags(splitPassages("It runs without human review.")).some((f) => f.rule.includes('"without human"')));
  // A negated safeguard is still a reason to look closer.
  assert.ok(findFlags(splitPassages("There is no appeal.")).some((f) => f.category === "contestability"));
  assert.ok(findFlags(splitPassages("Ingen handläggare granskar, beslutet kan inte överklagas.")).some((f) => f.category === "contestability"));
});

test("a hedge after the negation keeps the flag (partial automation is still automation)", () => {
  const cats = (s) => findFlags(splitPassages(s)).map((f) => f.category);
  const a = cats("Beslut fattas inte alltid automatiserat, och handläggaren kan inte förklara dem.");
  assert.ok(a.includes("transparency") && a.includes("human-oversight"), a.join());
  assert.ok(cats("Beslutet fattas inte helt automatiserat, men ofta, utan insyn.").length > 0);
  assert.ok(cats("Decisions are no longer fully automated except in simple cases.").length > 0);
});

test("\"no\" before a number or a dot is an abbreviation, not a negation", () => {
  assert.ok(findFlags(splitPassages("Regulation no 2016 algorithm explanation")).some((f) => f.rule.includes('"algorithm"')));
  assert.ok(findFlags(splitPassages("Regulation No. 5 algorithm explanation")).some((f) => f.rule.includes('"algorithm"')));
});

test("negated safeguards stay flagged after the hedge fix", () => {
  const has = (s, c) => findFlags(splitPassages(s)).some((f) => f.category === c);
  assert.ok(has("There is no human review.", "human-oversight"));
  assert.ok(has("Det sker utan mänsklig granskning.", "human-oversight"));
  assert.ok(has("There is no appeal.", "contestability"));
  assert.ok(has("Beslutet kan inte överklagas.", "contestability"));
  // A plain negation still hides the risk term.
  assert.ok(!has("Beslutet fattas inte automatiserat.", "transparency"));
});

// Context signal (docs/annotation-guide.md, bare mentions): a passage that
// only mentions automation or AI gets a neutral "mentions-automation" signal,
// which is not a flag, and no transparency or human-oversight flag.
test("a bare mention of automation is a context signal, not a risk flag", () => {
  const r = analyse("Beslut kan fattas automatiserat.\n\nThe council uses a machine learning model to sort applications.");
  assert.deepEqual(r.context.map((c) => [c.passageIndex, c.id]), [[1, "mentions-automation"], [2, "mentions-automation"]]);
  const cats = r.flags.map((f) => f.category);
  assert.ok(!cats.includes("transparency"), cats.join());
  assert.ok(!cats.includes("human-oversight"), cats.join());
  assert.ok(r.flags.every((f) => f.type !== "context"));
});

test("automation with an oversight or information cue still flags", () => {
  const r = analyse("Beslut fattas automatiserat utan att en handläggare granskar dem.\n\nApplicants are informed that an algorithm ranked them.");
  const by = (i) => r.flags.filter((f) => f.passageIndex === i).map((f) => f.category);
  assert.ok(by(1).includes("human-oversight"));
  assert.ok(by(2).includes("transparency"));
  assert.equal(r.context.length, 2);
});

test("context signal does not fire on words that merely start with ai", () => {
  const r = analyse("The aim is to aid applicants.");
  assert.equal(r.context.length, 0);
});

test("an automated decision that people are not told the reasons for is a transparency flag, not just context", () => {
  for (const s of ["Decisions are made by an algorithm and applicants are not told why.", "Beslutet fattas av en algoritm och den sökande får inte veta varför."]) {
    assert.ok(findFlags(splitPassages(s)).some((f) => f.category === "transparency"), s);
  }
});

// Round 4: human oversight and accountability. Invented sentences only.
function catsOf(text) { return findFlags(splitPassages(text)).map((f) => f.category); }

test("human oversight fires when no person examines the case", () => {
  for (const s of [
    "Ansökningar om bidraget avgörs utan handläggare.",
    "Det görs ingen manuell kontroll av besluten om avgift.",
    "Nämnden har inte gjort någon individuell prövning av varje elev.",
    "No human looks at the refusal before it is sent.",
    "Each permit is checked case-by-case by the licensing team.",
    "The scheme keeps a human in the loop for every rejection.",
    "Matches must be confirmed by two natural persons before action is taken."
  ]) assert.ok(catsOf(s).includes("human-oversight"), s);
});

test("a caseworker or regulator named without review is not human oversight", () => {
  assert.ok(!catsOf("Kontakta din handläggare om du har frågor om ansökan.").includes("human-oversight"));
  assert.ok(!catsOf("The ministry has oversight of the housing sector budget.").includes("human-oversight"));
  assert.ok(!catsOf("A natural person may request a copy of the record.").includes("human-oversight"));
});

test("accountability needs responsibility that is unclear, shared or contested", () => {
  for (const s of [
    "Det är oklart vem som bär ansvaret när modellen ger fel svar.",
    "Ansvarsfördelningen mellan kommunen och bolaget är inte reglerad.",
    "It is not clear who is responsible when the score is wrong.",
    "The provider builds the logging and the deployer must keep it running.",
    "Ledamoten får reservera sig mot beslutet."
  ]) assert.ok(catsOf(s).includes("accountability"), s);
});

test("a body named as responsible, or responsible use, is not an accountability flag", () => {
  for (const s of [
    "Socialnämnden är ansvarig för verksamheten.",
    "Vi vill använda tekniken på ett ansvarsfullt sätt.",
    "The parks board is responsible for the summer programme."
  ]) assert.ok(!catsOf(s).includes("accountability"), s);
});

// ---------------------------------------------------------------------------
// Learned detector (detector.js with the weights in model.js)
const D = require("./detector.js");
const MODEL = require("./model.js");

test("the model file has one weight per category for every input, and ordered thresholds", () => {
  assert.deepEqual(MODEL.categories, D.CATEGORIES);
  assert.equal(MODEL.bias.length, 8);
  for (const row of Object.values(MODEL.vocab)) assert.equal(row.length, 9);
  for (let k = 0; k < 8; k++) {
    assert.ok(MODEL.thresholds.strict[k] >= MODEL.thresholds.balanced[k], MODEL.categories[k]);
    assert.ok(MODEL.thresholds.balanced[k] >= MODEL.thresholds.broad[k], MODEL.categories[k]);
    // A passage the model knows nothing about sits at the bias and is never flagged.
    assert.ok(MODEL.bias[k] < MODEL.thresholds.broad[k], MODEL.categories[k]);
  }
});

test("inputs: words, word pairs, four-letter fragments inside words", () => {
  const f = D.features(D.tokenise("Beslutet överklagas"));
  assert.deepEqual(f.get("w:beslutet"), [0]);
  assert.deepEqual(f.get("b:beslutet överklagas"), [0]);
  assert.ok(f.has("c:_bes") && f.has("c:tet_") && f.has("c:klag"));
  assert.ok(![...f.keys()].some((x) => x.startsWith("c:") && x.includes(" ")), "fragments never cross words");
});

test("the sum is the bias plus what the words add, and nothing else", () => {
  const text = "Kommunen samkör personuppgifter om hälsa med uppgifter från socialregistret.";
  const s = D.score(text, MODEL);
  for (let k = 0; k < 8; k++) {
    const fromWords = s.contrib[k].reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(MODEL.bias[k] + fromWords - s.z[k]) < 1e-9);
  }
  assert.deepEqual(D.score(text, MODEL).z, s.z, "same text, same sums");
});

test("text the model has never seen words of is not flagged at any level", () => {
  for (const level of E.LEVELS) {
    assert.equal(E.analyse("Qwfp zxcv jklö.\n\nLorem ipsum dolor sit amet.\n\n12345 67890", [], level).flags.length, 0, level);
  }
});

test("everyday passages with no concern are left alone at the balanced level", () => {
  const r = E.analyse("Mötet hålls på tisdag klockan tio i kommunhuset.\n\nThe committee had lunch and the weather was fine.\n\nOmröstning");
  assert.deepEqual(r.flags, []);
});

test("clear passages are flagged with the category a reviewer would expect", () => {
  const has = (text, cat) => E.analyse(text).flags.some((f) => f.category === cat);
  assert.ok(has("Kommunen samkör personuppgifter om hälsa från socialregistret med Försäkringskassans register och lagrar dem i tio år.", "privacy"));
  assert.ok(has("Personal data about applicants, including health data, is shared with the supplier and stored for five years.", "privacy"));
  assert.ok(has("Beslut om bistånd fattas automatiskt utan att någon handläggare granskar ärendet.", "human-oversight"));
  assert.ok(has("Beslutet kan inte överklagas och den enskilde får ingen motivering.", "contestability"));
  assert.ok(has("The model may discriminate against applicants on the basis of ethnicity, gender or disability.", "discrimination"));
});

test("a stricter level never flags something a broader level leaves out", () => {
  require("./sample.js");
  const text = globalThis.RiskLensSample.text;
  const ids = (level) => new Set(E.analyse(text, [], level).flags.map((f) => f.id));
  const strict = ids("strict"), balanced = ids("balanced"), broad = ids("broad");
  for (const id of strict) assert.ok(balanced.has(id), id);
  for (const id of balanced) assert.ok(broad.has(id), id);
  assert.ok(strict.size < broad.size);
});

test("a detector flag carries its sum, its threshold and the words that weighed most", () => {
  const text = "Beslutet kan inte överklagas och den enskilde får ingen motivering.";
  const r = E.analyse(text);
  const f = r.flags.find((x) => x.category === "contestability");
  assert.equal(f.id, "p1-contestability-model");
  assert.ok(f.sum >= f.threshold);
  assert.ok(f.words.includes("överklagas"));
  assert.ok(f.listedTerms.includes("överklagas"), "keyword terms found in the passage are listed");
  for (const [s, e] of f.ranges) assert.ok(f.words.includes(text.slice(s, e).toLowerCase()));
  assert.match(f.rule, /^model\/contestability: sum -?\d+\.\d\d, flagged from -?\d+\.\d\d \(balanced\)/);
  const x = E.explainFlag(f, r);
  assert.equal(x.source, "model");
  assert.equal(x.sum, f.sum);
  assert.deepEqual(x.words, f.words);
  assert.equal(x.category.id, "contestability");
});

test("one detector flag per passage and category, reviewer rules added on top", () => {
  const r = E.analyse("Personuppgifter och personuppgifter och åter personuppgifter lagras i registret.", [{ term: "registret", category: "privacy" }]);
  assert.equal(r.flags.filter((f) => f.source === "model" && f.category === "privacy").length, 1);
  assert.equal(r.flags.filter((f) => f.source === "reviewer").length, 1);
});

test("an unknown level falls back to balanced", () => {
  const text = "Personal data about health is combined with the housing register.";
  assert.deepEqual(E.analyse(text, [], "nonsense").flags.map((f) => f.id), E.analyse(text, [], "balanced").flags.map((f) => f.id));
});
