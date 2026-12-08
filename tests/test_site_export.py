"""Export des données du site (scripts/export_site_data.py) : fonctions pures, données fictives."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import export_site_data as site  # noqa: E402


@pytest.mark.parametrize(
    ("p", "band"),
    [
        (0.0, "low"),
        (0.199, "low"),
        (0.2, "medium"),
        (0.399, "medium"),
        (0.4, "high"),
        (0.9, "high"),
    ],
)
def test_risk_bands(p: float, band: str) -> None:
    assert site.risk_band(p) == band


ROW: dict[str, Any] = {
    "origin": "JFK",
    "destination": "LAX",
    "carrier": "B6",
    "departure_hour": 18,
    "day_of_week": 4,
    "month": 7,
    "season": "summer",
    "is_weekend": 0,
    "is_holiday": 1,
    "carrier_delay_rate_28d": 0.312,
    "origin_hour_delay_rate_28d": float("nan"),
    "temperature_c": 31.4,
    "wind_speed_mps": 9.2,
    "visibility_m": 3000.0,
    "ceiling_m": 22000.0,
    "scheduled_elapsed_minutes": 395.0,
    "weather_missing": False,
    "departed_late_share_3h": 0.42,
    "departed_mean_delay_1h": -3.2,
    "not_departed_n_1h": 4.0,
    "not_departed_share_1h": 0.25,
    "not_departed_wait_1h": 37.4,
    "not_departed_wait_3h": 0.0,
    "carrier_departed_mean_delay_6h": 21.6,
    "carrier_departed_late_share_3h": float("nan"),
}


@pytest.mark.parametrize(
    ("feature", "text"),
    [
        (
            "departure_hour",
            "Departure time around 18:00",
        ),  # ne doit pas servir de jour (bogue corrigé)
        ("day_of_week", "Day: Thursday"),
        ("month", "Month: July"),
        ("carrier", "Airline: JetBlue"),
        ("route", "Route JFK → LAX"),
        ("is_holiday", "Public holiday"),
        ("is_weekend", "Weekday flight"),
        (
            "carrier_delay_rate_28d",
            "Recent delays for JetBlue: 31% of flights late over the previous 4 weeks",
        ),
        (
            "origin_hour_delay_rate_28d",
            "Recent delays at JFK around this time: too few recent flights to measure",
        ),
        ("temperature_c", "Temperature 31°C"),
        ("visibility_m", "Visibility 3.0 km"),
        ("ceiling_m", "No low clouds"),
        ("scheduled_elapsed_minutes", "Scheduled flight time 6h35"),
        ("dewpoint_c", "Dew point: not available"),
        # Variables du jour (ADR-0024) : le tableau des départs au moment de l'estimation.
        (
            "departed_late_share_3h",
            "42% of departures from JFK in the 3 h before the estimate left late",
        ),
        (
            "departed_mean_delay_1h",
            "Departures from JFK in the 1 h before the estimate: 3 min early on average",
        ),
        (
            "not_departed_n_1h",
            "4 flights scheduled at JFK in the 1 h before the estimate had not left yet",
        ),
        (
            "not_departed_share_1h",
            "25% of flights scheduled at JFK in the 1 h before the estimate had not left yet",
        ),
        ("not_departed_wait_1h", "Flights still waiting at JFK: 37 min past schedule on average"),
        ("not_departed_wait_3h", "No flight waiting at JFK past its schedule"),
        (
            "carrier_departed_mean_delay_6h",
            "JetBlue departures from JFK in the 6 h before the estimate: 22 min late on average",
        ),
        (
            "carrier_departed_late_share_3h",
            "Too few JetBlue departures from JFK in the 3 h before the estimate to measure",
        ),
    ],
)
def test_reason_text_is_plain_english(feature: str, text: str) -> None:
    assert site.reason_text(feature, ROW) == text


def test_reasons_keep_direction_and_top_three() -> None:
    explanation = {
        "contributions": [
            {"feature": "departure_hour", "shap": 0.4},
            {"feature": "carrier", "shap": -0.2},
            {"feature": "month", "shap": 0.1},
            {"feature": "route", "shap": 0.05},
        ]
    }
    out = site.reasons(explanation, ROW)
    assert [r["direction"] for r in out] == ["up", "down", "up"] and len(out) == 3


def test_flight_id_uses_new_york_local_time() -> None:
    row = {
        "flight_date": "2025-04-17",
        "carrier": "B6",
        "flight_number": "319",
        "origin": "JFK",
        "scheduled_departure_utc": pd.Timestamp("2025-04-17T11:30:00Z"),
    }
    assert site.flight_id(row) == "2025-04-17_B6319_JFK_0730"  # UTC−4 en avril


def _flights(n_late_hour: int) -> pd.DataFrame:
    rows: list[tuple[Any, ...]] = []
    for i in range(40):
        rows.append(("JFK", "B6", "LAX", "Los Angeles Intl", 18, i < 10, 30.0 if i < 10 else -3.0))
    rows.extend([("JFK", "B6", "LAX", "Los Angeles Intl", 6, False, -5.0)] * n_late_hour)
    df = pd.DataFrame(
        rows,
        columns=[
            "origin",
            "carrier",
            "destination",
            "destination_name",
            "departure_hour",
            "is_delayed",
            "departure_delay_minutes",
        ],
    )
    df["ml_eligible"] = True
    df["cancelled"] = False
    df["ym"] = "2024-07"
    return df


def test_airport_stats_hide_small_samples() -> None:
    stats = site.airport_stats(_flights(5))["JFK"]
    summary = stats["periods"]["all"]["summary"]
    assert summary["flights"] == 45 and summary["delay_rate"] == pytest.approx(10 / 45, abs=1e-4)
    hours = {h["hour"]: h for h in stats["periods"]["all"]["by_hour"]}
    assert hours[18]["delay_rate"] == pytest.approx(0.25) and hours[6]["delay_rate"] is None  # < 30
    assert "2024-07" in stats["periods"] and stats["name"] == "John F. Kennedy"
    assert stats["periods"]["all"]["by_airline"][0]["name"] == "JetBlue"


def test_choose_day_picks_a_weekday_close_to_average() -> None:
    days: list[dict[str, Any]] = []
    for d, rate in (
        ("2025-04-14", 0.5),
        ("2025-04-15", 0.22),
        ("2025-04-19", 0.2),
        ("2025-04-16", 0.05),
    ):
        days.extend({"flight_date": d, "is_delayed": i < rate * 100} for i in range(100))
    test = pd.DataFrame(days)  # moyenne = 0,2425 ; le 19 est un samedi
    assert site.choose_day(test) == "2025-04-15"
