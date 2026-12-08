"""Variables du jour même connues à l'instant de coupure (ADR-0024).

Le **tableau des départs** (``departure_board``) contient un vol par ligne : origine, compagnie,
départ programmé (UTC) et départ réel (UTC, absent si le vol est annulé). Pour un vol à prédire,
à sa coupure ``c = départ programmé − config.PREDICTION_HORIZON``, on ne lit que ce qu'un tableau
des départs montre à l'instant ``c`` :

- les vols **déjà partis** (départ réel ≤ ``c``) et leur retard observé ;
- les vols programmés dans ``(c − h, c]`` et **pas encore partis** à ``c`` (retardés ou annulés :
  il n'est pas nécessaire de savoir quand une annulation a été connue, seul compte le fait que
  l'avion n'est pas parti).

Un départ réel postérieur à ``c`` n'est jamais lu, ni l'issue du vol à prédire (son départ
programmé est après ``c``). Même code pour l'entraînement (``build``) et le service
(``serving``). Limite : en production réelle, ces variables exigeraient un flux de départs en
temps réel ; ici, elles sont reconstruites depuis les données historiques (mode rejeu).
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from aeropulse import config

BOARD_COLUMNS = ("origin", "carrier", "scheduled_utc", "actual_utc")
DEPARTED_WINDOWS_HOURS = (1, 3)
LONG_WINDOW_HOURS = 18
"""Fenêtre longue : approche « depuis le début de la journée » pour un vol du soir."""
BACKLOG_WINDOWS_HOURS = (1, 3)
CARRIER_LATE_WINDOW_HOURS = 3
CARRIER_DELAY_WINDOW_HOURS = 6
CARRIER_MIN_FLIGHTS = 3
"""En dessous de 3 vols de la compagnie dans la fenêtre, la variable est absente (NaN)."""

_NS = 10**9
_NEVER = np.iinfo(np.int64).max


def _utc_naive(values: Any) -> pd.Series:
    s = pd.to_datetime(pd.Series(values))
    if s.dt.tz is not None:
        s = s.dt.tz_convert("UTC").dt.tz_localize(None)
    return s.astype("datetime64[ns]")


def departure_board(flights: pd.DataFrame) -> pd.DataFrame:
    """Tableau des départs à partir des vols préparés (tous les vols, annulés compris).

    ``actual_utc`` = départ programmé + retard au départ ; absent (NaT) pour un vol annulé ou
    sans retard renseigné : un tel vol n'est jamais compté comme parti.
    """
    scheduled = _utc_naive(flights["scheduled_departure_utc"]).reset_index(drop=True)
    delay = pd.to_numeric(flights["departure_delay_minutes"], errors="coerce").reset_index(
        drop=True
    )
    gone = delay.notna() & ~flights["cancelled"].astype(bool).reset_index(drop=True)
    actual = (scheduled + pd.to_timedelta(delay, unit="m")).where(gone)
    board = pd.DataFrame(
        {
            "origin": flights["origin"].astype(str).to_numpy(),
            "carrier": flights["carrier"].astype(str).to_numpy(),
            "scheduled_utc": scheduled,
            "actual_utc": actual.astype("datetime64[ns]"),
        }
    )
    return board.sort_values(["origin", "scheduled_utc"], kind="stable").reset_index(drop=True)


def _int_ns(s: pd.Series) -> np.ndarray[Any, Any]:
    return s.to_numpy(dtype="datetime64[ns]").astype(np.int64)


def _departed(
    actual: np.ndarray[Any, Any],
    delay: np.ndarray[Any, Any],
    cut: np.ndarray[Any, Any],
    hours: int,
    min_n: int,
) -> tuple[np.ndarray[Any, Any], np.ndarray[Any, Any], np.ndarray[Any, Any]]:
    """Départs réels dans ``(c − h, c]`` (``actual`` trié) : nombre, part > 15 min, retard moyen."""
    cs_late = np.concatenate([[0.0], np.cumsum(delay > config.DELAY_THRESHOLD_MINUTES)])
    cs_delay = np.concatenate([[0.0], np.cumsum(delay)])
    hi = np.searchsorted(actual, cut, side="right")
    lo = np.searchsorted(actual, cut - hours * 3600 * _NS, side="right")
    n = hi - lo
    ok = n >= min_n
    denom = np.maximum(n, 1)
    late = np.where(ok, (cs_late[hi] - cs_late[lo]) / denom, np.nan)
    mean = np.where(ok, (cs_delay[hi] - cs_delay[lo]) / denom, np.nan)
    return n.astype("float64"), late, mean


def _backlog(
    scheduled: np.ndarray[Any, Any],
    actual: np.ndarray[Any, Any],
    cut: np.ndarray[Any, Any],
    hours: int,
) -> tuple[np.ndarray[Any, Any], np.ndarray[Any, Any], np.ndarray[Any, Any], np.ndarray[Any, Any]]:
    """Vols programmés dans ``(c − h, c]`` pas encore partis à ``c`` (``scheduled`` trié).

    Renvoie (programmés, part non partie, attente moyenne des non partis en minutes — 0 si
    aucun —, nombre de non partis).
    ``actual`` vaut ``_NEVER`` pour un vol annulé : jamais parti.
    """
    hi = np.searchsorted(scheduled, cut, side="right")
    lo = np.searchsorted(scheduled, cut - hours * 3600 * _NS, side="right")
    n = hi - lo
    waiting = np.zeros(len(cut))
    wait_minutes = np.zeros(len(cut))
    for k in range(int(np.max(n, initial=0))):
        idx = lo + k
        inside = idx < hi
        j = np.minimum(idx, len(scheduled) - 1)
        not_gone = inside & (actual[j] > cut)
        waiting += not_gone
        wait_minutes += np.where(not_gone, (cut - scheduled[j]) / (60 * _NS), 0.0)
    share = np.where(n > 0, waiting / np.maximum(n, 1), np.nan)
    wait = np.where(waiting > 0, wait_minutes / np.maximum(waiting, 1), 0.0)
    return n.astype("float64"), share, wait, waiting


def _group_features(
    board: pd.DataFrame, cut: np.ndarray[Any, Any], carrier_level: bool
) -> dict[str, np.ndarray[Any, Any]]:
    by_schedule = board.sort_values("scheduled_utc", kind="stable")
    scheduled = _int_ns(by_schedule["scheduled_utc"])
    actual_all = by_schedule["actual_utc"]
    known = _int_ns(actual_all.fillna(pd.Timestamp(0)))
    actual_or_never = np.where(actual_all.notna().to_numpy(), known, _NEVER)
    gone = board[board["actual_utc"].notna()].sort_values("actual_utc", kind="stable")
    actual = _int_ns(gone["actual_utc"])
    delay = ((actual - _int_ns(gone["scheduled_utc"])) / (60 * _NS)).astype("float64")
    out: dict[str, np.ndarray[Any, Any]] = {}
    if carrier_level:
        h = CARRIER_LATE_WINDOW_HOURS
        _, late, _ = _departed(actual, delay, cut, h, CARRIER_MIN_FLIGHTS)
        out[f"carrier_departed_late_share_{h}h"] = late
        n, share, _, _ = _backlog(scheduled, actual_or_never, cut, h)
        out[f"carrier_not_departed_share_{h}h"] = np.where(n >= CARRIER_MIN_FLIGHTS, share, np.nan)
        h = CARRIER_DELAY_WINDOW_HOURS
        _, _, mean = _departed(actual, delay, cut, h, CARRIER_MIN_FLIGHTS)
        out[f"carrier_departed_mean_delay_{h}h"] = mean
        return out
    for h in DEPARTED_WINDOWS_HOURS:
        n, late, mean = _departed(actual, delay, cut, h, 1)
        out[f"departed_n_{h}h"] = n
        out[f"departed_late_share_{h}h"] = late
        out[f"departed_mean_delay_{h}h"] = mean
    _, late, mean = _departed(actual, delay, cut, LONG_WINDOW_HOURS, 1)
    out[f"departed_late_share_{LONG_WINDOW_HOURS}h"] = late
    out[f"departed_mean_delay_{LONG_WINDOW_HOURS}h"] = mean
    for h in BACKLOG_WINDOWS_HOURS:
        n, share, wait, waiting = _backlog(scheduled, actual_or_never, cut, h)
        out[f"scheduled_n_{h}h"] = n
        out[f"not_departed_n_{h}h"] = waiting
        out[f"not_departed_share_{h}h"] = share
        out[f"not_departed_wait_{h}h"] = wait
    return out


def add_intraday_features(frame: pd.DataFrame, board: pd.DataFrame) -> pd.DataFrame:
    """Ajoute ``INTRADAY_FEATURES`` à ``frame`` (``origin``, ``carrier``,
    ``scheduled_departure_utc``), à partir du tableau des départs ``board``.

    L'ordre et l'index de ``frame`` sont conservés.
    """
    out = frame.copy()
    columns = {name: np.full(len(out), np.nan) for name in config.INTRADAY_FEATURES}
    cut_all = _int_ns(_utc_naive(out["scheduled_departure_utc"]) - config.PREDICTION_HORIZON)
    origin = out["origin"].astype(str).to_numpy()
    carrier = out["carrier"].astype(str).to_numpy()
    positions = np.arange(len(out))
    board_origin = board["origin"].astype(str).to_numpy()
    board_carrier = board["carrier"].astype(str).to_numpy()
    for o in np.unique(origin):
        rows = positions[origin == o]
        sub = board[board_origin == o]
        computed = _group_features(sub, cut_all[rows], carrier_level=False)
        for c in np.unique(carrier[rows]):
            rows_c = rows[carrier[rows] == c]
            sub_c = board[(board_origin == o) & (board_carrier == c)]
            by_carrier = _group_features(sub_c, cut_all[rows_c], carrier_level=True)
            if set(computed) | set(by_carrier) != set(columns):
                # le contrat de config et ce module doivent coïncider
                raise ValueError("variables du jour incohérentes avec config.INTRADAY_FEATURES")
            for name, values in by_carrier.items():
                columns[name][rows_c] = values
        for name, values in computed.items():
            columns[name][rows] = values
    for name, values in columns.items():
        out[name] = values
    return out
