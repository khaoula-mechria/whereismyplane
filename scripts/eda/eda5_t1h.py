"""Variables candidates à l'horizon de ``config`` (T-1h) et ablation sur la validation.

Lit l'entraînement et la validation uniquement pour l'évaluation (le test n'est jamais évalué).
Les variables du jour même sont calculées sur tous les vols, mais chaque vol ne voit que des faits
**connus à son instant de coupure** (départ programmé − horizon) :

- départs **réels** ≤ coupure (retard observé) ;
- vols programmés ≤ coupure et **pas encore partis** à la coupure (retardés ou annulés : le
  tableau des départs le montre, sans avoir besoin de connaître l'heure de l'annulation) ;
- observations météo ≤ coupure.

Prérequis : ``eda3.py`` (``data/eda/wx_roll.parquet``). Écrit ``data/eda/cand_t1h.parquet`` et
``data/eda/ablation_t1h.json``.
"""

import json
import sys
import time

sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb

from aeropulse import config
from aeropulse.models import evaluate
from aeropulse.models.train import _categorical_dtypes

H = config.PREDICTION_HORIZON
LABEL = f"T-{H.total_seconds() / 3600:g}h"
SP = Path("data/eda")
NS = 10**9
KEYS = ["flight_date", "carrier", "flight_number", "origin", "scheduled_departure_utc"]

f = pd.read_parquet(
    "data/processed/flights",
    columns=[*KEYS, "departure_delay_minutes", "cancelled", "diverted", "ml_eligible", "is_delayed"],
)
f["sched"] = pd.to_datetime(f.scheduled_departure_utc).dt.tz_convert(None)
f["cut"] = f.sched - H
f["actual"] = f.sched + pd.to_timedelta(f.departure_delay_minutes, unit="m")
gone = f.departure_delay_minutes.notna() & ~f.cancelled
print(
    f"vols : {len(f)} | annulés {f.cancelled.mean():.2%} | retard absent hors annulation "
    f"{(f.departure_delay_minutes.isna() & ~f.cancelled).mean():.3%} | partis plus d'une heure "
    f"en avance (le vol se verrait lui-même) : {(f.departure_delay_minutes < -H.total_seconds() / 60).sum()}"
)


def i64(s: pd.Series) -> np.ndarray:
    return s.values.astype("datetime64[ns]").astype(np.int64)


def departed_window(dep: pd.DataFrame, cut: np.ndarray, hours: float, min_n: int = 1):
    """Départs réels dans (coupure − h, coupure] : nombre, part > 15 min, retard moyen."""
    t = i64(dep.actual)
    d = dep.departure_delay_minutes.to_numpy(float)
    cs_d = np.concatenate([[0.0], np.cumsum(d)])
    cs_l = np.concatenate([[0.0], np.cumsum(d > config.DELAY_THRESHOLD_MINUTES)])
    hi = np.searchsorted(t, cut, side="right")
    lo = np.searchsorted(t, cut - int(hours * 3600 * NS), side="right")
    n = hi - lo
    ok = n >= min_n
    return (
        n,
        np.where(ok, (cs_l[hi] - cs_l[lo]) / np.maximum(n, 1), np.nan),
        np.where(ok, (cs_d[hi] - cs_d[lo]) / np.maximum(n, 1), np.nan),
    )


def backlog_window(g: pd.DataFrame, cut: np.ndarray, hours: float):
    """Vols programmés dans (coupure − h, coupure] et pas encore partis à la coupure.

    Renvoie (programmés, part non partie, attente moyenne en minutes des non partis). Un vol
    annulé n'est jamais « parti » : on n'a pas besoin de savoir quand l'annulation a été connue.
    """
    s = g.sort_values("sched")
    ts = i64(s.sched)
    ta = np.where(s.gone.to_numpy(), i64(s.actual), np.iinfo(np.int64).max)
    hi = np.searchsorted(ts, cut, side="right")
    lo = np.searchsorted(ts, cut - int(hours * 3600 * NS), side="right")
    n = hi - lo
    waiting = np.zeros(len(cut))
    wait_min = np.zeros(len(cut))
    for k in range(int(n.max()) if len(n) else 0):
        idx = lo + k
        inside = idx < hi
        j = np.minimum(idx, len(ts) - 1)
        late = inside & (ta[j] > cut)
        waiting += late
        wait_min += np.where(late, (cut - ts[j]) / (60 * NS), 0.0)
    share = np.where(n > 0, waiting / np.maximum(n, 1), np.nan)
    mean_wait = np.where(waiting > 0, wait_min / np.maximum(waiting, 1), 0.0)
    return n, share, mean_wait, waiting


f["gone"] = gone
new = pd.DataFrame(index=f.index)
t0 = time.perf_counter()
for org, g in f.groupby("origin"):
    dep = g[g.gone].sort_values("actual")
    c = i64(g.cut)
    for h in (1, 3):
        n, lr, md = departed_window(dep, c, h)
        new.loc[g.index, f"dep_n_{h}h"] = n
        new.loc[g.index, f"dep_late_share_{h}h"] = lr
        new.loc[g.index, f"dep_mean_delay_{h}h"] = md
    n, lr, md = departed_window(dep, c, 18)
    new.loc[g.index, "dep_late_share_18h"] = lr
    new.loc[g.index, "dep_mean_delay_18h"] = md
    for h in (1, 3):
        n, share, wait, waiting = backlog_window(g, c, h)
        new.loc[g.index, f"sched_n_{h}h"] = n
        new.loc[g.index, f"backlog_share_{h}h"] = share
        new.loc[g.index, f"backlog_wait_{h}h"] = wait
        new.loc[g.index, f"backlog_n_{h}h"] = waiting
for (org, car), g in f.groupby(["origin", "carrier"]):
    dep = g[g.gone].sort_values("actual")
    c = i64(g.cut)
    n, lr, md = departed_window(dep, c, 3, min_n=3)
    new.loc[g.index, "car_late_share_3h"] = lr
    n, lr, md = departed_window(dep, c, 6, min_n=3)
    new.loc[g.index, "car_mean_delay_6h"] = md
    n, share, wait, waiting = backlog_window(g, c, 3)
    new.loc[g.index, "car_backlog_share_3h"] = np.where(n >= 3, share, np.nan)
print(f"variables du jour : {time.perf_counter() - t0:.0f} s", flush=True)

# Historique du numéro de vol (jours précédents seulement, comme features/history.py).
f["_date"] = pd.to_datetime(f.flight_date).dt.normalize()
scored = f[f.ml_eligible]
daily = (
    scored.groupby(["carrier", "flight_number", "origin", "_date"])["is_delayed"]
    .agg(delayed=lambda s: int(s.astype(bool).sum()), n="size")
    .reset_index()
    .sort_values("_date")
)
parts = []
for _, g in daily.groupby(["carrier", "flight_number", "origin"], sort=False):
    gi = g.set_index("_date")
    r = gi[["delayed", "n"]].rolling(f"{config.HISTORY_WINDOW_DAYS}D", closed="left").sum()
    r = r.reset_index()
    for k in ("carrier", "flight_number", "origin"):
        r[k] = g[k].iloc[0]
    parts.append(r)
fn = pd.concat(parts, ignore_index=True)
fn["flight_number_delay_rate_28d"] = (fn.delayed / fn.n).where(fn.n >= 10)
f = f.merge(
    fn[["carrier", "flight_number", "origin", "_date", "flight_number_delay_rate_28d"]],
    on=["carrier", "flight_number", "origin", "_date"],
    how="left",
)
new["flight_number_delay_rate_28d"] = f["flight_number_delay_rate_28d"].to_numpy()
cand = f[KEYS].join(new)
cand.to_parquet(SP / "cand_t1h.parquet")

# --- Ablation (validation) ---------------------------------------------------------------
ml = pd.read_parquet("data/ml/ml_dataset.parquet")
ml = ml[ml.split.isin(["train", "validation"])].copy()  # le test n'est pas chargé
ml = ml.merge(cand, on=KEYS, how="left", validate="one_to_one")
ml["cut"] = pd.to_datetime(ml.scheduled_departure_utc).dt.tz_convert(None) - H
wx = pd.read_parquet(SP / "wx_roll.parquet").sort_values("t")
ml = pd.merge_asof(
    ml.sort_values("cut"), wx, left_on="cut", right_on="t", left_by="origin",
    right_by="airport", direction="backward",
).drop(columns=["t", "airport"])
assert len(ml) == 621512 + 205657, len(ml)

BASE = list(config.FEATURE_COLUMNS)
DEPARTED = [
    "dep_n_1h", "dep_late_share_1h", "dep_mean_delay_1h", "dep_n_3h", "dep_late_share_3h",
    "dep_mean_delay_3h", "dep_late_share_18h", "dep_mean_delay_18h",
]
BACKLOG = [
    "sched_n_1h", "backlog_share_1h", "backlog_wait_1h", "sched_n_3h", "backlog_share_3h",
    "backlog_wait_3h", "backlog_n_3h",
]
CARRIER = ["car_late_share_3h", "car_mean_delay_6h", "car_backlog_share_3h"]
WX = ["wx_ts", "wx_snow", "wx_rain", "wx_freezing", "wx_fog", "wx_heavy", "gust3"]
FN = ["flight_number_delay_rate_28d"]
REDUNDANT = ("month", "scheduled_elapsed_minutes", "is_weekend", "dewpoint_c")
P = json.loads(Path("src/aeropulse/models/tuned_params.json").read_text("utf-8"))["classification"]
tr, va = ml[ml.split == "train"], ml[ml.split == "validation"]
dtypes = _categorical_dtypes(tr)
y_tr, y_va = tr.is_delayed.astype(float).to_numpy(), va.is_delayed.astype(float).to_numpy()


def X(df: pd.DataFrame, cols: list[str]) -> pd.DataFrame:
    x = df[cols].copy()
    for c in cols:
        if c in dtypes:
            v = x[c].astype(str)
            x[c] = pd.Categorical(v.where(v.isin(dtypes[c].categories)), dtype=dtypes[c])
        else:
            x[c] = pd.to_numeric(x[c].astype("float64"), errors="coerce")
    return x


results: dict[str, dict] = {}


def run(name: str, cols: list[str], params: dict) -> np.ndarray:
    config.assert_no_forbidden_columns(cols)
    t = time.perf_counter()
    m = xgb.XGBClassifier(
        tree_method="hist", enable_categorical=True, n_jobs=-1, random_state=42,
        eval_metric="aucpr", **params,
    )
    m.fit(X(tr, cols), y_tr, verbose=False)
    p = m.predict_proba(X(va, cols))[:, 1]
    thr = evaluate.best_f1_threshold(y_va, p)
    r = evaluate.classification_metrics(y_va, p, thr)
    results[name] = {
        "n_features": len(cols), "pr_auc": r.pr_auc, "roc_auc": r.roc_auc, "f1": r.f1,
        "precision": r.precision, "recall": r.recall, "threshold": thr,
        "calibration_gap": float(p.mean() - y_va.mean()),
    }
    print(
        f"{name:58s} {len(cols):2d} var. | PR-AUC {r.pr_auc:.3f} | ROC {r.roc_auc:.3f} | "
        f"F1 {r.f1:.3f} (P {r.precision:.3f} R {r.recall:.3f}, seuil {thr:.3f}) | "
        f"calib {p.mean() - y_va.mean():+.3f} | {time.perf_counter() - t:.0f} s",
        flush=True,
    )
    if name.startswith("tout"):
        gain = pd.Series(m.get_booster().get_score(importance_type="gain"))
        print("   gain (top 12):", gain.sort_values(ascending=False).head(12).round(1).to_dict())
    return p


print(f"\nAblation à {LABEL} (ajusté sur l'entraînement, mesuré sur la validation)")
run("modèle actuel", BASE, P)
run("+ départs réels du jour", BASE + DEPARTED, P)
run("+ vols pas encore partis (attente)", BASE + BACKLOG, P)
run("+ départs + attente", BASE + DEPARTED + BACKLOG, P)
run("+ départs + attente + compagnie", BASE + DEPARTED + BACKLOG + CARRIER, P)
run("+ phénomènes météo seuls", BASE + WX, P)
run("+ historique du numéro de vol seul", BASE + FN, P)
ALL = BASE + DEPARTED + BACKLOG + CARRIER + WX + FN
p_all = run("tout", ALL, P)
SLIM = [c for c in ALL if c not in REDUNDANT]
run("tout, sans mois ni doublons", SLIM, P)

va = va.assign(p=p_all)
print("\nPR-AUC du modèle « tout » par tranche horaire (validation) :")
for lo_h, hi_h in ((5, 9), (9, 12), (12, 16), (16, 20), (20, 24)):
    s = va[(va.departure_hour >= lo_h) & (va.departure_hour < hi_h)]
    if len(s):
        from sklearn.metrics import average_precision_score

        print(
            f"  {lo_h:2d} h–{hi_h:2d} h : {len(s):6d} vols, retards {s.is_delayed.mean():.3f}, "
            f"PR-AUC {average_precision_score(s.is_delayed.astype(float), s.p):.3f}"
        )
(SP / "ablation_t1h.json").write_text(
    json.dumps({"horizon": LABEL, "evaluated_on": "validation", "results": results}, indent=1),
    encoding="utf-8",
)
