# Architecture Decision Records

Une ADR par décision structurante : contexte, décision, alternatives, conséquences. Statuts : **Acceptée**, **Acceptée sous condition**, **En attente de vérification**, **Remplacée**.

| ADR | Titre | Statut | Décisions |
|---|---|---|---|
| [0001](0001-hybrid-tool-calling-rag.md) | Approche hybride Tool Calling + RAG | Acceptée | D-15 (principe) |
| [0002](0002-s3-glue-athena-parquet.md) | S3 + Glue + Athena + Parquet plutôt que Redshift | Acceptée ; **modifiée par 0018** : pas de job ETL Glue (SageMaker Processing), Glue reste le catalogue | — |
| [0003](0003-t-minus-2h-horizon.md) | Horizon T-2h et prévention des fuites | **Horizon remplacé par 0023** (T-1h) ; règles anti-fuite conservées | — |
| [0004](0004-chronological-split.md) | Découpage chronologique | Acceptée (dates approuvées le 2026-11-14) | D-17 |
| [0005](0005-local-first-development.md) | Développement local d'abord | Acceptée | — |
| [0006](0006-cdk-infrastructure-as-code.md) | AWS CDK en Python | Acceptée | D-03 |
| [0007](0007-sagemaker-two-endpoints.md) | Deux modèles, deux endpoints temporaires, SHAP à l'inférence | Acceptée ; **modifiée par 0017 : un seul endpoint** ; **remplacée par 0018 pour le déploiement de test** : aucun endpoint, SHAP dans la Lambda | D-06, D-07 |
| [0008](0008-llm-no-free-sql.md) | Pas de SQL libre pour le LLM | Acceptée | — |
| [0009](0009-weather-at-t2h.md) | Météo disponible à T-2h (option A) | **Acceptée sous condition** (horodatages à vérifier) ; **amendée par 0023** : météo ≤ T-1h | D-01 |
| [0010](0010-dataset-nyc-2023-2025.md) | Dataset NYC 2023–2025 | Acceptée (caractéristiques et licence à vérifier) | — |
| [0011](0011-region-budget-cost-guardrails.md) | us-east-1, budget 100 USD/mois, garde-fous | Acceptée (estimation requise avant déploiement) ; **région remplacée par 0021** (`eu-north-1`), budget et garde-fous inchangés | D-12 (région, budget) |
| [0012](0012-bedrock-model-selection.md) | Choix du modèle Bedrock | **Acceptée** (2026-12-05) : Amazon Nova Pro, `eu.amazon.nova-pro-v1:0` (8/8 réponses sourcées au banc ; Claude bloqué par le formulaire Anthropic) | D-12 (modèle) |
| [0013](0013-mvp-api-usage-scope.md) | Périmètre d'usage de l'API en MVP | Acceptée | D-02, D-05, D-09, D-13, D-16 |
| [0014](0014-development-tooling.md) | uv, React + Vite | Acceptée ; **D-04 modifiée par 0022** (site 3D en TypeScript sans framework) | D-04, D-11 |
| [0015](0015-classification-threshold-selection.md) | Choix du seuil de classification | Acceptée | D-08 |
| [0016](0016-dataset-acquisition-strategy.md) | Stratégie d'acquisition du dataset (reconstruction BTS + NOAA) | Acceptée (licences à lire avant téléchargement complet) | D-18, D-19 |
| [0017](0017-regression-postponed.md) | Régression reportée : classification seule pour l'instant | Acceptée | D-21 |
| [0018](0018-aws-test-deployment-architecture.md) | Déploiement AWS de test : inférence dans la Lambda, bundle S3 promu depuis le Model Registry | **Acceptée** (2026-11-25) ; modifie 0002 (job Glue), 0007 (endpoint), D-06 et D-07 | D-23 |
| [0019](0019-rag-local-lexical.md) | RAG local et lexical (BM25) sur la documentation, sans Knowledge Base (version de test) | **Proposée** (2026-11-23) ; ne tranche pas le magasin vectoriel | D-15 (non modifiée) |
| [0020](0020-licensed-data-private-storage.md) | Données Mostly Right : bucket S3 privé autorisé, fichiers vol par vol jamais publics | Acceptée (2026-11-25) | D-24 |
| [0021](0021-region-eu-north-1.md) | Région eu-north-1 (Stockholm) à la place de us-east-1 | **Acceptée** (2026-12-03), coûts recalculés (≈ 2,46 USD/mois hors Bedrock) ; remplace la région d'0011 | D-12a |
| [0022](0022-site-3d-deployment-demo-link.md) | Site 3D déployé : TypeScript sans framework, données par `/v1/site` derrière la clé, lien de démo `#key=` | **Acceptée** (2026-12-05) ; modifie D-04 d'0014 | D-04, D-05, D-24 |
| [0023](0023-horizon-t-minus-1h.md) | Horizon de prédiction T-1h (remplace le T-2h d'0003), évaluation sur la validation seulement | **Acceptée** (2026-12-07, décision du propriétaire) ; amende 0009 | D-25 |
| [0024](0024-same-day-features-at-t1h.md) | Variables du jour même connues à T-1h (tableau des départs), 25 → 44 variables | **Acceptée** (2026-12-07, demande du propriétaire) ; en service depuis le 2026-12-08 (modèle v2 approuvé) ; modifie le point 2 d'0023 | D-26 |

D-10 (objectifs de latence) et D-14 (documents de pilotage) n'ont pas d'ADR : voir [decisions-pending.md](../decisions-pending.md).

Nouvelle ADR : copier la structure d'une ADR existante, numéroter à la suite, ajouter une ligne ici.
