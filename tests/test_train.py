from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from aeropulse import config
from aeropulse.models import train


def _ml(n: int = 600) -> pd.DataFrame:
    rng = np.random.default_rng(1)
    df = pd.DataFrame(
        {
            "carrier": rng.choice(["AA", "DL", "B6"], n),
            "origin": rng.choice(["JFK", "LGA", "EWR"], n),
            "destination": rng.choice(["LAX", "ATL", "ORD"], n),
            "route": rng.choice(["JFK-LAX", "LGA-ATL"], n),
            "season": rng.choice(["winter", "summer"], n),
        }
    )
    for col in config.NUMERIC_FEATURES:
        df[col] = rng.normal(size=n)
    df.loc[::17, "visibility_m"] = np.nan
    signal = df["visibility_m"].fillna(0) + rng.normal(scale=0.5, size=n)
    df["dep_delay"] = signal * 10
    df["is_delayed"] = (df["dep_delay"] > 5).astype("boolean")
    df["split"] = ["train"] * (n // 3) + ["validation"] * (n // 3) + ["test"] * (n - 2 * (n // 3))
    return df


def _close(a: dict[str, dict[str, float]], b: dict[str, dict[str, float]]) -> bool:
    """Égalité à 0,1 % près (XGBoost multi-thread n'est pas strictement déterministe)."""
    return a.keys() == b.keys() and all(
        np.isclose(a[m][k], b[m][k], rtol=1e-3, atol=1e-9) for m in a for k in a[m]
    )


def test_feature_matrix_follows_contract() -> None:
    x = train.features(_ml(30))
    assert list(x.columns) == list(config.FEATURE_COLUMNS)
    assert config.forbidden_columns_in(x.columns) == []


def test_run_produces_metrics_and_never_reads_test(tmp_path: Path) -> None:
    ml = _ml()
    path = tmp_path / "ml.parquet"
    ml.to_parquet(path, index=False)
    small = train.Settings(rf_trees=10, rf_max_depth=5, rf_min_samples_leaf=5, xgb_trees=20)
    r1 = train.run(path, small)
    assert set(r1["classification"]) == {"logistic_regression", "random_forest", "xgboost"}
    assert set(r1["regression"]) >= {"linear_regression", "random_forest", "xgboost_absolute_error"}
    assert r1["classification"]["xgboost"]["pr_auc"] > r1["classification"]["xgboost"]["prevalence"]
    ml.loc[ml["split"] == "test", "dep_delay"] = 1e6  # étiquettes du test altérées
    ml.loc[ml["split"] == "test", "is_delayed"] = True
    alt = tmp_path / "alt.parquet"
    ml.to_parquet(alt, index=False)
    r2 = train.run(alt, small)
    for key in ("classification", "regression"):
        assert _close(r1[key], r2[key])


def test_tuning_selects_on_validation_and_never_reads_test(tmp_path: Path) -> None:
    from aeropulse.models import tune

    ml = _ml()
    path = tmp_path / "ml.parquet"
    ml.to_parquet(path, index=False)
    r1 = tune.run(path, trials=2, max_trees=15)
    ml.loc[ml["split"] == "test", "dep_delay"] = 1e6
    ml.loc[ml["split"] == "test", "is_delayed"] = True
    alt = tmp_path / "alt.parquet"
    ml.to_parquet(alt, index=False)
    r2 = tune.run(alt, trials=2, max_trees=15)
    for task in ("classification", "regression"):
        assert r1[task]["best"]["params"] == r2[task]["best"]["params"]
        assert len(r1[task]["log"]) == 2
    assert r1["evaluated_on"] == "validation"


def test_final_freezes_models_without_reading_test(tmp_path: Path) -> None:
    from aeropulse.models import final

    ml = _ml()
    path = tmp_path / "ml.parquet"
    ml.to_parquet(path, index=False)
    r1 = final.run(path, tmp_path / "m1")
    for name in ("classifier.json", "regressor.json", "meta.json", "validation_report.json"):
        assert (tmp_path / "m1" / name).exists()
    meta = json.loads((tmp_path / "m1" / "meta.json").read_text(encoding="utf-8"))
    assert meta["feature_columns"] == list(config.FEATURE_COLUMNS)
    assert 0.0 < meta["threshold"] < 1.0
    ml.loc[ml["split"] == "test", "dep_delay"] = 1e6
    ml.loc[ml["split"] == "test", "is_delayed"] = True
    alt = tmp_path / "alt.parquet"
    ml.to_parquet(alt, index=False)
    r2 = final.run(alt, tmp_path / "m2")
    assert r1["classification"]["threshold"] == pytest.approx(r2["classification"]["threshold"])


def test_shap_is_additive_and_local_has_three_contributions(tmp_path: Path) -> None:
    from aeropulse.models import explain, final

    ml = _ml()
    path = tmp_path / "ml.parquet"
    ml.to_parquet(path, index=False)
    final.run(path, tmp_path / "m")
    report = explain.run(path, tmp_path / "m", sample=60)
    assert report["additivity_max_gap"] < 1e-3  # somme des contributions = marge du modèle
    assert len(report["global_importance"]) == len(config.FEATURE_COLUMNS)
    top = report["global_importance"][0]["mean_abs_shap"]
    assert top >= report["global_importance"][-1]["mean_abs_shap"]
    assert len(report["example"]["contributions"]) >= 3
    assert "pas une cause" in report["example"]["disclaimer"]


def test_final_evaluation_is_single_use_and_needs_flag(tmp_path: Path) -> None:
    from aeropulse.models import final, final_evaluation

    ml = _ml()
    ml["flight_date"] = "2025-03-01"
    ml["departure_hour"] = ml["departure_hour"].abs().astype(int) % 24
    path = tmp_path / "ml.parquet"
    ml.to_parquet(path, index=False)
    final.run(path, tmp_path / "m")
    with pytest.raises(PermissionError):
        final_evaluation.run(path, tmp_path / "m")  # sans l'indicateur explicite
    assert not (tmp_path / "m" / final_evaluation.REPORT_NAME).exists()
    report = final_evaluation.run(path, tmp_path / "m", final_evaluation=True)
    assert report["evaluated_on"] == "test" and report["n"] == len(ml[ml["split"] == "test"])
    assert set(report["artifact_sha256"]) == set(final_evaluation.ARTIFACTS)
    with pytest.raises(final_evaluation.AlreadyEvaluatedError):
        final_evaluation.run(path, tmp_path / "m", final_evaluation=True)


def _dated_ml(n: int = 1200) -> pd.DataFrame:
    ml = _ml(n)
    days = pd.date_range("2023-01-01", "2024-06-30", periods=n // 3).strftime("%Y-%m-%d")
    later = pd.date_range("2024-07-01", "2025-07-31", periods=n - n // 3).strftime("%Y-%m-%d")
    ml["flight_date"] = list(days) + list(later)
    ml["split"] = ["train"] * (n // 3) + ["validation"] * (n // 3) + ["test"] * (n - 2 * (n // 3))
    return ml


def test_temporal_folds_never_evaluate_before_fitting() -> None:
    from aeropulse.models import tune

    dates = pd.Series(pd.date_range("2023-01-01", "2024-06-30", freq="D"))
    folds = tune.temporal_folds(dates)
    assert len(folds) == tune.CV_FOLDS
    starts = []
    for fit, held in folds:
        assert dates[fit].max() < dates[held].min()
        assert not (fit & held).any()
        starts.append(dates[held].min())
    assert starts == sorted(starts)
    assert str(dates[folds[-1][1]].max().date()) == "2024-06-30"


def test_temporal_cv_reads_neither_validation_nor_test(tmp_path: Path) -> None:
    from aeropulse.models import tune

    ml = _dated_ml()
    path = tmp_path / "ml.parquet"
    ml.to_parquet(path, index=False)
    start = {"max_depth": 4, "learning_rate": 0.1, "min_child_weight": 5}
    r1 = tune.run_temporal_cv(path, trials=2, max_trees=15, start_params=start)
    assert r1["validation_used"] is False and r1["trials"] == 3
    assert r1["log"][0]["is_start"] and r1["log"][0]["params"] == start
    for split in ("validation", "test"):
        ml.loc[ml["split"] == split, "is_delayed"] = True  # étiquettes altérées
    alt = tmp_path / "alt.parquet"
    ml.to_parquet(alt, index=False)
    r2 = tune.run_temporal_cv(alt, trials=2, max_trees=15, start_params=start)
    assert [t["mean_pr_auc"] for t in r1["log"]] == pytest.approx(
        [t["mean_pr_auc"] for t in r2["log"]], rel=1e-3
    )


def test_train_job_applies_hyperparameters_and_rejects_unknown(tmp_path: Path) -> None:
    from aeropulse.mlops import train_job

    assert train_job.read_hyperparameters(tmp_path / "absent.json") is None
    hp = tmp_path / "hp.json"
    hp.write_text(json.dumps({"max_depth": "6", "learning_rate": "0.05"}), encoding="utf-8")
    params = train_job.read_hyperparameters(hp)
    assert params == {"max_depth": 6, "learning_rate": 0.05}
    assert isinstance(params["max_depth"], int)
    for bad in ({"booster": '"dart"'}, {"max_depth": '"6"'}, {"max_depth": "6.5"}):
        hp.write_text(json.dumps(bad), encoding="utf-8")
        with pytest.raises(ValueError):
            train_job.read_hyperparameters(hp)


def test_final_uses_given_classification_params(tmp_path: Path) -> None:
    from aeropulse.models import final

    ml = _ml()
    path = tmp_path / "ml.parquet"
    ml.to_parquet(path, index=False)
    given = {"max_depth": 3, "learning_rate": 0.2, "n_estimators": 12}
    report = final.run(path, tmp_path / "m", classification_params=given)
    assert report["classification_params"] == given
    meta = json.loads((tmp_path / "m" / "meta.json").read_text(encoding="utf-8"))
    assert meta["params"]["classification"] == given
