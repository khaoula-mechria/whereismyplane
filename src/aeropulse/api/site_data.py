"""Données du site 3D servies derrière la clé d'API : ``GET /v1/site/{file}`` (D-24, ADR-0022).

``scripts/export_site_data.py`` écrit les fichiers du site, dont les fichiers vol par vol (licence
non établie) ; ``aeropulse_aws.py upload-site-data`` les dépose dans le bucket **privé** sous
``site/``. Cette route les relit et les renvoie tels quels : jamais de copie dans le bucket public
du site. Liste blanche stricte des noms (aucun chemin arbitraire) ; cache par conteneur, relu au
plus toutes les ``AEROPULSE_SITE_REFRESH_SECONDS`` secondes.
"""

from __future__ import annotations

import os
import re
import time
from collections.abc import Callable
from typing import Any, TypeGuard

from aeropulse import config

SHARED_FILES = ("airports", "names", "about", "assistant")
PER_AIRPORT = ("flights", "departures")
#: Noms autorisés, dans l'ordre d'envoi (même liste que le middleware de ``vite.config.ts``).
SITE_FILES: tuple[str, ...] = (
    *(f"{name}.json" for name in SHARED_FILES),
    *(f"{kind}-{airport}.json" for kind in PER_AIRPORT for airport in config.AIRPORTS),
)
_ALLOWED = frozenset(SITE_FILES)
_SHAPE = re.compile(r"^[a-z]+(?:-[A-Z]{3})?\.json$")
DEFAULT_PREFIX = "site/"
DEFAULT_REFRESH_SECONDS = 300

HEADERS = {
    "Content-Type": "application/json; charset=utf-8",
    # Données protégées par la clé : cache du navigateur seulement (jamais partagé).
    "Cache-Control": "private, max-age=300",
}

Reader = Callable[[str], bytes]


class UnknownSiteFileError(ValueError):
    """Nom de fichier hors de la liste blanche."""


class SiteDataUnavailableError(RuntimeError):
    """Fichier autorisé mais illisible (pas encore déposé, droits, réseau)."""


def is_allowed(name: object) -> TypeGuard[str]:
    return isinstance(name, str) and bool(_SHAPE.fullmatch(name)) and name in _ALLOWED


class SiteDataStore:
    """Lit les fichiers du site par une fonction ``reader(key) -> bytes`` (S3 ou disque)."""

    def __init__(
        self,
        reader: Reader,
        prefix: str = DEFAULT_PREFIX,
        refresh_seconds: float = DEFAULT_REFRESH_SECONDS,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._reader = reader
        self._prefix = prefix
        self._refresh = refresh_seconds
        self._clock = clock
        self._cache: dict[str, tuple[float, bytes]] = {}

    def get(self, name: object) -> bytes:
        if not is_allowed(name):
            raise UnknownSiteFileError(str(name)[:40])
        now = self._clock()
        cached = self._cache.get(name)
        if cached and now - cached[0] < self._refresh:
            return cached[1]
        try:
            body = self._reader(self._prefix + name)
        except Exception as exc:  # noqa: BLE001 - détail interne jamais renvoyé
            if cached:  # S3 momentanément indisponible : l'ancienne copie reste servie
                return cached[1]
            raise SiteDataUnavailableError(name) from exc
        self._cache[name] = (now, body)
        return body


def s3_reader(bucket: str) -> Reader:
    import boto3  # fourni par le runtime Lambda

    s3 = boto3.client("s3")

    def read(key: str) -> bytes:
        body: bytes = s3.get_object(Bucket=bucket, Key=key)["Body"].read()
        return body

    return read


_store: SiteDataStore | None = None


def get_store() -> SiteDataStore:
    global _store
    if _store is None:
        bucket = os.environ.get("AEROPULSE_DATA_BUCKET", "")
        if not bucket:
            raise RuntimeError("AEROPULSE_DATA_BUCKET manquant")
        _store = SiteDataStore(
            s3_reader(bucket),
            prefix=os.environ.get("AEROPULSE_SITE_PREFIX", DEFAULT_PREFIX),
            refresh_seconds=float(
                os.environ.get("AEROPULSE_SITE_REFRESH_SECONDS", DEFAULT_REFRESH_SECONDS)
            ),
        )
    return _store


def response(store: SiteDataStore, name: object) -> dict[str, Any]:
    """Réponse proxy API Gateway : le fichier tel quel (déjà du JSON exporté)."""
    return {"statusCode": 200, "headers": HEADERS, "body": store.get(name).decode("utf-8")}
