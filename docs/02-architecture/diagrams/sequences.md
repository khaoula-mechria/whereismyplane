# Diagrammes de séquence

Les exemples de questions (aéroports, dates) sont illustratifs, sous réserve du contenu réel du dataset. Les séquences 1, 2 et 4 décrivent le code implémenté pour le déploiement de test ([ADR-0018](../../05-decisions/adr/0018-aws-test-deployment-architecture.md), **proposée** ; rien n'est déployé à ce jour).

## 1. Prédiction (`POST /v1/predict`)

```mermaid
sequenceDiagram
    actor U as Utilisateur
    participant FE as Frontend
    participant AG as API Gateway
    participant LP as Lambda prédiction
    participant S3 as S3 (releases/)
    participant CW as CloudWatch

    U->>FE: Renseigne le vol ou choisit un vol à rejouer
    FE->>AG: POST /v1/predict (clé d'API)
    AG->>LP: requête
    LP->>LP: Valide (listes blanches, fuseau, champs autorisés)
    alt entrée invalide
        LP-->>AG: 400 invalid_parameter
    else entrée valide
        opt au plus toutes les 5 minutes
            LP->>S3: lit releases/current.json
            S3-->>LP: version active (bundle téléchargé et vérifié par SHA-256 si elle change)
        end
        LP->>LP: Construit les variables T-2h (ou lit le vol rejoué)
        LP->>LP: Probabilité + SHAP (modèle en processus), applique le seuil
        LP-->>AG: 200 + prédiction + explications + model_versions
    end
    LP->>CW: log (correlation_id, durée)
    AG-->>FE: réponse
    FE-->>U: Résultat + avertissement
```

Conception d'origine (ADR-0007) : la Lambda appelait un endpoint SageMaker de classification (`InvokeEndpoint`), qui renvoyait probabilité et SHAP ; `503 model_unavailable` si l'endpoint était arrêté.

## 2. Question analytique avec Tool Calling (`POST /v1/chat`)

Version de test, synthétisée seulement avec un modèle Bedrock fourni (non choisi, ADR-0012).

```mermaid
sequenceDiagram
    actor U as Utilisateur
    participant AG as API Gateway
    participant LA as Lambda assistant
    participant BR as Bedrock
    participant TL as Outil (validation)
    participant AN as Moteur analytique (DuckDB)

    U->>AG: "Quel est le taux de retard d'AA au départ de JFK en mars 2024 ?"
    AG->>LA: message
    LA->>BR: message + schémas d'outils + règles
    BR-->>LA: demande get_airline_delay_statistics(airline=AA, airport=JFK, year=2024, month=3)
    LA->>TL: valide les paramètres
    alt paramètre refusé
        TL-->>LA: erreur de validation
        LA->>BR: résultat d'outil = erreur
    else paramètres acceptés
        TL->>AN: requête prédéfinie, paramètres liés, limite
        AN-->>TL: lignes agrégées
        TL-->>LA: données + source + période + n_flights
        LA->>BR: résultat d'outil
    end
    BR-->>LA: réponse rédigée à partir des résultats
    LA->>LA: retire la réponse si elle contient un chiffre absent des résultats
    LA-->>AG: answer + sources + grounded
    AG-->>U: réponse
    Note over LA,BR: boucle limitée (4 tours, 800 jetons, 24 s)
```

## 3. Question documentaire (RAG, optionnel)

```mermaid
sequenceDiagram
    actor U as Utilisateur
    participant LA as Lambda assistant
    participant BR as Bedrock
    participant KB as Knowledge Base

    U->>LA: "Que signifie T-2h ?"
    LA->>BR: message + outils + accès documentaire
    BR->>KB: recherche
    KB-->>BR: passages + références
    BR-->>LA: réponse avec citation du document
    LA-->>U: réponse + source documentaire
```

## 4. Entraînement et promotion d'un modèle

```mermaid
sequenceDiagram
    actor M as Mainteneur
    participant PL as SageMaker Pipeline
    participant PR as Prepare (Processing)
    participant TR as Train (Training)
    participant EV as Evaluate (Processing)
    participant RG as Model Registry
    participant PM as Lambda Promote
    participant S3 as S3 (releases/)

    M->>PL: start-pipeline
    PL->>PR: données brutes → processed, ml_dataset, tables de service
    PL->>TR: modèle figé, seuil choisi sur la validation → bundle
    PL->>EV: contrôle D-22 sur la validation + tests de non-fuite
    alt contrôle en échec
        PL-->>M: QualityFailed, rien n'est enregistré
    else contrôle réussi
        PL->>RG: enregistre (PendingManualApproval)
        M->>RG: approuve
        RG->>PM: événement « paquet approuvé » (EventBridge)
        PM->>S3: vérifie et copie sous releases/<version>/, sauvegarde previous.json, écrit current.json
    end
    Note over S3: la Lambda de prédiction sert le nouveau modèle au plus tard 5 min après
```

Le jeu de test ne participe pas au contrôle : il a servi une seule fois (T4.6, ADR-0004). Conception d'origine (ADR-0007) : l'approbation déclenchait le déploiement d'un endpoint temporaire, supprimé après la démonstration.
