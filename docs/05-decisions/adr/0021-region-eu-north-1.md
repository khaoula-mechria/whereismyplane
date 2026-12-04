# ADR-0021 — Région eu-north-1 (Stockholm) pour le déploiement, à la place de us-east-1

- **Statut** : **Acceptée le 2026-12-03** (décision du propriétaire) ; condition de coûts **remplie le même jour** : environ 2,46 USD/mois hors Bedrock, plus ECR à 0,22 USD au plus par image conservée ([cost-estimate.md](../../04-quality/cost-estimate.md) §11)
- **Date** : 2026-12-03
- **Décision** : D-12a (modifiée)
- **Remplace** : le point 1 d'[ADR-0011](0011-region-budget-cost-guardrails.md) (région `us-east-1`). Le budget (100 USD/mois) et les garde-fous d'ADR-0011 restent inchangés.
- **S'appuie sur** : [ADR-0018](0018-aws-test-deployment-architecture.md), [ADR-0012](0012-bedrock-model-selection.md)

## Contexte

- ADR-0011 fixait `us-east-1` par choix du propriétaire, sans contrainte technique consignée.
- Le compte de test 176713589799 (Free plan) est activé depuis le 2026-12-01. La console du propriétaire est réglée sur Stockholm (`eu-north-1`).
- Vérifié le 2026-12-01 sur ce compte : SageMaker répond en `us-east-1` et en `eu-north-1`. Aucune règle d'organisation ne limite les régions.
- Un autre compte du propriétaire, 542945349850, membre de son organisation, n'autorise que `eu-north-1` (politiques de contrôle des services). Il n'est **pas** retenu : IAM y est en partie bloqué.

## Décision

1. Région unique du déploiement de test : **`eu-north-1` (Stockholm)**, sur le compte **176713589799**.
2. La constante `REGION` d'[infra/constants.py](../../../infra/constants.py) est la seule source. Le CDK, `scripts/aws/` et l'émulation LocalStack la lisent, et `deploy.ps1` prend la région renvoyée par `whoami` pour le `cdk bootstrap`.
3. Budget, alertes et garde-fous d'ADR-0011 : inchangés.
4. **Seule exception : le budget.** AWS Budgets est global au compte, mais CloudFormation ne propose pas `AWS::Budgets::Budget` en `eu-north-1` (`TypeNotFoundException`, vérifié le 2026-12-03 ; le type existe en `us-east-1`). Le budget est donc déclaré dans une stack séparée, `AeroPulse-Budget`, en `us-east-1` (`BUDGET_REGION`). Elle utilise le synthétiseur historique (`LegacyStackSynthesizer`) et n'a aucun actif : la CLI envoie directement son modèle, de moins de 50 Kio, à CloudFormation, sans `cdk bootstrap` en `us-east-1`. Le synthétiseur « identifiants de la CLI » essayait, lui, de publier le modèle dans un bucket de bootstrap absent, et a échoué au premier déploiement. Stack déployée le 2026-12-03. Les alarmes, le sujet SNS et le garde-fou restent dans `AeroPulse-Monitoring`, à Stockholm.
5. **Instances SageMaker** (quotas du compte en `eu-north-1`, lus le 2026-12-03) :
   - Processing (`Prepare`, `Evaluate`) : `ml.m5.large` a un quota de 0. Le défaut passe à **`ml.t3.large`** (quota de 4, même mémoire de 8 Go, 0,104 USD/h).
   - Entraînement : **aucun type CPU n'a de quota**, seules les instances GPU en ont un (1). Une augmentation à 1 pour `ml.m5.large` a été demandée le 2026-12-03 (statut `PENDING`). En attendant, le propriétaire autorise l'entraînement sur **`ml.g6.xlarge`** (1,195 USD/h), lancé par `start-pipeline --training-instance ml.g6.xlarge`, avec une liste blanche de types d'instance dans le script.

## Mise en œuvre vérifiée (2026-12-03)

- `cdk synth` des 5 stacks : toutes en `eu-north-1`, aucune mention de `us-east-1` dans les gabarits.
- Ruff, mypy et les tests d'infrastructure passent ; `test_region_is_eu_north_1` remplace l'ancien test de région.
- Le message du garde-fou des endpoints donne la région réelle du client au lieu d'un texte figé.
- Aucune contrainte `us-east-1` dans l'IaC : pas de certificat ACM ni de WAF pour CloudFront, pas d'alarme sur les métriques CloudFront.

## À vérifier

- **Coûts** : relus pour `eu-north-1` le 2026-12-03 ([cost-estimate.md](../../04-quality/cost-estimate.md) §11). SageMaker `ml.m5.large` passe de 0,115 à 0,122 USD/h ; les autres tarifs sont identiques ou plus bas. À remplacer par la facture réelle après le premier mois.
- **Bedrock (ADR-0012, T8.1)** : vérifier la disponibilité du modèle en `eu-north-1`, directement ou par un profil d'inférence `eu.`. Le catalogue peut y être plus restreint qu'en `us-east-1`.
- Réponse d'AWS à la demande de quota d'entraînement `ml.m5.large` (`L-611FA074`).

## Alternatives écartées

| Alternative | Raison |
|---|---|
| Garder `us-east-1` | Possible et vérifiée sur le compte, mais le propriétaire préfère Stockholm |
| Compte 542945349850 en `eu-north-1` | IAM en partie bloqué par les règles de l'organisation, rôle partagé `AccountFullAccessRole` au lieu d'un utilisateur dédié |

## Conséquences

- (+) Même région que la console du propriétaire : les ressources sont visibles sans changer de région.
- (−) Estimation de coûts et choix Bedrock à refaire pour cette région.
- (−) Les documents qui citent `us-east-1` comme région du projet sont à aligner. Les mentions historiques restent, par exemple les prix lus en `us-east-1` le 2026-11-14.
