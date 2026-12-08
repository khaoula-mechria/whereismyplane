# Conception des données

Le projet n'a pas de base de données transactionnelle en MVP [Proposé] : le « modèle de données » est celui du **lac S3**, décrit dans Glue et interrogé par Athena. Dataset : NYC Flight Delays and Weather 2023–2025 (1 056 897 vols, 33 colonnes, **vérifiés** par profilage le 2026-11-13, [dataset-card.md](../dataset-card.md), [data-dictionary.md](../data-dictionary.md)) ; la météo vient d'une source séparée, NOAA Global Hourly, jointe à T-1h ([ADR-0009](../05-decisions/adr/0009-weather-at-t2h.md)). Les sections 1 à 5 décrivent la **conception d'origine**, à colonnes indicatives ; la section 0 décrit ce qui est implémenté. Diagramme : [er-diagram.md](diagrams/er-diagram.md).

## 0. Tables implémentées

En local sous `data/` (jamais versionné) ; dans le déploiement de test ([ADR-0018](../05-decisions/adr/0018-aws-test-deployment-architecture.md), **acceptée**, rien de déployé ; licence : [ADR-0020](../05-decisions/adr/0020-licensed-data-private-storage.md)), **un seul bucket de données privé** (`infra/stacks/data_stack.py`) au lieu de buckets séparés par rôle, plus le bucket du site.

| Local | S3 (bucket de données) | Contenu | Produit par |
|---|---|---|---|
| `data/raw/` | `raw/` | Parquet Mostly Right, CSV NOAA par année, `manifest.json` | dépôt manuel ; `aeropulse_aws.py upload-raw` |
| `data/processed/flights/year=/month=/` | `processed/flights/` | Vols nettoyés, météo ≤ T-1h jointe, `ml_eligible`, `is_delayed` ; table Glue/Athena `flights` | `data.pipeline` (étape `Prepare`) |
| `data/analytics/{carrier,airport,route}.parquet` | `runs/<exécution>/` | Agrégats sur toute la période (`n_flights`, `n_scored`, `n_delayed`, `period_start`, `period_end`…) | `analytics.engine.export_aggregates` |
| `data/ml/ml_dataset.parquet` | `runs/<exécution>/` | Variables `config.FEATURE_COLUMNS`, cibles, `split` | `features.build` |
| `data/ml/models/`, `data/ml/release/` | `runs/<exécution>/model/` (`model.tar.gz` = bundle) | Modèle figé et rapports ; export versionné (`manifest.json`, SHA-256) | `models.final`, `models.release` (étape `Train`) |
| `data/serving/` | `runs/<exécution>/serving/`, puis dans le bundle | `observations`, `routes`, `history_daily`, `departures` (tableau des départs sans numéro de vol, ADR-0024), `replay` (période de test) | `data.serving_tables` |
| — | `releases/` | Bundles promus, `current.json`, `previous.json` | Lambda de promotion |
| — | `athena-results/` | Résultats Athena (expirés après 7 jours) | Athena |

Les artefacts d'exécution sous `runs/` expirent après 90 jours ; les statistiques de l'API sont calculées à la requête sur `processed/flights` (DuckDB), filtres `year` et `month` compris.

## 1. Zones S3

| Zone | Contenu | Format | Écriture | Lecture |
|---|---|---|---|---|
| `raw/` | Fichiers originaux, jamais modifiés | Format source (CSV probable) | Ingestion | Nettoyage |
| `processed/` | Vols et météo nettoyés | Parquet | Nettoyage | Variables, agrégation |
| `analytics/` | Agrégats et jeu ML | Parquet | Agrégation, variables | Athena, entraînement |
| `models/` | Artefacts de modèles | Selon SageMaker | Pipeline | Endpoints |
| `docs/` | Documents du RAG | Markdown/PDF | Mainteneur | Knowledge Base |
| `athena-results/` | Résultats de requêtes | CSV | Athena | Lambda (temporaire, cycle de vie court) |

Buckets séparés par rôle (données, artefacts, frontend, résultats Athena) pour appliquer des politiques d'accès différentes. Chiffrement activé, accès public bloqué, règles de cycle de vie sur `athena-results/`.

## 2. Tables logiques

| Table | Granularité | Clés | Contenu principal |
|---|---|---|---|
| `flights_clean` | 1 vol programmé | `flight_id` (à définir : compagnie + numéro + date + origine) | compagnie, origine, destination, distance, heure programmée, horaires réels, `dep_delay` |
| `weather_obs` | 1 observation par aéroport et heure | (`airport`, `obs_time`) | température, vent, visibilité, précipitations, etc. (liste réelle à confirmer) |
| `airports` | 1 aéroport | `airport_code` | code, nom, ville, fuseau horaire |
| `airlines` | 1 compagnie | `airline_code` | code, nom |
| `ml_dataset` | 1 vol, vu à T-1h | `flight_id` | variables disponibles à T-1h, `is_delayed`, `dep_delay`, `split` (train/val/test) |
| `agg_airline_delay` | compagnie × période | (`airline_code`, `period`) | nb vols, taux de retard, retard moyen/médian |
| `agg_airport_delay` | aéroport × période | (`airport_code`, `period`) | idem |
| `agg_route_delay` | itinéraire × période | (`origin`, `destination`, `period`) | idem |

Toute table agrégée contient `n_flights` pour appliquer le seuil minimal de 30 vols (IR-01, D-16).

## 3. Règles

- **Fuseaux horaires** : heures stockées en UTC avec le fuseau de l'aéroport conservé ; T-1h calculé sur l'heure programmée [Hypothèse : à confirmer selon les données].
- **Partitionnement** : par mois (`year`, `month`) pour `flights_clean` (une trentaine de partitions environ si la couverture annoncée se confirme) ; l'intérêt est réel surtout pour les filtres par période. Pas de sur-partitionnement : le volume reste modeste. Le choix définitif dépend de la volumétrie réelle (T1.2) et du coût Athena ([cost-estimate.md](../04-quality/cost-estimate.md)).
- **Colonnes interdites pour le ML** : maintenues dans un fichier de configuration unique ; la table `ml_dataset` ne les contient pas (voir [ADR-0003](../05-decisions/adr/0003-t-minus-2h-horizon.md)).
- **Immuabilité** : raw est en écriture unique ; processed et analytics sont reconstructibles depuis raw.
- **Qualité** : contrôles bloquants entre raw → processed (schéma, plages, doublons, dates).
- **Versionnement** : chaque exécution de pipeline écrit dans un préfixe daté ou versionné ; le jeu utilisé par un modèle est identifiable.

## 4. Sorties optionnelles

| Besoin | Option | Statut |
|---|---|---|
| Historique des prédictions | Table DynamoDB ou fichiers S3 | **Écarté en MVP** (D-09 tranchée) |
| Métadonnées de modèles | SageMaker Model Registry | Retenu [Confirmé] |
| Évaluation de l'assistant | Fichiers versionnés dans le dépôt | Proposé |

## 5. Accès

| Consommateur | Accès | Restrictions |
|---|---|---|
| Lambda « analyse » | Athena, lecture sur `processed/` et `analytics/` | Workgroup dédié, limite de volume analysé, rôle lecture seule |
| Pipeline Glue | Lecture raw, écriture processed/analytics | Rôle dédié |
| SageMaker | Lecture `analytics/` (jeu ML), écriture `models/` | Rôle d'exécution dédié |
| Frontend | Aucun accès direct aux données | Passe par l'API |
