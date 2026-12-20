# /// script
# requires-python = ">=3.10"
# dependencies = ["sentence-transformers>=3", "scikit-learn>=1.4", "numpy"]
# ///
"""Side experiment: how far would a small multilingual sentence encoder get?

Not part of the shipped tool. It answers one question for the write-up: is the gap
between the linear model and the annotators a matter of the model class? Passages
are embedded with intfloat/multilingual-e5-small (118 MB as a quantised browser
model), and one logistic regression per category is fitted on the embeddings, with
the same grouped five-fold cross-validation over the training documents as
research/train.mjs. test5 is not read.

Run: uv run research/embedding_experiment.py
"""
import json, pathlib
import numpy as np
from sentence_transformers import SentenceTransformer
from sklearn.linear_model import LogisticRegression

CATS = ["transparency", "accountability", "discrimination", "privacy", "contestability", "human-oversight", "security", "misuse"]
rows = json.loads(pathlib.Path("research/data/train.json").read_text())
model = SentenceTransformer("intfloat/multilingual-e5-small")
X = model.encode(["query: " + r["text"] for r in rows], batch_size=32, normalize_embeddings=True, show_progress_bar=False)
Y = np.array([[c in r["labels"] for c in CATS] for r in rows], dtype=int)

# Same fold assignment as train.mjs: families dealt largest first into the lightest fold.
size = {}
for r in rows:
    size[r["family"]] = size.get(r["family"], 0) + 1
load, where = [0] * 5, {}
for fam, n in sorted(size.items(), key=lambda kv: (-kv[1], kv[0])):
    f = load.index(min(load)); where[fam] = f; load[f] += n
fold = np.array([where[r["family"]] for r in rows])

Z = np.zeros(Y.shape)
for f in range(5):
    tr, te = fold != f, fold == f
    for k in range(len(CATS)):
        clf = LogisticRegression(C=10, max_iter=2000).fit(X[tr], Y[tr, k])
        Z[te, k] = clf.decision_function(X[te])

def best_f1(z, y):
    order = np.argsort(-z); tp = np.cumsum(y[order]); n = np.arange(1, len(y) + 1)
    f1 = 2 * tp / (n + y.sum()); i = int(f1.argmax())
    return i + 1, int(tp[i])

TP = FP = FN = 0
out = {"model": "intfloat/multilingual-e5-small", "passages": len(rows), "perCategory": {}}
for k, c in enumerate(CATS):
    flagged, tp = best_f1(Z[:, k], Y[:, k]); fp, fn = flagged - tp, int(Y[:, k].sum()) - tp
    TP += tp; FP += fp; FN += fn
    out["perCategory"][c] = {"tp": tp, "fp": fp, "fn": fn, "precision": round(tp / (tp + fp), 3), "recall": round(tp / (tp + fn), 3), "f1": round(2 * tp / (2 * tp + fp + fn), 3)}
    print(f"{c:16} P {tp/(tp+fp):.0%} R {tp/(tp+fn):.0%} F1 {2*tp/(2*tp+fp+fn):.0%}")
out["overall"] = {"tp": TP, "fp": FP, "fn": FN, "precision": round(TP / (TP + FP), 3), "recall": round(TP / (TP + FN), 3), "f1": round(2 * TP / (2 * TP + FP + FN), 3)}
print(f"OVERALL          P {TP/(TP+FP):.0%} R {TP/(TP+FN):.0%} F1 {2*TP/(2*TP+FP+FN):.0%}")
pathlib.Path("research/results").mkdir(exist_ok=True)
pathlib.Path("research/results/embedding-experiment.json").write_text(json.dumps(out, indent=1) + "\n")
