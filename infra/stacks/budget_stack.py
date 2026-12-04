"""BudgetStack : budget mensuel AWS Budgets (D-12b, T0.6), seule stack hors de la région du projet.

AWS Budgets est un service global au compte, mais CloudFormation ne propose pas la ressource
``AWS::Budgets::Budget`` en ``eu-north-1`` (``TypeNotFoundException``, vérifié le 2026-12-03) :
elle est déclarée ici, en ``us-east-1`` (``BUDGET_REGION``). Tout le reste reste dans ``REGION``
(ADR-0021).

- Budget de 100 USD/mois : alertes **réelles** à 50 %, 80 %, 100 % et alerte de **prévision** à
  100 %, par e-mail à chaque adresse fournie. Rappel : un budget notifie, il ne coupe pas les
  dépenses.
- Synthétiseur historique (``LegacyStackSynthesizer``) : la stack n'a aucun actif et son modèle
  fait moins de 50 Kio, donc la CLI l'envoie directement à CloudFormation, sans ``cdk bootstrap``
  en ``us-east-1``. Le synthétiseur « identifiants de la CLI » publie, lui, le modèle dans le
  bucket de bootstrap : il échouait (« No bucket named cdk-…-us-east-1 », 2026-12-03).
"""

from __future__ import annotations

from typing import Any

import aws_cdk as cdk
from aws_cdk import aws_budgets as budgets
from constructs import Construct

from infra.constants import PROJECT
from infra.settings import Settings

BUDGET_THRESHOLDS = (50, 80, 100)


class BudgetStack(cdk.Stack):
    def __init__(
        self, scope: Construct, construct_id: str, *, settings: Settings, **kwargs: Any
    ) -> None:
        super().__init__(scope, construct_id, synthesizer=cdk.LegacyStackSynthesizer(), **kwargs)

        def notification(
            kind: str, pct: int
        ) -> budgets.CfnBudget.NotificationWithSubscribersProperty:
            return budgets.CfnBudget.NotificationWithSubscribersProperty(
                notification=budgets.CfnBudget.NotificationProperty(
                    notification_type=kind,
                    comparison_operator="GREATER_THAN",
                    threshold=pct,
                    threshold_type="PERCENTAGE",
                ),
                subscribers=[
                    budgets.CfnBudget.SubscriberProperty(subscription_type="EMAIL", address=email)
                    for email in settings.budget_emails
                ],
            )

        budgets.CfnBudget(
            self,
            "MonthlyBudget",
            budget=budgets.CfnBudget.BudgetDataProperty(
                budget_name=f"{PROJECT}-monthly",
                budget_type="COST",
                time_unit="MONTHLY",
                budget_limit=budgets.CfnBudget.SpendProperty(
                    amount=settings.budget_usd, unit="USD"
                ),
            ),
            notifications_with_subscribers=[
                *(notification("ACTUAL", p) for p in BUDGET_THRESHOLDS),
                notification("FORECASTED", 100),
            ],
        )
