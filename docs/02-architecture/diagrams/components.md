# Diagramme de composants

État du code au 2026-11-23 (modules de `src/aeropulse/`). Le RAG documentaire (étape 9) n'est pas représenté.

## Backend applicatif

```mermaid
flowchart TB
    subgraph handlers ["api/ — gestionnaires Lambda"]
        hpred["predict_handler<br/>/v1/predict, /v1/health"]
        hstats["stats_handler<br/>/v1/meta, /v1/stats/{dimension}"]
        hchat["assistant_handler<br/>/v1/chat (version de test)"]
        psvc["predict_service<br/>contrat ModelBackend"]
    end

    subgraph assistant ["assistant/"]
        orch["orchestrator<br/>boucle bornée"]
        prompts["prompts<br/>règles de réponse"]
        grounding["grounding<br/>chiffres absents → réponse retirée"]
        bclient["Client Bedrock Converse<br/>(injecté)"]
    end

    subgraph tools ["tools/ — indépendants de Bedrock et de api/"]
        registry["build_registry<br/>noms + schémas"]
        schemas["schemas<br/>validation stricte"]
        t1["statistics<br/>get_*_statistics (x4)"]
        t2["prediction<br/>predict_flight_delay, explain_prediction"]
        t4["delay_report<br/>generate_delay_report"]
    end

    subgraph domain ["Domaine"]
        analytics["analytics/<br/>requêtes prédéfinies + DuckDB"]
        serving["features/serving<br/>variables T-2h, rejeu"]
        predictor["models/predict<br/>XGBoost + SHAP"]
        store["mlops/store<br/>bundle S3 vérifié"]
        config["config.py<br/>constantes, colonnes interdites"]
    end

    hchat --> orch
    orch --> prompts
    orch --> grounding
    orch --> bclient
    orch --> registry
    registry --> schemas
    registry --> t1 & t2 & t4
    hchat -. "réutilise moteur et service" .-> hstats & hpred
    hstats --> analytics
    hstats --> store
    hpred --> psvc
    hpred --> store
    psvc --> serving
    psvc --> predictor
    t1 --> analytics
    t2 -. "fonction de prédiction injectée" .-> psvc
    t4 -. "entrée seule" .-> t1
    serving --> config
    analytics --> config
```

Les routes HTTP et l'assistant partagent **les mêmes moteurs** : le moteur analytique pour les statistiques, le service de prédiction pour les prédictions. `tools/` reçoit la fonction de prédiction par injection, sans importer `api/` ; ces règles sont vérifiées par [tests/test_architecture.py](../../../tests/test_architecture.py).

## Pipeline de données et ML

```mermaid
flowchart LR
    ing["Ingestion<br/>data/raw"] --> clean["Nettoyage + validation<br/>météo ≤ T-2h"] --> cat["Catalogue Glue"]
    clean --> agg["Agrégation<br/>analytics/"]
    clean --> feat["Variables T-2h<br/>+ cibles + découpage"]
    feat --> train["Entraînement<br/>classification (3 modèles)"]
    train --> eval["Évaluation sur la validation<br/>+ seuil"]
    eval --> gate{"Contrôle D-22<br/>+ tests de non-fuite"}
    gate -- oui --> reg["Model Registry<br/>approbation manuelle"]
    gate -- non --> stop["Échec<br/>(QualityFailed)"]
    reg --> deploy["Promotion du bundle<br/>(releases/current.json)"]
    train --> shap["SHAP"]
```

La régression est reportée (ADR-0017) : une seule tâche, la classification. La promotion d'un bundle lu par la Lambda remplace l'endpoint de la conception d'origine dans le déploiement de test ([ADR-0018](../../05-decisions/adr/0018-aws-test-deployment-architecture.md), **acceptée le 2026-11-25**) ; le jeu de test, déjà utilisé une fois (T4.6), n'intervient pas dans ce contrôle.

Voir aussi : [system-components.md](../system-components.md).
