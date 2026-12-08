# Déploiement AWS pas à pas (redéploiement complet du 2026-12-08)

> **But** : montrer, étape par étape, comment AeroPulse est déployé sur AWS : commande lancée, fichiers du dépôt utilisés, services AWS touchés, fichier CDK responsable, résultat **mesuré** et capture qui le prouve. Ce document sert de base à la présentation du déploiement ([presentation-plan.md](presentation-plan.md)).
>
> **Statut** : déploiement complet **rejoué le 2026-12-08, de 16:05:32 à 16:16:48 UTC** (11 min 16 s), par l'utilisateur IAM `dev` (jamais root), dans le compte de test, en `eu-north-1` (Stockholm, [ADR-0021](../05-decisions/adr/0021-region-eu-north-1.md)) ; seule la stack Budget est en `us-east-1`. Toutes les étapes ont réussi (code de sortie 0), **sauf l'accès de `dev` aux pages de facturation de la console, encore refusé** (§5, étape 12).
>
> Procédure de référence : [infra/README.md](../../infra/README.md) ; script qui enchaîne tout : [scripts/aws/deploy.ps1](../../scripts/aws/deploy.ps1).
>
> **Preuves** : rangées **hors dépôt** sur le poste du propriétaire, dans `Pictures/aeropulse-demo/deploiement-2026-12-08/` :
> - `logs/` : un journal brut par étape, avec horodatage UTC, commande et code de sortie ;
> - `terminal/` : ces journaux rendus en images ; le numéro de compte et les adresses e-mail y sont masqués ;
> - `console/` : 26 captures de la console AWS et 3 captures du site ;
> - `deploiement-illustre.md` : ce document, avec les images.
>
> Les captures de la console montrent le numéro de compte dans l'en-tête : à masquer avant toute diffusion publique. Elles ne sont pas versionnées, et les données de vols restent privées (D-24).

## 1. Vue d'ensemble

```
POSTE LOCAL
  1 prérequis ─▶ 2 contrôles locaux ─▶ 3 contexte de l'image ─▶ 4 build du site 3D
  5 cdk bootstrap ─▶ 6 cdk diff ─▶ 7 cdk deploy --all
                                        │
AWS eu-north-1                          ▼
  AeroPulse-Data ──▶ AeroPulse-ML ──▶ AeroPulse-Backend ──▶ AeroPulse-Frontend ──▶ AeroPulse-Monitoring
  S3, Glue, Athena   ECR, SageMaker,   Lambda ×3, API        S3, CloudFront          SNS, CloudWatch,
                     Lambda, EventBr.  Gateway, Bedrock                              Lambda, EventBridge
AWS us-east-1
  AeroPulse-Budget : AWS Budgets (seule ressource hors de eu-north-1)

APRÈS LE CDK
  8 données ─▶ S3 (raw/, processed/, site/)
  9 modèle servi : pointeur releases/current.json (déjà promu, non rejoué)
  10 test de fumée ─▶ 11 ressources et coût ─▶ 12 accès à la facturation
```

- **Ordre des stacks** : imposé par les dépendances ([infra/app.py](../../infra/app.py)).
  - Data fournit le bucket ; ML et Backend l'utilisent.
  - Frontend relaie l'API du Backend.
  - Monitoring surveille les Lambdas et l'API.
  - Budget est indépendante.
- **Une seule image** d'exécution Docker (`linux/amd64`, 660 Mo compressée dans ECR) sert aux Lambdas `predict`, `stats` et `chat` et aux jobs SageMaker. Le code des variables est donc le même à l'entraînement et au service (R-18).
- **Aucun endpoint SageMaker** : le modèle est chargé dans la Lambda depuis S3. C'est un bundle versionné, vérifié par empreinte SHA-256.
- **Étapes lancées une à une.** Pour ce redéploiement, les étapes de `deploy.ps1` ont été lancées séparément, chacune avec son journal, pour deux raisons :
  - ne pas rejouer l'étape 9, qui remplacerait le modèle promu depuis le registre ;
  - garder une preuve par étape.
- **Adresses du budget** : relues dans le modèle de la stack Budget déployée, puis passées en variable d'environnement (`AEROPULSE_BUDGET_EMAIL`). Elles ne sont jamais affichées ni écrites, et la stack Budget reste inchangée.

## 2. Tableau récapitulatif

| # | Étape | Commande | Fichiers du dépôt utilisés | Services AWS | Fichier CDK | Résultat mesuré | Preuves |
|---|---|---|---|---|---|---|---|
| 1 | Prérequis | `aeropulse_aws.py whoami` ; `docker info` ; `node --version`, `npx aws-cdk@2.1147.0 --version` | `scripts/aws/aeropulse_aws.py`, `infra/constants.py` | STS | — | Utilisateur `user/dev`, région `eu-north-1` ; Docker 29.4.1 ; Node v22.19.0 ; CDK 2.1147.0 | `terminal/01`, `02a`, `02b` |
| 2 | Contrôles locaux | `ruff check`, `ruff format --check`, `mypy`, `pytest`, `check_secrets.py`, `npm test` | `pyproject.toml`, `src/`, `tests/`, `scripts/check_secrets.py`, `frontend/app/` | aucun | — | Lint OK, 176 fichiers formatés ; mypy sur 107 fichiers ; **305 tests réussis** (20,6 s) ; aucun secret ; **70 tests du site réussis** | `terminal/03a` à `03e` |
| 3 | Contexte de l'image | `uv run python scripts/build_lambda_context.py` | `infra/images/runtime/{Dockerfile,entrypoint.sh}`, `uv.lock`, `src/aeropulse/`, `tests/test_leakage.py`, `tests/test_intraday.py`, `README.md` + `docs/**/*.md` (index RAG) → `build/runtime/` | aucun | — | 2 fichiers de tests de non-fuite copiés ; index documentaire : 64 documents, 544 passages | `terminal/04` |
| 4 | Build du site 3D | `npm ci` puis `npm run build` dans `frontend/app` | `frontend/app/` → `frontend/app/dist/` | aucun | — | 38 modules ; `index.html` 9,3 ko ; scène 3D 605 ko (155 ko gzip) ; aucune donnée dans le build | `terminal/05a`, `05b` |
| 5 | Bootstrap CDK | `npx aws-cdk@2.1147.0 bootstrap aws://<compte>/eu-north-1` | `cdk.json`, `infra/app.py` | CloudFormation (`CDKToolkit`), S3 et ECR d'actifs, IAM | `infra/app.py` | `bootstrapped (no changes)` : déjà en place | `terminal/06` |
| 6 | Comparaison | `npx aws-cdk@2.1147.0 diff -c bedrock_model_id=eu.amazon.nova-pro-v1:0` | `infra/**` | CloudFormation (jeux de modifications en lecture seule) | les 7 fichiers de `infra/stacks/` | 3 stacks modifiées : ML, Backend, Monitoring (image et code seulement). Data, Frontend, Budget inchangées. **Aucun changement IAM** | `terminal/07` |
| 7 | Déploiement des 6 stacks | `npx aws-cdk@2.1147.0 deploy --all --require-approval broadening -c bedrock_model_id=eu.amazon.nova-pro-v1:0 --outputs-file cdk.out/outputs.json` | `infra/**`, `build/runtime/`, `frontend/app/dist/`, `frontend/test-console/`, `src/`, `pipelines/sagemaker/pipeline.py` | voir §3 | voir §3 | **6/6 stacks réussies en 284 s** (synthèse 7,6 s ; Backend 55 s, ML 18 s, Monitoring 18 s ; Data, Frontend, Budget sans changement) | `terminal/08` ; `console/01` à `23` |
| 8 | Données vers S3 | `aeropulse_aws.py upload-raw`, `upload-processed`, `upload-site-data` | `data/raw/`, `data/processed/flights/`, `data/site/` (non versionnés) | S3 (bucket privé) | `infra/stacks/data_stack.py` (bucket) | raw : 10 fichiers, 90,7 Mo (26 s) ; processed : 31 fichiers, 28,7 Mo (24 s) ; site : 10 fichiers, 4,8 Mo (9 s) | `terminal/09a` à `09c` ; `console/04`, `17` |
| 9 | Modèle servi | **non rejoué** (`publish-local-bundle`) ; pointeur lu sans modification | lecture seule | S3 `releases/` | `infra/stacks/ml_stack.py` (promotion) | `current.json` = `clf-0c10d71fa870` (source `model-registry`, promu le 2026-12-08 à 12:31:43 UTC) ; `previous.json` = `clf-3345b8581f96` | `terminal/09d` ; `console/16` |
| 10 | Test de fumée | `aeropulse_aws.py smoke-test` | `scripts/aws/aeropulse_aws.py` | CloudFront, API Gateway, Lambda, S3, Bedrock | — | **16/16 au premier essai** ; modèle `clf-0c10d71fa870` ; prédiction du site identique (0,076) ; `/v1/chat` `grounded=True` | `terminal/10` ; `console/27` à `29` |
| 11 | Ressources et coût | `aeropulse_aws.py check-resources --cost` | `scripts/aws/aeropulse_aws.py` | SageMaker, EC2 (NAT), S3, Cost Explorer (0,01 USD) | — | 0 endpoint, 0 job en cours, 0 NAT ; bucket 283,7 Mo ; coût net du mois ≈ 0 USD (après crédits) | `terminal/11` |
| 12 | Accès de `dev` à la facturation | API en lecture seule, puis console | — | Budgets, Billing, Invoicing, Cost Explorer | `infra/stacks/budget_stack.py` (budget) | **API : accès OK. Console : Budgets OK ; Factures et Cost Explorer refusés** | `terminal/12` ; `console/24` à `26` |

## 3. Les stacks CDK : fichier, ressources, fichiers embarqués

Point d'entrée commun :
- `cdk.json` : la commande `uv run python -m infra.app` et le chemin `build/runtime` ;
- [infra/app.py](../../infra/app.py) : l'ordre et les dépendances des stacks ;
- [infra/settings.py](../../infra/settings.py) : le contexte `budget_email` et `bedrock_model_id`, et les chemins ;
- [infra/constants.py](../../infra/constants.py) : la région, les noms, les quotas (5 req/s, rafale 10, 2 000 req/jour) et les seuils.

| Stack (région) | Fichier CDK | Ressources AWS créées | Fichiers du dépôt embarqués | Résultat le 2026-12-08 |
|---|---|---|---|---|
| `AeroPulse-Data` (eu-north-1) | [data_stack.py](../../infra/stacks/data_stack.py) | Bucket S3 privé (SSE-S3, TLS imposé, accès public bloqué, cycle de vie), base Glue `aeropulse` et table `flights` (projection de partitions), workgroup Athena `aeropulse` (1 Go/requête), 3 requêtes nommées | — (les données sont envoyées à l'étape 8) | Sans changement |
| `AeroPulse-ML` (eu-north-1) | [ml_stack.py](../../infra/stacks/ml_stack.py) + [pipelines/sagemaker/pipeline.py](../../pipelines/sagemaker/pipeline.py) | Image Docker (ECR), rôle IAM SageMaker, groupe de modèles `aeropulse-delay-classifier`, pipeline `aeropulse-training` (Prepare → Train → Evaluate → QualityGate → Register), Lambda `Promote`, règle EventBridge « paquet approuvé → promotion » | `build/runtime/` (image) ; `src/` (zip de la Lambda, handler `aeropulse.mlops.promote.handler`) | **Mise à jour en 18 s** : nouvelle image dans la définition du pipeline, nouveau zip de `Promote` |
| `AeroPulse-Backend` (eu-north-1) | [backend_stack.py](../../infra/stacks/backend_stack.py) + [ai_stack.py](../../infra/stacks/ai_stack.py) | Lambdas `predict`, `stats` et `chat` (même image) ; API REST `aeropulse-api`, étape `live` : `/v1/health`, `/v1/meta`, `/v1/predict`, `/v1/stats/{dimension}`, `/v1/site/{file}`, `POST /v1/chat`. Clé d'API et plan d'utilisation (5 req/s, rafale 10, 2 000 req/jour) ; droit `bedrock:InvokeModel` sur `eu.amazon.nova-pro-v1:0` seulement | `build/runtime/` (handlers `src/aeropulse/api/predict_handler.py`, `stats_handler.py`, `assistant_handler.py`) | **Mise à jour en 55 s** : les 3 Lambdas passent sur l'image `e53368ff…`, qui contient l'index documentaire à jour |
| `AeroPulse-Frontend` (eu-north-1) | [frontend_stack.py](../../infra/stacks/frontend_stack.py) | Bucket S3 privé du site (Origin Access Control) ; distribution CloudFront : racine → S3, `/v1/*` → API Gateway, CSP stricte, classe de prix 100 (Amérique du Nord et Europe) ; 2 dépôts de fichiers | `frontend/app/dist/` → `/` ; `frontend/test-console/` → `/console/` | Sans changement (build identique au site déjà en ligne) |
| `AeroPulse-Monitoring` (eu-north-1) | [monitoring_stack.py](../../infra/stacks/monitoring_stack.py) | Sujet SNS d'alertes ; 6 alarmes CloudWatch (`PredictErrors`, `StatsErrors`, `Api5xx`, `PredictLatencyP95`, `ApiVolume`, `ChatErrors`) ; Lambda `EndpointGuard`, déclenchée chaque jour à 07:00 UTC par EventBridge (signale tout endpoint SageMaker actif) | `src/` (handler `aeropulse.mlops.guard.handler`) | **Mise à jour en 18 s** : nouveau zip de `EndpointGuard` |
| `AeroPulse-Budget` (us-east-1) | [budget_stack.py](../../infra/stacks/budget_stack.py) | `AWS::Budgets::Budget` `aeropulse-monthly` : 100 USD/mois, alertes à 50, 80 et 100 % du réel et à 100 % de la prévision | — | Sans changement |

## 4. Détail par étape

### Étapes 1 à 4 : préparer sur le poste (aucun service AWS sauf STS)

- **Prérequis.**
  - L'identité est vérifiée avant toute action : `arn:aws:iam::<compte>:user/dev`, jamais root.
  - Docker doit tourner, car le CDK construit l'image `linux/amd64`.
  - La CLI CDK est épinglée en `2.1147.0`, compatible avec `aws-cdk-lib` 2.275.0.
- **Contrôles locaux** : les mêmes qu'en CI, dont les tests de non-fuite T-1h. Un échec arrête tout avant le moindre appel payant.
- **Contexte de l'image** : `build_lambda_context.py` assemble `build/runtime/`. On y trouve :
  - le Dockerfile ;
  - le code `aeropulse` ;
  - les dépendances verrouillées, sans paquets `nvidia-*` ;
  - les deux fichiers de tests de non-fuite, exécutés aussi par l'étape `Evaluate` du pipeline ;
  - l'index documentaire de l'assistant : 64 documents, 544 passages.

  Ce dossier détermine l'empreinte de l'image : s'il change, les trois Lambdas et le pipeline sont mis à jour.
- **Build du site** : `vite` compile le site 3D en fichiers statiques. Les données du site ne sont pas dans le build : elles restent dans le bucket privé et passent par `/v1/site/*`, derrière la clé (ADR-0022).

### Étapes 5 et 6 : bootstrap et comparaison

- `cdk bootstrap` est idempotent. Il crée, ou vérifie, la stack `CDKToolkit` : bucket et dépôt ECR d'actifs, rôles de déploiement.
- `cdk diff` crée des jeux de modifications **en lecture seule** et affiche ce que le déploiement va changer. C'est le moment de vérifier qu'aucun droit IAM n'est élargi et que la stack Budget ne bouge pas. Sinon, le budget serait remplacé, ce que CloudFormation refuse.

### Étape 7 : déploiement des 6 stacks (16:09:26 → 16:14:14 UTC)

1. **Synthèse** (7,6 s) : le CDK écrit un modèle CloudFormation par stack dans `cdk.out/`.
2. **Image** : construite depuis `build/runtime/`. La couche des dépendances est reprise du cache Docker ; seules les couches modifiées sont poussées dans ECR. L'image `e53368ff…` est créée à 16:11:51 UTC et fait 660 Mo (`console/08`).
3. **CloudFormation**, stack par stack :
   - `AeroPulse-Data` et `AeroPulse-Budget` : `no changes` ;
   - `AeroPulse-Backend` : `UPDATE_COMPLETE` à 16:13:06 UTC (`console/10`) ;
   - `AeroPulse-Frontend` : `no changes` ;
   - `AeroPulse-ML` : `UPDATE_COMPLETE` à 16:13:42 (`console/06`) ;
   - `AeroPulse-Monitoring` : `UPDATE_COMPLETE` à 16:14:11 (`console/21`).
4. **Sorties** écrites dans `cdk.out/outputs.json` (fichier ignoré par git) :
   - adresse de l'API et identifiant de la clé ;
   - URL du site et de la console de test ;
   - noms des Lambdas, du pipeline et du groupe de modèles.

Ce que montrent les captures de la console :

| Capture | Ce qu'elle prouve |
|---|---|
| `01`, `02` | 5 stacks en `eu-north-1` (`UPDATE_COMPLETE` ; Data en `CREATE_COMPLETE`, jamais modifiée depuis sa création) ; `AeroPulse-Budget` en `us-east-1` |
| `03`, `04`, `05` | Ressources de la stack Data ; bucket privé avec `processed/`, `raw/`, `releases/`, `runs/`, `site/` ; table Glue `flights` (Parquet) |
| `06`, `07`, `08`, `09` | Événements et ressources de la stack ML ; images dans ECR ; règle EventBridge de promotion active |
| `10`, `11`, `12`, `13` | Événements et sorties de la stack Backend ; liste des Lambdas ; la Lambda `predict` utilise l'image `e53368ff…` (x86_64) |
| `14`, `15` | Routes de l'API sous `/v1` ; étape `live` : débit 5 req/s, rafale 10 |
| `16`, `17` | `releases/current.json` inchangé depuis la promotion de 12:31 UTC ; `site/` : 10 fichiers déposés à 16:15 UTC |
| `18`, `19`, `20` | Sorties de la stack Frontend ; distribution CloudFront ; bucket du site (`assets/`, `console/`, `index.html`) |
| `21`, `22` | Événements de la stack Monitoring ; 6 alarmes CloudWatch, toutes à `OK` |
| `23`, `24` | Ressource `aeropulse-monthly` de la stack Budget ; budget de 100 USD, état « Sain », 0,00 USD consommé |

### Étapes 8 et 9 : données et modèle

- **Données.** Les données brutes alimentent le pipeline SageMaker. Le Parquet préparé alimente Glue, Athena et `/v1/stats`. Les fichiers du site, exportés par `scripts/export_site_data.py` avec le modèle servi, alimentent `/v1/site`.
  - Le dépôt remplace les mêmes clés par le même contenu.
  - Les fichiers de vols restent dans le bucket privé et ne sont jamais publics (D-24).
- **Modèle : non rejoué.** `deploy.ps1` publierait ensuite le bundle du modèle local (`publish-local-bundle`), mais cette étape ne sert qu'au **premier** déploiement. Ici, la v2 est déjà promue depuis le Model Registry (approbation du propriétaire, ADR-0024). La rejouer aurait deux effets :
  - réécrire `current.json` avec la source `bootstrap-local` ;
  - pousser la v1 hors de `previous.json`.

  Le pointeur a donc seulement été **lu** (`terminal/09d`).

### Étapes 10 et 11 : vérifier que tout fonctionne, et que rien ne coûte en silence

Le **test de fumée** appelle les routes déployées, avec et sans clé :

| Route | Résultat |
|---|---|
| `GET /v1/health` | 200 en 20,6 s (démarrage à froid de l'image, sous la limite de 29 s d'API Gateway) |
| `GET /v1/meta` | 200 |
| `GET /v1/stats/airport` | 200 |
| `POST /v1/predict` (rejeu, saisie manuelle, vol du site) | 200 en 0,3 à 0,7 s |
| `POST /v1/predict` invalide | 400 |
| `/v1/health` et `/v1/site` sans clé | 403 |
| `/v1/site` inconnu | 404 |
| Site, console de test et `/v1/*` par CloudFront | 200 |
| `POST /v1/chat` (Bedrock Nova Pro) | 200 en 22 s, réponse sourcée (`grounded=True`) |

Le modèle servi est `clf-0c10d71fa870` partout. La probabilité recalculée pour le vol du site est **identique** à celle affichée par le site (0,076).

Captures du site (`console/27` à `29`), faites sans afficher la clé, qui est passée dans l'ancre puis effacée par le site :
- l'accueil 3D ;
- le vol B6 2073 recalculé par l'API sur AWS : 5,7 % en 261 ms, « Same as the estimate above » ;
- la fenêtre About : modèle `clf-0c10d71fa870` et niveaux de risque mesurés (Low 11 %, Medium 28 %, High 58 % de vols réellement en retard).

`check-resources --cost` : aucun endpoint SageMaker, aucun job en cours, aucune passerelle NAT. Le coût net du mois, après crédits, est d'environ 0 USD.

## 5. Accès à la facturation (prérequis de la présentation)

| Ce qui a été vérifié | Résultat (2026-12-08) |
|---|---|
| API Budgets (`describe_budgets`) | ✅ `aeropulse-monthly` : 100 USD, 0,0 consommé |
| API Billing (`list_billing_views`) | ✅ `Primary View` |
| API Invoicing (`list_invoice_summaries`) | ✅ réponse (0 facture ce mois) |
| API Cost Explorer (`check-resources --cost`) | ✅ coût du mois lu |
| Console : Budgets (`console/24`) | ✅ budget visible |
| Console : Factures (`console/25`) | ❌ « Vous avez besoin d'autorisations » : le compte doit autoriser les utilisateurs IAM à accéder aux informations de facturation |
| Console : Cost Explorer (`console/26`) | ❌ page vide (une erreur), plage par défaut |

**Cause** : `dev` a `AdministratorAccess`, ce qui suffit pour les API. Les **pages** Factures et Cost Explorer de la console exigent en plus un réglage du compte que **seul root** peut activer : « Accès des utilisateurs et rôles IAM aux informations de facturation ». Ce réglage n'est pas actif.

**À faire par le propriétaire, connecté en root** : menu du compte → **Compte** → « Accès des utilisateurs et rôles IAM aux informations de facturation » → **Modifier** → cocher **Activer l'accès IAM** → **Mettre à jour**. Les captures 25 et 26 seront ensuite refaites. Aucune politique IAM n'est à ajouter.

## 6. Observations

- **ECR** : chaque version du code ajoute une image d'environ 660 Mo compressée au dépôt d'actifs du bootstrap. On y comptait 9 images le 2026-12-08, dont une poussée à 13:05 UTC mais jamais utilisée, issue d'un redéploiement interrompu. Ce dépôt n'est pas vidé par `cdk destroy` ([cost-estimate.md](../04-quality/cost-estimate.md), ligne ECR « non relevé » : taille désormais mesurée, coût à chiffrer).
- **Démarrage à froid** : le premier appel après un déploiement a pris 20,6 s, sous la limite de 29 s d'API Gateway (l'image fait 2,2 Go non compressée). Le 504 noté dans [infra/README.md](../../infra/README.md) reste possible.
- **API Gateway** : le déploiement actif de l'étape `live` date du 2026-12-05 (`console/15`). Changer le code des Lambdas ne nécessite pas de redéployer l'API, puisque les intégrations pointent vers les fonctions.

## 7. Rejouer ce déploiement

```powershell
$env:AWS_PROFILE = "aeropulse-deploy"          # session `aws login --profile aeropulse-dev` en cours
.\scripts\aws\deploy.ps1 -BudgetEmail "<adresse>" -BedrockModelId eu.amazon.nova-pro-v1:0
```

- Lancé ainsi, `deploy.ps1` rejoue **aussi** `publish-local-bundle` (§4, étapes 8 et 9). Sur un compte où un modèle est déjà promu, mieux vaut lancer les étapes une à une, comme ici, ou s'assurer que `data/ml/release` contient bien le modèle approuvé.
- Les adresses du budget doivent être **exactement** celles déjà déployées. Sinon, la stack Budget tente un remplacement que CloudFormation refuse ([infra/README.md](../../infra/README.md)).
