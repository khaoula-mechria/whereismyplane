"""Exporte les données du site (``frontend/app``) depuis les données locales et le vrai modèle.

Sorties dans ``data/site/`` (non versionné). Licence de la table Mostly Right inconnue (option (a)
retenue par le propriétaire, 2026-11-23) : ces fichiers contiennent des enregistrements vol par vol
et ne doivent **jamais** être copiés dans le bucket public du site ; en développement, le serveur
Vite les sert depuis ``data/site`` ; une fois déployés, ils devront passer derrière la clé d'API.

- ``airports.json``           statistiques par aéroport et par mois (+ « all ») ;
- ``flights-<AIRPORT>.json``  vols les plus en retard par compagnie (et par mois), risque, raisons ;
- ``departures-<AIRPORT>.json`` tableau des départs d'une journée de 2025, prédictions du modèle ;
- ``about.json``              période, modèle, bandes de risque vérifiées sur la validation ;
- ``assistant.json``          réponses aux trois questions suggérées (chiffres réels, sources).

Usage : ``uv run python scripts/export_site_data.py [--day AAAA-MM-JJ]``
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from aeropulse import config, rag  # noqa: E402
from aeropulse.models.predict import Predictor  # noqa: E402
from build_rag_index import secret_labels  # noqa: E402

OUT = ROOT / "data" / "site"
TZ = config.LOCAL_TIMEZONE
LOW_MAX, MEDIUM_MAX = 0.20, 0.40  # bandes de risque (0,20 = seuil de décision du modèle)
TOP_ALL, TOP_MONTH, TOP_DESTINATIONS, MIN_AIRLINE_FLIGHTS = 20, 5, 8, 1000
AIRPORT_NAMES = {"JFK": "John F. Kennedy", "EWR": "Newark Liberty", "LGA": "LaGuardia"}
AIRLINES = {
    "9E": "Endeavor Air", "AA": "American Airlines", "AS": "Alaska Airlines", "B6": "JetBlue",
    "DL": "Delta Air Lines", "F9": "Frontier Airlines", "G4": "Allegiant Air",
    "HA": "Hawaiian Airlines", "MQ": "Envoy Air", "NK": "Spirit Airlines", "OO": "SkyWest Airlines",
    "UA": "United Airlines", "WN": "Southwest Airlines", "YX": "Republic Airways",
}  # fmt: skip
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
          "September", "October", "November", "December"]  # fmt: skip
FEATURE_LABELS = {
    "temperature_c": "Temperature", "dewpoint_c": "Dew point", "dewpoint_spread_c": "Humidity",
    "wind_speed_mps": "Wind", "visibility_m": "Visibility", "ceiling_m": "Cloud base",
    "sea_level_pressure_hpa": "Air pressure", "weather_age_minutes": "Weather report age",
    "distance_miles": "Flight distance", "scheduled_elapsed_minutes": "Scheduled flight time",
}  # fmt: skip
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
KEY = ["flight_date", "carrier", "flight_number", "origin", "scheduled_departure_utc"]


# --------------------------------------------------------------------------- utilitaires purs
def risk_band(p: float) -> str:
    return "low" if p < LOW_MAX else "medium" if p < MEDIUM_MAX else "high"


def _num(v: Any) -> float | None:
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) else f


def _pct(v: Any) -> str:
    f = _num(v)
    return "n/a" if f is None else f"{f * 100:.0f}%"


def airline_name(code: str) -> str:
    return AIRLINES.get(code, code)


def _minutes_late(x: float) -> str:
    return f"{x:.0f} min late on average" if x >= 0 else f"{-x:.0f} min early on average"


SAME_DAY = re.compile(
    r"^(carrier_)?(departed|scheduled|not_departed)_(n|late_share|mean_delay|share|wait)_(\d+)h$"
)


def same_day_text(feature: str, row: dict[str, Any]) -> str | None:
    """Variables du jour (ADR-0024) : ce que montrait le tableau des départs à l'estimation."""
    m = SAME_DAY.match(feature)
    if m is None:
        return None
    by_carrier, what, stat, hours = m.group(1), m.group(2), m.group(3), m.group(4)
    origin = row.get("origin", "?")
    who = f"{airline_name(str(row.get('carrier', '')))} " if by_carrier else ""
    window = f"in the {hours} h before the estimate"
    f = _num(row.get(feature))
    if f is None:
        return f"Too few {who}departures from {origin} {window} to measure"
    n = int(f)
    if what == "departed":
        if stat == "n":
            return f"{n} {who}departures from {origin} {window}"
        if stat == "late_share":
            return f"{_pct(f)} of {who}departures from {origin} {window} left late"
        subject = f"{who}departures" if who else "Departures"
        return f"{subject} from {origin} {window}: {_minutes_late(f)}"
    if what == "scheduled":
        return f"{n} {who}departures scheduled at {origin} {window}"
    if stat == "n":
        return f"{n} {who}flights scheduled at {origin} {window} had not left yet"
    if stat == "share":
        return f"{_pct(f)} of {who}flights scheduled at {origin} {window} had not left yet"
    if n == 0:
        return f"No flight waiting at {origin} past its schedule"
    return f"Flights still waiting at {origin}: {f:.0f} min past schedule on average"


def reason_text(feature: str, row: dict[str, Any]) -> str:
    """Phrase anglaise simple décrivant une variable du modèle pour ce vol (pas une cause)."""
    v = row.get(feature)
    origin, dest = row.get("origin", "?"), row.get("destination", "?")
    airline = airline_name(str(row.get("carrier", "")))
    same_day = same_day_text(feature, row)
    if same_day is not None:
        return same_day
    rate_words = {
        "origin_hour_delay_rate_28d": f"Recent delays at {origin} around this time",
        "carrier_delay_rate_28d": f"Recent delays for {airline}",
        "route_delay_rate_28d": f"Recent delays on {origin} → {dest}",
        "origin_delay_rate_28d": f"Recent delays at {origin}",
    }
    if feature in rate_words:
        f = _num(v)
        if f is None:
            return f"{rate_words[feature]}: too few recent flights to measure"
        return f"{rate_words[feature]}: {_pct(f)} of flights late over the previous 4 weeks"
    f = _num(v)
    n = int(f) if f is not None else 0
    simple: dict[str, Callable[[], str]] = {
        "departure_hour": lambda: f"Departure time around {n:02d}:00",
        "carrier": lambda: f"Airline: {airline}",
        "route": lambda: f"Route {origin} → {dest}",
        "destination": lambda: f"Destination: {dest}",
        "origin": lambda: f"Departure airport: {origin}",
        "season": lambda: f"Season: {v}",
        "month": lambda: f"Month: {MONTHS[n - 1]}" if 1 <= n <= 12 else "Month",
        "day_of_week": lambda: f"Day: {WEEKDAYS[n - 1]}" if 1 <= n <= 7 else "Day of the week",
        "is_weekend": lambda: "Weekend flight" if n else "Weekday flight",
        "is_holiday": lambda: "Public holiday" if n else "Not a public holiday",
        "weather_missing": lambda: "No recent weather report" if n else "Recent weather report",
    }
    if feature in simple:
        return simple[feature]()
    if f is None:
        return f"{FEATURE_LABELS.get(feature, feature.replace('_', ' '))}: not available"
    x = f
    measured: dict[str, Callable[[], str]] = {
        "temperature_c": lambda: f"Temperature {x:.0f}°C",
        "dewpoint_c": lambda: f"Dew point {x:.0f}°C (air humidity)",
        "dewpoint_spread_c": lambda: f"Humidity: temperature is {x:.0f}°C above the dew point",
        "wind_speed_mps": lambda: f"Wind {x:.0f} m/s",
        "visibility_m": lambda: f"Visibility {x / 1000:.1f} km",
        "ceiling_m": lambda: "No low clouds" if x >= 20000 else f"Cloud base at {x:.0f} m",
        "sea_level_pressure_hpa": lambda: f"Air pressure {x:.0f} hPa",
        "weather_age_minutes": lambda: f"Weather report {x:.0f} min old",
        "distance_miles": lambda: f"Flight distance {x:,.0f} miles",
        "scheduled_elapsed_minutes": lambda: (
            f"Scheduled flight time {int(x) // 60}h{int(x) % 60:02d}"
        ),
    }
    if feature in measured:
        return measured[feature]()
    return f"{FEATURE_LABELS.get(feature, feature.replace('_', ' '))}: {x:g}"


def reasons(explanation: dict[str, Any], row: dict[str, Any], k: int = 3) -> list[dict[str, Any]]:
    out = []
    for c in explanation["contributions"][:k]:
        out.append(
            {
                "text": reason_text(str(c["feature"]), row),
                "direction": "up" if float(c["shap"]) > 0 else "down",
                "feature": c["feature"],
            }
        )
    return out


def weather(row: dict[str, Any]) -> dict[str, Any]:
    vis, ceil = _num(row.get("visibility_m")), _num(row.get("ceiling_m"))
    return {
        "temperature_c": _num(row.get("temperature_c")),
        "wind_mps": _num(row.get("wind_speed_mps")),
        "visibility_km": None if vis is None else round(vis / 1000, 1),
        "cloud_base_m": None if ceil is None or ceil >= 20000 else ceil,
        "report_age_min": _num(row.get("weather_age_minutes")),
        "missing": bool(row.get("weather_missing")),
    }


def local_time(ts: Any) -> str:
    return pd.Timestamp(ts).tz_convert(TZ).strftime("%H:%M")


def records(df: pd.DataFrame) -> list[dict[str, Any]]:
    return [{str(k): v for k, v in r.items()} for r in df.to_dict("records")]


def flight_id(row: dict[str, Any]) -> str:
    hhmm = local_time(row["scheduled_departure_utc"]).replace(":", "")
    return f"{row['flight_date']}_{row['carrier']}{row['flight_number']}_{row['origin']}_{hhmm}"


# --------------------------------------------------------------------------- statistiques
def _rate_block(g: pd.DataFrame) -> dict[str, Any]:
    scored = g[g["ml_eligible"]]
    n = len(scored)
    ok = n >= config.MIN_SAMPLE_SIZE
    return {
        "flights": int(len(g)),
        "scored": int(n),
        "delay_rate": round(float(scored["is_delayed"].astype(float).mean()), 4) if ok else None,
        "avg_delay_min": round(float(scored["departure_delay_minutes"].mean()), 1) if ok else None,
        "cancel_rate": round(float(g["cancelled"].mean()), 4) if len(g) else None,
    }


def airport_stats(flights: pd.DataFrame) -> dict[str, Any]:
    """Statistiques par aéroport et par mois (``all`` + ``AAAA-MM``) ; < 30 vols → ``None``."""
    out: dict[str, Any] = {}
    for airport, ga in flights.groupby("origin"):
        periods: dict[str, Any] = {}
        for key, gp in [("all", ga), *ga.groupby("ym")]:
            hours = [{"hour": int(h), **_rate_block(gh)} for h, gh in gp.groupby("departure_hour")]
            airlines = sorted(
                (
                    {"code": str(c), "name": airline_name(str(c)), **_rate_block(gc)}
                    for c, gc in gp.groupby("carrier")
                ),
                key=lambda a: -(a["delay_rate"] or -1),
            )
            dests = [
                {
                    "code": str(d),
                    "name": str(gd["destination_name"].dropna().iloc[0])
                    if gd["destination_name"].notna().any()
                    else str(d),
                    **_rate_block(gd),
                }
                for d, gd in gp.groupby("destination")
            ]
            dests = sorted(
                (d for d in dests if d["delay_rate"] is not None), key=lambda d: -d["delay_rate"]
            )
            periods[str(key)] = {
                "summary": _rate_block(gp),
                "by_hour": hours,
                "by_airline": airlines,
                "top_destinations": dests[:TOP_DESTINATIONS],
            }
        out[str(airport)] = {
            "name": AIRPORT_NAMES.get(str(airport), str(airport)),
            "periods": periods,
        }
    return out


# --------------------------------------------------------------------------- vols et prédictions
def score(predictor: Predictor, rows: pd.DataFrame) -> list[dict[str, Any]]:
    """Probabilité, bande, 3 raisons et météo pour chaque ligne (features du jeu ML)."""
    if rows.empty:
        return []
    proba = predictor.predict(rows)["delay_probability"].to_numpy()
    expl = predictor.explain(rows, top_k=3)
    out = []
    for i, rec in enumerate(records(rows)):
        p = float(proba[i])
        out.append(
            {
                "risk": round(p, 3),
                "band": risk_band(p),
                "reasons": reasons(expl[i], rec),
                "weather": weather(rec),
            }
        )
    return out


def flight_record(
    rec: dict[str, Any], scored: dict[str, Any], names: dict[str, str]
) -> dict[str, Any]:
    dest = str(rec["destination"])
    delay = _num(rec.get("dep_delay"))
    return {
        "id": flight_id(rec),
        "date": str(rec["flight_date"]),
        "time": local_time(rec["scheduled_departure_utc"]),
        "flight": f"{rec['carrier']} {rec['flight_number']}",
        "carrier": str(rec["carrier"]),
        "destination": dest,
        "actual_delay_min": None if delay is None else round(delay),
        "was_late": bool(rec["is_delayed"]),
        **scored,
    }


def choose_day(test: pd.DataFrame) -> str:
    """Jour de semaine de 2025 dont le taux de retard est le plus proche de la moyenne de 2025."""
    days = (
        test.assign(d=pd.to_datetime(test["flight_date"]))
        .groupby("flight_date")
        .agg(
            n=("is_delayed", "size"),
            rate=("is_delayed", lambda s: float(s.astype(float).mean())),
            d=("d", "first"),
        )
    )
    days = days[(days["d"].dt.day_of_week < 5) & (days["n"] >= days["n"].median())]
    target = float(test["is_delayed"].astype(float).mean())
    return str((days["rate"] - target).abs().idxmin())


# --------------------------------------------------------------------------- assistant hors ligne
def assistant_answers(stats: dict[str, Any], flights: pd.DataFrame) -> list[dict[str, Any]]:
    jfk = stats["JFK"]["periods"]["all"]["by_airline"]
    big = [a for a in jfk if a["scored"] >= MIN_AIRLINE_FLIGHTS and a["delay_rate"] is not None]
    worst, second = big[0], big[1]
    scored = flights[flights["ml_eligible"]]
    by_hour = scored.groupby("departure_hour")["is_delayed"].agg(
        lambda s: float(s.astype(float).mean())
    )
    hours = [int(h) for h in by_hour.index.tolist()]
    early, late_h = min(hours), max(hours, key=lambda h: float(by_hour.loc[h]))

    horizon_h = int(config.PREDICTION_HORIZON.total_seconds() // 3600)
    label = f"T-{horizon_h}h"
    in_words = "one hour" if horizon_h == 1 else f"{horizon_h} hours"
    index = rag.build_index(ROOT, secret_check=secret_labels)
    hit = index.search(f"horizon de prédiction {label}", 1)[0]
    same_day = index.search(f"variables du jour même connues à {label} tableau des départs", 1)[0]
    return [
        {
            "question": "Which airline has the most delays at JFK?",
            "answer": (
                f"At JFK, {worst['name']} has the highest share of late departures: "
                f"{_pct(worst['delay_rate'])} of {worst['scored']:,} flights left "
                "more than 15 minutes late. "
                f"Next is {second['name']} with {_pct(second['delay_rate'])}."
            ),
            "origin": "data",
            "sources": [
                {"label": "Flight statistics, JFK, all airlines with at least 1,000 flights"}
            ],
        },
        {
            "question": "Why are evening flights more delayed?",
            "answer": (
                "Delays build up as the day goes on: "
                f"{_pct(by_hour.loc[early])} of flights leave late around {early:02d}:00, "
                f"against {_pct(by_hour.loc[late_h])} around {late_h:02d}:00. "
                "Later flights inherit the delays of the earlier ones."
            ),
            "origin": "data",
            "sources": [{"label": "Flight statistics, delay rate by hour, all three airports"}],
        },
        {
            "question": f"What does '{label}' mean?",
            "answer": (
                f"{label} means the risk is estimated {in_words} before the scheduled "
                "departure, using only what is known at that moment: schedule, airline, route, "
                "the last weather report, the delay rates of the previous 28 days, and the "
                "airport's departure board at that time (flights already gone and their delays, "
                "flights still waiting to leave)."
            ),
            "origin": "documents",
            "sources": [
                {"label": s.passage.title, "path": s.passage.path}
                for i, s in enumerate((hit, same_day))
                if i == 0 or s.passage.path != hit.passage.path
            ],
        },
    ]


# --------------------------------------------------------------------------- export
def export(out: Path, day: str | None = None) -> dict[str, Any]:
    flights = pd.read_parquet(ROOT / "data" / "processed" / "flights")
    flights["ym"] = pd.to_datetime(flights["flight_date"]).dt.strftime("%Y-%m")
    flights["is_delayed"] = flights["is_delayed"].fillna(False).astype(bool)
    named = flights.dropna(subset=["destination_name"]).drop_duplicates("destination")
    names = {
        str(d): str(n) for d, n in zip(named["destination"], named["destination_name"], strict=True)
    }
    stats = airport_stats(flights)
    ml = pd.read_parquet(ROOT / "data" / "ml" / "ml_dataset.parquet")
    ml["ym"] = pd.to_datetime(ml["flight_date"]).dt.strftime("%Y-%m")
    predictor = Predictor(ROOT / "data" / "ml" / "release")
    out.mkdir(parents=True, exist_ok=True)
    sizes: dict[str, int] = {}

    def write(name: str, payload: Any) -> None:
        text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        (out / name).write_text(text, encoding="utf-8")
        sizes[name] = len(text.encode("utf-8"))

    write("airports.json", stats)
    write("names.json", {"airlines": AIRLINES, "airports": names})

    for airport in config.AIRPORTS:
        ga = ml[ml["origin"] == airport]
        picks: dict[str, dict[str, list[int]]] = {}
        for carrier, gc in ga.groupby("carrier"):
            ordered = gc.sort_values("dep_delay", ascending=False)
            entry = {"all": list(ordered.index[:TOP_ALL])}
            for ym, gm in ordered.groupby("ym"):
                entry[str(ym)] = list(gm.index[:TOP_MONTH])
            picks[str(carrier)] = entry
        rows = sorted({i for e in picks.values() for idx in e.values() for i in idx})
        subset = ml.loc[rows]
        by_index = {
            i: flight_record(rec, s, names)
            for i, rec, s in zip(rows, records(subset), score(predictor, subset), strict=True)
        }
        write(
            f"flights-{airport}.json",
            {c: {k: [by_index[i] for i in idx] for k, idx in e.items()} for c, e in picks.items()},
        )

    test = ml[ml["split"] == "test"]
    chosen = day or choose_day(test)
    for airport in config.AIRPORTS:
        board = test[
            (test["flight_date"].astype(str) == chosen) & (test["origin"] == airport)
        ].sort_values("scheduled_departure_utc")
        flights_out = [
            flight_record(rec, s, names)
            for rec, s in zip(records(board), score(predictor, board), strict=True)
        ]
        date = pd.Timestamp(chosen)
        label = f"{WEEKDAYS[date.weekday()]}, {date.day} {MONTHS[date.month - 1]} {date.year}"
        write(
            f"departures-{airport}.json",
            {
                "date": chosen,
                "label": label,
                "flights": flights_out,
            },
        )

    val = ml[ml["split"] == "validation"]
    vp = predictor.predict(val)["delay_probability"].to_numpy()
    vb = pd.Series([risk_band(float(p)) for p in vp], index=val.index)
    bands = [
        {
            "band": b,
            "share_of_flights": round(float((vb == b).mean()), 4),
            "actually_late": round(float(val.loc[vb == b, "is_delayed"].astype(float).mean()), 4),
        }
        for b in ("low", "medium", "high")
    ]
    write(
        "about.json",
        {
            "period": {"start": str(config.STUDY_START), "end": str(config.STUDY_END)},
            "airports": [{"code": a, "name": AIRPORT_NAMES[a]} for a in config.AIRPORTS],
            "model_version": predictor.model_version,
            "risk_bands": {
                "low_below": LOW_MAX,
                "high_from": MEDIUM_MAX,
                "checked_on": "validation",
                "bands": bands,
            },
            "departures_day": chosen,
        },
    )
    write("assistant.json", assistant_answers(stats, flights))
    return {"day": chosen, "files": sizes, "total_bytes": sum(sizes.values())}


def main(argv: Sequence[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, default=OUT)
    p.add_argument("--day", help="jour du tableau des départs (2025, période de test)")
    args = p.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(export(args.out, args.day), indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
