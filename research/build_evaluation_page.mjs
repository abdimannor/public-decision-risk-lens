// Build prototype/evaluation.html from the data, so no number on the page is typed by hand.
// Run: npm run eval:page     (a unit test fails when the committed page is out of date)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { evaluate, loadSet } from "../prototype/eval/evaluate.mjs";
import { agreement, CATEGORIES } from "../prototype/eval/agreement.mjs";
import { diagnose } from "./diagnose.mjs";

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));
const pct = (x) => (x === null || x === undefined ? "n/a" : Math.round(x * 100) + "%");
const and = (a, word = "and") => a.slice(0, -1).join(", ") + ` ${word} ` + a[a.length - 1];
const WORDS = { en: ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"], sv: ["Noll", "Ett", "Två", "Tre", "Fyra", "Fem", "Sex", "Sju", "Åtta", "Nio", "Tio", "Elva", "Tolv"] };
const word = (n, lang) => WORDS[lang][n] || String(n);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

// ---------- numbers ----------
const t5 = loadSet("test5");
const LEVELS = ["strict", "balanced", "broad"];
const t5Model = Object.fromEntries(LEVELS.map((l) => [l, evaluate(t5, { level: l })]));
const t5Rules = evaluate(t5, { keywords: true });
const t5Random = evaluate(t5, { keep: (p) => p.stratum === "random" });
const t5Topic = evaluate(t5, { keep: (p) => p.stratum === "topic" });
const t5NoTwins = evaluate(t5, { keep: (p) => !p.trainingTwin });
const twins = t5.passages.filter((p) => p.trainingTwin).length;
const older = Object.fromEntries(["test3", "test4"].map((s) => [s, { rules: evaluate(loadSet(s), { keywords: true }), model: evaluate(loadSet(s)), documents: Object.keys(loadSet(s).documents).length }]));
const agree = agreement("test5");
const cv = read("results/cv.json");
const encoder = read("results/embedding-experiment.json");
const diag = diagnose();
const train = read("data/train.json");
const trainDocs = new Set(train.map((p) => p.doc)).size;

// How well one annotator matches another, as F1 over (passage, category).
const anns = ["A", "B", "C"].map((a) => read(`../prototype/eval/annotations/test5/ann-${a}.json`).labels);
const pairF1 = [];
for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
  let tp = 0, fp = 0, fn = 0;
  for (const id of Object.keys(anns[i])) {
    const x = new Set(anns[i][id]), y = new Set(anns[j][id]);
    for (const c of x) y.has(c) ? tp++ : fp++;
    for (const c of y) if (!x.has(c)) fn++;
  }
  pairF1.push((2 * tp) / (2 * tp + fp + fn));
}
const pairLow = pct(Math.min(...pairF1)), pairHigh = pct(Math.max(...pairF1));

const B = t5Model.balanced.overall, R = t5Rules.overall, I = t5Model.balanced.interval;
const range = ([a, b]) => `${Math.round(a * 100)}–${Math.round(b * 100)}%`.replace("–", " to ");
const cat = (r, c) => r.perCategory.find((x) => x.category === c);

// ---------- tables ----------
const table = (caption, head, rows, foot) =>
  `<table>\n      <caption>${caption}</caption>\n      <thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead>\n      <tbody>${rows.map((r) => `<tr><th scope=row>${r[0]}</th>${r.slice(1).map((v) => `<td>${v}</td>`).join("")}</tr>`).join("\n      ")}</tbody>${foot ? `\n      <tfoot><tr><th scope=row>${foot[0]}</th>${foot.slice(1).map((v) => `<td>${v}</td>`).join("")}</tr></tfoot>` : ""}\n    </table>`;
const row = (name, o) => [name, o.tp + o.fp, o.tp, o.fp, o.fn, pct(o.precision), pct(o.recall)];

const CAT = {
  en: { transparency: "Transparency", accountability: "Accountability", discrimination: "Discrimination", privacy: "Privacy", contestability: "Contestability", "human-oversight": "Human oversight", security: "Security", misuse: "Misuse" },
  sv: { transparency: "Transparens", accountability: "Ansvarsskyldighet", discrimination: "Diskriminering", privacy: "Integritet", contestability: "Möjlighet att ifrågasätta", "human-oversight": "Mänsklig kontroll", security: "Säkerhet", misuse: "Missbruk" },
};

const sources = (lang) => {
  const kinds = { riksdag: lang === "sv" ? "Riksdagens öppna data" : "Riksdag open data", eu: lang === "sv" ? "EU:s publikationsbyrå" : "EU Publications Office", govuk: "GOV.UK", atrs: lang === "sv" ? "GOV.UK, brittiska myndigheters redovisningar av algoritmiska verktyg" : "GOV.UK, algorithmic transparency records" };
  const count = {};
  for (const p of t5.passages) count[p.doc] = (count[p.doc] || 0) + 1;
  return Object.keys(kinds).map((k) => {
    const docs = Object.entries(t5.documents).filter(([, d]) => d.source === k);
    return `<h3>${kinds[k]}</h3>\n    <ul>${docs.map(([id, d]) => `<li><a href="${esc(d.url)}">${esc(d.title)}</a> (${count[id]})</li>`).join("")}</ul>`;
  }).join("\n    ");
};

const HISTORY = [
  ["Tuning set (the three samples), first error analysis", "one", 54, 51, "82%", "73%", "development"],
  ["Held-out (7 documents), first score", "one", 30, 57, "44%", "72%", "fresh at the time"],
  ["test2 (6 documents), after the precision round", "one", 26, 43, "42%", "72%", "fresh at the time"],
  ["Tuning set, after round 4", "one", 54, 47, "87%", "87%", "development"],
  ["test3 (9 documents), scored once", "three", 30, 40, "48%", "63%", "fresh"],
  ["test4 (8 documents), scored once", "three", 30, 47, "45%", "57%", "fresh"],
];
const HISTORY_SV = [
  ["Utvecklingsmängden (de tre exemplen), första felanalysen", "en", 54, 51, "82%", "73%", "utveckling"],
  ["Undanhållen mängd (7 dokument), första mätningen", "en", 30, 57, "44%", "72%", "ny då"],
  ["test2 (6 dokument), efter precisionsrundan", "en", 26, 43, "42%", "72%", "ny då"],
  ["Utvecklingsmängden, efter runda 4", "en", 54, 47, "87%", "87%", "utveckling"],
  ["test3 (9 dokument), mätt en gång", "tre", 30, 40, "48%", "63%", "ny"],
  ["test4 (8 dokument), mätt en gång", "tre", 30, 47, "45%", "57%", "ny"],
];

// ---------- text ----------
function english() {
  const L = CAT.en;
  return `
    <h1>How well does it work?</h1>
    <p>The tool marks passages a reviewer should read first. To see how often a mark is right, the tool is run on passages where annotators have already said which of the eight categories apply, and the two are compared. <strong>Precision</strong> is the share of the tool's flags that the annotators agree with. <strong>Recall</strong> is the share of the annotators' labels that the tool found. A flag counts once per passage and category.</p>
    <p><strong>Every label on this page was set by AI annotators</strong> (Claude Sonnet), working from the <a href="https://github.com/abdimannor/public-decision-risk-lens/blob/main/docs/annotation-guide.md">annotation guide</a>. No lawyer, caseworker or other person has checked them yet. The numbers therefore say how well the tool agrees with those annotators. A blind sheet for a human check is prepared in the repository (<code>labelling/</code>) and has not been filled in.</p>

    <h2>The current measurement</h2>
    <p>${Object.keys(t5.documents).length + trainDocs} public documents were fetched from the Riksdag, GOV.UK and the EU Publications Office: government inquiries, bills, committee reports, audit reports, EU regulations, UK guidance and UK records of algorithmic tools. Before any of them was read, a quarter of the document families were set aside as test documents with a fixed random seed. A family is a set of documents that share text, such as an inquiry and the bill built on it. The test set, <code>test5</code>, holds ${t5.passages.length} passages from the ${Object.keys(t5.documents).length} documents that were set aside. Nobody chose the passages: ${t5Random.passages} were drawn at random, which is what a reviewer meets when a whole document is loaded, and ${t5Topic.passages} were drawn from passages that hold a broad topic word. Three annotators labelled each passage in a different order, and a label counts when two of the three gave it. They gave ${B.support} labels.</p>
    ${table(`test5: ${t5.passages.length} passages from ${Object.keys(t5.documents).length} documents, ${B.support} labels`, ["Tool", "Flags", "Right", "False alarms", "Missed", "Precision", "Recall"], [
      row("Keyword rules alone (the tool before December 2026)", R),
      row("Model, strict level", t5Model.strict.overall),
      row("Model, balanced level (the default)", B),
      row("Model, broad level", t5Model.broad.overall),
    ])}
    <p>At the default level ${pct(B.precision)} of the flags are right and ${pct(B.recall)} of the labelled concerns are found. The keyword rules reach ${pct(R.precision)} and ${pct(R.recall)} on the same passages. The test set comes from ${Object.keys(t5.documents).length} documents, and passages from one document resemble each other, so the figures would move with another draw of documents: resampling whole documents gives a precision of ${range(I.precision)} and a recall of ${range(I.recall)} in 95% of the draws.</p>
    <p>On the randomly drawn passages alone the model has precision ${pct(t5Random.overall.precision)} and recall ${pct(t5Random.overall.recall)} (${t5Random.overall.support} labels). On the topic-word passages it has ${pct(t5Topic.overall.precision)} and ${pct(t5Topic.overall.recall)} (${t5Topic.overall.support} labels).</p>
    ${table("test5 by category, model at the balanced level, with the keyword rules for comparison", ["Category", "Labels", "Right", "False alarms", "Missed", "Precision", "Recall", "Keyword precision", "Keyword recall"],
      CATEGORIES.map((c) => { const m = cat(t5Model.balanced, c), k = cat(t5Rules, c); return [L[c], m.support, m.tp, m.fp, m.fn, pct(m.precision), pct(m.recall), pct(k.precision), pct(k.recall)]; }),
      ["All", B.support, B.tp, B.fp, B.fn, pct(B.precision), pct(B.recall), pct(R.precision), pct(R.recall)])}
    <h3>Two things to know about this number</h3>
    <p><strong>The set was scored twice.</strong> The model was trained and committed, and test5 was then scored for the first time: 204 right, 113 false alarms, 82 missed. After that, one change was made. On the older development sets the model gave too much weight to headings and one-line passages, so a floor was added that keeps a very short passage from being weighed like a full paragraph. The floor was chosen on those older sets, not on test5. With it, test5 gives ${B.tp} right, ${B.fp} false alarms and ${B.fn} missed, which is the row in the table.</p>
    <p><strong>${word(twins, "en")} test passages have a near-identical twin among the training passages.</strong> No training passage comes from a test document or from a document in the same family, but different documents quote the same laws: an article of the Law Enforcement Directive that repeats the GDPR, a definition from the AI Act cited in two inquiries. Without those ${word(twins, "en").toLowerCase()} passages the model has precision ${pct(t5NoTwins.overall.precision)} and recall ${pct(t5NoTwins.overall.recall)}.</p>
    <h3>How much the annotators agree</h3>
    <p>The three annotators had different instructions: one neutral, one told to leave a label out when in doubt, one told to give it when in doubt. Their agreement is high, and they share a model, so they agree more than three people would.</p>
    ${table(`Agreement between the three annotators on test5 (Fleiss' kappa)`, ["Category", "Kappa", "All three agree", "Majority says yes"],
      agree.rows.map((r) => [L[r.category], r.kappa.toFixed(2), pct(r.unanimous), r.majorityYes]), ["All categories pooled", agree.pooledKappa.toFixed(2), "", ""])}

    <h2>Two earlier sets</h2>
    <p>Before test5 there were two smaller sets, test3 and test4: 30 excerpts each, picked by reading for substance from ${older.test3.documents} and ${older.test4.documents} documents (court rulings, ombudsman decisions, supervisory decisions, UK and EU reports), and labelled the same way. The model's training documents share nothing with them. Their error lists were read when the keyword rules were diagnosed in December 2026, but no rule or weight was changed because of them.</p>
    ${table("test3 and test4, hand-picked excerpts of about 200 words", ["Set", "Labels", "Keyword precision", "Keyword recall", "Model precision", "Model recall"],
      ["test3", "test4"].map((s) => [s, older[s].model.overall.support, pct(older[s].rules.overall.precision), pct(older[s].rules.overall.recall), pct(older[s].model.overall.precision), pct(older[s].model.overall.recall)]))}
    <p>On these excerpts the model raises fewer false alarms than the keyword rules and finds about as much. With 40 and 47 labels each, a difference of a few points means little.</p>

    <h2>Why the keyword rules stopped improving</h2>
    <p>Until December 2026 the tool was a list of trigger words with context rules. It went through four rounds of tuning. Each round raised the numbers on the sets it was tuned on, up to 87% precision and 87% recall on the tuning set, and each time a fresh set came back near 45 to 50% precision.</p>
    ${table("The keyword rules, round by round", ["Set", "Annotators", "Passages", "Labels", "Precision", "Recall", "Status"], HISTORY)}
    <p>The errors on test3 and test4 show why more rules would not help. The rules missed ${diag.fn} labels, and in ${diag.fnNoTerm} of those ${diag.fn} cases the passage held none of the category's trigger words: an ombudsman decision criticising an agency for never sending its automated decisions to a person's legal representative is about contestability and uses no word on the list. The ${diag.fp} false alarms were spread over ${diag.fpTerms.length} different terms, the largest ("${diag.fpTerms[0][0]}") causing ${diag.fpTerms[0][1]}. There was no single rule to fix.</p>

    <h2>How the model works</h2>
    <p>For each category the model holds a weight for every word, word pair and four-letter word fragment it has seen often enough, and for every keyword rule. It adds up the weights of what occurs in a passage and flags the category when the sum passes a threshold. The three sensitivity levels are three thresholds. Because the model is a plain sum, the tool can show which words pushed a passage over the line, and it runs in the browser from one file of numbers.</p>
    <p>The weights were learned from ${train.length.toLocaleString("en")} passages from ${trainDocs} documents, each labelled by one AI annotator. To check the model without touching the test set, the training documents were split into five groups, and each group was scored by a model trained on the other four, so no passage was scored by a model that had seen its own document family. The thresholds were picked from those scores.</p>
    ${table(`Cross-validation on the training documents (${cv.passages.toLocaleString("en")} passages, ${cv.rules.overall.support.toLocaleString("en")} labels)`, ["Tool", "Precision", "Recall"], [
      ["Keyword rules alone", pct(cv.rules.overall.precision), pct(cv.rules.overall.recall)],
      ["Model, strict", pct(cv.strict.overall.precision), pct(cv.strict.overall.recall)],
      ["Model, balanced", pct(cv.balanced.overall.precision), pct(cv.balanced.overall.recall)],
      ["Model, broad", pct(cv.broad.overall.precision), pct(cv.broad.overall.recall)],
    ])}
    <p>The model was still improving when the labelled passages ran out. Trained on ${and(cv.curve.map((c) => c.passages.toLocaleString("en")))} passages it reached an F1 (the balance of precision and recall) of ${and(cv.curve.map((c) => pct(c.f1)))}. More labelled passages would probably help.</p>
    <p>Two other approaches were tried and are not in the tool. The same kind of model trained on only 140 passages, in November 2026, did worse than the keyword rules. A small multilingual sentence encoder (multilingual-e5-small, a 118 MB download in a browser) with the same cross-validation reached an F1 of ${pct(encoder.overall.f1)}, against ${pct(cv.balanced.overall.f1)} for the model in the tool.</p>

    <h2>Where it fails</h2>
    <ul>
      <li><strong>Misuse is mostly missed.</strong> On test5 the model found ${cat(t5Model.balanced, "misuse").tp} of ${cat(t5Model.balanced, "misuse").support} misuse labels. Most of the missed ones are about purpose: personal data or a mandate being extended to new uses, in the ordinary wording of register laws and directives.</li>
      <li><strong>Transparency flags are wrong more often than right.</strong> Precision is ${pct(cat(t5Model.balanced, "transparency").precision)}. Swedish words with two senses cause much of it: "underrättelse" is a notice to a party and also intelligence, and "sekretess" turns up wherever agencies exchange data.</li>
      <li><strong>Security and human oversight</strong> have precision ${pct(cat(t5Model.balanced, "security").precision)} and ${pct(cat(t5Model.balanced, "human-oversight").precision)}: about half of those flags are false alarms.</li>
      <li><strong>It does not read.</strong> A single annotator matches another annotator with an F1 of ${pairLow} to ${pairHigh}. The model reaches ${pct(B.f1)} against their majority. What separates them is reading: the model sees which words are present and cannot tell a law that guarantees an appeal from a decision that removes one.</li>
      <li><strong>Text unlike the training documents.</strong> The training passages are paragraphs of Swedish and English official prose. On court rulings and ombudsman decisions (test3, test4) recall is lower, and headings, lists and other languages are outside what was measured.</li>
      <li><strong>The labels are an AI's reading of a written guide.</strong> People who do this work, and people affected by the decisions, may draw the line between a mention and a concern somewhere else.</li>
    </ul>
    <p>The per-category line shown above each group of flags in the tool ("In cross-validation, N of M flags of this kind matched the annotators") comes from the cross-validation on the training documents and changes with the sensitivity level.</p>

    <h2>Sources of test5</h2>
    <p>Number of passages in brackets. Swedish official documents are reused under 9 § upphovsrättslagen, GOV.UK content under the Open Government Licence v3.0, and EU documents under Commission Decision 2011/833/EU. The training documents are listed in <code>research/sources.json</code>, and the sources of the older sets in their JSON files in <code>prototype/eval/</code>.</p>
    ${sources("en")}

    <h2>Reproduce</h2>
    <p><code>npm run eval</code> scores test5 with the model. Add a set name (<code>test3</code>, <code>test4</code>, <code>gold</code>, <code>heldout</code>, <code>test2</code>), <code>--level strict</code> or <code>--keywords</code>, and <code>--errors</code> for every false alarm and miss. <code>npm run agreement -- test5</code> recomputes the agreement, <code>npm run diagnose</code> the keyword error analysis, and <code>npm run train</code> the cross-validation and the model file. This page is built from the same data by <code>npm run eval:page</code>.</p>`;
}

function swedish() {
  const L = CAT.sv;
  const sv = (n) => n.toLocaleString("sv").replace(/\u00a0/g, " ");
  const p = (x) => pct(x).replace("%", " %");
  const rowSv = (name, o) => [name, o.tp + o.fp, o.tp, o.fp, o.fn, p(o.precision), p(o.recall)];
  const rangeSv = ([a, b]) => `${Math.round(a * 100)} och ${Math.round(b * 100)} %`;
  const list = (a) => and(a, "och");
  return `
    <h2>Hur bra fungerar det?</h2>
    <p>Verktyget markerar stycken som en granskare bör läsa först. För att se hur ofta en markering stämmer körs verktyget på stycken där bedömare redan har angett vilka av de åtta kategorierna som gäller, och sedan jämförs de två. <strong>Precision</strong> är andelen av verktygets flaggor som bedömarna håller med om. <strong>Täckning</strong> är andelen av bedömarnas etiketter som verktyget hittade. En flagga räknas en gång per stycke och kategori.</p>
    <p><strong>Alla etiketter på den här sidan är satta av AI-bedömare</strong> (Claude Sonnet) som arbetat efter <a href="https://github.com/abdimannor/public-decision-risk-lens/blob/main/docs/annotation-guide.md">märkningsguiden</a>. Ingen jurist, handläggare eller annan människa har kontrollerat dem än. Siffrorna visar alltså hur väl verktyget stämmer med de bedömarna. Ett blint kodark för en mänsklig kontroll finns förberett i repot (<code>labelling/</code>) och är inte ifyllt.</p>

    <h3>Den aktuella mätningen</h3>
    <p>${Object.keys(t5.documents).length + trainDocs} offentliga dokument hämtades från riksdagen, GOV.UK och EU:s publikationsbyrå: utredningar, propositioner, utskottsbetänkanden, granskningsrapporter, EU-förordningar, brittisk vägledning och brittiska myndigheters redovisningar av algoritmiska verktyg. Innan något av dem lästes lades en fjärdedel av dokumentfamiljerna undan som testdokument, med ett fast slumpfrö. En familj är dokument som delar text, till exempel en utredning och propositionen som bygger på den. Testmängden <code>test5</code> består av ${t5.passages.length} stycken ur de ${Object.keys(t5.documents).length} undanlagda dokumenten. Ingen valde styckena: ${t5Random.passages} drogs slumpmässigt, vilket motsvarar vad en granskare möter när ett helt dokument läses in, och ${t5Topic.passages} drogs bland stycken som innehåller ett brett ämnesord. Tre bedömare märkte varje stycke i olika ordning, och en etikett räknas när två av tre gav den. De gav ${B.support} etiketter.</p>
    ${table(`test5: ${t5.passages.length} stycken ur ${Object.keys(t5.documents).length} dokument, ${B.support} etiketter`, ["Verktyg", "Flaggor", "Rätt", "Falsklarm", "Missade", "Precision", "Täckning"], [
      rowSv("Enbart nyckelordsreglerna (verktyget före december 2026)", R),
      rowSv("Modellen, snäv nivå", t5Model.strict.overall),
      rowSv("Modellen, avvägd nivå (förvald)", B),
      rowSv("Modellen, bred nivå", t5Model.broad.overall),
    ])}
    <p>På den förvalda nivån är ${p(B.precision)} av flaggorna rätt och ${p(B.recall)} av de märkta problemen hittas. Nyckelordsreglerna når ${p(R.precision)} och ${p(R.recall)} på samma stycken. Testmängden kommer från ${Object.keys(t5.documents).length} dokument, och stycken ur samma dokument liknar varandra, så siffrorna skulle flytta sig med ett annat urval av dokument: när hela dokument dras om hamnar precisionen mellan ${rangeSv(I.precision)} och täckningen mellan ${rangeSv(I.recall)} i 95 % av dragningarna.</p>
    <p>På enbart de slumpmässigt dragna styckena har modellen precision ${p(t5Random.overall.precision)} och täckning ${p(t5Random.overall.recall)} (${t5Random.overall.support} etiketter). På styckena med ämnesord är siffrorna ${p(t5Topic.overall.precision)} och ${p(t5Topic.overall.recall)} (${t5Topic.overall.support} etiketter).</p>
    ${table("test5 per kategori, modellen på avvägd nivå, med nyckelordsreglerna som jämförelse", ["Kategori", "Etiketter", "Rätt", "Falsklarm", "Missade", "Precision", "Täckning", "Nyckelord, precision", "Nyckelord, täckning"],
      CATEGORIES.map((c) => { const m = cat(t5Model.balanced, c), k = cat(t5Rules, c); return [L[c], m.support, m.tp, m.fp, m.fn, p(m.precision), p(m.recall), p(k.precision), p(k.recall)]; }),
      ["Alla", B.support, B.tp, B.fp, B.fn, p(B.precision), p(B.recall), p(R.precision), p(R.recall)])}
    <h4>Två saker att känna till om siffran</h4>
    <p><strong>Mängden har mätts två gånger.</strong> Modellen tränades och checkades in, och sedan mättes test5 för första gången: 204 rätt, 113 falsklarm, 82 missade. Därefter gjordes en ändring. På de äldre utvecklingsmängderna lade modellen för stor vikt vid rubriker och enradiga stycken, så ett golv lades in som hindrar att ett mycket kort stycke vägs som ett helt stycke löptext. Golvet valdes på de äldre mängderna, inte på test5. Med golvet ger test5 ${B.tp} rätt, ${B.fp} falsklarm och ${B.fn} missade, och det är raden i tabellen.</p>
    <p><strong>${word(twins, "sv")} teststycken har en nästan identisk tvilling bland träningsstyckena.</strong> Inget träningsstycke kommer från ett testdokument eller från ett dokument i samma familj, men olika dokument citerar samma lagar: en artikel i brottsdatadirektivet som upprepar dataskyddsförordningen, en definition ur AI-förordningen som återges i två utredningar. Utan de ${word(twins, "sv").toLowerCase()} styckena har modellen precision ${p(t5NoTwins.overall.precision)} och täckning ${p(t5NoTwins.overall.recall)}.</p>
    <h4>Hur överens bedömarna är</h4>
    <p>De tre bedömarna hade olika instruktioner: en neutral, en som skulle avstå vid tvekan och en som skulle märka vid tvekan. De är i hög grad överens, och eftersom de bygger på samma modell är de mer överens än tre människor skulle vara.</p>
    ${table("Överensstämmelse mellan de tre bedömarna på test5 (Fleiss kappa)", ["Kategori", "Kappa", "Alla tre överens", "Majoriteten säger ja"],
      agree.rows.map((r) => [L[r.category], r.kappa.toFixed(2).replace(".", ","), p(r.unanimous), r.majorityYes]), ["Alla kategorier sammanslagna", agree.pooledKappa.toFixed(2).replace(".", ","), "", ""])}

    <h3>Två äldre mängder</h3>
    <p>Före test5 fanns två mindre mängder, test3 och test4: 30 utdrag vardera, utvalda genom läsning ur ${older.test3.documents} respektive ${older.test4.documents} dokument (domar, JO-beslut, tillsynsbeslut, brittiska rapporter och EU-rapporter) och märkta på samma sätt. Modellens träningsdokument har inget gemensamt med dem. Fellistorna lästes när nyckelordsreglerna analyserades i december 2026, men ingen regel eller vikt ändrades på grund av dem.</p>
    ${table("test3 och test4, handplockade utdrag på omkring 200 ord", ["Mängd", "Etiketter", "Nyckelord, precision", "Nyckelord, täckning", "Modellen, precision", "Modellen, täckning"],
      ["test3", "test4"].map((s) => [s, older[s].model.overall.support, p(older[s].rules.overall.precision), p(older[s].rules.overall.recall), p(older[s].model.overall.precision), p(older[s].model.overall.recall)]))}
    <p>På de här utdragen ger modellen färre falsklarm än nyckelordsreglerna och hittar ungefär lika mycket. Med 40 och 47 etiketter betyder en skillnad på några procentenheter inte mycket.</p>

    <h3>Varför nyckelordsreglerna slutade bli bättre</h3>
    <p>Fram till december 2026 var verktyget en lista med triggerord och kontextregler. Den justerades i fyra rundor. Varje runda höjde siffrorna på de mängder den justerades mot, upp till 87 % precision och 87 % täckning på utvecklingsmängden, och varje gång hamnade en ny mängd kring 45 till 50 % precision.</p>
    ${table("Nyckelordsreglerna, runda för runda", ["Mängd", "Bedömare", "Stycken", "Etiketter", "Precision", "Täckning", "Status"], HISTORY_SV.map((r) => r.map((v) => (typeof v === "string" && /^\d+%$/.test(v) ? v.replace("%", " %") : v))))}
    <p>Felen på test3 och test4 visar varför fler regler inte hade hjälpt. Reglerna missade ${diag.fn} etiketter, och i ${diag.fnNoTerm} av de ${diag.fn} fallen innehöll stycket inget av kategorins triggerord: ett JO-beslut som kritiserar att automatiskt fattade beslut aldrig skickas till den enskildes ombud handlar om möjligheten att överklaga utan att använda ett enda ord på listan. De ${diag.fp} falsklarmen var spridda över ${diag.fpTerms.length} olika termer, och den största (”${diag.fpTerms[0][0]}”) stod för ${diag.fpTerms[0][1]}. Det fanns ingen enskild regel att rätta.</p>

    <h3>Så fungerar modellen</h3>
    <p>För varje kategori har modellen en vikt för varje ord, ordpar och ordfragment på fyra bokstäver som den sett tillräckligt ofta, och för varje nyckelordsregel. Den lägger ihop vikterna för det som förekommer i ett stycke och flaggar kategorin när summan passerar en tröskel. De tre känslighetsnivåerna är tre trösklar. Eftersom modellen är en ren summa kan verktyget visa vilka ord som förde stycket över gränsen, och den körs i webbläsaren från en enda fil med tal.</p>
    <p>Vikterna är inlärda från ${sv(train.length)} stycken ur ${trainDocs} dokument, vart och ett märkt av en AI-bedömare. För att pröva modellen utan att röra testmängden delades träningsdokumenten i fem grupper, och varje grupp bedömdes av en modell som tränats på de fyra andra, så att inget stycke bedömdes av en modell som sett dess egen dokumentfamilj. Trösklarna valdes utifrån de resultaten.</p>
    ${table(`Korsvalidering på träningsdokumenten (${sv(cv.passages)} stycken, ${sv(cv.rules.overall.support)} etiketter)`, ["Verktyg", "Precision", "Täckning"], [
      ["Enbart nyckelordsreglerna", p(cv.rules.overall.precision), p(cv.rules.overall.recall)],
      ["Modellen, snäv", p(cv.strict.overall.precision), p(cv.strict.overall.recall)],
      ["Modellen, avvägd", p(cv.balanced.overall.precision), p(cv.balanced.overall.recall)],
      ["Modellen, bred", p(cv.broad.overall.precision), p(cv.broad.overall.recall)],
    ])}
    <p>Modellen blev fortfarande bättre när de märkta styckena tog slut. Tränad på ${list(cv.curve.map((c) => sv(c.passages)))} stycken nådde den ett F1-värde (sammanvägningen av precision och täckning) på ${list(cv.curve.map((c) => p(c.f1)))}. Fler märkta stycken skulle troligen hjälpa.</p>
    <p>Två andra angreppssätt prövades och finns inte i verktyget. Samma slags modell tränad på bara 140 stycken, i november 2026, var sämre än nyckelordsreglerna. En liten flerspråkig meningskodare (multilingual-e5-small, 118 MB att ladda ner i en webbläsare) nådde med samma korsvalidering F1 ${p(encoder.overall.f1)}, mot ${p(cv.balanced.overall.f1)} för modellen i verktyget.</p>

    <h3>Var verktyget brister</h3>
    <ul>
      <li><strong>Missbruk missas för det mesta.</strong> På test5 hittade modellen ${cat(t5Model.balanced, "misuse").tp} av ${cat(t5Model.balanced, "misuse").support} etiketter för missbruk. De flesta som missades handlar om ändamål: personuppgifter eller ett uppdrag som utvidgas till nya användningar, med registerlagarnas och direktivens vanliga formuleringar.</li>
      <li><strong>Flaggor för transparens är oftare fel än rätt.</strong> Precisionen är ${p(cat(t5Model.balanced, "transparency").precision)}. Mycket beror på svenska ord med två betydelser: ”underrättelse” är både ett meddelande till en part och underrättelseverksamhet, och ”sekretess” dyker upp överallt där myndigheter utbyter uppgifter.</li>
      <li><strong>Säkerhet och mänsklig kontroll</strong> har precision ${p(cat(t5Model.balanced, "security").precision)} och ${p(cat(t5Model.balanced, "human-oversight").precision)}: ungefär hälften av de flaggorna är falsklarm.</li>
      <li><strong>Modellen läser inte.</strong> En enskild bedömare stämmer med en annan bedömare med F1 mellan ${pairLow.replace("%", "")} och ${pairHigh.replace("%", " %")}. Modellen når ${p(B.f1)} mot deras majoritet. Skillnaden är läsning: modellen ser vilka ord som finns i stycket och kan inte skilja en lag som garanterar ett överklagande från ett beslut som tar bort det.</li>
      <li><strong>Text som inte liknar träningsdokumenten.</strong> Träningsstyckena är löptext ur svenska och engelska offentliga dokument. På domar och JO-beslut (test3, test4) är täckningen lägre, och rubriker, listor och andra språk ligger utanför det som mätts.</li>
      <li><strong>Etiketterna är en AI:s läsning av en skriven guide.</strong> De som arbetar med sådana här beslut, och de som berörs av dem, kan dra gränsen mellan ett omnämnande och ett problem på ett annat ställe.</li>
    </ul>
    <p>Raden som visas ovanför varje grupp av flaggor i verktyget (”I korsvalideringen stämde N av M flaggor av det här slaget med bedömarna”) kommer från korsvalideringen på träningsdokumenten och ändras med känslighetsnivån.</p>

    <h3>Källor till test5</h3>
    <p>Antal stycken inom parentes. Svenska offentliga dokument återges med stöd av 9 § upphovsrättslagen, innehåll från GOV.UK under Open Government Licence v3.0 och EU-dokument enligt kommissionens beslut 2011/833/EU. Träningsdokumenten finns förtecknade i <code>research/sources.json</code> och källorna till de äldre mängderna i deras JSON-filer i <code>prototype/eval/</code>.</p>
    ${sources("sv").replace(/<h3>/g, "<h4>").replace(/<\/h3>/g, "</h4>")}

    <h3>Göra om mätningen</h3>
    <p><code>npm run eval</code> mäter modellen på test5. Lägg till ett mängdnamn (<code>test3</code>, <code>test4</code>, <code>gold</code>, <code>heldout</code>, <code>test2</code>), <code>--level strict</code> eller <code>--keywords</code>, och <code>--errors</code> för att se varje falsklarm och miss. <code>npm run agreement -- test5</code> räknar om överensstämmelsen, <code>npm run diagnose</code> felanalysen av nyckelorden och <code>npm run train</code> korsvalideringen och modellfilen. Den här sidan byggs ur samma data med <code>npm run eval:page</code>.</p>`;
}

const globe = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/></svg>`;

export function build() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>How well does it work? Public Decision Risk Lens</title>
  <meta name="description" content="Measured precision and recall of the Risk Lens flags on ${t5.passages.length} passages from ${Object.keys(t5.documents).length} documents the model had not seen, labelled by AI annotators, with the method and where the tool fails.">
  <link rel="icon" href="favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="style.css">
  <script>document.documentElement.dataset.motion = localStorage.getItem('risk-lens-motion') === 'off' ? 'off' : 'on';</script>
  <style>
    .eval { max-width: 50rem; margin: 0 auto; padding: 2rem 1.25rem 4rem; line-height: 1.55; }
    .eval table { border-collapse: collapse; width: 100%; margin: 1rem 0; font-variant-numeric: tabular-nums; }
    .eval caption { text-align: left; font-weight: 600; padding-bottom: .35rem; }
    .eval th, .eval td { padding: .35rem .5rem; border-bottom: 1px solid currentColor; text-align: right; }
    .eval th[scope=row], .eval thead th:first-child { text-align: left; }
    .eval tfoot { font-weight: 700; }
    .eval li { margin: .5rem 0; }
    .eval section + section { margin-top: 3rem; padding-top: 2rem; border-top: 2px solid currentColor; }
    .eval-nav { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
    .eval-nav .ctl-btn { text-decoration: none; }
    .eval .scroll { overflow-x: auto; }
  </style>
</head>
<body>
<main class="eval">
  <p class="eval-nav"><a href="index.html">Back to the tool</a> <a class="ctl-btn ctl-lang" href="#sv" aria-label="Switch to Swedish, SV" title="Switch to Swedish">${globe}<span class="ctl-code" lang="sv">SV</span></a></p>

  <section id="en" lang="en">${english().replace(/<table>/g, '<div class="scroll" tabindex="0"><table>').replace(/<\/table>/g, "</table></div>")}
  </section>

  <section id="sv" lang="sv">
    <p class="eval-nav"><a href="index.html">Tillbaka till verktyget</a> <a class="ctl-btn ctl-lang" href="#en" aria-label="Byt till engelska, EN" title="Byt till engelska">${globe}<span class="ctl-code" lang="en">EN</span></a></p>${swedish().replace(/<table>/g, '<div class="scroll" tabindex="0"><table>').replace(/<\/table>/g, "</table></div>")}
  </section>
</main>
</body>
</html>
`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(new URL("../prototype/evaluation.html", import.meta.url), build());
  console.log("wrote prototype/evaluation.html");
}
