"""Route ``GET /v1/site/{file}`` : fichiers du site 3D derrière la clé (D-24, ADR-0022)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from aeropulse import config
from aeropulse.api import site_data, stats_handler

ROOT = Path(__file__).resolve().parents[1]


class FakeS3:
    def __init__(self, files: dict[str, bytes]) -> None:
        self.files = files
        self.reads: list[str] = []
        self.fail = False

    def __call__(self, key: str) -> bytes:
        self.reads.append(key)
        if self.fail or key not in self.files:
            raise OSError("NoSuchKey")
        return self.files[key]


def _event(name: object) -> dict[str, object]:
    return {
        "httpMethod": "GET",
        "resource": "/v1/site/{file}",
        "pathParameters": {"file": name},
        "requestContext": {"requestId": "req-1"},
    }


def test_whitelist_covers_every_exported_file_and_nothing_else() -> None:
    assert len(site_data.SITE_FILES) == 4 + 2 * len(config.AIRPORTS)
    assert "flights-JFK.json" in site_data.SITE_FILES
    for bad in (
        "../processed/flights/x.parquet",
        "flights-ORD.json",
        "airports.json/../x",
        "AIRPORTS.json",
        "airports",
        "",
        None,
        42,
    ):
        assert not site_data.is_allowed(bad)


def test_vite_middleware_uses_the_same_whitelist() -> None:
    """Le serveur de développement et l'API acceptent exactement les mêmes noms."""
    vite = (ROOT / "frontend" / "app" / "vite.config.ts").read_text(encoding="utf-8")
    for name in site_data.SHARED_FILES + site_data.PER_AIRPORT:
        assert name in vite
    for airport in config.AIRPORTS:
        assert airport in vite


def test_file_is_returned_verbatim_with_private_cache() -> None:
    s3 = FakeS3({"site/about.json": b'{"period": "2023-01 \xe2\x80\x93 2025-07"}'})
    store = site_data.SiteDataStore(s3)
    res = stats_handler.handler(_event("about.json"), site_store=store)
    assert res["statusCode"] == 200
    assert json.loads(res["body"]) == {"period": "2023-01 – 2025-07"}
    assert res["headers"]["Cache-Control"].startswith("private")
    assert s3.reads == ["site/about.json"]


def test_unknown_file_gives_404_without_reading_s3() -> None:
    s3 = FakeS3({})
    store = site_data.SiteDataStore(s3)
    for name in ("../secret.json", "flights-ORD.json", None):
        res = stats_handler.handler(_event(name), site_store=store)
        assert res["statusCode"] == 404
        assert json.loads(res["body"])["error"]["correlation_id"] == "req-1"
    assert s3.reads == []


def test_missing_object_gives_503_and_no_internal_detail() -> None:
    store = site_data.SiteDataStore(FakeS3({}))
    res = stats_handler.handler(_event("names.json"), site_store=store)
    assert res["statusCode"] == 503
    assert "NoSuchKey" not in res["body"]


def test_cache_is_reused_then_refreshed_and_survives_an_s3_outage() -> None:
    now = [0.0]
    s3 = FakeS3({"site/names.json": b"{}"})
    store = site_data.SiteDataStore(s3, refresh_seconds=300, clock=lambda: now[0])
    store.get("names.json")
    now[0] = 100
    store.get("names.json")
    assert len(s3.reads) == 1
    now[0] = 400
    s3.fail = True
    assert store.get("names.json") == b"{}"  # ancienne copie servie pendant la panne
    assert len(s3.reads) == 2


@pytest.mark.parametrize("method", ["POST", "PUT", "DELETE"])
def test_only_get_is_accepted(method: str) -> None:
    event = {**_event("names.json"), "httpMethod": method}
    res = stats_handler.handler(event, site_store=site_data.SiteDataStore(FakeS3({})))
    assert res["statusCode"] == 405
