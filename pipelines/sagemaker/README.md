# pipelines/sagemaker

Définition du pipeline SageMaker `aeropulse-training` ([pipeline.py](pipeline.py)) : JSON construit sans SDK SageMaker, déployé par `infra/stacks/ml_stack.py` ([ADR-0018](../../docs/05-decisions/adr/0018-aws-test-deployment-architecture.md), acceptée le 2026-11-25).

| Étape | Type | Code exécuté (image d'exécution) |
|---|---|---|
| `Prepare` | Processing | `aeropulse.mlops.prepare_job` → `data.pipeline`, `features.build`, `data.serving_tables` |
| `Train` | Training | `aeropulse.mlops.train_job` → `models.final`, `models.release`, bundle de service |
| `Evaluate` | Processing | `aeropulse.mlops.evaluate_job` → contrôle D-22 sur la validation + tests de non-fuite |
| `QualityGate` | Condition | `quality.passed_flag == 1` |
| `Register` / `QualityFailed` | RegisterModel / Fail | Model Registry, **approbation manuelle** |

Aucune étape ne crée d'endpoint. Vérifié en local le 2026-11-21 : la chaîne reproduit à l'identique le modèle `clf-f25ebbd328c5`.

**Depuis le 2026-12-07** ([ADR-0023](../../docs/05-decisions/adr/0023-horizon-t-minus-1h.md), horizon T-1h) :

- **Hyperparamètres** : l'étape `Train` reçoit ceux du classifieur dans le champ `HyperParameters`, lus dans `src/aeropulse/models/tuned_params.json` au moment de `cdk synth`. `train_job` les applique après vérification (liste blanche, types) : la console affiche donc les valeurs réellement utilisées.
- **Métriques** : `MetricDefinitions` de l'étape `Train` (`validation_pr_auc`, `validation_roc_auc`, `validation_f1`, `validation_precision`, `validation_recall`, `threshold`). Elles sont lues dans le résumé JSON imprimé par `train_job`, affichées sur la page du job d'entraînement et publiées dans CloudWatch (espace `/aws/sagemaker/TrainingJobs`). Le rôle SageMaker a déjà `cloudwatch:PutMetricData`, limité à `/aws/sagemaker/*`.
- Le rapport complet du contrôle D-22 reste `evaluation.json`, produit par `Evaluate`, enregistré comme `ModelMetrics` du paquet et imprimé dans les journaux du job.
