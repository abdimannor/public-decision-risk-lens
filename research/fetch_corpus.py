"""Fetch public documents and cut them into passages for training and testing.

Run from the repo root:  python3 research/fetch_corpus.py
Writes research/raw/<id>.txt (not committed) and research/sources.json (committed).
Documents are assigned to "train" or "test" by family, with a fixed seed, before
anyone reads them. A family is a set of documents that share text (an inquiry, its
bill and its committee report), so shared wording cannot leak into the test set.

Sources and reuse basis:
  Riksdag open data  - Swedish official documents (9 § upphovsrättslagen)
  GOV.UK content API - Open Government Licence v3.0
  EU Publications Office - Commission Decision 2011/833/EU
"""
import html, json, pathlib, random, re, time, urllib.error, urllib.parse, urllib.request

HERE = pathlib.Path(__file__).parent
RAW = HERE / "raw"
SEED = 2026

# family: ids. Chosen for being about decisions, data, oversight or automation,
# the kind of text the tool is meant for. RiR 2020:22 and SOU 2018:25 are left
# out because earlier evaluation sets quote them.
SWEDISH = {
    "etnisk-diskriminering": ["HEB58", "HD03308", "HE01AU3"],
    "lantbruk-automatiserat": ["H703196", "H801SkU3"],
    "kommunala-beslut": ["H903125", "H901KU36"],
    "fk-brott": ["HEB44"],
    "socialforsakring-sanktioner": ["HDB48"],
    "kriminalvard-personuppgifter": ["HBB421"],
    "kamera-polis": ["HCB411"],
    "kamera-offentlig": ["HCB327"],
    "kamera-kollektivtrafik": ["H701JuU36"],
    "ai-ansiktsigenkanning": ["HDB47", "HD03150"],
    "ai-biometri-efterhand": ["HDB432"],
    "ai-forordningen": ["HDB3101"],
    "ai-kommissionen": ["HDB312"],
    "datadelning": ["HEB344"],
    "datalyft-fusk": ["HDB3108"],
    "felaktiga-utbetalningar": ["H8B335", "HA01FiU35"],
    "skatteverket-urval": ["HA0341", "HA01SkU8"],
    "informationsutbyte": ["HCB363", "HC03180", "HD01KU6"],
    "af-kommuner": ["HC03145", "HCB48"],
    "skolor-brott": ["HD03192"],
    "polis-signalspaning": ["H6B435"],
    "sapo-personuppgifter": ["HDB349"],
    "isf-registerlag": ["HBB413"],
    "vardanalys-registerlag": ["HBB410"],
    "socialtjanst-brott": ["HBB415"],
    "forskning-personuppgifter": ["H503298"],
    "utbildning-personuppgifter": ["H503218"],
    "stallforetradare": ["HD0392"],
    "sgi": ["HEB512"],
    "identitet": ["HCB512"],
    "tullkontroll": ["H7B512", "H70335"],
    "urval-hogskolan": ["HDB510", "HD0340"],
    "it-system": ["HEB529"],
    "it-foraldrade": ["H7B528"],
    "digitalisering-forvaltning": ["H4B514", "H40354"],
    "sprakhinder": ["HEB52"],
    "sakerhetsarenden-migration": ["HEB513"],
    "forsakringskassan-eu": ["HEB517"],
    "kronofogden": ["HEB510"],
    "samlad-kunskap": ["H5B325"],
    "digitaliseringens-effekter": ["H4B385"],
}

EU = {  # CELEX numbers, one family each
    "gdpr": "32016R0679", "led": "32016L0680", "dsa": "32022R2065",
    "platform-work": "32024L2831", "data-governance": "32022R0868",
    "interoperable-europe": "32024R0903", "eba-credit": "32023L2225",
    "political-advertising": "32024R0900",
}

GOVUK_GUIDANCE = {  # path on gov.uk, one family each
    "uk-adm-framework": "/government/publications/ethics-transparency-and-accountability-framework-for-automated-decision-making/ethics-transparency-and-accountability-framework-for-automated-decision-making",
    "uk-ai-procurement": "/government/publications/guidelines-for-ai-procurement/guidelines-for-ai-procurement",
    "uk-ai-ethics-safety": "/guidance/understanding-artificial-intelligence-ethics-and-safety",
    "uk-data-ethics": "/government/publications/data-ethics-framework/data-and-ai-ethics-framework",
    "uk-cdei-bias": "/government/publications/cdei-publishes-review-into-bias-in-algorithmic-decision-making/main-report-cdei-review-into-bias-in-algorithmic-decision-making",
    "uk-ai-playbook": "/government/publications/ai-playbook-for-the-uk-government/artificial-intelligence-playbook-for-the-uk-government-html",
}
N_ATRS = 56  # UK algorithmic transparency records, sampled with SEED


def get(url, headers=None):
    req = urllib.request.Request(url, headers={"User-Agent": "research-client/1.0", **(headers or {})})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError:
            raise
        except OSError:  # the server drops connections now and then
            if attempt == 3:
                raise
            time.sleep(5 * (attempt + 1))


def html_to_text(t):
    t = re.sub(r"(?is)<(style|script|head)\b.*?</\1>", "", t)
    t = re.sub(r"(?i)<br\s*/?>", "\n", t)
    t = re.sub(r"(?i)</(p|div|h\d|li|tr|table|ul|ol|section)>", "\n\n", t)
    t = re.sub(r"<[^>]+>", "", t)
    return html.unescape(t).replace("\xa0", " ").replace("\u00ad", "")


def clean(t):
    paragraphs = []
    for p in re.split(r"\n\s*\n", t.replace("\r", "")):
        if "{" in p and "px" in p:  # leftover CSS in Riksdag HTML
            continue
        p = re.sub(r"(?<=[a-zåäö])-\s*\n\s*(?!och |eller )(?=[a-zåäö])", "", p)
        p = re.sub(r"(?<=[a-zåäö]) ?- (?!och |eller )(?=[a-zåäö])", "", p)
        p = re.sub(r"\s+", " ", p).strip()
        if p:
            paragraphs.append(p)
    return "\n\n".join(paragraphs)


def riksdag(doc_id):
    meta = json.loads(get(f"https://data.riksdagen.se/dokumentstatus/{doc_id}.json"))
    title = meta["dokumentstatus"]["dokument"].get("titel") or doc_id
    # The .text endpoint returns the document HTML escaped, so unescape before stripping tags.
    text = html_to_text(html.unescape(get(f"https://data.riksdagen.se/dokument/{doc_id}.text")))
    return title, f"https://data.riksdagen.se/dokument/{doc_id}.html", clean(text)


def eu(celex):
    text = html_to_text(get(f"http://publications.europa.eu/resource/celex/{celex}",
                            {"Accept": "application/xhtml+xml", "Accept-Language": "eng"}))
    return f"CELEX {celex}", f"https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:{celex}", clean(text)


def govuk(path):
    d = json.loads(get("https://www.gov.uk/api/content" + path))
    return d.get("title", path), "https://www.gov.uk" + path, clean(html_to_text(d["details"].get("body", "")))


def atrs_paths():
    res = json.loads(get("https://www.gov.uk/api/search.json?" + urllib.parse.urlencode(
        {"filter_content_store_document_type": "algorithmic_transparency_record", "count": 300, "fields": "link"})))
    paths = sorted(r["link"] for r in res["results"])
    random.Random(SEED).shuffle(paths)
    return paths[:N_ATRS]


def jobs():
    for family, ids in SWEDISH.items():
        for i in ids:
            yield i, family, "sv", "riksdag", riksdag, i
    for name, celex in EU.items():
        yield celex, name, "en", "eu", eu, celex
    for name, path in GOVUK_GUIDANCE.items():
        yield name, name, "en", "govuk", govuk, path
    for path in atrs_paths():
        slug = "atrs-" + path.rsplit("/", 1)[-1][:60]
        yield slug, slug, "en", "atrs", govuk, path


def main():
    RAW.mkdir(exist_ok=True)
    previous = HERE / "sources.json"
    docs = []
    for doc_id, family, lang, kind, fn, arg in jobs():
        try:
            title, url, text = fn(arg)
        except Exception as e:  # a missing page should not stop the run
            print("skip", doc_id, e)
            continue
        if len(text) < 2000:
            print("skip (too short)", doc_id, len(text))
            continue
        (RAW / f"{doc_id}.txt").write_text(text)
        docs.append({"id": doc_id, "family": family, "lang": lang, "kind": kind, "title": title, "url": url})
    # A quarter of the families in each source group is held back for testing.
    for kind in sorted({d["kind"] for d in docs}):
        families = sorted({d["family"] for d in docs if d["kind"] == kind})
        random.Random(f"{SEED}-{kind}").shuffle(families)
        test = set(families[: round(len(families) / 4)])
        for d in docs:
            if d["kind"] == kind:
                d["split"] = "test" if d["family"] in test else "train"
    previous.write_text(json.dumps(docs, ensure_ascii=False, indent=1) + "\n")
    for kind in sorted({d["kind"] for d in docs}):
        print(kind, {s: sum(d["kind"] == kind and d["split"] == s for d in docs) for s in ("train", "test")})


if __name__ == "__main__":
    main()
