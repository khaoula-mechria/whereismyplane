"""Constantes de déploiement communes à la CDK et à ``scripts/aws`` (sans import CDK)."""

from __future__ import annotations

REGION = "eu-north-1"  # ADR-0021 (remplace la région d'ADR-0011)
# AWS Budgets (global au compte) : CloudFormation ne le propose pas en eu-north-1 (vérifié le
# 2026-12-03). Seule la stack du budget est déclarée dans cette région.
BUDGET_REGION = "us-east-1"
PROJECT = "aeropulse"
ENVIRONMENT = "dev"
STACK_PREFIX = "AeroPulse"
STACKS = {
    "data": f"{STACK_PREFIX}-Data",
    "ml": f"{STACK_PREFIX}-ML",
    "backend": f"{STACK_PREFIX}-Backend",
    "frontend": f"{STACK_PREFIX}-Frontend",
    "monitoring": f"{STACK_PREFIX}-Monitoring",
}
MODEL_PACKAGE_GROUP = "aeropulse-delay-classifier"
BUNDLE_POINTER_KEY = "releases/current.json"
PREVIOUS_POINTER_KEY = "releases/previous.json"
PROCESSED_PREFIX = "processed/flights/"
RAW_PREFIX = "raw/"
# Données du site 3D (dont fichiers vol par vol) : bucket privé, servies par /v1/site (D-24).
SITE_PREFIX = "site/"
# API REST (BackendStack, et émulation LocalStack) : protection du budget par clé (IR-02).
API_STAGE = "live"
RATE_LIMIT = 5  # requêtes par seconde
BURST_LIMIT = 10
DAILY_QUOTA = 2000  # requêtes par jour
