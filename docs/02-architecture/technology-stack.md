# Pile technologique

Statut : **C** = confirmé (synthèse) ; **T** = tranché par le propriétaire ; **P** = proposé, à approuver ; **V** = en attente de vérification. Région `us-east-1` ; la disponibilité de chaque service dans cette région est à vérifier avant déploiement (A-10). Budget : 100 USD/mois ([cost-estimate.md](../04-quality/cost-estimate.md)).

## Services AWS

| Domaine | Technologie | Statut | Rôle | Alternatives considérées |
|---|---|---|---|---|
| Stockage | Amazon S3 | C | Zones raw / processed / analytics, documents, frontend | — |
| Catalogue / ETL | AWS Glue (Data Catalog, jobs PySpark) | C | Schémas, transformations | Scripts Python/DuckDB seuls : probablement suffisants pour un volume de l'ordre du million de lignes (annoncé, non vérifié) ; Glue/PySpark conservé car confirmé, avec un coût d'exécution à estimer (voir note) |
| SQL | Amazon Athena | C | Statistiques et requêtes | Redshift, RDS |
| ML | Amazon SageMaker (Pipelines, Model Registry, endpoints) | C | Entraînement, registre, inférence | Entraînement local + déploiement Lambda |
| API | API Gateway (REST ou HTTP) | C | Exposition, clé d'API et limitation de débit (D-05) | — ; type d'API à choisir en T6.5 selon la prise en charge des clés d'API et plans d'utilisation (à vérifier dans la documentation) |
| Backend | AWS Lambda (Python) | C | Validation, orchestration, outils | Conteneurs (ECS) : non justifié |
| LLM | Amazon Bedrock | C | Raisonnement, choix d'outils, rédaction | — ; **modèle non choisi (V)**, voir [ADR-0012](../05-decisions/adr/0012-bedrock-model-selection.md) |
| RAG | Bedrock Knowledge Bases | C, si retenu | Recherche documentaire | Index maison sur S3 ; magasin vectoriel décidé à l'étape 9 (D-15) ; voir note coût |
| Frontend | S3 + CloudFront | C | Hébergement statique | — |
| Supervision | CloudWatch (+ Model Monitor en option) | C | Logs, métriques, alertes | — |
| Sécurité | IAM, chiffrement, Secrets Manager si nécessaire | C | Accès, secrets | — |
| Coûts | AWS Budgets (50 %, 80 %, 100 % de 100 USD), Cost Explorer | T | Alertes de dépense (sans arrêt automatique garanti) | — |
| IaC | AWS CDK (Python) | T | Stacks versionnées | Terraform, CDK TypeScript |

**Note Glue** : pour ce volume, pandas ou DuckDB suffiraient techniquement. Glue/PySpark est conservé car il fait partie du périmètre confirmé (Data Engineering), mais le travail de transformation sera d'abord écrit et validé en local ([ADR-0005](../05-decisions/adr/0005-local-first-development.md)). **Implémenté** : la transformation est écrite en pandas/DuckDB ; le déploiement de test l'exécute en SageMaker Processing et n'utilise Glue que comme catalogue (projection de partitions), sans job PySpark ; il n'utilise pas non plus d'endpoint SageMaker (modèle dans la Lambda) — [ADR-0018](../05-decisions/adr/0018-aws-test-deployment-architecture.md), **acceptée le 2026-11-25**.

**Note RAG** : le magasin vectoriel associé à une Knowledge Base peut avoir un coût de base notable selon l'option choisie. À vérifier dans la documentation AWS actuelle avant l'étape 9 (R-11).

## Langages et bibliothèques

Statut **I** = implémenté (versions dans `uv.lock`).

| Domaine | Choix | Statut |
|---|---|---|
| Langage principal | Python ≥ 3.11 (`pyproject.toml`) ; image d'exécution Lambda et SageMaker sur la base `public.ecr.aws/lambda/python:3.13` | I |
| Dépendances | uv | T (D-11) |
| Données locales | pandas, PyArrow, DuckDB | I |
| Qualité des données | Contrôles bloquants écrits maison (`data/validate.py`) | I |
| ML | scikit-learn, XGBoost | C (algorithmes), I |
| Explicabilité | SHAP : contributions exactes de XGBoost (`pred_contribs`), sans la bibliothèque `shap` | I |
| Suivi d'expériences | Rapports JSON versionnés par empreinte (`data/ml/`) ; cloud : artefacts par exécution sous `runs/` | I |
| Tests | pytest, faux clients pour AWS (pas de moto), assertions CDK (`aws_cdk.assertions`), analyse des imports (`tests/test_architecture.py`) | I |
| Qualité du code | ruff, mypy strict, pre-commit | I |
| CDK | Python | T (D-03) |
| Frontend | React + Vite (SPA) + bibliothèque de graphiques légère (choix précis en T7.5) ; interface en français | T (D-04) |
| CI | GitHub Actions avec authentification OIDC vers AWS (pas de clés longues) | P |

## Pourquoi pas…

| Technologie | Raison de l'écarter pour le MVP |
|---|---|
| Streamlit | Nécessite un serveur ; incompatible avec l'hébergement S3 + CloudFront confirmé |
| Redshift | Coût et administration injustifiés pour ce volume |
| Kinesis / Firehose | Hors MVP (extension flux) |
| Cognito | Pas de comptes utilisateurs en MVP (D-05) |
| NAT Gateway / VPC endpoints | Facturation continue, inutile au MVP (C-08, budget) |
| VPC dédié | Non nécessaire (C-08) ; à revoir si une ressource l'exige |

## Versions

Les versions exactes sont fixées dans `uv.lock`. Seules exceptions écrites en clair, car épinglées ensemble : `aws-cdk-lib` 2.275.0 (`pyproject.toml`) et la CLI `aws-cdk@2.1147.0` (CI, `scripts/aws/*.ps1`, [infra/README.md](../../infra/README.md)), compatibles entre elles.
