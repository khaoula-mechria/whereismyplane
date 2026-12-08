# AeroPulse (whereismyplane)

> Anciennement nommé **FlightWise**. Le dépôt s'appelle `whereismyplane`.

Plateforme d'analyse et de prédiction des retards de vols au départ de **JFK, EWR et LGA**, qui combine Data Engineering, Machine Learning, MLOps, AWS et IA générative. Région `us-east-1`, **budget maximal 100 USD/mois**, développement **local d'abord**.

## Ce que fait AeroPulse

- Estime la **probabilité qu'un vol parte avec plus de 15 minutes de retard**, calculée **1 heure avant le départ programmé (T-1h)** avec les seules informations disponibles à cet instant ([ADR-0023](docs/05-decisions/adr/0023-horizon-t-minus-1h.md), qui remplace le T-2h d'[ADR-0003](docs/05-decisions/adr/0003-t-minus-2h-horizon.md)). Aucune durée de retard n'est estimée : la régression est reportée ([ADR-0017](docs/05-decisions/adr/0017-regression-postponed.md)).
- Explique chaque prédiction avec SHAP (influence d'une variable, **pas** une cause).
- Fournit des statistiques historiques par compagnie, aéroport et itinéraire, masquées sous 30 vols.
- Propose un assistant conversationnel (Amazon Bedrock, Tool Calling) qui ne passe que par des outils nommés : aucun SQL libre, et toute réponse contenant un chiffre absent des résultats d'outils est retirée.

Les données sont **historiques** (janvier 2023 à juillet 2025) : l'API rejoue un vol de la période de test ou évalue un vol saisi avec la météo observée à T-1h. Ce ne sont **pas** des prédictions en temps réel.

## État du projet

Situation au 2026-11-21 ; l'état à jour est dans [docs/PROGRESS.md](docs/PROGRESS.md).

| Volet | État |
|---|---|
| Données (étapes 1–2) | Parquet NYC Flight Delays and Weather (1 056 897 vols) et météo NOAA téléchargés et profilés ; pipeline de préparation **terminé en local**. Licence de la table Mostly Right non établie : dépôt dans un bucket S3 privé autorisé, aucune publication des fichiers vol par vol (D-24, [ADR-0020](docs/05-decisions/adr/0020-licensed-data-private-storage.md)) |
| Variables T-1h et modèle (étapes 3–4) | **Terminés en local** : tests de non-fuite, découpage chronologique, classifieur XGBoost ; depuis le 2026-12-08, modèle **T-1h à 44 variables** `clf-0c10d71fa870` (variables du jour, [ADR-0024](docs/05-decisions/adr/0024-same-day-features-at-t1h.md)), entraîné sur SageMaker, seuil 0,220 choisi sur la validation (PR-AUC 0,486, [model-report.md](docs/04-quality/model-report.md) §14) |
| Pipeline SageMaker, CDK, API (étapes 5–7) | **Implémentés et testés en local** (`cdk synth` des 5 stacks sans erreur), **non déployés** : aucune ressource AWS créée. Architecture de test : [ADR-0018](docs/05-decisions/adr/0018-aws-test-deployment-architecture.md), **acceptée le 2026-11-25** |
| Interface | Console de test statique ([frontend/](frontend/README.md)) ; application React (T7.5–T7.7) non livrée |
| Assistant (étape 8) | Version de test implémentée, **désactivée** tant que le modèle Bedrock n'est pas choisi ([ADR-0012](docs/05-decisions/adr/0012-bedrock-model-selection.md)) |
| RAG et monitoring (étape 9) | Budget et alarmes décrits dans l'IaC ; RAG à faire |

Évaluation finale sur le jeu de test 2025 (200 417 vols, **usage unique**) : PR-AUC **0,415** (IC 95 % 0,410–0,420) contre 0,309 pour la meilleure baseline ; F1 0,447, précision 0,324, rappel 0,719, soit environ **2 alertes sur 3 fausses**. Détail et limites : [model-report.md](docs/04-quality/model-report.md) §8.

## Architecture en bref

```
Parquet + NOAA ─▶ data/ (nettoyage, météo ≤ T-1h) ─▶ features/ (variables T-1h, découpage) ─▶ models/ (XGBoost, SHAP)
                                   │                                                              │
                                   ▼                                                              ▼
                     analytics/ (seul module SQL, DuckDB)                     bundle versionné (modèle + tables, SHA-256)
                                   │                                                              │
                                   └──────────▶ api/ (Lambda : /v1/stats, /v1/meta, /v1/predict) ◀─┘
                                                     ▲
                                  assistant/ (Bedrock) ─▶ tools/ (outils nommés, listes blanches)
```

Sur AWS (déploiement de test, ADR-0018 acceptée le 2026-11-25) : S3 + catalogue Glue + Athena (plafond 1 Go par requête) pour les données, pipeline SageMaker `Prepare → Train → Evaluate → Register` avec approbation manuelle, **inférence dans la Lambda** (aucun endpoint SageMaker), API Gateway avec clé et quota derrière CloudFront, budget et alarmes CloudWatch. Détail : [architecture-overview.md](docs/02-architecture/architecture-overview.md), [infra/README.md](infra/README.md).

## Structure du dépôt

```
src/aeropulse/
  config.py     constantes centrales : seuil 15 min, horizon T-1h, colonnes interdites, dates du découpage
  data/         acquisition, validation, nettoyage, météo NOAA ≤ T-1h, tables de service
  features/     variables T-1h, historique strictement antérieur, cibles, découpage (entraînement et service)
  models/       baselines, entraînement, seuil, évaluation finale, SHAP, contrôle D-22, export
  analytics/    requêtes prédéfinies et moteur DuckDB : seul module qui contient du SQL
  mlops/        bundle de service, jobs SageMaker (Prepare, Train, Evaluate), promotion, garde-fous
  api/          gestionnaires Lambda (/v1/health, /v1/predict, /v1/meta, /v1/stats, /v1/chat)
  tools/        outils nommés de l'assistant, indépendants de Bedrock et de api/
  assistant/    boucle Bedrock bornée, prompt système, garde-fou contre les chiffres inventés
pipelines/sagemaker/   définition du pipeline SageMaker (JSON, sans SDK)
infra/                 application CDK (une stack par fichier) et image d'exécution
frontend/              console de test statique
scripts/               contexte d'image, scan de secrets, opérations AWS (scripts/aws), exploration (scripts/eda)
tests/                 tests unitaires, non-fuite, assertions CDK, règles d'architecture
docs/                  planification, architecture, qualité, décisions (ADR) ; index : docs/README.md
data/                  données locales, jamais versionnées
```

Règles de dépendance (vérifiées par `tests/test_architecture.py`) : `tools/` ne dépend ni de Bedrock ni de `api/` ; `features/` ne dépend d'aucune couche supérieure ; seul `analytics/` contient du SQL ; `assistant/` ne connaît que les outils.

## Démarrage rapide

Prérequis : Python ≥ 3.11 et [uv](https://docs.astral.sh/uv/) ([ADR-0014](docs/05-decisions/adr/0014-development-tooling.md)).

```bash
uv sync                                    # dépendances (verrouillées dans uv.lock)
uv run ruff check && uv run ruff format --check
uv run mypy                                # typage strict
uv run pytest                              # tests (sans AWS ni données réelles)
uv run python scripts/check_secrets.py     # scan de secrets, aussi en CI
```

Chaîne locale complète, une fois les données brutes placées dans `data/raw/` (non versionnées : licence et taille, voir [dataset-card.md](docs/dataset-card.md)) :

```bash
uv run python -m aeropulse.data.pipeline --expected-rows 1056897   # validation, nettoyage, Parquet, agrégats
uv run python -m aeropulse.features.build                          # ml_dataset (variables T-1h, découpage)
uv run python -m aeropulse.models.final                            # modèle figé, seuil sur la validation
uv run python -m aeropulse.models.release                          # export versionné (manifest.json)
uv run python -m aeropulse.data.serving_tables                     # tables de service et de rejeu
```

Le jeu de test ne sert qu'une fois : `aeropulse.models.final_evaluation` refuse une seconde exécution.

Synthèse CDK sans compte AWS (rien n'est déployé) :

```bash
uv run python scripts/build_lambda_context.py
npx --yes aws-cdk@2.1147.0 synth -q -c budget_email=ci@example.com
```

Déploiement, réentraînement, contrôle des coûts et destruction : [infra/README.md](infra/README.md). **Aucun déploiement payant sans demande explicite** ; ne jamais laisser d'endpoint SageMaker actif.

## Documentation

Tout est dans [docs/](docs/README.md) :

| Pour… | Voir |
|---|---|
| Comprendre le projet | [project-brief](docs/01-planning/project-brief.md) |
| Voir l'architecture | [architecture-overview](docs/02-architecture/architecture-overview.md), [system-components](docs/02-architecture/system-components.md) |
| Connaître le plan et les tâches | [ROADMAP](docs/ROADMAP.md), [task-breakdown](docs/03-project-management/task-breakdown.md) |
| Connaître le dataset | [dataset-card](docs/dataset-card.md), [data-dictionary](docs/data-dictionary.md) |
| Lire les résultats du modèle | [model-report](docs/04-quality/model-report.md), [eda-report](docs/04-quality/eda-report.md) |
| Maîtriser les coûts | [cost-estimate](docs/04-quality/cost-estimate.md) |
| Savoir où en est le projet | [PROGRESS](docs/PROGRESS.md) |
| Voir les décisions et blocages | [ADR](docs/05-decisions/adr/README.md), [decisions-pending](docs/05-decisions/decisions-pending.md) |

Sources : vols NYC Flight Delays and Weather (Mostly Right, licence non établie : usage privé, pas de redistribution, ADR-0020) ; météo NOAA NCEI Global Hourly (données ouvertes, attribution demandée), décodée et filtrée par AeroPulse, sans aval de NOAA.
