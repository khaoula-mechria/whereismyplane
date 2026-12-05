"""Paramètres communs de l'application CDK : région, nommage, étiquettes, contexte.

Région imposée ``eu-north-1`` (ADR-0021, qui remplace ``us-east-1`` d'ADR-0011). Aucune valeur
sensible n'est versionnée : les adresses de notification du budget viennent du contexte
``-c budget_email=...`` ou de la variable d'environnement ``AEROPULSE_BUDGET_EMAIL`` (jamais de
``cdk.context.json`` committé). Plusieurs adresses se séparent par des virgules :
``-c budget_email=a@exemple.org,b@exemple.org``.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from pathlib import Path

import aws_cdk as cdk

from infra.constants import ENVIRONMENT, PROJECT, REGION

ROOT = Path(__file__).resolve().parent.parent
TAGS = {"project": PROJECT, "environment": ENVIRONMENT, "managed-by": "cdk"}
DEFAULT_BUDGET_USD = 100  # D-12b
MAX_BUDGET_EMAILS = 10  # AWS Budgets : 10 abonnés e-mail au plus par notification
_EMAIL = re.compile(r"^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$")
_MODEL_ID = re.compile(r"^[a-z0-9][a-z0-9.\-:]{2,127}$")


class SettingsError(ValueError):
    """Paramètre de déploiement manquant ou invalide."""


def parse_emails(raw: str) -> tuple[str, ...]:
    """Adresses séparées par des virgules ou des points-virgules, sans doublon, toutes valides."""
    emails = tuple(dict.fromkeys(e.strip() for e in re.split(r"[,;]", raw) if e.strip()))
    if not emails or not all(_EMAIL.fullmatch(e) for e in emails):
        raise SettingsError(
            "adresse(s) de notification du budget requise(s) : "
            "-c budget_email=<adresse>[,<adresse>] ou AEROPULSE_BUDGET_EMAIL"
        )
    if len(emails) > MAX_BUDGET_EMAILS:
        raise SettingsError(f"au plus {MAX_BUDGET_EMAILS} adresses de notification du budget")
    return emails


@dataclass(frozen=True)
class Settings:
    budget_emails: tuple[str, ...]
    budget_usd: int
    runtime_image_dir: Path
    src_dir: Path
    site_dir: Path  # console de test statique, servie sous /console/
    app_dir: Path  # build du site 3D (frontend/app/dist), servi à la racine
    account: str | None
    bedrock_model_id: str | None = None  # assistant désactivé si absent (ADR-0012)

    @staticmethod
    def from_app(app: cdk.App) -> Settings:
        emails = parse_emails(
            str(
                app.node.try_get_context("budget_email")
                or os.environ.get("AEROPULSE_BUDGET_EMAIL", "")
            )
        )
        image_dir = Path(str(app.node.try_get_context("runtime_image_dir") or "build/runtime"))
        if not image_dir.is_absolute():
            image_dir = ROOT / image_dir
        if not (image_dir / "Dockerfile").is_file():
            raise SettingsError(
                f"contexte d'image absent ({image_dir}) : lancer "
                "`uv run python scripts/build_lambda_context.py` avant `cdk synth/deploy`"
            )
        app_dir = Path(str(app.node.try_get_context("site_app_dir") or "frontend/app/dist"))
        if not app_dir.is_absolute():
            app_dir = ROOT / app_dir
        if not (app_dir / "index.html").is_file():
            raise SettingsError(
                f"build du site 3D absent ({app_dir}) : lancer `npm ci` puis `npm run build` "
                "dans frontend/app avant `cdk synth/deploy`"
            )
        budget = int(app.node.try_get_context("budget_usd") or DEFAULT_BUDGET_USD)
        model_id = str(
            app.node.try_get_context("bedrock_model_id")
            or os.environ.get("AEROPULSE_BEDROCK_MODEL_ID", "")
        ).strip()
        if model_id and not _MODEL_ID.fullmatch(model_id):
            raise SettingsError(f"identifiant de modèle Bedrock invalide : {model_id!r}")
        return Settings(
            budget_emails=emails,
            budget_usd=budget,
            runtime_image_dir=image_dir,
            src_dir=ROOT / "src",
            site_dir=ROOT / "frontend" / "test-console",
            app_dir=app_dir,
            account=os.environ.get("CDK_DEFAULT_ACCOUNT"),
            bedrock_model_id=model_id or None,
        )

    @property
    def env(self) -> cdk.Environment:
        return cdk.Environment(account=self.account, region=REGION)
