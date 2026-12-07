"""Réglage des hyperparamètres XGBoost (T4.4).

Deux méthodes, toutes deux à graine fixe ; le jeu de test n'est jamais lu :

- ``run_temporal_cv`` (**méthode retenue**, 2026-12-07) : validation croisée temporelle à
  l'intérieur de l'**entraînement** (fenêtres croissantes, chaque pli évalué sur le trimestre qui
  suit). La **validation n'est pas lue** : elle reste une mesure honnête du modèle choisi.
  Classification seulement (ADR-0017), ``scale_pos_weight`` fixé à 1 pour garder des
  probabilités calibrées (contrôle D-22).
- ``run`` (historique, T4.4) : sélection directement sur la validation, donc légèrement optimiste.

Commande : ``uv run python -m aeropulse.models.tune --method cv``.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import xgboost as xgb

from aeropulse import config
from aeropulse.features.split import select_split
from aeropulse.models import evaluate
from aeropulse.models.train import _as_xgb, _categorical_dtypes, features

PARAMS_PATH = Path(__file__).with_name("tuned_params.json")

SPACE: dict[str, list[float | int]] = {
    "max_depth": [4, 6, 8, 10],
    "learning_rate": [0.03, 0.05, 0.1],
    "min_child_weight": [1, 5, 20, 50],
    "subsample": [0.7, 0.85, 1.0],
    "colsample_bytree": [0.6, 0.8, 1.0],
    "reg_lambda": [1.0, 5.0, 20.0],
}
IMBALANCE_WEIGHTS = [1.0, 2.0, 4.0]  # scale_pos_weight, classification uniquement
MAX_TREES = 1000
EARLY_STOPPING = 30

# Validation croisée temporelle (classification).
CV_FOLDS = 3
CV_FOLD_MONTHS = 3
CV_SPACE: dict[str, list[float | int]] = {
    "max_depth": [4, 5, 6, 8],
    "learning_rate": [0.03, 0.05, 0.1],
    "min_child_weight": [5, 20, 50, 100],
    "subsample": [0.7, 0.85, 1.0],
    "colsample_bytree": [0.5, 0.7, 0.85, 1.0],
    "reg_lambda": [1.0, 5.0, 20.0, 50.0],
}
CV_MAX_TREES = 2000


def temporal_folds(
    flight_date: pd.Series, n_folds: int = CV_FOLDS, months: int = CV_FOLD_MONTHS
) -> list[tuple[np.ndarray[Any, Any], np.ndarray[Any, Any]]]:
    """Plis chronologiques à fenêtre croissante sur les dates fournies (entraînement seul).

    Le pli ``k`` s'ajuste sur tout ce qui précède un bloc de ``months`` mois et s'évalue sur ce
    bloc ; les ``n_folds`` derniers blocs de la période servent d'évaluation. Aucune date
    d'évaluation n'est antérieure à une date d'ajustement du même pli.
    """
    dates = pd.to_datetime(flight_date).dt.normalize()
    end = dates.max() + pd.Timedelta(days=1)
    folds = []
    for k in range(n_folds, 0, -1):
        start = end - pd.DateOffset(months=months * k)
        stop = start + pd.DateOffset(months=months)
        fit = (dates < start).to_numpy()
        held = ((dates >= start) & (dates < stop)).to_numpy()
        if not fit.any() or not held.any():
            raise ValueError("période trop courte pour la validation croisée temporelle")
        folds.append((fit, held))
    return folds


def sample_cv_params(rng: np.random.Generator) -> dict[str, Any]:
    return {k: v[int(rng.integers(len(v)))] for k, v in CV_SPACE.items()}


def run_temporal_cv(
    ml_path: Path,
    trials: int = 24,
    seed: int = 42,
    max_trees: int = CV_MAX_TREES,
    start_params: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Recherche aléatoire évaluée par validation croisée temporelle sur l'entraînement.

    ``start_params`` (paramètres en service) est évalué en premier, dans les mêmes conditions :
    le choix ne change que si un essai fait mieux en moyenne. Le nombre d'arbres retenu est la
    moyenne des meilleures itérations des plis (arrêt anticipé sur le bloc évalué).
    """
    ml = pd.read_parquet(ml_path)
    train = select_split(ml, "train")  # ni la validation ni le test ne sont lus
    folds = temporal_folds(train["flight_date"])
    x_all = features(train)
    y_all = train[config.TARGET_CLASSIFICATION].astype(float).to_numpy()
    common = {
        "n_estimators": max_trees,
        "tree_method": "hist",
        "enable_categorical": True,
        "early_stopping_rounds": EARLY_STOPPING,
        "n_jobs": -1,
        "random_state": seed,
        "scale_pos_weight": 1.0,
    }
    rng = np.random.default_rng(seed)
    candidates: list[dict[str, Any]] = []
    if start_params:
        keep = set(CV_SPACE)
        candidates.append({k: v for k, v in start_params.items() if k in keep})
    candidates += [sample_cv_params(rng) for _ in range(trials)]
    log: list[dict[str, Any]] = []
    for i, params in enumerate(candidates):
        start = time.perf_counter()
        scores, trees = [], []
        for fit, held in folds:
            dtypes = _categorical_dtypes(train[fit])
            x_fit, x_held = _as_xgb(x_all[fit], dtypes), _as_xgb(x_all[held], dtypes)
            model = xgb.XGBClassifier(eval_metric="aucpr", **common, **params)
            model.fit(x_fit, y_all[fit], eval_set=[(x_held, y_all[held])], verbose=False)
            score = model.predict_proba(x_held)[:, 1]
            scores.append(evaluate.classification_metrics(y_all[held], score).pr_auc)
            trees.append(int(model.best_iteration) + 1)
        entry = {
            "params": params,
            "is_start": bool(start_params) and i == 0,
            "fold_pr_auc": [float(s) for s in scores],
            "mean_pr_auc": float(np.mean(scores)),
            "n_trees": int(round(float(np.mean(trees)))),
            "seconds": round(time.perf_counter() - start, 1),
        }
        log.append(entry)
        print(f"cv {i + 1}/{len(candidates)}: {entry['mean_pr_auc']:.4f} {params}", flush=True)
    best = max(log, key=lambda t: t["mean_pr_auc"])
    return {
        "method": "temporal_cv",
        "fitted_on": "train",
        "evaluated_on": "train (plis chronologiques)",
        "validation_used": False,
        "folds": [
            {
                "fit_end": str(train["flight_date"][fit].max())[:10],
                "held_start": str(train["flight_date"][held].min())[:10],
                "held_end": str(train["flight_date"][held].max())[:10],
                "n_fit": int(fit.sum()),
                "n_held": int(held.sum()),
            }
            for fit, held in folds
        ],
        "trials": len(candidates),
        "best": best,
        "log": log,
    }


def sample_params(rng: np.random.Generator, *, classification: bool) -> dict[str, Any]:
    params: dict[str, Any] = {k: v[int(rng.integers(len(v)))] for k, v in SPACE.items()}
    if classification:
        params["scale_pos_weight"] = IMBALANCE_WEIGHTS[int(rng.integers(len(IMBALANCE_WEIGHTS)))]
    return params


def run(
    ml_path: Path, trials: int = 12, seed: int = 42, max_trees: int = MAX_TREES
) -> dict[str, Any]:
    ml = pd.read_parquet(ml_path)
    train = select_split(ml, "train")
    val = select_split(ml, "validation")  # le test n'est jamais sélectionné ici
    dtypes = _categorical_dtypes(train)
    x_tr, x_val = _as_xgb(features(train), dtypes), _as_xgb(features(val), dtypes)
    y_cls_tr = train[config.TARGET_CLASSIFICATION].astype(float).to_numpy()
    y_cls = val[config.TARGET_CLASSIFICATION].astype(float).to_numpy()
    y_reg_tr = train[config.TARGET_REGRESSION].to_numpy(dtype="float64")
    y_reg = val[config.TARGET_REGRESSION].to_numpy(dtype="float64")
    common = {
        "n_estimators": max_trees,
        "tree_method": "hist",
        "enable_categorical": True,
        "early_stopping_rounds": EARLY_STOPPING,
        "n_jobs": -1,
        "random_state": seed,
    }
    out: dict[str, Any] = {"evaluated_on": "validation", "fitted_on": "train", "trials": trials}
    rng = np.random.default_rng(seed)
    for task in ("classification", "regression"):
        log: list[dict[str, Any]] = []
        for i in range(trials):
            params = sample_params(rng, classification=task == "classification")
            start = time.perf_counter()
            if task == "classification":
                model = xgb.XGBClassifier(eval_metric="aucpr", **common, **params)
                model.fit(x_tr, y_cls_tr, eval_set=[(x_val, y_cls)], verbose=False)
                score = model.predict_proba(x_val)[:, 1]
                metric = evaluate.classification_metrics(y_cls, score)
                value = metric.pr_auc
            else:
                model = xgb.XGBRegressor(
                    objective="reg:absoluteerror", eval_metric="mae", **common, **params
                )
                model.fit(x_tr, y_reg_tr, eval_set=[(x_val, y_reg)], verbose=False)
                value = evaluate.regression_metrics(y_reg, model.predict(x_val)).mae
            log.append(
                {
                    "params": params,
                    "n_trees": int(model.best_iteration) + 1,
                    "value": float(value),
                    "seconds": round(time.perf_counter() - start, 1),
                }
            )
            print(f"{task} {i + 1}/{trials}: {value:.4f} {params}", flush=True)
        best = (max if task == "classification" else min)(log, key=lambda t: t["value"])
        out[task] = {
            "criterion": "pr_auc (max)" if task == "classification" else "mae (min)",
            "best": best,
            "log": log,
        }
    return out


def main(argv: Sequence[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--ml-dataset", type=Path, default=Path("data/ml/ml_dataset.parquet"))
    p.add_argument("--out", type=Path, default=Path("data/ml/tuning.json"))
    p.add_argument("--trials", type=int, default=12)
    p.add_argument(
        "--method",
        choices=("cv", "validation"),
        default="cv",
        help="cv : validation croisée temporelle sur l'entraînement (retenue) ; "
        "validation : ancienne sélection sur la validation (T4.4)",
    )
    args = p.parse_args(argv)
    if args.method == "cv":
        current = json.loads(PARAMS_PATH.read_text(encoding="utf-8"))["classification"]
        report = run_temporal_cv(args.ml_dataset, trials=args.trials, start_params=current)
    else:
        report = run(args.ml_dataset, trials=args.trials)
    args.out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
