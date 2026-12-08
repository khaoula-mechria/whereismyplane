# Registre des décisions — AeroPulse

Mis à jour après l'arbitrage du propriétaire du projet. Statuts : **Tranchée**, **Tranchée sous condition**, **En attente de vérification**, **En attente d'information** (à fournir par le propriétaire). Une décision « Tranchée » n'est pas modifiée sans accord explicite.

Nom du projet : **AeroPulse** (anciennement FlightWise). Dataset : **NYC Flight Delays and Weather (2023–2025)** ([ADR-0010](adr/0010-dataset-nyc-2023-2025.md)) ; le dataset 2022 est abandonné.

## 1. Décisions

| ID | Décision retenue | Statut | ADR | Tâches | FR / AC |
|---|---|---|---|---|---|
| D-01 | Option A : dernière observation météo ≤ T-2h ; toute observation postérieure exclue. **Conditionnée** à des horodatages météo permettant de reconstruire T-2h ; sinon blocage signalé, sans donnée artificielle | **Tranchée sous condition — condition vérifiée le 2026-11-13** (jointure as-of NOAA : 100 % des vols couverts, 0 observation après T-2h, âge médian 24 min ; voir [dataset-card.md](../dataset-card.md) §6) ; seuil d'âge maximal à fixer | [0009](adr/0009-weather-at-t2h.md) | T1.5, T3.4, T3.7 | FR-07 / AC-03, AC-04 |
| D-02 | Saisie manuelle du vol **et** rejeu d'un vol de la période de test ; météo issue des données historiques disponibles à T-2h | Tranchée (dépend de D-01 pour la météo) | [0013](adr/0013-mvp-api-usage-scope.md) | T7.1, T7.3, T7.7 | FR-14, FR-16 / AC-10 |
| D-03 | CDK en Python | Tranchée | [0006](adr/0006-cdk-infrastructure-as-code.md) | T6.1 | NFR-02 / AC-12 |
| D-04 | ~~React + Vite~~ **Vite + TypeScript sans framework** (site 3D Three.js, modifiée le 2026-12-05), graphiques SVG légers | Tranchée | [0014](adr/0014-development-tooling.md), [0022](adr/0022-site-3d-deployment-demo-link.md) | T7.5–T7.7 | FR-16, FR-17 / AC-21 |
| D-05 | Pas de compte utilisateur en MVP ; clé d'API et limitation de débit | Tranchée | [0013](adr/0013-mvp-api-usage-scope.md) | T7.1, T7.4 | IR-02 / AC-19 |
| D-06 | SHAP calculé dans le script d'inférence SageMaker → **modifiée par D-23 (2026-11-25)** : SHAP exact calculé dans la Lambda, avec le modèle servi | Tranchée, modifiée | [0007](adr/0007-sagemaker-two-endpoints.md), [0018](adr/0018-aws-test-deployment-architecture.md) | T5.2 | FR-11 / AC-08 |
| D-07 | Endpoints temps réel temporaires (démonstrations, tests) ; évaluer l'inférence serverless → **remplacée par D-23 (2026-11-25)** pour l'environnement de test : aucun endpoint, évaluation serverless non nécessaire | Tranchée, remplacée | [0007](adr/0007-sagemaker-two-endpoints.md), [0011](adr/0011-region-budget-cost-guardrails.md), [0018](adr/0018-aws-test-deployment-architecture.md) | T5.6, T5.7 | NFR-04 / AC-18 |
| D-08 | Seuil choisi sur la validation, F1 privilégié, rappel examiné | Tranchée | [0015](adr/0015-classification-threshold-selection.md) | T4.5 | FR-10 / AC-07 |
| D-09 | Pas d'historique des prédictions en MVP | Tranchée | [0013](adr/0013-mvp-api-usage-scope.md) | T7.1 | — |
| D-10 | Objectifs provisoires : p95 `/predict` < 3 s, p95 `/stats` < 10 s ; à confirmer après les premières mesures | Tranchée (provisoire) | — | T7.8 | NFR-05 / AC-11 |
| D-11 | uv pour les dépendances Python | Tranchée | [0014](adr/0014-development-tooling.md) | T0.2 | NFR-09 |
| D-12a | Région AWS : ~~`us-east-1`~~ → **`eu-north-1` (Stockholm)**, compte 176713589799 (décision du propriétaire, 2026-12-03) | Tranchée, **modifiée** ; coûts recalculés pour cette région (≈ 2,46 USD/mois hors Bedrock, [cost-estimate.md](../04-quality/cost-estimate.md) §11) | [0011](adr/0011-region-budget-cost-guardrails.md), [0021](adr/0021-region-eu-north-1.md) | T6.1 | — |
| D-12b | Budget : 100 USD/mois max ; AWS Budgets à 50 %, 80 %, 100 % | Tranchée | [0011](adr/0011-region-budget-cost-guardrails.md) | T0.6, T0.8 | NFR-04 / AC-18 |
| D-12c | Modèle Amazon Bedrock : **Amazon Nova Pro** (`eu.amazon.nova-pro-v1:0`, choix délégué par le propriétaire, vérifié le 2026-12-05 : accès, Tool Calling, 8/8 au banc, ≈ 0,0035 USD par question) | **Tranchée** (2026-12-05) | [0012](adr/0012-bedrock-model-selection.md) | T8.1 | FR-19 / AC-14–AC-16 |
| D-13 | Rapports en Markdown ou JSON ; PDF hors périmètre initial | Tranchée | [0013](adr/0013-mvp-api-usage-scope.md) | T8.3 | FR-22 / AC-17 |
| D-14 | Conserver `docs/ROADMAP.md` et `docs/PROGRESS.md` ; `03-project-management/roadmap.md` = vue par livrables ; ne pas dupliquer | Tranchée | — | T0.7 | — |
| D-15 | RAG optionnel ; magasin vectoriel décidé à l'étape 9 après comparaison des coûts et solutions | Tranchée (choix du magasin différé) | [0001](adr/0001-hybrid-tool-calling-rag.md) | T9.2, T9.3 | FR-23 / AC-22 |
| D-16 | Seuil minimal de 30 vols pour afficher une statistique | Tranchée | [0013](adr/0013-mvp-api-usage-scope.md) | T2.7, T7.2 | IR-01 / AC-13 |
| D-17 | Séparation chronologique adaptée au dataset retenu : entraînement 2023 + partie de 2024, validation fin 2024, test 2025 ; dates exactes après inspection | **Tranchée (approuvée le 2026-11-14)** : entraînement 2023-01-01 → 2024-06-30 (621 512 vols éligibles), validation 2024-07-01 → 2024-12-31 (205 657), test 2025-01-01 → 2025-07-31 (200 417) ; dates dans `config.py` | [0004](adr/0004-chronological-split.md) | T3.6 | FR-07 / AC-05–AC-07 |

| D-18 | **Stratégie d'acquisition du dataset** : reconstruction locale depuis BTS + NOAA Global Hourly avec cutoff T-2h (option B) ; échantillon Mostly Right de 500 lignes comme recette ; pas d'abonnement ; prévisions hors MVP | **Tranchée (approuvée le 2026-11-06)** — le téléchargement complet attend la lecture des licences | [0016](adr/0016-dataset-acquisition-strategy.md) | T1.1–T1.6, T2.1–T2.5 | FR-26, FR-27 / AC-23, AC-24 |
| D-19 | Traitement des vols **annulés / déroutés** : proposition = exclus des cibles ML, conservés dans les statistiques descriptives avec indicateur (cas d'un vol annulé avec retard renseigné à comprendre) | **Tranchée (approuvée le 2026-11-06)** | [0016](adr/0016-dataset-acquisition-strategy.md) | T1.4, T3.2 | FR-06 / AC-05, AC-06 |
| D-20 | **Âge maximal de la météo à T-2h** : 3 h ; au-delà, observation considérée absente (NaN + indicateur `weather_missing`), jamais remplacée (398 vols > 3 h mesurés, 0,04 %) | **Tranchée (approuvée le 2026-11-14)** | [0009](adr/0009-weather-at-t2h.md) | T3.4 | FR-07 / AC-24 |
| D-21 | **Régression reportée (pas abandonnée)** : pour l'instant le produit ne prédit que la probabilité de retard > 15 min (classification) ; un seul endpoint SageMaker ; AC-06 suspendu ; aucune durée de retard estimée ; réouverture possible (conditions dans l'ADR) | **Tranchée (décision du propriétaire, 2026-11-14)** | [0017](adr/0017-regression-postponed.md) | T4.3 (retirée), T5.2–T5.6, T7.3 | FR-08, FR-09, FR-13, FR-14 |
| D-22 | **Cibles de qualité du modèle de classification** (contrôle d'enregistrement AC-09) : gain de PR-AUC ≥ +0,05 sur la baseline, ROC-AUC ≥ 0,65, calibration ≤ 0,03, tests de non-fuite verts ; verdict **G3** (go pour la classification) | **Tranchée (approuvée le 2026-11-14)** ; seuils dans `config.py`, contrôle `models/quality.py` | [model-report.md §10](../04-quality/model-report.md) | T4.8, T5.4 | FR-12 / AC-05, AC-09 |
| D-23 | **Architecture du déploiement AWS de test** : inférence dans la Lambda (aucun endpoint SageMaker), bundle S3 versionné et vérifié, pipeline SageMaker Prepare → Train → Evaluate (D-22 sur la validation) → Register (approbation manuelle) → promotion automatique ; préparation en SageMaker Processing au lieu d'un job Glue ; `/v1/stats` via DuckDB sur le Parquet copié depuis S3 | **Tranchée (approuvée le 2026-11-25)**, avec les hypothèses de coûts ; implémentée et testée en local, non déployée | [0018](adr/0018-aws-test-deployment-architecture.md) | T5.1–T5.5, T5.7, T6.1–T6.6, T7.2–T7.4 | FR-12, FR-13, FR-14, FR-15 / AC-09, AC-12, AC-19 |
| D-24 | **Données sous licence non établie (Mostly Right)** : dépôt autorisé dans le bucket S3 **privé** du compte (usage, pas redistribution), risque résiduel accepté ; fichiers vol par vol jamais dans un emplacement public (`dist/`, `public/`, bucket du site, Git), servis derrière la clé d'API une fois le site déployé (option a) | **Tranchée (approuvée le 2026-11-25)** | [0020](adr/0020-licensed-data-private-storage.md) | T6.2, T6.3, T7.5 | FR-26, NFR-03 / AC-23 |
| D-25 | **Horizon de prédiction T-1h** à la place de T-2h, pour tout le projet ; règles anti-fuite inchangées (météo ≤ T-1h, historique des jours précédents seulement, aucune variable du jour même) ; météo NOAA au même instant de coupure que Mostly Right (même observation pour 95,2 % des vols) ; évaluation sur la validation seulement (test 2025 non réutilisé) ; réglage par validation croisée temporelle | **Tranchée (décision du propriétaire, 2026-12-07)** ; modifie l'horizon de D-01, D-02, D-18 et D-20 | [0023](adr/0023-horizon-t-minus-1h.md) | T3.4, T3.7, T4.4, T5.3, T7.6 | FR-07, FR-27 / AC-03, AC-04, AC-24 |
| D-26 | **Variables du jour même connues à T-1h** : 19 variables lues sur le tableau des départs de l'aéroport à la coupure (départs réels ≤ T-1h et leur retard ; vols programmés pas encore partis ; même compagnie), même module à l'entraînement et au service (`features/intraday.py`, table `departures` sans numéro de vol) ; phénomènes météo et historique du numéro de vol écartés après mesure ; validation seulement (PR-AUC 0,390 → 0,486, en local et sur SageMaker) ; limite : un usage réel exigerait un flux de départs en temps réel | **Tranchée (demande du propriétaire, 2026-12-07)** ; en service depuis le 2026-12-08 (modèle v2 approuvé par le propriétaire) ; modifie le point 2 d'ADR-0023 | [0024](adr/0024-same-day-features-at-t1h.md) | T3.5, T3.7, T4.4, T5.3, T7.3 | FR-07 / AC-03, AC-04 |

Note : l'arbitrage a d'abord indiqué de ne pas figer région, modèle et budget (D-12), puis fourni la région et le budget. Le modèle Bedrock a été choisi le 2026-12-05 (ADR-0012), sur délégation du propriétaire.

## 2. Éléments encore bloqués

### En attente d'information (à fournir par le propriétaire)

| Information | État | Bloque |
|---|---|---|
| Source du dataset | **Identifiée** : Mostly Right (`nyc_flight_delays_ml`) ; sources d'origine BTS et NOAA Global Hourly | — |
| Fichier complet du dataset | **Téléchargé le 2026-11-13** par le propriétaire (compte Pro) : `data/raw/nyc_flight_delays_ml.parquet` ; NOAA (9 CSV) téléchargé aussi ; BTS non téléchargé, devenu optionnel (amendement d'ADR-0016) | — |
| Licence NOAA Global Hourly | **Lue le 2026-11-06** : ouverte, attribution demandée | — |
| Licence BTS On-Time | **Aucun texte lu** (403), aucune restriction trouvée : **acceptation du risque résiduel par le propriétaire requise** avant le téléchargement complet | T1.1 (AC-23) |
| Approbation de D-18 (stratégie d'acquisition) et de D-19 (annulés/déroutés) | **Reçue le 2026-11-06** | — |
| Date limite du projet (U-03) | Non fournie | Calendrier réel ; priorisation si retard |
| Temps disponible, taille de l'équipe (U-08) | Non fournis | Estimations (A-01 conservée comme hypothèse) |
| Accès à un compte AWS | **Compte fourni le 2026-11-25** (connexion `aws login`, utilisateur root) ; **activation non terminée** : S3 répond `NotSignedUp`, Lambda, SageMaker, CloudFormation et Cost Explorer `SubscriptionRequired`. À faire par le propriétaire : terminer l'inscription (moyen de paiement demandé pour vérifier l'identité, téléphone, plan de support Basic), puis utiliser un administrateur IAM avec MFA plutôt que root (IAM Identity Center n'est pas proposé sur le Free plan de la nouvelle inscription). **À vérifier après activation** : un compte de la nouvelle inscription AWS (octobre 2026) est limité à une région attribuée selon l'adresse (us-east-2, eu-north-1 ou ap-southeast-2), ce qui contredirait D-12a (`us-east-1`) ; l'API du compte liste pour l'instant toutes les régions standard, `us-east-1` compris | T0.6, T8.1 et phases AWS |
| Licence de la table Mostly Right | `license` = null ; dépôt dans le bucket privé autorisé, risque accepté le 2026-11-25 (D-24) ; confirmation de l'éditeur toujours souhaitable | Mise en ligne publique du site |
| Langue de l'interface | Français proposé (U-09) ; anglais ultérieur | Confirmation formelle en T7.1 |

### En attente de vérification technique

| Vérification | Comment | Bloque |
|---|---|---|
| Caractéristiques annoncées du dataset (1 056 897 vols, 33 variables, JFK/EWR/LGA, 2023-01 → 2025-07) | Inspection du fichier réel (T1.2) | Remplacement des valeurs annoncées par les valeurs réelles |
| Horodatages météo et reconstruction à T-2h | Test de [dataset-card.md](../dataset-card.md) section 4 (T1.5) | T3.4, T3.7 (partie météo), météo du mode de prédiction D-02 |
| Dates exactes du découpage | Couverture mensuelle (T1.2) puis T3.6 | T3.6, WP4 |
| Modèle Bedrock | ADR-0012, T8.1 | T8.5 à T8.8 |
| Estimation des coûts ≤ 100 USD/mois (point G0) | **Levé pour l'environnement de test le 2026-11-21**, sur demande explicite du propriétaire (« déployer sur AWS (test) ») ; hypothèses d'usage (§4 et §10 de [cost-estimate.md](../04-quality/cost-estimate.md)) **validées le 2026-11-25** ; ECR et CloudFront non relevés ; recalcul avec les coûts réels après le premier mois | Environnement `prod` (non prévu) |
| Magasin vectoriel du RAG | T9.2 | T9.3 |

## 3. Tâches qui ne doivent pas démarrer

| Tâche(s) | Condition de démarrage |
|---|---|
| Téléchargement complet BTS/NOAA (T1.1), puis WP2 | Licences BTS/NOAA lues et jugées compatibles (D-18 est approuvée) |
| T3.4, T3.7 (météo) | Faisabilité T-2h confirmée (D-01) |
| T3.6 | Couverture mensuelle vérifiée |
| T8.x, T9.x (Bedrock, RAG) | Modèle Bedrock vérifié (ADR-0012) |
| T8.5 → T8.8 | Modèle Bedrock vérifié et choisi (ADR-0012) |
| T9.3 | Magasin vectoriel décidé (T9.2) |

Tâches pouvant démarrer sans ces informations : T0.1 à T0.5, T0.7, T0.8 (hypothèses d'estimation), rédaction d'outils indépendants de Bedrock une fois WP2 terminé.

## 4. Traçabilité décision → exigences → critères

Voir les colonnes « Tâches » et « FR / AC » ci-dessus ; détail des tâches dans [task-breakdown.md](../03-project-management/task-breakdown.md), critères dans [acceptance-criteria.md](../01-planning/acceptance-criteria.md).
