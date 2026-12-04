# Feuille de route par livraisons

Cette vue complète [ROADMAP.md](../ROADMAP.md) (liste stable des 9 étapes et de leurs critères de fin ; D-14 : on conserve les deux, sans dupliquer) : elle regroupe les étapes en **livraisons** et indique l'ordre **Maintenant / Ensuite / Plus tard**. L'avancement réel est suivi dans [PROGRESS.md](../PROGRESS.md). Pas de dates : la date limite et le temps disponible ne sont pas fournis (U-03, U-08).

## Livraisons

| Livraison | Contenu | Étapes | Jalon | Valeur |
|---|---|---|---|---|
| **R0 — Données** | Jeu propre, dictionnaire, requêtes SQL validées en local | 1, 2 | M1 | Base fiable |
| **R1 — Modèles** | Jeu ML sans fuite, modèles évalués et expliqués | 3, 4 | M2, M3 | Preuve que la prédiction apporte de la valeur |
| **R2 — Plateforme** | Modèles sur SageMaker, infrastructure CDK | 5, 6 | M4, M5 | Reproductibilité cloud |
| **R3 — MVP** | API, dashboard, assistant Tool Calling | 7, 8 | M6, M7 | Produit utilisable |
| **R4 — Extensions** | RAG, monitoring, dérive | 9 | M8 | Complétude |

```mermaid
flowchart LR
    R0["R0 Données"] --> R1["R1 Modèles"] --> R2["R2 Plateforme"] --> R3["R3 MVP"] --> R4["R4 Extensions"]
    R1 -. G3 go/no-go .-> R2
```

## Maintenant / Ensuite / Plus tard

Mise à jour du 2026-11-23 ; le détail vivant est dans [PROGRESS.md](../PROGRESS.md).

| Horizon | Éléments |
|---|---|
| **Fait (local)** | R0 et R1 : données acquises et profilées, pipeline de préparation, variables T-2h, test de non-fuite, modèle de classification évalué une fois sur le test (G3 : go) |
| **Maintenant** | R2 : pipeline SageMaker et CDK implémentés, **non déployés** ; D-23 acceptée le 2026-11-25 ([ADR-0018](../05-decisions/adr/0018-aws-test-deployment-architecture.md)) ; compte AWS en cours d'activation. R3 : API implémentée ; dashboard React (T7.5–T7.7) ; assistant en version de test, modèle Bedrock à choisir (ADR-0012) |
| **Ensuite** | Mesures réelles sur AWS (T6.3, T6.7, T7.8), évaluation de l'assistant (T8.7–T8.8), décision sur le réentraînement T-2h ([eda-report.md](../04-quality/eda-report.md) §10) |
| **Plus tard** | R4 : RAG, suivi de dérive |
| **Extensions (non planifiées)** | Flux simulés, données récentes, rapports PDF, monitoring avancé, authentification utilisateur |

## Évolutions envisagées après le MVP [Hypothèses]

| Idée | Condition |
|---|---|
| Élargir à d'autres aéroports ou à des données plus récentes | Nouvelle source de données et réentraînement |
| Interface en anglais | Après le MVP (français d'abord) |
| Remplacer l'observation météo par une prévision | Source de prévisions historiques disponible |
| Flux simulé (Kinesis/Firehose) | Présenté comme simulation uniquement |
| Rapports PDF | Après stabilisation de `generate_delay_report` |
| Authentification (Cognito) | Si l'usage dépasse la démonstration |
| Redshift | Si volume ou fréquence de requêtes le justifient |

Voir aussi : [milestones.md](milestones.md) · [implementation-plan.md](implementation-plan.md).
