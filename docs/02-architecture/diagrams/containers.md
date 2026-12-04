# Diagramme de conteneurs

Les unités déployables d'AeroPulse (région `us-east-1`) et leurs échanges.

## 1. Déploiement de test implémenté (ADR-0018, acceptée)

Ce que synthétise `infra/app.py` ([infra/README.md](../../../infra/README.md)) ; **rien n'est déployé à ce jour**. [ADR-0018](../../05-decisions/adr/0018-aws-test-deployment-architecture.md) est **acceptée** (D-23, 2026-11-25) : aucun endpoint SageMaker, préparation en SageMaker Processing, Glue réduit au catalogue.

```mermaid
flowchart LR
    user(["Utilisateur"])
    maint(["Mainteneur"])

    subgraph edge ["Diffusion (AeroPulse-Frontend)"]
        cf["CloudFront<br/>même origine, CSP stricte"]
        s3web[("S3 privé<br/>console de test")]
    end

    subgraph app ["Application (AeroPulse-Backend)"]
        apigw["API Gateway REST<br/>clé d'API, 5 req/s, 2 000 req/jour"]
        lpred["Lambda predict<br/>/v1/predict, /v1/health<br/>modèle + SHAP en processus"]
        lstats["Lambda stats<br/>/v1/meta, /v1/stats<br/>DuckDB en lecture seule"]
        lchat["Lambda chat (option)<br/>/v1/chat, 1 req/s"]
    end

    bedrock["Bedrock<br/>modèle non choisi"]

    subgraph ml ["ML (AeroPulse-ML)"]
        pipe["SageMaker Pipeline<br/>Prepare → Train → Evaluate → Register"]
        reg["Model Registry<br/>approbation manuelle"]
        promote["Lambda Promote<br/>règle EventBridge"]
    end

    subgraph data ["Données (AeroPulse-Data)"]
        s3[("S3 privé<br/>raw / processed / runs / releases")]
        glue["Glue<br/>catalogue seul"]
        athena["Athena<br/>1 Go max par requête"]
    end

    subgraph mon ["Supervision (AeroPulse-Monitoring)"]
        cw["CloudWatch<br/>alarmes"]
        budget["AWS Budgets<br/>100 USD/mois"]
        guard["Lambda garde-fou<br/>endpoints actifs ?"]
    end

    user --> cf --> s3web
    cf -- "/v1/*" --> apigw
    apigw --> lpred & lstats
    apigw -.-> lchat
    lchat -.-> bedrock
    lpred -- "lit le bundle vérifié<br/>(releases/current.json)" --> s3
    lstats -- "copie processed/" --> s3
    lchat -.-> s3
    maint -- "dépôt raw/, lancement" --> pipe
    pipe -- "processed/, runs/" --> s3
    pipe --> reg -- "paquet approuvé" --> promote -- "releases/" --> s3
    athena --> s3
    athena -. catalogue .-> glue
    lpred & lstats & lchat --> cw
    guard -. "contrôle quotidien" .-> ml
```

Légende : trait plein = flux du déploiement de test ; pointillé = option (assistant, activé seulement avec `-c bedrock_model_id=...`) ou métadonnée.

La Lambda `chat` appelle les fonctions d'analyse et de prédiction **en bibliothèque**, dans le même processus (même image d'exécution), et non en invoquant les autres Lambdas. Athena sert à l'analyse ad hoc et au contrôle de parité avec DuckDB (T6.3) ; l'API ne l'interroge pas.

## 2. Conception d'origine (ADR-0007, modifiée par ADR-0017)

Cible tant que D-23 n'est pas tranchée : un endpoint SageMaker de classification, **temporaire** (D-07), et un job ETL Glue.

```mermaid
flowchart LR
    user(["Utilisateur"])

    subgraph edge ["Diffusion"]
        cf["CloudFront"]
        s3web[("S3 frontend")]
    end

    subgraph app ["Application"]
        apigw["API Gateway"]
        lstats["Lambda analyse<br/>outils statistiques"]
        lpred["Lambda prédiction"]
        lchat["Lambda assistant<br/>boucle d'outils"]
    end

    subgraph ai ["IA"]
        bedrock["Bedrock<br/>modèle de langage"]
        kb["Knowledge Base<br/>optionnel"]
    end

    subgraph ml ["ML"]
        epc["SageMaker<br/>endpoint classification"]
        reg["Model Registry"]
        pipe["SageMaker Pipeline"]
    end

    subgraph data ["Données"]
        s3[("S3<br/>raw / processed / analytics")]
        glue["Glue<br/>catalogue + ETL"]
        athena["Athena<br/>workgroup applicatif"]
        s3docs[("S3 docs RAG")]
    end

    cw["CloudWatch<br/>logs, métriques, alertes"]

    user --> cf --> s3web
    user --> apigw
    apigw --> lstats
    apigw --> lpred
    apigw --> lchat
    lchat --> bedrock
    lchat --> lstats
    lchat --> lpred
    lchat -.-> kb
    kb -.-> s3docs
    lstats --> athena --> s3
    glue --> s3
    athena -.catalogue.-> glue
    lpred --> epc
    pipe --> reg --> epc
    s3 --> pipe
    lstats --> cw
    lpred --> cw
    lchat --> cw
    epc --> cw
```

Légende : trait plein = flux MVP ; trait pointillé = optionnel ou métadonnée. Un seul endpoint depuis ADR-0017 (la régression est reportée).

Voir aussi : [components.md](components.md), [system-components.md](../system-components.md).
