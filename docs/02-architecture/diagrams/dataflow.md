# Diagramme de flux de données

## Flux d'ensemble (batch)

Flux implémenté : en local (Parquet + DuckDB) et, pour le déploiement de test, dans le pipeline SageMaker ([ADR-0018](../../05-decisions/adr/0018-aws-test-deployment-architecture.md), **acceptée** ; rien n'est déployé à ce jour).

```mermaid
flowchart TD
    src[("Parquet NYC Flight Delays and Weather<br/>+ NOAA Global Hourly (CSV)")] -->|"1. ingestion"| raw[("raw/")]
    raw -->|"2. validation, nettoyage,<br/>météo ≤ T-1h (âge max. 3 h)"| proc[("processed/flights<br/>Parquet partitionné")]
    proc -->|"3. déclaration"| cat["Glue Data Catalog<br/>(projection de partitions)"]
    proc -->|"4. agrégats"| ana[("analytics/<br/>carrier, airport, route")]
    proc -->|"5. variables T-1h<br/>historique strictement antérieur"| ml[("ml/ml_dataset<br/>+ split")]
    proc -->|"5b. tables de service"| serv[("serving/<br/>observations, routes,<br/>history_daily, departures, replay")]
    ml -->|"6. entraînement, seuil,<br/>contrôle D-22 (validation)"| mdl[("bundle versionné<br/>modèle + serving/, SHA-256")]
    serv --> mdl
    mdl -->|"7. enregistrement, approbation,<br/>promotion"| rel[("releases/current.json")]
    rel -->|"8a. prédictions + SHAP<br/>(modèle dans la Lambda)"| api["API / outils"]
    proc -->|"8b. statistiques (DuckDB)"| api
    cat --> ath["Athena<br/>analyse ad hoc, parité"]
    api --> ui["Console de test, dashboard, chat"]
```

Dans la conception d'origine (ADR-0007), l'étape 7 déployait un **endpoint SageMaker temporaire** et les statistiques passaient par Athena ; c'est la cible si ADR-0018 est rejetée.

## Où se situe la frontière T-1h

```mermaid
flowchart LR
    subgraph avant ["Disponible à T-1h : autorisé"]
        a1["compagnie, origine, destination, distance"]
        a2["heure programmée, jour de la semaine"]
        a3["dernière observation météo ≤ T-1h<br/>(D-01 vérifiée ; au-delà de 3 h : absente, D-20)"]
        a4["statistiques des jours précédents uniquement"]
        a5["tableau des départs à T-1h : vols déjà partis (retard observé)<br/>et vols programmés pas encore partis (ADR-0024)"]
    end
    subgraph apres ["Connu après T-1h : interdit"]
        b1["heure réelle de départ du vol prédit"]
        b2["retard réel au départ du vol prédit ; départs des autres vols après T-1h"]
        b3["heure réelle d'arrivée, retard d'arrivée"]
        b4["observations météo postérieures à T-1h"]
    end
    avant --> model["Modèle"]
    apres -. bloqué par le test de non-fuite .-> model
```

Les colonnes interdites sont définies à un seul endroit (`config.FORBIDDEN_FEATURE_COLUMNS`) et vérifiées avant toute écriture du jeu ML.

## Flux d'une prédiction (données)

```mermaid
flowchart LR
    in["Entrée utilisateur<br/>(saisie ou flight_id rejoué)"] --> val["Validation<br/>listes blanches"]
    val --> fe["Construction des variables<br/>(même code qu'à l'entraînement)"]
    fe --> c["Classification"]
    c --> merge["Seuil + SHAP + version"]
    merge --> out["Réponse"]
```

Les statistiques historiques utilisées à la prédiction viennent des agrégats quotidiens `history_daily` du bundle de service ; `features/serving.py` les recalcule avec **la même règle** qu'à l'entraînement (jours précédents uniquement, fenêtre de 28 jours, absente sous 30 vols), sans recalculer d'agrégats sur le Parquet pendant l'appel. Les variables du jour (ADR-0024) sont calculées par `features/intraday.py`, le même module qu'à l'entraînement, sur la table `departures` (tableau des départs sans numéro de vol). En mode rejeu, les variables exactes du vol sont lues dans `replay.parquet`.

Voir aussi : [er-diagram.md](er-diagram.md), [database-design.md](../database-design.md).
