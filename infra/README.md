# infra — déploiement AWS de test (CDK Python)

Environnement `dev`, région `eu-north-1` (Stockholm, [ADR-0021](../docs/05-decisions/adr/0021-region-eu-north-1.md), qui remplace `us-east-1`), budget 100 USD/mois. Architecture : [ADR-0018](../docs/05-decisions/adr/0018-aws-test-deployment-architecture.md) (**acceptée le 2026-11-25**) ; données sous licence dans un bucket privé : [ADR-0020](../docs/05-decisions/adr/0020-licensed-data-private-storage.md). **Aucun endpoint SageMaker** : le modèle est servi dans la Lambda.

```
poste local ──upload──▶ S3 raw/ ──▶ SageMaker Pipeline : Prepare ─▶ Train ─▶ Evaluate (D-22) ─▶ Register
                                         │                                              (approbation manuelle)
                                         ▼                                                       │
                          S3 processed/flights/ (Glue + Athena)                      EventBridge « Approved »
                                         │                                                       ▼
CloudFront ─┬─ /          ─▶ S3 (site 3D ; /console/ : console de test)  Lambda Promote ─▶ S3 releases/current.json
            └─ /v1/*      ─▶ API Gateway (clé + quota) ─▶ Lambda predict  ◀── bundle vérifié (SHA-256) ──┘
                                                       └▶ Lambda stats   ◀── processed/flights/, site/ (privé)
```

| Stack | Contenu |
|---|---|
| `AeroPulse-Data` | Bucket privé (raw, processed, runs, releases, athena-results), base et table Glue (projection de partitions), workgroup Athena plafonné à 1 Go/requête, 3 requêtes nommées |
| `AeroPulse-ML` | Image d'exécution (ECR), rôle SageMaker, groupe de modèles, pipeline `aeropulse-training`, promotion sur approbation |
| `AeroPulse-Backend` | Lambdas `predict` et `stats` (même image), API REST `/v1/{health,predict,meta,stats/{dimension},site/{file}}`, clé d'API, 5 req/s, 2 000 req/jour ; **option** : Lambda `chat` et `POST /v1/chat` (assistant, 1 req/s) si un modèle Bedrock est fourni |
| `AeroPulse-Frontend` | Site 3D à la racine (build de `frontend/app`) et console de test sous `/console/` (S3 privé + CloudFront), relais `/v1/*`, CSP stricte ; aucune donnée dans ce bucket (ADR-0022) |
| `AeroPulse-Monitoring` | Sujet SNS d'alertes, 5 alarmes, contrôle quotidien des endpoints |
| `AeroPulse-Budget` | Budget 100 USD/mois (50/80/100 % + prévision). **Seule stack en `us-east-1`** : CloudFormation ne propose pas `AWS::Budgets::Budget` en `eu-north-1`. Synthétiseur historique : pas d'actif, pas de `cdk bootstrap` dans cette région |

Non déployé par défaut : l'assistant `/v1/chat` (version de test, voir ci-dessous). Non construits : RAG (D-15), suivi de dérive (FR-25).

## Prérequis (une fois)

1. **Compte AWS activé et identifiants valides** sur le poste, d'un administrateur et non de root (utilisateur IAM avec MFA, ou IAM Identity Center si le plan du compte le permet), puis `$env:AWS_PROFILE = "<profil>"`. Une session `aws login` fonctionne avec la CLI, mais boto3 ne la lit qu'avec `botocore[crt]` (non installé) ; une session SSO n'a pas besoin de ce paquet. Un compte de la nouvelle inscription AWS (Free plan, octobre 2026) est limité à une région attribuée selon l'adresse (us-east-2, eu-north-1 ou ap-southeast-2) : pour `us-east-1`, il faut activer les fonctionnalités avancées, ce qui fait sortir définitivement du Free plan. Vérifier avec `uv run python scripts/aws/aeropulse_aws.py whoami`. Sans `botocore[crt]`, passer par un profil qui relit la session de la CLI (configuration utilisée le 2026-12-03 : `aeropulse-dev` pour `aws login`, `aeropulse-deploy` pour les scripts) :

   ```ini
   [profile aeropulse-deploy]
   region = eu-north-1
   credential_process = aws configure export-credentials --profile aeropulse-dev --format process
   ```

   La session `aws login` expire : relancer `aws login --profile aeropulse-dev` puis `$env:AWS_PROFILE = "aeropulse-deploy"`. Si le navigateur par défaut est déjà connecté à un autre compte AWS, il valide la connexion avec ce compte (la CLI propose alors d'écraser le profil : répondre non) ; ouvrir le lien affiché dans une fenêtre privée, après avoir lancé la commande avec `$env:BROWSER = "true"` (Git Bash : `BROWSER=true aws login …`) pour empêcher l'ouverture automatique. Ne jamais mettre de clé dans le dépôt. Un compte dont l'inscription n'est pas terminée répond `NotSignedUp` (S3) ou `SubscriptionRequired` (autres services).
2. **Docker Desktop démarré** (construction de l'image linux/amd64, environ 2 Go).
3. Node.js ≥ 20 (`npx` télécharge la CLI CDK épinglée `aws-cdk@2.1147.0`, compatible avec `aws-cdk-lib` 2.275.0 de `pyproject.toml`).
4. Données locales présentes : `data/raw/`, `data/processed/flights/`, `data/ml/release/`, `data/serving/`, `data/site/` (`scripts/export_site_data.py`) ; non versionnées.
5. AWS CLI récente (2.42.2 installée le 2026-11-25) ; les scripts utilisent boto3, la CLI ne sert qu'à se connecter et aux contrôles manuels.

## Déployer

```powershell
.\scripts\aws\deploy.ps1 -BudgetEmail "<adresse 1>", "<adresse 2>"
```

Une ou plusieurs adresses (10 au plus) : chacune reçoit les alertes de budget et un abonnement SNS aux alarmes. Elles ne sont jamais écrites dans le dépôt. Le script enchaîne : contrôles locaux (ruff, mypy, pytest, scan de secrets) → contexte d'image et build du site 3D (`npm ci`, `npm run build` dans `frontend/app`) → `cdk bootstrap` (région du profil seulement) → `cdk deploy --all` (confirmation demandée pour les changements IAM) → dépôt des données (dont `data/site/` sous le préfixe privé `site/`) et du modèle local validé (`data/ml/release`) → test de fumée. Attention : ce dépôt remplace le modèle promu depuis le registre ; depuis ADR-0023, le service refuse un modèle d'un autre horizon que `config.PREDICTION_HORIZON`. Ensuite :

- **confirmer l'abonnement SNS** reçu par e-mail, à chaque adresse (sinon aucune alarme n'y arrive) ;
- **vérifier chaque adresse du budget** : depuis le 30 septembre 2026, AWS Budgets n'envoie rien à un nouveau destinataire tant qu'il n'a pas vérifié son adresse (e-mail d'AWS). Changer les adresses du budget ne passe pas par une simple mise à jour (CloudFormation tente un remplacement, refusé avec `AlreadyExists`) : `cdk destroy AeroPulse-Budget --exclusively`, puis `cdk deploy AeroPulse-Budget --exclusively` avec les nouvelles adresses ;
- clé d'API : `uv run python scripts/aws/aeropulse_aws.py api-key` ;
- **lien de démo** du site 3D (clé dans l'ancre, secret, à ne pas publier ; changer la clé après la démo) : `uv run python scripts/aws/aeropulse_aws.py demo-link`. Script de démo : [docs/06-presentation/demo-script.md](../docs/06-presentation/demo-script.md) ;
- site : URL `SiteUrl` ; console de test : `ConsoleUrl` (`/console/index.html`).

La première requête après un déploiement peut renvoyer 504 (démarrage à froid de l'image de 2 Go au-delà des 29 s d'API Gateway) ; la suivante répond normalement.

## Activer l'assistant (version de test, optionnel)

Modèle **choisi le 2026-12-05** : **Amazon Nova Pro**, profil `eu.amazon.nova-pro-v1:0` (ADR-0012 : accès vérifié, 8/8 réponses sourcées au banc, environ 0,0035 USD par question, [cost-estimate.md](../docs/04-quality/cost-estimate.md) §12). Le plus simple est `deploy.ps1 -BedrockModelId eu.amazon.nova-pro-v1:0`, ou directement :

```powershell
npx --yes aws-cdk@2.1147.0 deploy AeroPulse-Backend AeroPulse-Monitoring -c budget_email="<adresse>" -c bedrock_model_id="eu.amazon.nova-pro-v1:0"
```

Ce que cela ajoute : une Lambda `chat` (même image), `POST /v1/chat` limitée à 1 requête/s (rafale 2), le droit `bedrock:InvokeModel` sur **ce modèle seulement**, une alarme d'erreurs. L'orchestrateur borne la boucle d'outils (4 tours), les jetons de sortie (800) et la durée (24 s) ; il **retire toute réponse contenant un chiffre absent des résultats des outils** (`grounded: false`). Sans `bedrock_model_id`, rien de tout cela n'est synthétisé. Coût : à chiffrer selon le modèle retenu (voir [cost-estimate.md](../docs/04-quality/cost-estimate.md)).

## Cycle de réentraînement

```powershell
$ops = "scripts/aws/aeropulse_aws.py"
uv run python $ops start-pipeline          # Processing ml.t3.large, Train ml.m5.large (~quelques centimes)
uv run python $ops pipeline-status         # Prepare / Train / Evaluate / QualityGate / Register
uv run python $ops list-models             # paquets en PendingManualApproval
uv run python $ops approve <arn> --yes     # déclenche la promotion (journal : PromoteFunction)
uv run python $ops smoke-test              # model_versions reflète le modèle promu (≤ 5 min)
uv run python $ops rollback                # revient au pointeur précédent si besoin
```

Types d'instance : `start-pipeline --processing-instance {ml.t3.medium,ml.t3.large,ml.m5.large} --training-instance {ml.m5.large,ml.g6.xlarge}` (liste blanche, toute autre valeur est refusée). Un compte récent démarre avec des **quotas SageMaker à 0** pour la plupart des types : vérifier dans Service Quotas (`… for training job usage`, `… for processing job usage`) avant de lancer. Une instance GPU peut rester « en attente de capacité » ; ce temps n'est pas facturé, mais `stop-pipeline-execution` reste le moyen d'en sortir.

Le contrôle D-22 de l'étape `Evaluate` porte sur la **validation** (le test a déjà servi, ADR-0004) et exécute les tests de non-fuite dans l'image. En échec, le pipeline s'arrête sur `QualityFailed` et rien n'est enregistré.

## Contrôler les coûts (fin de chaque session)

```powershell
uv run python scripts/aws/aeropulse_aws.py check-resources          # endpoints, jobs, NAT, volume S3
uv run python scripts/aws/aeropulse_aws.py check-resources --cost   # + coût du mois (Cost Explorer, 0,01 USD)
```

Code de sortie 1 si un endpoint SageMaker ou une passerelle NAT existe. Les alertes AWS Budgets **ne coupent pas** les dépenses.

## Détruire (AC-12)

```powershell
.\scripts\aws\destroy.ps1 -BudgetEmail "<adresse 1>", "<adresse 2>"
```

Supprime les paquets du Model Registry, puis toutes les stacks (buckets vidés) et contrôle les ressources restantes. Restent hors de l'application : la stack `CDKToolkit` et son dépôt ECR d'actifs, les journaux `/aws/sagemaker/*`, l'historique des exécutions.

## Tester sur LocalStack (sans compte AWS)

Émulation locale de la partie API : S3, Lambdas `predict` et `stats`, API REST avec clé et quota. Elle utilise LocalStack 3.8.1, édition gratuite sans jeton, et Docker doit être démarré.

```powershell
uv run python scripts/build_lambda_context.py
uv run python scripts/localstack/deploy_localstack.py all    # package, start, deploy, smoke
uv run python scripts/localstack/deploy_localstack.py smoke  # relancer le test de fumée
uv run python scripts/localstack/deploy_localstack.py console  # console sur http://127.0.0.1:8090
uv run python scripts/localstack/deploy_localstack.py stop   # supprime tout l'état émulé
```

- Même code que l'image du CDK, mais en zip et en Python 3.12 : les Lambdas en image sont réservées à l'édition payante, et LocalStack 3.8.1 ne connaît pas Python 3.13.
- Non émulés : SageMaker, Glue, Athena, CloudFront, Budgets.
- Le premier appel de chaque Lambda prend environ 50 s, presque entièrement pour démarrer l'environnement LocalStack : ce délai n'est pas représentatif d'AWS.

Résultats : [testing-strategy.md](../docs/04-quality/testing-strategy.md).

## Vérifier sans compte AWS

```powershell
uv run python scripts/build_lambda_context.py
npx --yes aws-cdk@2.1147.0 synth -q -c budget_email=ci@example.com
uv run pytest tests/test_infra.py tests/test_pipeline_definition.py
```

La synthèse et les tests d'assertions CDK tournent aussi en CI.
