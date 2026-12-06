"""Only R2's 14 spent calibration plus eight spent test windows; no fresh data."""

import json
from pathlib import Path

import numpy as np
from scipy.optimize import minimize
from scipy.special import expit

root = (
    Path(__file__).resolve().parents[3]
    / "tjustabuild/cache/trees-2026-12-06/low-tree-study"
)
rows = json.loads((root / "geometry.json").read_text())["rows"]
labels = json.loads((root / "labels.json").read_text())
names = list(next(iter(rows.values())))
windows = list(rows)
results = []
masks = {}


def logistic(x, y, mask, reg):
    train = x[mask]
    mean = train.mean(0)
    scale = train.std(0)
    scale[scale < 1e-5] = 1
    z = np.clip((x - mean) / scale, -5, 5)
    z = np.column_stack([np.ones(len(z)), z])
    zt, yt = z[mask], y[mask]

    def objective(w):
        eta = zt @ w
        penalty = reg * w.copy()
        penalty[0] = 0
        return np.logaddexp(0.0, eta).sum() - yt @ eta + w @ penalty / 2, zt.T @ (
            expit(eta) - yt
        ) + penalty

    fit = minimize(objective, np.zeros(z.shape[1]), method="L-BFGS-B", jac=True)
    return expit(z @ fit.x)


def write_result(method, rule, keep, offsets, details=False):
    tp = fp = fn = 0
    scores = {}
    for id, s, e in offsets:
        doc = labels[id]
        row = doc["methods"][method]
        selected = keep[s:e]
        seen_ref = set()
        seen_pred = set()
        for i, j in row["edges"]:
            if selected[j] and i not in seen_ref and j not in seen_pred:
                seen_ref.add(i)
                seen_pred.add(j)
        n = sum(doc["scored"][i] for i in seen_ref)
        m = sum(doc["scored"]) - n
        x = sum(
            bool(selected[j]) and j not in seen_pred and v
            for j, v in enumerate(row["inside"])
        )
        tp += n
        fp += x
        fn += m
        scores[id] = [n, x, m]
    p = tp / max(1, tp + fp)
    r = tp / max(1, tp + fn)
    return dict(
        method=method,
        rule=rule,
        tp=tp,
        extra=fp,
        missed=fn,
        precision=p,
        recall=r,
        f1=2 * p * r / max(0.001, p + r),
        **({"windows": scores} if details else {}),
    )


def screen_method(method):
    preds = []
    offsets = []
    target = []
    hole = []
    for id in windows:
        group = rows[id][method]
        a = len(preds)
        preds += group
        offsets.append((id, a, len(preds)))
        target += labels[id]["methods"][method]["labels"]
        hole += [labels[id]["hole"]] * len(group)
    keys = sorted(
        k
        for k in preds[0]["features"]
        if k.startswith("summer") or k in ("height", "radius", "roof")
    )
    x = np.array(
        [
            [p["features"][k] or 0 for k in keys]
            + [int(p["type"] == "broadleaf"), int(p.get("recovered", 0))]
            for p in preds
        ],
        dtype=float,
    )
    y = np.array([-1 if v is None else v for v in target])
    groups = np.array(hole)

    def feature(k):
        return x[:, keys.index(k)]

    roof = feature("roof") > 0

    def add(rule, keep):
        results.append(write_result(method, rule, keep, offsets, True))
        masks[(method, rule)] = np.packbits(keep, bitorder="little").tobytes().hex()

    add("raw", np.ones(len(x), dtype=bool))
    share = feature("summer_0.5_0.75_vegetatedShare")
    add("R2 presence", share >= 0.1)
    for maskroof in [False, True]:
        for sharemin in [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]:
            for texture in [0, 4, 8, 12]:
                add(
                    f"roof={maskroof},share={sharemin},texture={texture}",
                    (~roof if maskroof else True)
                    & (share >= sharemin)
                    & (feature("summer_1_1.5_nirTexture") >= texture),
                )
    # Spatially cross-fit by primary hole, including every row from its other windows
    # in the prediction side. No geographic coordinates or window identity features.
    for reg in [1, 10, 40]:
        p = np.zeros(len(y))
        for h in sorted(set(hole)):
            test = groups == h
            train = (~test) & (y >= 0)
            p[test] = logistic(x, y, train, reg)[test]
        for prob in np.arange(0.15, 0.90, 0.05):
            add(f"leave-hole-out logistic({reg}),cut={prob:.2f}", p >= prob)
    print(method, flush=True)


for method in names:
    screen_method(method)


def topline(r):
    return {k: v for k, v in r.items() if k != "windows"}


rank = sorted(
    results, key=lambda r: (min(r["precision"], r["recall"]), r["f1"]), reverse=True
)
bestrec = sorted(
    (r for r in results if r["precision"] >= 0.9),
    key=lambda r: (r["recall"], r["precision"]),
    reverse=True,
)
bestprec = sorted(
    (r for r in results if r["recall"] >= 0.9),
    key=lambda r: (r["precision"], r["recall"]),
    reverse=True,
)
summary = {
    "scored": sum(sum(doc["scored"]) for doc in labels.values()),
    "windows": len(windows),
    "primaryHoles": len({doc["hole"] for doc in labels.values()}),
    "distinctMethods": len(names),
    "evaluations": len(results),
    "pass": sum(r["precision"] >= 0.9 and r["recall"] >= 0.9 for r in results),
    "bestJoint": rank[0],
    "bestAtPrecision90": bestrec[0] if bestrec else None,
    "bestAtRecall90": bestprec[0] if bestprec else None,
    "baseline": [
        r
        for r in results
        if r["method"] == "typed" and r["rule"] in ("raw", "R2 presence")
    ],
    "bestMethod": {
        n: topline(next(r for r in rank if r["method"] == n)) for n in names
    },
}
selected = summary["baseline"] + [
    summary["bestJoint"],
    summary["bestAtPrecision90"],
    summary["bestAtRecall90"],
]
checks = [
    {**topline(s), "keep": masks[(s["method"], s["rule"])]}
    for s in selected
    if s is not None
]
(root / "score-checks.json").write_text(json.dumps(checks))
(root / "screen-summary.json").write_text(json.dumps(summary, indent=2))
for k in ("bestJoint", "bestAtPrecision90", "bestAtRecall90"):
    print(k, topline(summary[k]) if summary[k] else None)
print("passes", summary["pass"])
