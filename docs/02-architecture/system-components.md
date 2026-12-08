# Composants du système

Chaque composant a une responsabilité unique, un emplacement dans le dépôt et des exigences associées. Vue graphique : [components.md](diagrams/components.md).

Deux niveaux sont distingués ci-dessous : la **conception d'origine** (colonne « Technologie », ADR-0002, ADR-0007) et le **code implémenté** (colonne « Code »). Le déploiement AWS de test suit [ADR-0018](../05-decisions/adr/0018-aws-test-deployment-architecture.md), **acceptée** (D-23, 2026-11-25) : aucun endpoint SageMaker (inférence dans la Lambda) et préparation des données en SageMaker Processing au lieu d'un job Glue, Glue restant le catalogue. La conception d'origine reste décrite pour mémoire.

## Structure du dépôt

```
src/aeropulse/
  config.py      constantes : seuil 15 min, horizon 2 h, colonnes interdites, dates de découpage, cibles D-22
  data/          acquisition, validation, nettoyage, météo ≤ T-1h, tables de service
  features/      variables T-1h, statistiques historiques, cibles, découpage (entraînement et service)
  models/        baselines, entraînement, évaluation, seuil, explicabilité, contrôle qualité, export
  analytics/     requêtes paramétrées (SQL) et moteur DuckDB pour les statistiques
  mlops/         bundle de service, jobs SageMaker, promotion, garde-fou des endpoints (ADR-0018)
  tools/         les 7 outils de l'assistant + schémas d'entrée
  assistant/     boucle d'orchestration Bedrock, prompts, garde-fou des chiffres
  api/           gestionnaires Lambda
pipelines/
  sagemaker/     définition du pipeline aeropulse-training (JSON, sans SDK SageMaker)
infra/           application CDK, une stack par fichier ; image d'exécution (infra/images/runtime)
frontend/        console de test statique (test-console/)
scripts/         contexte d'image, scan de secrets, opérations AWS (aws/), exploration (eda/)
tests/
```

Il n'y a pas de dossier `pipelines/glue/` : aucun job ETL Glue n'est écrit (la préparation pandas/DuckDB est réutilisée telle quelle par l'étape `Prepare`, ADR-0018). Un job Glue PySpark ne serait à écrire que si le volume l'exigeait (ADR-0018 acceptée le 2026-11-25).

## Composants

| ID | Composant | Responsabilité | Entrées → Sorties | Technologie | Code | Exigences |
|---|---|---|---|---|---|---|
| CMP-01 | Ingestion | Copier le jeu brut dans raw, vérifier le nombre de lignes | Fichier source → S3 raw | Python / script | `data/manifest.py`, `data/download.py` ; dépôt S3 : `scripts/aws/aeropulse_aws.py upload-raw` | FR-01 |
| CMP-02 | Nettoyage et validation | Doublons, valeurs manquantes, dates, contrôles de schéma | raw → processed (Parquet) | Glue PySpark à l'origine ; implémenté en pandas/DuckDB, exécuté en SageMaker Processing (ADR-0018) | `data/validate.py`, `data/clean.py`, `data/weather.py`, `data/pipeline.py` | FR-02, NFR-08 |
| CMP-03 | Catalogue | Déclarer les tables et partitions | processed, analytics → tables Athena | Glue Data Catalog | `infra/stacks/data_stack.py` (table `flights`, projection de partitions) | FR-03 |
| CMP-04 | Agrégation analytique | Calculer agrégats par compagnie, aéroport, itinéraire avec taille d'échantillon | processed → analytics | Athena (CTAS) / Glue à l'origine ; implémenté avec DuckDB, même SQL pour les requêtes nommées Athena | `analytics/queries.py`, `analytics/engine.py` | FR-04 |
| CMP-05 | Ingénierie de variables | Variables T-1h, statistiques historiques ordonnées dans le temps, variables du jour à la coupure (ADR-0024), cibles | processed → ML dataset | Python partagé | `features/` (`build.py` à l'entraînement, `serving.py` au service, `intraday.py` pour les deux) | FR-06, FR-07 |
| CMP-06 | Entraînement et évaluation | Entraîner 3 modèles de classification (régression reportée, ADR-0017), métriques, choix du seuil | ML dataset → modèles + rapport | scikit-learn, XGBoost ; SageMaker en cloud | `models/baselines.py`, `train.py`, `tune.py`, `final.py`, `final_evaluation.py`, `quality.py`, `release.py` | FR-08 à FR-10 |
| CMP-07 | Explicabilité | Valeurs SHAP par prédiction et globales | modèle + entrée → contributions | SHAP (contributions exactes de XGBoost) | `models/explain.py`, `models/predict.py` | FR-11 |
| CMP-08 | Pipeline MLOps | Orchestrer préparation, entraînement, contrôle qualité, enregistrement | ML dataset → Model Registry | SageMaker Pipelines | `pipelines/sagemaker/pipeline.py`, `mlops/*_job.py`, `mlops/promote.py`, `infra/stacks/ml_stack.py` | FR-12 |
| CMP-09 | Inférence | Servir la classification (+ explications) | variables → prédiction | Endpoint SageMaker temporaire à l'origine (ADR-0007) ; **modèle en processus dans la Lambda** dans le déploiement de test (ADR-0018) | `models/predict.py`, `mlops/bundle.py`, `mlops/store.py` | FR-13 |
| CMP-10 | Service d'analyse (outils) | Exécuter les requêtes prédéfinies, appliquer filtres, limites, seuil d'échantillon | paramètres validés → statistiques | Lambda + Athena à l'origine ; Lambda + DuckDB sur le Parquet copié depuis S3 (ADR-0018) | `api/stats_handler.py`, `tools/statistics.py` | FR-15, FR-20 |
| CMP-11 | Service de prédiction | Valider l'entrée, construire les variables, appeler le modèle, fusionner | requête → réponse de prédiction | Lambda (contrat `ModelBackend` : modèle en processus, endpoint branchable plus tard) | `api/predict_service.py`, `api/predict_handler.py` | FR-14 |
| CMP-12 | Orchestrateur de l'assistant | Boucle LLM ↔ outils, bornée, journalisée ; modèle en paramètre de configuration (non choisi, ADR-0012) | question → réponse sourcée | Lambda + Bedrock (API Converse) | `assistant/`, `api/assistant_handler.py`, `infra/stacks/ai_stack.py` | FR-19, FR-21 |
| CMP-13 | Générateur de rapport | Mettre en forme des résultats déjà calculés | résultats → rapport | Lambda (outil) | `tools/delay_report.py` | FR-22 |
| CMP-14 | Base de connaissances | Indexer et rechercher la documentation | docs S3 → passages | Bedrock Knowledge Bases (magasin non décidé, D-15) | — (étape 9) | FR-23 (optionnel) |
| CMP-15 | API | Exposer routes, validation de forme, limitation de débit, CORS | HTTP → Lambda | API Gateway REST, clé d'API et plan d'usage | `infra/stacks/backend_stack.py` | FR-14, FR-15, FR-19 |
| CMP-16 | Frontend | Dashboard, formulaire, chat, avertissements | utilisateur ↔ API | SPA sur S3 + CloudFront (React non livré ; console de test statique) | `frontend/`, `infra/stacks/frontend_stack.py` | FR-16 à FR-18 |
| CMP-17 | Supervision | Logs, métriques, alertes, budget | tous composants → CloudWatch | CloudWatch, AWS Budgets, garde-fou quotidien des endpoints | `infra/stacks/monitoring_stack.py`, `mlops/guard.py` | FR-24, NFR-04 |
| CMP-18 | Infrastructure | Décrire et déployer tout ce qui précède | code CDK → AWS | CDK | `infra/`, `scripts/aws/` | NFR-02 |

## Correspondance avec les stacks CDK

Stacks réellement synthétisées par `infra/app.py` (environnement `dev`, rien de déployé à ce jour) :

| Stack | Composants |
|---|---|
| `AeroPulse-Data` (`DataStack`) | CMP-01 à CMP-04 (bucket, catalogue Glue, workgroup Athena plafonné, requêtes nommées) |
| `AeroPulse-ML` (`MLStack`) | CMP-08, CMP-09 (pipeline, Model Registry, promotion du bundle ; aucun endpoint) |
| `AeroPulse-Backend` (`BackendStack`) | CMP-10, CMP-11, CMP-13, CMP-15 ; CMP-12 en option (construct `AssistantApi` de `ai_stack.py`, synthétisé seulement avec `-c bedrock_model_id=...`) |
| `AeroPulse-Frontend` (`FrontendStack`) | CMP-16 |
| `AeroPulse-Monitoring` (`MonitoringStack`) | CMP-17 |

Prévues par la conception mais non créées : une stack `AIStack` séparée (l'assistant est aujourd'hui un construct de `BackendStack`) et CMP-14 (RAG, D-15) ; `NetworkStack` seulement si une ressource l'exige (C-08).

## Règles de dépendance entre modules

Vérifiées automatiquement par analyse des imports (transitive, paquets parents compris) dans [tests/test_architecture.py](../../tests/test_architecture.py) :

- `tools/` ne dépend ni de Bedrock (`boto3`, `botocore`, `assistant/`) ni de `api/` : testable seul.
- `features/` est utilisé par l'entraînement **et** par le service de prédiction (une seule implémentation) ; il ne dépend d'aucune couche supérieure (`models/`, `mlops/`, `api/`, `tools/`, `assistant/`).
- `assistant/` ne connaît que les schémas et noms d'outils, jamais le SQL : il n'importe ni `analytics/` ni un pilote SQL.
- `analytics/` est le seul module qui contient du SQL : ailleurs dans `src/aeropulse`, `infra/` et `pipelines/`, ni texte SQL, ni pilote SQL (`duckdb`, `sqlite3`…), ni exécution de requête (`start_query_execution`, `read_sql`…).

## Interfaces entre composants

Contrats détaillés : [api-design.md](api-design.md) (HTTP), [database-design.md](database-design.md) (tables).
