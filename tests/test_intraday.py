"""Variables du jour connues à la coupure (ADR-0024) : valeurs et non-fuite."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from aeropulse import config
from aeropulse.features import intraday

DEPARTURE = pd.Timestamp("2024-03-14T12:00:00Z")
CUT = DEPARTURE.tz_localize(None) - config.PREDICTION_HORIZON  # 11:00 UTC


def _at(minutes: float) -> pd.Timestamp:
    """Heure UTC relative à la coupure (négatif = avant)."""
    return pd.Timestamp(CUT + pd.Timedelta(minutes=minutes)).tz_localize("UTC")


def _flights(rows: list[tuple[str, str, float, float | None, bool]]) -> pd.DataFrame:
    """(origine, compagnie, départ programmé relatif à la coupure, retard, annulé)."""
    return pd.DataFrame(
        {
            "origin": [r[0] for r in rows],
            "carrier": [r[1] for r in rows],
            "scheduled_departure_utc": [_at(r[2]) for r in rows],
            "departure_delay_minutes": [np.nan if r[3] is None else r[3] for r in rows],
            "cancelled": [r[4] for r in rows],
        }
    )


BOARD_ROWS: list[tuple[str, str, float, float | None, bool]] = [
    ("JFK", "AA", -50, 30.0, False),  # parti à -20 : en retard
    ("JFK", "AA", -40, 0.0, False),  # parti à -40 : à l'heure
    ("JFK", "B6", -30, 90.0, False),  # programmé à -30, part à +60 : PAS encore parti
    ("JFK", "B6", -20, None, True),  # annulé : jamais parti
    ("JFK", "AA", -150, 10.0, False),  # parti à -140 : fenêtre 3 h seulement
    ("JFK", "AA", 30, -5.0, False),  # programmé après la coupure
    ("LGA", "AA", -10, 120.0, False),  # autre aéroport : jamais compté pour JFK
]
QUERY = pd.DataFrame({"origin": ["JFK"], "carrier": ["AA"], "scheduled_departure_utc": [DEPARTURE]})


def _features(rows: list[tuple[str, str, float, float | None, bool]]) -> pd.Series:
    board = intraday.departure_board(_flights(rows))
    return intraday.add_intraday_features(QUERY, board)[list(config.INTRADAY_FEATURES)].iloc[0]


def test_values_follow_the_departure_board_at_the_cutoff() -> None:
    x = _features(BOARD_ROWS)
    assert x["departed_n_1h"] == 2
    assert x["departed_late_share_1h"] == pytest.approx(0.5)
    assert x["departed_mean_delay_1h"] == pytest.approx(15.0)
    assert x["departed_n_3h"] == 3
    assert x["departed_mean_delay_3h"] == pytest.approx(40 / 3)
    # Programmés dans l'heure : -50, -40, -30, -20 ; non partis : -30 (retard) et -20 (annulé).
    assert x["scheduled_n_1h"] == 4
    assert x["not_departed_n_1h"] == 2
    assert x["not_departed_share_1h"] == pytest.approx(0.5)
    assert x["not_departed_wait_1h"] == pytest.approx(25.0)  # (30 + 20) / 2 minutes d'attente
    # Compagnie AA à JFK : 3 départs dans les 3 h, dont 1 en retard.
    assert x["carrier_departed_late_share_3h"] == pytest.approx(1 / 3)
    assert x["carrier_not_departed_share_3h"] == pytest.approx(0.0)


def test_a_departure_after_the_cutoff_is_never_read() -> None:
    reference = _features(BOARD_ROWS)
    later = list(BOARD_ROWS)
    later[2] = ("JFK", "B6", -30, 400.0, False)  # part encore plus tard : rien ne change
    later[5] = ("JFK", "AA", 30, 300.0, False)  # vol programmé après la coupure
    pd.testing.assert_series_equal(reference, _features(later))


def test_cancellation_timing_is_not_needed() -> None:
    """Annulé ou encore retardé à la coupure : le tableau des départs montre la même chose."""
    reference = _features(BOARD_ROWS)
    delayed = list(BOARD_ROWS)
    delayed[3] = ("JFK", "B6", -20, 45.0, False)  # part à +25 au lieu d'être annulé
    pd.testing.assert_series_equal(reference, _features(delayed))


def test_the_outcome_of_the_flight_itself_is_never_used() -> None:
    own = ("JFK", "AA", 60, 0.0, False)  # le vol à prédire (départ programmé = coupure + 1 h)
    a = _features([*BOARD_ROWS, own])
    b = _features([*BOARD_ROWS, ("JFK", "AA", 60, 500.0, False)])
    c = _features([*BOARD_ROWS, ("JFK", "AA", 60, None, True)])
    pd.testing.assert_series_equal(a, b)
    pd.testing.assert_series_equal(a, c)


def test_other_airports_are_ignored_and_small_carrier_samples_hidden() -> None:
    base = _features(BOARD_ROWS)
    extra = _features([*BOARD_ROWS, ("LGA", "AA", -15, 200.0, False)])
    pd.testing.assert_series_equal(base, extra)
    few = _features(BOARD_ROWS[:2])  # 2 vols AA : sous le minimum de 3
    assert np.isnan(few["carrier_departed_late_share_3h"])
    assert np.isnan(few["carrier_departed_mean_delay_6h"])


def test_empty_board_gives_counts_of_zero_and_missing_rates() -> None:
    x = _features([])
    assert x["departed_n_1h"] == 0 and x["scheduled_n_3h"] == 0
    assert np.isnan(x["departed_late_share_3h"]) and np.isnan(x["not_departed_share_1h"])


def test_order_and_index_of_the_frame_are_kept() -> None:
    frame = pd.DataFrame(
        {
            "origin": ["LGA", "JFK", "JFK"],
            "carrier": ["AA", "AA", "B6"],
            "scheduled_departure_utc": [DEPARTURE, DEPARTURE, DEPARTURE],
        },
        index=[7, 3, 5],
    )
    out = intraday.add_intraday_features(frame, intraday.departure_board(_flights(BOARD_ROWS)))
    assert list(out.index) == [7, 3, 5]
    assert out.loc[3, "departed_n_1h"] == 2 and out.loc[5, "departed_n_1h"] == 2
    # Le seul vol LGA, programmé à -10 avec 120 min de retard, part à +110 : pas encore parti.
    assert out.loc[7, "departed_n_1h"] == 0 and out.loc[7, "not_departed_n_1h"] == 1
    assert np.isnan(out.loc[5, "carrier_not_departed_share_3h"])  # 2 vols B6 : sous le minimum
