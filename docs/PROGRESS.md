# AeroPulse — Avancement (anciennement FlightWise)

> Document vivant : à mettre à jour à la fin de chaque session de travail.
> Les descriptions des étapes sont dans [ROADMAP.md](ROADMAP.md) : ne pas les dupliquer ici.

**Dernière mise à jour :** 2026-12-09
**Étape en cours :** Étapes 5–7 **déployées sur AWS** (compte 176713589799, `eu-north-1`, ADR-0021, utilisateur IAM `dev`) ; **site 3D en ligne depuis le 2026-12-05** (ADR-0022 : TypeScript sans framework, données par `/v1/site` derrière la clé, lien de démo `#key=`, recalcul en direct) ; **livrables de soutenance prêts en anglais** (présentation de 10 min, script, rapport de 5 pages, vidéo de démo de 5 min, hors dépôt) ; reste la répétition
**Statut :** environnement de test **actif sur AWS** (6 stacks ; **redéploiement complet le 2026-12-08**, [deployment-walkthrough.md](06-presentation/deployment-walkthrough.md)) ; site https://d3b4x9aehmcz5i.cloudfront.net ; test de fumée 16/16 ; **horizon T-1h** depuis le 2026-12-07 (ADR-0023) ; **modèle servi `clf-0c10d71fa870`** depuis le 2026-12-08 (44 variables dont 19 variables du jour, ADR-0024 ; entraîné sur SageMaker, version 2 du registre approuvée ; PR-AUC validation 0,486)
**Index de la documentation :** [README.md](README.md)

## Vue d'ensemble

| Étape | Intitulé | Statut |
|---|---|---|
| 1 | Acquérir, explorer et vérifier le dataset | **en cours** — données téléchargées et profilées ; licence de la table Mostly Right non établie, dépôt en bucket privé autorisé (D-24) |
| 2 | Pipeline de préparation | **terminée en local** (T2.2–T2.8) ; T2.1 BTS non applicable (source = Parquet) |
| 3 | Variables T-2h et cibles | **terminée en local** (T3.1–T3.8) ; revue de non-fuite avant G2 |
| 4 | Modèles en local | **terminée en local** (T4.1–T4.9 ; T4.3 reportée, ADR-0017) ; G3 : go pour la classification |
| 5 | Entraînement sur SageMaker | **en cours** — pipeline Prepare → Train → Evaluate → Register (ADR-0018) **exécuté avec succès sur AWS le 2026-12-04** (`ml.t3.large` / `ml.m5.large`, D-22 réussi, approbation et promotion testées) ; environnement détruit ensuite |
| 6 | Infrastructure avec CDK | **en cours** — 6 stacks (dont `AeroPulse-Budget` en `us-east-1`), 20 tests d'assertions (`tests/test_infra.py`) ; déployées le 2026-12-03, détruites le 2026-12-04 sauf le budget ; test de `destroy` (AC-12) fait |
| 7 | API et dashboard | **en cours** — `/v1/health`, `/v1/predict`, `/v1/meta`, `/v1/stats/{dimension}` + console de test ; site 3D en anglais en local (données exportées) ; D-04 (React) à arbitrer |
| 8 | Assistant Bedrock (Tool Calling) | **en cours** — version de test implémentée (7 outils nommés, boucle bornée, garde-fou des chiffres, `POST /v1/chat`) ; modèle Bedrock à vérifier (ADR-0012), donc non déployée |
| 9 | RAG et monitoring | **en cours** — RAG local BM25 (outil `search_documentation`, ADR-0019 proposée) ; monitoring (5 alarmes, garde-fou des endpoints) déployé puis détruit ; budget actif (`BudgetStack`) |

Statuts possibles : à faire, en cours, bloquée, terminée.

## Fait

- [x] 2026-12-09 — **Livrables de soutenance en anglais** (demande du propriétaire : présentation de 10 min avec captures, moins de diapositives et moins chargées, avec un script ; rapport d'exactement 5 pages ; démo de 5 min avec son, expliquée, montrant les services et la console AWS). Tout est hors dépôt, dans `Pictures/aeropulse-demo/` :
  - **Présentation** : `presentation/AeroPulse-AWS-presentation-10min.pptx`, 10 diapositives au design « Navy And Teal ». Elle suit les 4 parties du cours (pipeline, modèle ML, architecture AWS, assistant LLM + extension RAG). Les captures console sont en anglais : S3, CloudFormation, SageMaker et assistant. Les notes de l'orateur sont sur chaque diapositive ; le fichier passe `validate.py`.
    - **Version simple** (demande du propriétaire : « style plus simple, photos plus grandes ») : `presentation/AeroPulse-AWS-presentation-10min-simple.pptx`. Elle garde les mêmes 10 diapositives, le même contenu et les mêmes notes. Le style change : fond blanc, une seule couleur de texte (marine) et une couleur d'accent (turquoise), police Calibri, captures agrandies avec un fin cadre gris. Le fichier passe `validate.py`.
    - **Version 3** (demande du propriétaire : « explications dans le script plutôt que sur les diapositives », photo en fond de la diapositive 1, plus de boîtes et de flèches) : `presentation/AeroPulse-AWS-presentation-10min-v3.pptx`. Même plan et même texte parlé ; la page d'accueil du site sert de fond à la diapositive 1 (dégradé marine) ; les phrases explicatives sont retirées des diapositives et placées dans les notes, sous « Details (not on the slide) », après le texte parlé ; des schémas en boîtes et flèches sont ajoutés (question → modèle → risque ; sources → raw/ → nettoyage → météo T-1h → processed/ → Glue + Athena ; vols → 10 JSON → API → site 3D ; tests → cdk deploy → données → test de fumée ; question → Nova Pro → outils nommés → réponse vérifiée, avec la boîte RAG). Le fichier passe `validate.py`.
    - **Version 4 et PDF** (demande du propriétaire : photo en fond plein écran sur la dernière diapositive, export PDF) : `presentation/AeroPulse-AWS-presentation-10min-v4.pptx` et `presentation/AeroPulse-AWS-presentation-10min-v4.pdf` (10 pages). La diapositive 10 reprend le fond de la diapositive 1 ; son sous-titre est raccourci pour tenir sur une ligne. Les 9 autres diapositives et les notes sont inchangées. Le fichier est enregistré en v4 parce que la v3 était ouverte dans PowerPoint ; il passe `validate.py`.
  - **Script** : `presentation/AeroPulse-presentation-script-10min.docx`, avec un tableau des temps et 983 mots, le même texte que les notes. **Version 2** (`…-script-10min-v2.docx`, 4 pages) : même texte parlé, plus les détails de chaque diapositive, pour les questions.
  - **Rapport** : `presentation/AeroPulse-report-5-pages.docx` et `.pdf`, exactement 5 pages, avec le schéma d'architecture et 2 captures du site.
  - **Vidéo** : `AeroPulse-demo-EN.mp4`, 4 min 55 s, 1600×900 à 30 images/s, voix de synthèse Microsoft Zira, sous-titres incrustés. Le texte minuté est dans `AeroPulse-demo-EN-narration.md`.
    - Elle enchaîne 15 scènes, console AWS en direct (connexion manuelle de `dev`) et site.
    - L'identifiant du compte et les adresses e-mail sont masqués dans chaque image, et la clé d'API n'apparaît jamais à l'écran.
    - L'ancienne vidéo muette `aeropulse-demo.mp4`, avec des sous-titres T-2h périmés, est conservée telle quelle.
    - **Version 2** (demande du propriétaire : montrer que le site est en 3D et filmer les transitions, voix plus naturelle) : `AeroPulse-demo-EN-v2.mp4`, 4 min 57 s, même format, avec le texte minuté dans `AeroPulse-demo-EN-v2-narration.md`. Outils : `record_demo3.py` et `scenes2.py`.
      - **3D** : visite en introduction (regard libre, puis vol de la caméra tarmac → porte → cabine → office → cockpit et retour au tarmac). Chaque scène du site commence par le vol de la caméra jusqu'à sa page.
      - **Voix** : Amazon Polly, voix générative « Ruth », en eu-central-1 (Polly n'existe pas à Stockholm). 4 170 caractères au total, test compris, soit environ 0,13 USD estimé ; aucune ressource créée.
      - **Scènes console** : non refilmées. Leurs images v1 sont recalées ligne par ligne sur la nouvelle voix ; leurs sous-titres sont identiques.
      - **Scènes site** : les 6 scènes sont refilmées sans connexion à la console. Le test de fumée passe à 16/16. Le sous-titre est maintenant affiché au-dessus de la fenêtre « About ».
      - **Contrôles** : aucun texte non masqué détecté ; volume moyen de −18,5 dB.
      - **Coûts** : 2 appels Bedrock de plus (test de fumée et scène de l'assistant), quelques dixièmes de centime estimés.
      - **Reconnexion** du 2026-12-09 : il a fallu ouvrir le lien `aws login` dans une fenêtre privée. Le navigateur réutilisait la session de l'autre compte et la CLI proposait d'écraser le profil `dev`, ce qui a été refusé ; le profil est inchangé.
  - **Appels payants** : 6 appels Bedrock au total, soit environ 0,02 USD estimé ; la facture n'a pas été lue. Détail : 1 pour le test de fumée, 1 pour la scène de l'assistant, 4 pour les captures de la présentation.
  - **Outils** (hors dépôt, dossier temporaire de session) : `record_demo2.py` (synthèse vocale, enregistrement par CDP screencast, montage ffmpeg), `scenes.py`, `build5-*.js` (présentation), `report.js` et `script-doc.js` (docx).
- [x] 2026-12-08 — **Redéploiement complet et document de déploiement pas à pas** (demande du propriétaire : « refaire tout le déploiement », un fichier par étape avec fichiers, services, fichier CDK et capture de réussite, en vue d'une présentation ; vérifier d'abord l'accès à la facturation) :
  - **Document** : [deployment-walkthrough.md](06-presentation/deployment-walkthrough.md). Il couvre 12 étapes, avec un tableau stack → fichier CDK → ressources → fichiers embarqués. Une version illustrée (`deploiement-illustre.md`) est rangée hors dépôt avec les journaux et les captures, dans `Pictures/aeropulse-demo/deploiement-2026-12-08/`.
  - **Déroulé** : de 16:05:32 à 16:16:48 UTC, utilisateur `dev`, étapes de `deploy.ps1` lancées une à une, un journal par étape.
    - Contrôles locaux : 305 tests, 70 tests du site, mypy, ruff, secrets.
    - `cdk diff` : ML, Backend et Monitoring modifiées (image et code seulement), **aucun changement IAM**, Budget inchangée.
    - `cdk deploy --all` : **6/6 stacks en 284 s**.
    - Données déposées : 90,7 + 28,7 + 4,8 Mo.
    - **Test de fumée 16/16 au premier essai** ; `check-resources` propre.
  - **Index documentaire de l'assistant à jour** : il est dans la nouvelle image `e53368ff…`, ce qui règle le point « non mis à jour » ci-dessous.
  - **Modèle non republié** : `publish-local-bundle` n'a pas été rejoué. `current.json` reste la v2 promue depuis le registre, `previous.json` la v1.
  - **Adresses du budget** : relues dans la stack déployée et passées en variable d'environnement, jamais affichées.
  - **Accès à la facturation** : les API répondent à `dev` (Budgets, Billing, Invoicing, Cost Explorer). Dans la console, **Factures et Cost Explorer restent refusés** : l'accès IAM aux informations de facturation n'est pas activé côté root.
  - **Captures** :
    - 26 captures de la console et 3 du site (accueil, B6 2073 recalculé par l'API : 5,7 % en 261 ms, About) ;
    - 21 images des journaux ;
    - réentraînement : 3 captures ajoutées (28, 31, 32) ; 29 (hyperparamètres), 30 (métriques : mauvaise dimension et fuseau horaire, script corrigé) et 33–38 (facturation) sont à refaire.
    - site : aéroports (JFK), tableau des départs, assistant (2 questions réelles à Nova Pro, ≈ 0,007 USD au total).
  - **Présentation** (hors dépôt) : `Pictures/aeropulse-demo/presentation/AeroPulse-deploiement-AWS.pptx`. Elle compte 19 diapositives en français, suit le plan du cours de la période 2 (Pipeline Data, Modèle ML, Architecture AWS, Assistant LLM, extension RAG) et met le sommaire en diapositive 2. Les notes de l'orateur sont sur chaque diapositive et l'identifiant du compte est masqué sur les captures.
    - Révision demandée par le propriétaire :
      - schéma d'architecture complet avec les icônes officielles AWS, partie SageMaker comprise ;
      - diapositives sur les 16 services, les 5 fonctions Lambda (déclencheur, rôle, taille) et le détail des 16 tests de fumée ;
      - plus de comparaison entre versions du modèle ni de diapositive « limites ».
    - Nouveau design, d'après le modèle fourni par le propriétaire (« Blue Orange and White Modern Cloud Business Pitch Deck ») : fond quadrillé clair, titres bleu roi, pastilles dorées, texte orange, points jaunes et grilles de points, captures en cadres arrondis. Les photos et illustrations du modèle n'ont pas été reprises : des formes et des icônes les remplacent. Le contenu ne change pas (19 diapositives) ; le fichier passe `validate.py`.
    - **Version anglaise** (hors dépôt) : `Pictures/aeropulse-demo/presentation/AeroPulse-AWS-presentation-EN-v2.pptx`, 21 diapositives. Le design suit le second modèle fourni (« Navy And Teal Futuristic Cloud Computing ») : fond marine, cartes octogonales, icônes dans des cercles turquoise. La version française est conservée telle quelle.
      - Contenu revu selon les remarques du propriétaire, sans répétition d'une diapositive à l'autre : les six composants du projet ; le jeu de données (3 aéroports, vols par aéroport) ; chaque étape du pipeline (format source, nom du compartiment S3, préfixes) ; le site comme architecture séparée et complémentaire, avec chaque graphique et son fichier source.
      - ML : ml.t3.large expliqué, sans coût ; classification et non régression ; découpage chronologique et raison pour laquelle le test 2025 n'est pas réutilisé (D-25) ; contenu du bundle dans `releases/`.
      - Architecture : rôle et nombre de chaque composant ; règles de cache CloudFront (CachingOptimized, TTL 24 h par défaut ; `/v1/*` non mis en cache) ; types et nombre de fichiers CDK ; rôle de la pile AeroPulse-Budget (us-east-1) ; routes de l'API ; répartition des 305 tests pytest et des 70 tests Vitest ; ce qu'est Amazon Nova Pro.
      - Rendu contrôlé avec LibreOffice (installé par winget le 2026-12-08, l'activation de PowerPoint échouant en automatisation) ; le fichier passe `validate.py`. Le premier fichier `AeroPulse-AWS-presentation-EN.pptx`, resté ouvert dans PowerPoint, est l'ancienne version.
- [x] 2026-12-07 / 08 — **Analyse T-1h, variables du jour et réentraînement sur SageMaker** (demande du propriétaire : « améliorer le modèle, faire une analyse sur la data puis réentraîner », puis « change tous en T-1 ») :
  - **Analyse refaite à T-1h** ([eda-report.md](04-quality/eda-report.md), réécrit ; scripts `scripts/eda/` paramétrés par `config.PREDICTION_HORIZON`, nouveau `eda5_t1h.py`, figures régénérées). Validation seulement.
    - Signal le plus fort : ce que montre le **tableau des départs** à la coupure. La part des départs en retard dans les 3 h précédentes atteint seule une PR-AUC de 0,392.
    - **Écartés après mesure** : phénomènes METAR (+0,0003 une fois le jour connu), historique du numéro de vol (non calculable par le service), modèles plus profonds (aucun gain).
  - **Décision** : [ADR-0024](05-decisions/adr/0024-same-day-features-at-t1h.md), D-26. 19 variables du jour (départs réels, vols pas encore partis, même compagnie), 25 → 44 variables (`config.INTRADAY_FEATURES`).
  - **Code** :
    - un seul module, `features/intraday.py`, pour l'entraînement (`build.py`) et le service (`serving.py`, nouvelle table `departures.parquet` sans numéro de vol, 12 Mo, privée) ;
    - 7 tests de non-fuite dédiés (`tests/test_intraday.py`), exécutés aussi par l'étape Evaluate (`LEAKAGE_CHECKS`) ;
    - raisons lisibles sur le site (« 42% of departures from JFK in the 3 h before the estimate left late »).
  - **Réglage revérifié** à 44 variables (validation croisée temporelle, 17 essais) : +0,002 au mieux, **paramètres conservés**.
  - **AWS** :
    - Pile ML redéployée seule (48,7 s, nouvelle image, aucun changement IAM), puis exécution **`y5f65utaqdsc`** réussie le 2026-12-07 : Prepare 3 min 4 s (`ml.t3.large`), **Train 114 s facturées** (`ml.m5.large`), Evaluate 1 min 44 s. Coût estimé : environ 0,01 USD.
    - **Métriques SageMaker** (validation) : PR-AUC 0,390 → **0,486**, ROC-AUC 0,718 → 0,758, F1 0,428 → 0,475, précision 0,331 → 0,405, rappel 0,606 → 0,575, seuil F1 0,220.
    - **Contrôle D-22** réussi : +0,207 sur la baseline, écart de calibration 0,006, non-fuite 15/15. Tables de service identiques octet pour octet au local.
    - **Reconnexion** du 2026-12-08 : un lien `aws login` a expiré avant validation ; le suivant a fonctionné.
    - **Approbation** de la version 2 par le propriétaire le 2026-12-08, promotion à 12:31:44 UTC (`clf-0c10d71fa870` ; v1 dans `previous.json`). Déploiement immédiat de `AeroPulse-Backend` (55 s) et `-Monitoring` (18 s), `--exclusively`, aucun changement IAM, Budget non touché.
    - **Données du site** régénérées et déposées sous `site/` (privé) : B6 2073 à 5,7 % (9,1 % avec la v1), B6 2839 à 32,1 % (38,9 %) ; bandes sur la validation : 10,6 %, 28,4 % et **58,0 %** de vols en retard en Low, Medium et High (12 %, 29 %, 51 % avec la v1).
    - **Test de fumée** : 15/16 au premier passage (`/v1/chat` en 504, démarrage à froid), puis **16/16**. `check-resources` : aucun endpoint, job ni NAT.
    - **Textes du site** : la réponse préparée « What does 'T-1h' mean? » cite maintenant le tableau des départs (sources ADR-0023 et ADR-0024), et la fenêtre « About » le mentionne. `AeroPulse-Frontend` a été redéployé (40 s) et les données redéposées.
    - **Non mis à jour** : l'index documentaire de l'assistant, dans l'image Lambda, date d'avant le §14 et le nouveau statut d'ADR-0024. Le redéploiement a été arrêté pendant le build Docker, avant tout changement AWS : la reconstruction complète de l'image (dépendances, environ 660 Mo à pousser) prenait plus d'une heure au débit du moment. **Réglé le 2026-12-08** par le redéploiement complet (voir ci-dessus).
  - **Captures de la console** (hors dépôt, dossier `Pictures/aeropulse-demo/reentrainement-2026-12-07/` de l'utilisateur) : 8 figures de l'analyse ; budget (0,00 USD sur 100), Free Tier (139,74 USD de crédits restants), alarmes, graphes Lambda, API Gateway et Bedrock, job d'entraînement et ses métriques, jobs Prepare et Evaluate, journaux du contrôle D-22. Les factures et Cost Explorer sont refusés à `dev` : le propriétaire ouvre l'accès en lecture seule à la facturation (choix du 2026-12-08), puis captures complémentaires.
  - **Documentation** : [model-report.md](04-quality/model-report.md) §14, ADR-0024 (acceptée, en service), FR-07, AC-04, CMP-05, flux de données, base de données. Les documents de mesures T-2h restent historiques : étude d'acquisition, dataset card, dictionnaire, rapport §1–12, ADR antérieures. Refaire leurs mesures à T-1h demanderait de nouvelles données, ou réécrirait des résultats passés.
  - **Données locales** : `data/ml/release` contient la v2 promue ; la v1 est sauvegardée dans `data/ml/release-sagemaker-clf-3345b8581f96/`. Le jeu ML à 25 variables est dans `data/backup-t1h-base/`, l'essai local à 44 variables dans `data/t1h-intraday/` (non versionnés).

- [x] 2026-12-07 — **Horizon T-1h, réglage et réentraînement sur SageMaker** (demandes du propriétaire : « relancer le modèle sur SageMaker pour améliorer précision, rappel… », puis choix « réglage et seuil seulement » et « remplacer T-2h par T-1h », base Mostly Right) :
  - **Décision** : [ADR-0023](05-decisions/adr/0023-horizon-t-minus-1h.md), D-25. `config.PREDICTION_HORIZON` passe à 1 h. ADR-0003 est remplacée pour l'horizon, ADR-0009 amendée. Les règles anti-fuite sont inchangées.
  - **Météo contrôlée contre Mostly Right** (1 056 897 vols) : même instant de coupure pour 100 %, même observation pour 95,2 % (valeurs identiques) ; les 4,8 % restants ont une SPECI plus récente, toujours ≤ T-1h.
  - **Résultats** (validation seulement ; le test 2025 n'est pas réutilisé), détail dans [model-report.md](04-quality/model-report.md) §13 :
    - T-1h avec les mêmes paramètres : PR-AUC 0,388 contre 0,390 à T-2h. **Aucun gain dû à l'horizon.**
    - **Réglage** par validation croisée temporelle sur l'entraînement (nouveau `tune.run_temporal_cv`, 31 essais) : le meilleur essai gagne sur les plis (+0,004) mais perd sur la validation (0,383). **Paramètres conservés.**
    - **Seuil** F1 (ADR-0015) : 0,183, soit plus de rappel (0,606 contre 0,566) et un peu moins de précision (0,331 contre 0,346).
  - **Pipeline SageMaker** :
    - Le job d'entraînement reçoit ses hyperparamètres (`HyperParameters`, lus dans `tuned_params.json`, vérifiés par `train_job`).
    - Il publie 6 métriques (`MetricDefinitions` : PR-AUC, ROC-AUC, F1, précision, rappel, seuil), visibles dans la console et dans CloudWatch.
    - Garde-fou : `Predictor` refuse un modèle entraîné pour un autre horizon.
  - **AWS** :
    - **Reconnexion** : deux liens `aws login` ont expiré avant validation ; le troisième a fonctionné.
    - **Déploiement** : `cdk diff` puis `deploy` des 5 stacks de `eu-north-1` (Budget non touché) : nouvelle image, pipeline, Lambdas, site. Aucun changement IAM.
    - **Exécution `sj89h8vesa4v`** réussie : Prepare 2 min 59 (`ml.t3.large`), **Train 103 s facturées** (`ml.m5.large`), Evaluate 1 min 14. Coût estimé : environ 0,01 USD.
    - **Contrôle D-22** réussi : PR-AUC 0,390 contre 0,279 pour la baseline, calibration 0,176 prédit pour 0,191 observé, non-fuite 8/8.
    - **Tables de service** : identiques octet pour octet aux tables locales ; le classifieur diffère légèrement (non reproductible bit à bit).
    - **Approbation** par la propriétaire, puis promotion en quelques secondes : `clf-3345b8581f96`.
    - **Données du site** régénérées avec ce modèle : B6 2073 à 9,1 % ; B6 2839 à 38,9 % ; bandes inchangées (12 %, 29 %, 51 %).
    - **Test de fumée** : 14/16 au premier passage (deux 504 au démarrage à froid), puis **16/16**. `check-resources` : aucun endpoint, job ni NAT.
  - **Site et documentation** :
    - Horloge des départs à T-1h (`HORIZON_MIN = 60`, libellés dérivés) ; réponse préparée « What does 'T-1h' mean? ».
    - Documents normatifs passés à T-1h ; documents historiques (EDA, étude, dataset card, dictionnaire, rapport §1–12) laissés à T-2h avec une note de renvoi.
    - Script de démo et plan de présentation mis à jour.
  - **Console** : ouverte pour le propriétaire, qui fait lui-même les captures des coûts et des métriques.
  - **Tests** : 289 tests Python et 70 tests du site ; ruff, mypy et le scan de secrets sont OK.
  - **Données locales** : les données T-2h sont sauvegardées dans `data/backup-t2h/` (non versionné) ; bundle SageMaker dans `data/aws-runs/sj89h8vesa4v/`.
  - **Non mis à jour** : l'index documentaire de l'image a été construit avant l'ajout des résultats SageMaker au rapport §13, qui ne contient donc que les mesures locales (même modèle, même chaîne). Il sera mis à jour au prochain déploiement.

- [x] 2026-12-05 (après-midi) — **Assistant Bedrock déployé** ([ADR-0012](05-decisions/adr/0012-bedrock-model-selection.md) acceptée ; choix délégué par le propriétaire : « le modèle le plus adapté parmi ceux accessibles ») :
  - **Accès vérifié** en `eu-north-1` :
    - Claude Haiku 5.5 : refusé pour ce compte ;
    - Claude Haiku 4.5 et Sonnet 4.6 : bloqués tant que le formulaire de cas d'usage Anthropic n'est pas déposé ;
    - Amazon Nova : accessible.
  - **Banc de 8 questions** (orchestrateur réel, outils réels) :
    - **Nova Pro : 8/8 réponses sourcées et justes** ;
    - Nova 2 Lite : 5/8, avec une réponse fausse.
    - **Choix : `eu.amazon.nova-pro-v1:0`**, profil de l'UE.
  - **Coût** ([cost-estimate.md](04-quality/cost-estimate.md) §12) :
    - 0,87 USD par million de jetons en entrée et 3,48 USD par million en sortie (Price List, 2026-12-05) ;
    - environ 0,0035 USD par question, moins de 1 USD/mois pour la démo ;
    - pire cas, si le lien est détourné : environ 7 USD/jour.
  - **Corrections** (tests ajoutés, 281 tests Python OK) :
    - Blocs `<thinking>` et balises `<response>` de Nova retirés avant le contrôle des chiffres.
    - Réponse dans la langue de la question (le site est en anglais).
    - **Outil `get_airline_delay_statistics` : sans compagnie, il classe toutes les compagnies**. Avant cette correction, l'assistant déployé avait répondu « Delta » à « Which airline has the most delays at JFK? », faute d'avoir interrogé JetBlue.
  - **Déploiement** : `deploy.ps1 -BedrockModelId` ajouté. La Lambda `chat` et `POST /v1/chat` (1 requête/s) sont en ligne.
  - **Test de fumée : 16/16**, dont `/v1/chat` sourcé. À chaud, l'assistant répond en 2 à 3 s : JetBlue 30,20 % à JFK, YX la plus ponctuelle à LaGuardia, 38,58 % pour le B6 2839. Premier appel à froid : 21 s.
  - **Vidéo et captures du site refaites** avec l'assistant en direct. Les captures de la console datent d'avant l'ajout de la Lambda `chat`.

- [x] 2026-12-05 — **Site 3D déployé et démo préparée** (demandes du propriétaire ; décisions de [ADR-0022](05-decisions/adr/0022-site-3d-deployment-demo-link.md), acceptée le 2026-12-05) :
  - **Décisions** :
    - D-04 modifiée : le site reste en TypeScript sans framework.
    - Lien de démo avec la clé dans l'ancre.
    - Recalcul en direct dans la fiche d'un vol.
    - Script de démo et plan de présentation dans `docs/06-presentation/`.
  - **Backend** :
    - Route `GET /v1/site/{file}`, servie par la Lambda des statistiques (`aeropulse.api.site_data`) : liste blanche de 10 fichiers, préfixe **privé** `site/` du bucket de données, cache par conteneur, 404 si le nom est inconnu, 503 si le fichier est absent.
    - Le rôle Lambda reçoit en plus le droit de lecture sur `site/*`.
    - Commandes ajoutées à `aeropulse_aws.py` : `upload-site-data`, `demo-link`, et un test de fumée étendu à 15 contrôles (dont la prédiction d'un vol du site comparée au chiffre exporté).
  - **Frontend** :
    - Le build lit `v1/site` (constante `__SITE_DATA_BASE__`).
    - Le site lit la clé dans l'ancre `#key=`, la range dans l'onglet et efface aussitôt l'ancre.
    - Bloc *Live check* (`POST /v1/predict`).
    - Assistant : une route absente (403 « Missing Authentication Token ») est traitée comme « non déployé », pas comme « clé refusée ».
    - CloudFront sert le site 3D à la racine et la console de test sous `/console/index.html`.
    - Build vérifié sous la CSP de CloudFront dans un Chrome sans interface : aucune violation, scène WebGL affichée.
  - **Dépôt** : le commit `da3f3d6` avait déplacé `frontend/app/package.json` vers `frontend/`, ce qui cassait le build. Le fichier a été remis à sa place et le `frontend/package-lock.json` vide supprimé (non commité).
  - **Tests** : 278 tests Python (dont `tests/test_site_data.py`, nouveaux tests d'infrastructure et d'exploitation), 70 tests du site, ruff, mypy et scan de secrets OK. La CI construit et teste le site avant `cdk synth`.
  - **Redéploiement** : 6 stacks en environ 10 min, puis dépôt des données brutes (90,7 Mo), du Parquet (28,7 Mo) et des données du site (4,1 Mo, privé), et publication du bundle `clf-f25ebbd328c5`.
  - **Test de fumée : 15/15 au premier passage**. La prédiction du vol `2025-04-17_B6119_JFK_0515` par l'API donne 0,0638, pour 0,064 affiché sur le site (identique). Sans clé, `/v1/site` répond 403.
  - **Vidéo et captures** (scripts Playwright temporaires, Chrome installé) : vidéo de démo MP4 de 1 min 49 avec sous-titres en français, et 11 captures du site déployé.
    - Recalcul en direct : 7,6 % calculé par l'API en 216 ms, identique au chiffre affiché.
    - Assistant : « non activé » avec réponse préparée.
    - Rangées hors du dépôt (`C:/Users/user/Pictures/aeropulse-demo/`), car elles montrent des données vol par vol (D-24) et l'identifiant du compte.
  - **Captures de la console AWS** : 14 pages, après une connexion faite à la main par le propriétaire dans un Chrome au profil neuf (aucun identifiant lu ni saisi par le script) :
    - stacks CloudFormation ;
    - routes API Gateway ;
    - Lambdas et leurs métriques ;
    - `site/` privé et `releases/` dans S3 ;
    - jobs SageMaker du 2026-12-04 ;
    - alarmes, ECR, CloudFront ;
    - budget et page d'accueil de la facturation.
  - La console du budget confirme que l'adresse est vérifiée (« 1/1 email verified »).

- [x] 2026-12-04 — **Pipeline SageMaker complet sur AWS, promotion testée, puis destruction de l'environnement de test** (demandes du propriétaire) :
  - **Reconnexion de `dev`** : le navigateur par défaut, connecté au compte 542945349850, validait la connexion à sa place (la CLI propose alors d'écraser le profil ; refusé). Contournement : `BROWSER=true aws login --profile aeropulse-dev`, lien ouvert en fenêtre privée ([infra/README.md](../infra/README.md)).
  - **Exécution `v3xpwys4z4ot`** (GPU) : bien arrêtée (`Stopped`) ; l'entraînement n'a jamais démarré, **0 s facturée**.
  - **3e exécution (`nqdfsgrqy827`)** :
    - Prepare (`ml.t3.large`, 2 min 24 de traitement), Train (`ml.m5.large`, **88 s facturées**), Evaluate (`ml.t3.large`, 1 min 26) et QualityGate ont réussi. Coût estimé : environ 0,01 USD (durées × prix de [cost-estimate.md](04-quality/cost-estimate.md) §11).
    - Register a échoué : l'étape `RegisterModel` appelle `sagemaker:CreateModelPackageGroup` même si le groupe existe. Action ajoutée à la politique du rôle SageMaker, limitée au groupe `aeropulse-delay-classifier`, avec le test `test_sagemaker_role_can_register_in_its_group_only` (20 tests d'infrastructure, ruff et mypy OK). Stack ML redéployée, puis `retry-pipeline-execution` n'a rejoué que Register : **exécution réussie**.
  - **Évaluation du modèle `clf-c58221afc6a8`** (validation ; test non utilisé) : PR-AUC 0,391 (baseline 0,279), ROC-AUC 0,718, F1 0,427 au seuil 0,186, calibration 0,176 prédit pour 0,191 observé, 8/8 tests de non-fuite, contrôle D-22 réussi. Il équivaut au modèle local `clf-f25ebbd328c5` (PR-AUC 0,390) **sans lui être identique bit à bit**, alors que la chaîne locale le reproduisait à l'identique (ADR-0018). Cause non établie.
  - **Promotion testée** (accord du propriétaire : approuver puis revenir) : approbation de la version 1 du registre, puis EventBridge, Lambda Promote et `current.json` mis à jour en 13 s. L'API a servi `clf-c58221afc6a8` : test de fumée 7/8 (504 au démarrage à froid), puis **8/8** à chaud. Le retour arrière (`rollback`) n'a pas été exécuté : l'environnement a été détruit avant.
  - **Sauvegarde locale** (non versionnée, `data/` ignoré) : `data/aws-runs/nqdfsgrqy827/` (31 Mo : modèle, évaluation, jeux ML et de service) et `data/aws-runs/releases/` (bundle `clf-c58221afc6a8`, SHA-256 vérifié, pointeurs).
  - **Budget** : alertes désormais envoyées à **une seule adresse** (choix du propriétaire, non écrite dans le dépôt).
    - CloudFormation ne sait pas modifier les destinataires d'un budget : il tente un remplacement, refusé (`AlreadyExists`). La stack `AeroPulse-Budget` a donc été supprimée puis recréée.
    - **Depuis le 30 septembre 2026, tout nouveau destinataire d'AWS Budgets doit vérifier son adresse** avant de recevoir les alertes (bandeau de la console) : vérification à faire depuis l'e-mail d'AWS.
    - Constat : le budget compte le coût **après crédits** (`IncludeCredit: true`) ; il affichait 0,00 USD le 2026-12-04. Tant que les crédits du Free plan couvrent la consommation, les alertes ne se déclenchent pas. Proposition, non appliquée : compter le coût avant crédits.
  - **Destruction (AC-12)** : registre vidé (1 paquet), puis `cdk destroy` des stacks ML, Frontend, Monitoring, Backend et Data, **toutes détruites** (buckets vidés). `check-resources` : aucun endpoint, job ou NAT. Restes : voir « Suivi des coûts AWS ».
  - **Captures d'écran** de la console : l'automatisation par touches simulées a été abandonnée (clavier AZERTY, touches arrivées dans un formulaire de connexion). Il reste 3 captures de la page Budget, hors du dépôt.

- [x] 2026-12-03 — **Premier déploiement AWS de test** (demande du propriétaire), compte 176713589799, `eu-north-1`, en tant qu'utilisateur IAM `dev` :
  - **Connexion** : `aws login --profile aeropulse-dev` dans une fenêtre InPrivate, l'autre session du navigateur visant le compte 542945349850. Pour boto3 et le CDK, profil `aeropulse-deploy` avec `credential_process = aws configure export-credentials --profile aeropulse-dev --format process` : il n'y a pas besoin de `botocore[crt]` et aucune clé n'est stockée.
  - **Vérifications préalables** :
    - CloudFormation ne propose pas `AWS::Budgets::Budget` en `eu-north-1` : création de la stack `AeroPulse-Budget` en `us-east-1`, avec `LegacyStackSynthesizer` et sans bootstrap. Le synthétiseur « identifiants de la CLI » a échoué au premier essai.
    - Quotas SageMaker : 0 pour tous les types CPU à l'entraînement, et pour `ml.m5.large` au Processing. Le Processing passe par défaut sur `ml.t3.large`. Une augmentation à 1 pour l'entraînement sur `ml.m5.large` a été **demandée** (`L-611FA074`, statut `PENDING`). D'ici là, l'entraînement sur `ml.g6.xlarge` est autorisé par le propriétaire via `start-pipeline --training-instance`, avec une liste blanche de types. Coûts : [cost-estimate.md](04-quality/cost-estimate.md) §11 ; décision : [ADR-0021](05-decisions/adr/0021-region-eu-north-1.md) points 4 et 5.
  - **Déployé** : `cdk bootstrap` en `eu-north-1`, puis 6 stacks (Data, ML, Backend, Frontend, Monitoring à Stockholm ; Budget en `us-east-1`). Les alertes de budget et les abonnements SNS vont à deux adresses, qui n'apparaissent pas dans le dépôt.
  - **Données envoyées** : 10 fichiers bruts (90,7 Mo), 31 fichiers Parquet préparés (28,7 Mo) et le bundle `clf-f25ebbd328c5` (SHA-256 vérifié).
  - **Test de fumée** :
    - 1er passage : 7/8. `GET /v1/health` a répondu 504 au bout de 31 s (démarrage à froid documenté) ; `/v1/meta` a pris 14,8 s et le rejeu 26,1 s.
    - 2e passage, à chaud : **8/8**, entre 0,4 et 1,6 s. Probabilité 0,0472, identique au local.
    - Console : https://d3pa5pm71t10l4.cloudfront.net
  - `check-resources` : aucun endpoint SageMaker ni passerelle NAT ; bucket de 124 Mo.
  - **Pipeline SageMaker** :
    - **1re exécution (`ulxwy6boghuc`) : échec de Prepare** après 1 min 08 de Processing. `shutil.rmtree` sur `/opt/ml/processing/output/processed` a levé « Device or resource busy », car SageMaker monte ces dossiers. Corrigé : `prepare_job.clear_dir` vide les dossiers sans les supprimer, avec un test de régression ; 263 tests passent. Image reconstruite et redéployée (ML, Backend et Monitoring mis à jour).
    - **2e exécution (`v3xpwys4z4ot`)** :
      - **Prepare réussi sur AWS**, avec les mêmes volumes qu'en local : 80 586 observations, 268 itinéraires, 253 399 agrégats quotidiens, 200 417 vols de rejeu, 31 fichiers Parquet.
      - Train sur `ml.g6.xlarge` est resté **en attente de capacité GPU** plus de 24 min, sans facturation.
      - Entre-temps, le quota d'entraînement `ml.m5.large` est passé à **15** (et le Processing `ml.m5.large` à 4 ; défaut AWS : 0). La demande `L-611FA074` reste au statut `CASE_OPENED`.
      - Arrêt de l'exécution demandé (`stop-pipeline-execution`). **La session `aws login` de `dev` a expiré avant la confirmation de l'arrêt** : à vérifier à la reconnexion. Si l'arrêt n'a pas pris, la tâche GPU est plafonnée à 1 h, soit environ 1,20 USD.
    - **Prochaine étape** : se reconnecter (`aws login --profile aeropulse-dev`, en fenêtre InPrivate), vérifier l'arrêt, puis lancer `start-pipeline` avec les défauts (Processing `ml.t3.large`, entraînement `ml.m5.large`).
  - Code : `infra/stacks/budget_stack.py` (nouveau), `monitoring_stack.py` (budget retiré), `app.py`, `constants.py` (`BUDGET_REGION`), `pipeline.py` (défauts par étape), `aeropulse_aws.py` (`--processing-instance`, `--training-instance`) et un test. Ruff, mypy et 262 tests passent. Non commité.

- [x] 2026-12-03 — **Région du déploiement : `eu-north-1` (Stockholm)**, décision du propriétaire ([ADR-0021](05-decisions/adr/0021-region-eu-north-1.md), D-12a modifiée, ADR-0011 point 1 remplacé) :
  - Code : `REGION` dans `infra/constants.py` (seule source) ; `deploy.ps1` prend la région renvoyée par `whoami` pour le bootstrap ; le garde-fou des endpoints affiche la région réelle ; tests et `.env.example` alignés.
  - Vérifié : `cdk synth` des 5 stacks en `eu-north-1`, sans mention de `us-east-1` ; ruff, mypy et 41 tests d'infrastructure et MLOps passent. Avant le changement, la suite complète passait (261 tests).
  - Coûts relus dans les fichiers publics AWS Price List `eu-north-1` ([cost-estimate.md](04-quality/cost-estimate.md) §11) : `ml.m5.large` à 0,122 USD/h (entraînement et Processing), autres tarifs identiques. ECR relevé à 0,10 USD/Go-mois. Total d'environ 2,46 USD/mois hors Bedrock, plus 0,22 USD au plus par image conservée.
  - Documents alignés : CLAUDE.md, infra/README.md, index des ADR, registre des décisions. **Restent environ 25 documents qui citent `us-east-1`**, dont des mentions historiques à garder.
- [x] 2026-12-01 → 03 — **Compte AWS** :
  - 176713589799 est **activé** (Free plan, actif ; SageMaker répond en `us-east-1` et en `eu-north-1`). MFA activé sur root.
  - Utilisateur IAM `dev` créé (AdministratorAccess, accès console, **MFA non activé**).
  - `aws login --profile aeropulse-admin` a deux fois ouvert la session du navigateur sur un **autre compte du propriétaire**, 542945349850. Ce compte est membre de son organisation `o-v41imufwuy`, dont le compte principal est 767214357303. Les règles de l'organisation y bloquent tout sauf `eu-north-1` et une partie d'IAM : il n'est pas utilisé.
  - Le profil `aeropulse-admin` porte donc encore une session de ce compte. Il faut refaire la connexion de `dev` en fenêtre privée (`aws login --profile aeropulse-admin --remote`).
  - Contrôles locaux (ruff, mypy, 261 tests, scan de secrets) OK ; Docker 29.4.1 démarré.
  - **Rien n'a été créé sur AWS.**

- [x] 2026-11-04 — Synthèse des décisions rédigée ; feuille de route et fichier d'avancement créés
- [x] 2026-11-05 — Dossier de planification et de conception rédigé
- [x] 2026-11-06 — Décisions D-01 à D-17 enregistrées ; AeroPulse ; dataset NYC 2023–2025 ; `us-east-1` ; budget 100 USD/mois ; ADR-0010 à 0015
- [x] 2026-11-06 — Étude de faisabilité de l'acquisition : [data-acquisition-study.md](data-acquisition-study.md), [dataset-card.md](dataset-card.md) et [data-dictionary.md](data-dictionary.md) mis à jour, [ADR-0016](05-decisions/adr/0016-dataset-acquisition-strategy.md) proposée — non commité

- [x] 2026-11-06 — **WP0 (local) : T0.1–T0.5 réalisées** — structure du dépôt, `pyproject.toml` (uv), `.gitignore`, `.env.example`, `src/aeropulse/config.py` (seuil 15 min, horizon T-2h, colonnes interdites, stations NOAA, seuil de 30 vols), lint (ruff), typage strict (mypy), 8 tests (pytest), scan de secrets, pre-commit, CI GitHub Actions. Toutes les vérifications locales passent ; la CI n'a pas encore tourné sur GitHub — non commité
- [x] 2026-11-06 — **T1.1 (code, dry-run)** : `aeropulse.data.manifest` / `aeropulse.data.download` (manifeste, résolution par HEAD, téléchargement atomique avec somme de contrôle, désactivé sans `--execute` ; BTS exige en plus `--accept-bts-licence-risk`). Dry-run réel : **40/40 fichiers résolus** (31 BTS + 9 NOAA), 963 746 371 octets au total, **aucun téléchargement**. Motif des noms BTS établi (sans parenthèses). 15 tests passent
- [x] 2026-11-25 — **Déploiement de test sur LocalStack** (demande du propriétaire), sans compte AWS :
  - Émulateur : LocalStack 3.8.1, édition gratuite sans jeton. Script : [scripts/localstack/deploy_localstack.py](../scripts/localstack/deploy_localstack.py).
  - Déployé : bucket S3 (données préparées, bundle du modèle vérifié et pointeur), Lambdas `predict` et `stats` (même code ; zip en Python 3.12, les images étant réservées à l'édition payante), API REST avec clé et plan d'usage (5 req/s, rafale 10, 2 000 par jour).
  - **Test de fumée : 7 appels sur 7 conformes**, dont 403 sans clé et 400 pour une entrée invalide. Même probabilité qu'en local (0,0472) et même modèle (`clf-f25ebbd328c5`).
  - Temps : premier appel 45 à 57 s, dont environ 0,5 s dans le handler, le reste étant le démarrage de LocalStack ; appels suivants 9 à 99 ms. Un second déploiement sur le même conteneur passe aussi.
  - Non émulés : SageMaker, Glue, Athena, CloudFront, Budgets.
  - Les limites de l'API (`API_STAGE`, `RATE_LIMIT`, `BURST_LIMIT`, `DAILY_QUOTA`) passent dans `infra/constants.py`, partagées par le CDK et le script.
  - Docker Desktop démarré pour l'occasion. Le conteneur `aeropulse-localstack` reste actif jusqu'à `deploy_localstack.py stop`.
  - Ruff, mypy, 27 tests d'infrastructure et d'architecture, et le scan de secrets passent. Non commité.
- [x] 2026-11-25 — **Décisions du propriétaire avant le déploiement** :
  - **D-23 / [ADR-0018](05-decisions/adr/0018-aws-test-deployment-architecture.md) acceptée**, avec les hypothèses de coûts ([cost-estimate.md](04-quality/cost-estimate.md) §4 et §10) ; ADR-0002, ADR-0007, D-06 et D-07 portent une note de remplacement pour le test.
  - **D-24 / [ADR-0020](05-decisions/adr/0020-licensed-data-private-storage.md)** : les données Mostly Right sont autorisées dans le bucket S3 privé (risque de licence accepté) ; les fichiers vol par vol ne sont jamais publics.
  - Statuts alignés dans 20 documents.
  - **Alertes de budget à plusieurs adresses** : deux sont prévues, fournies au déploiement et jamais écrites dans le dépôt. Code : `infra/settings.py` (`parse_emails`, 10 adresses au plus), `MonitoringStack` (chaque adresse abonnée au budget et au sujet SNS), `deploy.ps1` et `destroy.ps1` (`-BudgetEmail a, b`). 19 tests d'infrastructure, ruff et mypy passent.
  - **Compte AWS** : connexion `aws login` (profil `aeropulse-login`) au compte 176713589799, **en root**. Le compte **n'est pas activé** : S3 répond `NotSignedUp` ; Lambda, SageMaker, CloudFormation et Cost Explorer répondent `SubscriptionRequired`.
  - Pour lire une session `aws login`, boto3 exige `botocore[crt]`, qui n'est pas installé.
  - Rien n'a été créé sur AWS. Non commité.
- [x] 2026-11-23 — **Travail réparti sur trois agents** (demande du propriétaire) — (1) **Frontend** [frontend/app/](../frontend/app/README.md) : visite 3D d'un avion modélisé en Three.js au défilement (tarmac → porte → cabine → cockpit), chaque zone ouvrant une fonction (paramètres, transparence, tableau de bord, assistant, prédiction et rejeu), mode démonstration étiqueté, liens directs, mobile, mouvement réduit, repli sans WebGL ; Vite + TypeScript, 62 tests Vitest, build OK, parcours prédiction et assistant vérifiés dans Edge sans interface, 0 erreur JavaScript ; **écart à arbitrer : D-04 prévoyait React**. (2) **RAG local** (`src/aeropulse/rag/`, outil `search_documentation`, ADR-0019 **proposée**) : BM25 en Python pur sur `README.md` et `docs/` (57 documents, 420 passages), aucune Knowledge Base, index construit avec l'image ; D-15 non tranchée. (3) **Nettoyage de l'architecture** : `pipelines/glue/` supprimé (remplacé par l'étape Prepare, ADR-0018), constantes mortes retirées, README racine réécrit, diagrammes et documents d'architecture alignés sur ADR-0017/0018, `tests/test_architecture.py` (règles de dépendance du CLAUDE.md vérifiées par analyse des imports). Total : 236 tests Python, ruff, mypy, scan de secrets OK — commité (`6525994`, `b11f7b9`)
- [x] 2026-11-23 — **Site 3D reconstruit en anglais** (plan validé par le propriétaire ; licence, option a) — [scripts/export_site_data.py](../scripts/export_site_data.py) (24 tests) exporte, depuis les données réelles et le modèle `clf-f25ebbd328c5`, les fichiers du site dans `data/site/` (non versionné, ~4 Mo) : statistiques par aéroport, mois, heure, compagnie et destination (moins de 30 vols masqués), vols les plus en retard avec risque, 3 raisons et météo, tableau des départs du jeudi 17 avril 2025 (jour de semaine du test au taux proche de la moyenne), bandes de risque vérifiées sur la validation (Low < 0,20 : 12 % réellement en retard ; Medium : 29 % ; High ≥ 0,40 : 51 %), trois réponses préparées pour l'assistant. [frontend/app/](../frontend/app/README.md) : pages Home, Airports (aéroport → tableau de bord → compagnie → vol), Departures (horloge ; risque visible 2 h avant le départ, résultat réel une fois le vol parti), Assistant (`/v1/chat` avec clé, sinon réponses préparées), ⚙ et ⓘ About ; vols de caméra entre les pages ; **pare-brise corrigé** (vitres au plafond → six vitres à hauteur des yeux). Données servies par un middleware Vite à liste blanche, **jamais dans le build** (vérifié). Mode démonstration et données fictives supprimés. 56 tests Vitest, build OK ; contrôle dans Edge sans interface (1440 × 900 et 390 × 844) : 0 erreur JavaScript, aucun débordement, ni « live » ni « real-time » dans les pages. Écarts : D-04 (React), Departures au cockpit, pas de colonne Gate (absente des données) — commité (`38127d6`, `3d8719c`)
- [x] 2026-11-23 — **Site 3D : nez et page My flight** (demandes du propriétaire) — nez refait au profil d'un avion de ligne (courbe raide au pare-brise, radôme presque horizontal jusqu'à une pointe basse, dessous plat ; sections elliptiques), raccourci de 7,8 à 4,5 m, poste de pilotage reculé de 1,4 m pour y tenir (planche de bord, auvent, panneau supérieur et sièges contrôlés dans le volume). Nouvelle page **My flight** à la porte d'embarquement : recherche d'un vol du tableau des départs (numéro, compagnie ou destination) → carte d'embarquement avec le risque à T-2h, 3 raisons et météo ; résultat réel replié. 61 tests Vitest ; parcours vérifié dans Edge sans interface (1440 × 900 et 390 × 844), 0 erreur JavaScript — commité (`3d8719c`)
- [x] 2026-11-21 — **Pipeline complet en IaC : contrôle et pièce manquante (assistant, version de test)** — demande du propriétaire (« faire l'IaC du pipeline total ; si une partie manque, en faire une version de test »). Contrôle de l'existant : 139 tests, ruff, mypy et **`cdk synth` réel des 5 stacks** OK. Pièce manquante construite : **assistant Tool Calling** — `tools/` (7 outils nommés, schémas stricts, listes blanches via le moteur analytique, aucun SQL, prédiction injectée sans dépendre d'`api/`), `assistant/` (boucle Converse bornée : 4 tours, 800 jetons, 24 s ; **garde-fou qui retire toute réponse contenant un chiffre absent des résultats d'outils**), `POST /v1/chat` (400/503/500 sans fuite de détail), panneau dans la console de test. IaC : `infra/stacks/ai_stack.py` ajoute Lambda `chat`, route limitée à 1 req/s, `bedrock:InvokeModel` sur **le seul modèle fourni**, alarme — **uniquement avec `-c bedrock_model_id=...`** ; sans ce paramètre, rien n'est synthétisé (vérifié par tests et par `cdk synth` dans les deux configurations). **Modèle Bedrock toujours non choisi (ADR-0012)**, rien déployé. Six squelettes vides de `tools/` remplacés par `statistics.py` et `prediction.py`. 176 tests, ruff, mypy OK — non commité
- [x] 2026-11-21 — **IaC et pipeline AWS de test** (demande du propriétaire : « tout le pipeline, déployé sur AWS en test, même si le modèle n'est pas optimisé ») — [ADR-0018](05-decisions/adr/0018-aws-test-deployment-architecture.md) **proposée** (D-23) : inférence dans la Lambda, **aucun endpoint SageMaker** ; bundle S3 versionné (modèle + tables, SHA-256) lu par la Lambda via `releases/current.json` ; pipeline SageMaker `Prepare` (Processing, code local réutilisé) → `Train` → `Evaluate` (D-22 sur la validation + tests de non-fuite dans l'image) → `QualityGate` → `Register` (approbation manuelle) ; promotion par EventBridge ; Glue = catalogue (projection de partitions), Athena plafonné à 1 Go/requête ; API REST avec clé et quota (5 req/s, 2 000/jour) derrière CloudFront (même origine, CSP stricte) ; budget 100 USD (50/80/100 % + prévision), 5 alarmes, contrôle quotidien des endpoints. Code : `src/aeropulse/mlops/`, `api/stats_handler.py`, `api/predict_handler.py` (S3, `/v1/health`, 503), `infra/`, `pipelines/sagemaker/pipeline.py`, `scripts/aws/` (déploiement, opérations, destruction), `frontend/test-console/`. **Vérifié en local sur les données réelles** : la chaîne Prepare → Train → Evaluate reproduit **à l'identique** `ml_dataset` et le modèle `clf-f25ebbd328c5` (validation PR-AUC 0,390, F1 0,429 ; D-22 réussi : gain +0,111, ROC 0,720, écart de calibration 0,012 ; 8 tests de non-fuite verts) ; le handler Lambda chargeant ce bundle : démarrage à froid 2,2 s, requêtes 140–160 ms, même probabilité en rejeu et en saisie manuelle. **Défaut trouvé et corrigé en route** : l'étape Prepare n'imposait pas l'âge maximal de la météo (D-20), `pipeline.run()` n'en appliquant aucun par défaut (400 vols avec une météo de plus de 3 h) ; test ajouté. `cdk synth` (CLI 2.1147.0, aws-cdk-lib 2.275.0) sans avertissement ; 139 tests, ruff, mypy strict OK. Dépendances ajoutées au groupe dev : aws-cdk-lib, constructs, boto3 (**effet de bord : python-dateutil 4.0.0 → 2.9.0.post0**, imposé par botocore, aussi dans l'image ; résultats identiques vérifiés). L'ancien `infra/lambda/predict/Dockerfile` est remplacé par `infra/images/runtime/` (le modèle n'est plus dans l'image) — non commité
- [x] 2026-11-18 — **EDA complète à T-2h** (demande du propriétaire ; entraînement + validation uniquement, **test non lu**) : [eda-report.md](04-quality/eda-report.md), 8 graphiques, scripts dans `scripts/eda/` (exclus de ruff/mypy : exploratoires). Constats : les retards dépendent surtout du jour (taux journalier par aéroport de 10 % à 37 %, max 76 %) et le modèle ignorait le jour même ; phénomènes météo METAR très informatifs (orage 55 %, verglas 77 % de retards) alors que les mesures brutes sont presque muettes ; saisonnalité instable d'une année à l'autre ; plusieurs doublons. **Expériences sur la validation : PR-AUC 0,390 → 0,457 (+17 %), ROC 0,719 → 0,746**, grâce surtout aux retards du jour observés avant T-2h (+0,053) ; nouvelles variables **non intégrées** au contrat, décision demandée (§10 du rapport) ; LocalStack 3.8.1 testé : Lambda en image = fonction payante (Pro) — non commité
- [x] 2026-11-14 — **Image Lambda construite et testée en local (Docker démarré par le propriétaire)** : `aeropulse-predict:local`, **2,18 Go** (limite Lambda : 10 Go), construite en ~4 min (le tag de base `public.ecr.aws/lambda/python:3.13` existe ; dépendances sans `nvidia-*` installées sous Linux). Lancée avec l'émulateur d'invocation Lambda de l'image de base : saisie manuelle 200 (même probabilité 0,0839 que sous Windows pour le même vol → parité entre systèmes), rejeu 200, origine invalide 400, hors couverture 422, vol inconnu 404, JSON invalide 400 ; démarrage à froid 1,71 s, invocations à chaud médiane 93 ms, p95 131 ms (l'émulateur ne mesure ni le réseau ni API Gateway). Conteneur de test supprimé ; les images d'autres projets présentes sur la machine n'ont pas été touchées. **LocalStack : bloqué par une condition d'usage** — l'image actuelle `localstack/localstack` **exige un jeton d'authentification** (compte LocalStack ; plan gratuit « usage non commercial » annoncé sur Docker Hub, conditions exactes non lues) ; aucun compte créé, aucun jeton utilisé, rien lancé. Décision du propriétaire demandée — non commité
- [x] 2026-11-14 — **Option A retenue (image conteneur Lambda) + mode rejeu** (réponse du propriétaire : « A et passer au suivant ») : `infra/lambda/predict/Dockerfile` (base AWS Lambda Python 3.13, tag à vérifier au premier build) et `scripts/build_lambda_context.py` (vérifie le SHA-256 du modèle contre le manifeste, refuse un artefact modifié, copie code + tables + modèle, `requirements.txt` tiré de `uv.lock` **sans les paquets `nvidia-*`** que XGBoost tire sous Linux — GPU, inutiles et lourds) ; contexte réel de 6,5 Mo, **non construit** (démon Docker arrêté). **Mode rejeu (D-02)** : `flight_id` = `AAAA-MM-JJ_<compagnie><numéro>_<ORI>_<HHMM local>`, table `replay.parquet` de 200 417 vols de la période de test (4,7 Mo) avec leurs variables exactes ; réponse avec `mode` et `observed` (issue historique réelle, pour comparaison) ; 404 pour un vol inconnu ou hors période de test, 400 pour un format invalide ou des champs en trop. Vérifié sur données réelles : rejeu à chaud médiane 52 ms, p95 56 ms ; échantillon de 2 000 vols rejoués PR-AUC 0,393 (bruit d'échantillonnage ; évaluation complète : 0,415). 81 tests, ruff, mypy strict, scan de secrets OK — non commité
- [x] 2026-11-14 — **T7.3 (partie locale) : service de prédiction pour un vol saisi** — `data/serving_tables.py` (tables de service : 80 586 observations, 268 itinéraires, 253 399 agrégats quotidiens ; `data/serving/`, non versionné), `features/serving.py` (`FeatureBuilder`, réutilise `join_weather_at_cutoff`, `temporal`, `features.weather`), `api/predict_service.py` (contrat `ModelBackend` : modèle en processus aujourd'hui, endpoint SageMaker plus tard), `api/predict_handler.py` (événement API Gateway/Lambda : 200 / 400 / 422 / 500 sans fuite de détail, corps ≤ 4 Ko, champs en liste blanche, fuseau obligatoire, aucune durée estimée — ADR-0017). **Parité avec `ml_dataset` sur 3 000 vols réels : 0 erreur ; toutes les variables identiques sauf 3 distances d'un mile** (10 itinéraires sur 268 ont une distance qui varie). Latence locale du handler : démarrage à froid 1,07 s, requêtes à chaud médiane 106 ms, p95 113 ms (hors surcoût Lambda/API Gateway ; objectif provisoire D-10 : p95 < 3 s). Corrigé en route : borne de durée programmée trop basse (vols Honolulu jusqu'à 1 162 min). 73 tests, ruff, mypy strict OK — non commité
- [x] 2026-11-14 — **T4.9 + D-22 approuvée** (réponse « oui » du propriétaire à la question G3/D-22) : `models/quality.py` (contrôle D-22, seuils dans `config.py`, testé sur les valeurs mesurées et des valeurs dégradées), `models/release.py` (export du classifieur, `manifest.json`, version `clf-f25ebbd328c5`, sans régresseur), `models/predict.py` (prédicteur partagé, parité exacte avec l'entraînement sur 20 000 vols réels, explications ≥ 3 contributions). Empreinte identique à celle du modèle évalué sur le test. **WP4 terminé en local.** 55 tests, ruff, mypy strict OK — non commité
- [x] 2026-11-14 — **T4.8 (verdict G3 : go classification ; D-22 approuvée)** : synthèse G3 et cibles de qualité dans [model-report.md](04-quality/model-report.md) §10 ; **D-22 proposée** (gain de PR-AUC ≥ +0,05 sur la baseline, ROC-AUC ≥ 0,65, calibration ≤ 0,03, tests de non-fuite verts) ; verdict G3 proposé : **go pour la classification** (+0,106 de PR-AUC sur le test, hors intervalle de confiance), avec la réserve que l'indicateur reste modeste (≈ 2 alertes sur 3 fausses). Seuils codés après approbation — non commité
- [x] 2026-11-14 — **D-21 / ADR-0017 : régression reportée, pas abandonnée (décision du propriétaire : « pour le moment, mais peut-être ajoutée »)** : classification seule pour l'instant, un seul endpoint SageMaker, `/predict` sans durée estimée, AC-06 suspendu, T4.3 reportée ; conditions de réouverture dans l'ADR. Documentation alignée (exigences FR-06/08/09/13/14, critères, cas d'usage, API, architecture, diagrammes, jalons, tâches, dictionnaire, ROADMAP, ADR-0007 modifiée, index des ADR, registre des décisions) ; estimation de coûts recalculée pour un endpoint (nominal 6,61 USD avec Haiku, pessimiste 60,26 USD, un endpoint oublié un mois 83,95 USD). Le code de régression reste comme trace de recherche, sans livrable — non commité
- [x] 2026-11-14 — **T4.6 évaluation finale sur le test (usage unique, exécutée sur « go test » explicite)** : 200 417 vols, modèles et seuil 0,200 figés avant (empreintes SHA-256 consignées, verrou anti-réexécution). **Classification : PR-AUC 0,415** (IC 95 % 0,410–0,420) contre 0,309 pour la baseline → AC-05 satisfait ; F1 0,447, précision 0,324, rappel 0,719 (≈ 2 alertes sur 3 fausses) ; calibration +1,2 point. **Régression : MAE 22,06 min contre 22,17** pour la meilleure baseline → AC-06 satisfait à la lettre mais de justesse (−0,5 %, dans l'intervalle de confiance) ; RMSE −4 % ; erreur absolue médiane pire (7,1 contre 5,0). Détail et segments : [model-report.md](04-quality/model-report.md) §8. Le test ne doit plus servir. 53 tests, ruff, mypy strict OK — non commité
- [x] 2026-11-14 — **T0.8 (estimation faite, G0 en attente d'approbation)** : [cost-estimate.md](04-quality/cost-estimate.md) rempli à partir des tarifs officiels `us-east-1` (AWS Price List, lus le 2026-11-14, sans offre gratuite) et d'hypothèses d'usage à valider. Chiffres initiaux (deux endpoints), **recalculés après D-21 pour un endpoint** : nominal **6,61 USD** (Haiku) / 17,58 (Sonnet) ; pessimiste (endpoint oublié 1 semaine) **60,26 USD** avec Haiku, **374 USD** avec Sonnet ; un endpoint permanent ≈ 84 USD/mois. Non relevés : CloudFront, Knowledge Bases, durées minimales Glue. Aucune ressource AWS créée — non commité
- [x] 2026-11-14 — **T4.7 SHAP** (`models/explain.py`, contributions exactes de XGBoost sur un échantillon de validation, test non lu ; additivité vérifiée, ≥ 3 contributions locales avec la mention « influence, pas cause » — AC-08 côté fonction) : variables dominantes = heure de départ, taux de retard 28 j aéroport × heure, compagnie, mois ; météo ≈ 27 % de l'importance, historique ≈ 25 %. 52 tests, ruff, mypy strict OK — non commité
- [x] 2026-11-14 — **T4.5 modèles figés, seuil, calibration** (`models/final.py` ; artefacts dans `data/ml/models/`, non versionnés ; test non lu — vérifié par test) : seuil F1 = **0,200** choisi sur la validation (F1 0,429, précision 0,346, rappel 0,566, PR-AUC 0,390, Brier 0,138) ; régression MAE 18,82 min. Calibration : exacte sur l'entraînement, sous-estimation de 1,2 point sur la validation (dérive temporelle, pas un défaut de code). ROADMAP étape 1 alignée sur la source réelle. 51 tests, ruff, mypy strict OK — non commité
- [x] 2026-11-14 — **T4.4 réglage** (`models/tune.py`, recherche aléatoire de 12 essais par tâche sur la validation, test non lu — vérifié par test ; paramètres dans `models/tuned_params.json`) : classification PR-AUC 0,382 → **0,390**, régression MAE 18,833 → **18,821** ; gain du même ordre que la dispersion entre essais, arbres de profondeur 4 meilleurs, `scale_pos_weight` n'aide pas. 50 tests, ruff, mypy strict OK — non commité
- [x] 2026-11-14 — **T4.2–T4.3 premiers modèles** (`models/train.py`, xgboost ajouté ; hyperparamètres de départ non réglés ; validation seulement, test non lu — vérifié par test) : classification, PR-AUC logistique 0,376 / forêt 0,386 / XGBoost 0,382 (baseline 0,279), meilleur F1 0,426 (XGBoost) ; régression, **seul XGBoost à erreur absolue bat la baseline en MAE** (18,83 contre 19,31 min), les pertes quadratiques donnent une MAE pire que la médiane globale. Détail et limites : [model-report.md](04-quality/model-report.md). 49 tests, ruff, mypy strict OK — non commité
- [x] 2026-11-14 — **T4.1 baselines** (`models/baselines.py`, `models/evaluate.py`, scikit-learn ajouté ; ajustées sur l'entraînement, évaluées sur la validation, test jamais lu — vérifié par un test) : classification, référence PR-AUC **0,279** (prévalence 0,191 ; F1 0,374) ; régression, référence MAE **19,31 min** (médiane par aéroport × heure). Détail : [model-report.md](04-quality/model-report.md). 47 tests, ruff, mypy strict OK — non commité
- [x] 2026-11-14 — **WP3 (local) : T3.1–T3.8** — D-17 (dates du découpage) et D-20 (âge max. de la météo : 3 h) **approuvées** ; `config.py` : dates, `MAX_WEATHER_AGE`, contrat de variables (`FEATURE_COLUMNS`, vérifié contre les colonnes interdites). Modules `features/` : `targets`, `split` (test protégé par `final_evaluation=True`), `temporal`, `weather`, `history` (taux de retard 28 j sur les **jours précédents** seulement, NaN sous 30 vols), `build` → `data/ml/ml_dataset.parquet` (1 027 586 lignes : 621 512 / 205 657 / 200 417). `tests/test_leakage.py` (passé strict, futur modifié sans effet sur le passé, météo > T-2h refusée, garde du test). **Défaut corrigé** : relancer le pipeline cumulait les fichiers partitionnés (lignes doublées) ; maintenant idempotent, avec test. 43 tests, ruff, mypy strict OK — non commité. **G2 (non-fuite) : preuves automatisées en place, à confirmer par revue (T0.7)**
- [x] 2026-11-13 — **T2.8 — WP2 terminé en local** : commande unique `uv run python -m aeropulse.data.pipeline --expected-rows 1056897` (validation, préparation, Parquet partitionné, agrégats) ; exécution réelle en ~10 s ; `tests/test_pipeline.py` (bout en bout + blocage si le nombre de lignes diffère, rien d'écrit). 34 tests passent, ruff, mypy strict et scan de secrets OK — non commité
- [x] 2026-11-13 — **T2.6–T2.7 (local)** — `aeropulse.analytics` (seul module avec du SQL) : `queries.py` (dimensions et filtres en listes blanches, valeurs liées par `?`, limite plafonnée à 100, valeurs de carrier/destination issues des données) et `engine.py` (DuckDB en lecture seule sur `data/processed/flights`) ; sortie avec `source`, `period`, `n_flights`, `n_scored` ; **< 30 vols → « données insuffisantes »** (AC-13) ; filtres hors liste, injection, limites refusés (AC-15, tests). `export_aggregates` écrit `data/analytics/{carrier,airport,route}.parquet` (14 compagnies, 3 aéroports, 268 itinéraires). Vérifié sur les vraies données : totaux par aéroport = profil du fichier brut (LGA 403 973, EWR 335 855, JFK 317 069). 32 tests passent — non commité
- [x] 2026-11-13 — **WP2 (local) : T2.2–T2.5** — `aeropulse.data.validate` (contrôles bloquants), `clean` (cible `> 15` recalculée, annulés/déroutés exclus du ML via `ml_eligible` — D-19, météo du fichier T-1h écartée, météo NOAA ≤ T-2h), `pipeline` (CLI → `data/processed/flights/year=/month=`, 28 Mo, non versionné). Exécution réelle : 1 056 897 lignes, 1 027 586 éligibles ML, 208 464 retardés (> 15), recoupés indépendamment avec le fichier brut ; 5 824 vols à exactement 15 min correctement non retardés ; taux de retard 20,9 % (2023), 19,2 % (2024), 21,3 % (2025). 25 vols AA ont un retard réel de 24 à 43 h (conservés ; borne de validation à 7 jours). 26 tests passent — non commité
- [x] 2026-11-13 — **T1.5 (code)** : `aeropulse.data.weather` (lecture NOAA par nom de colonne, décodage ISD, jointure as-of ≤ T-2h, garde-fou anti-fuite, seuil d'âge paramétrable) + `tests/test_weather.py` ; `pandas-stubs` ajouté ; ruff, mypy strict et 21 tests passent. Vérifié sur les vraies données : 1 027 586 vols appariés, 0 fuite, âge médian 24 min, 398 vols > 3 h. Un premier test DuckDB en fuseau local avait légèrement faussé les âges (corrigé) — non commité
- [x] 2026-11-13 — **Données acquises** : Parquet Mostly Right (compte Pro du propriétaire) profilé (1 056 897 lignes, 2023-01-01 → 2025-07-31, 31 mois, 0 doublon, cutoff exactement T-1h) ; NOAA téléchargé (9 CSV). **Test AC-24 réussi** : jointure as-of à T-2h, 100 % des 1 027 586 vols non annulés/déroutés appariés, 0 observation postérieure, âge médian 24 min, 398 vols > 3 h. Docs mis à jour (dataset-card, D-01, D-18, ADR-0016 amendé) — non commité
- Restent en WP0 : T0.6 (AWS Budgets, créé au déploiement, compte AWS en cours d'activation), T0.7 (relecture) ; T0.8 faite, G0 levé pour le test et hypothèses validées le 2026-11-25

## Résultats de l'étude (résumé)

- Le téléchargement complet de la table Mostly Right dépasse l'allocation gratuite (100 000 lignes/mois pour 1 056 897 lignes annoncées) ; abonnement exclu.
- **Le cutoff du dataset publié est T-1h** (500/500 lignes), pas T-2h, et il ne contient pas l'historique météo : même acheté, il ne fournirait pas la météo à T-2h.
- BTS fournit tous les champs de vol nécessaires ; NOAA Global Hourly fournit des observations horodatées en UTC pour JFK, LGA et EWR (63 Mo pour 2023–2025).
- Aucune archive de **prévisions** gratuite, complète et officielle n'a été vérifiée : prévisions hors MVP.
- Licences formelles BTS et NOAA Global Hourly : **non vérifiées** (pages inaccessibles).
- Recommandation : **option B**, reconstruction locale à coût nul, échantillon de 500 lignes comme recette.

## Prochaines actions

0. **Démo et présentation** ([demo-script.md](06-presentation/demo-script.md), [presentation-plan.md](06-presentation/presentation-plan.md)) :
   - **Vous** — confirmer l'abonnement SNS reçu par e-mail (nouveau sujet, redéployé le 2026-12-05).
   - **Vous** — répéter la présentation (10 min) avec le script, et la démo avec le lien `uv run python scripts/aws/aeropulse_aws.py demo-link`, en fenêtre privée. Réveiller les Lambdas avec `smoke-test` 5 minutes avant. La vidéo `AeroPulse-demo-EN-v2.mp4` sert de secours si le réseau manque.
   - **Après la soutenance** : changer la clé d'API (le lien a circulé), ou détruire l'environnement (`destroy.ps1`) ; contrôler les ressources avec `check-resources`.
   - **Vous** — activer le MFA de `dev`.
   - À décider : budget calculé avant crédits (proposé) ; cause de l'écart bit à bit entre le modèle entraîné sur AWS et le modèle local ; garder l'assistant en ligne après la soutenance (pire cas d'environ 7 USD/jour si le lien circule) ou redéployer sans `-BedrockModelId` ; déposer le formulaire Anthropic pour essayer Claude Haiku 4.5.
   - Jeu d'évaluation complet de l'assistant (au moins 20 questions, IR-04, AC-14, AC-16) : à écrire.
1. ~~**Vous — activer le compte AWS 176713589799.**~~ **Fait (constaté le 2026-12-01).**
   - Terminer l'inscription dans la console : moyen de paiement, vérification du téléphone, plan de support Basic.
   - Attendre l'e-mail d'activation.
   - Contrôle : `aws s3api list-buckets --profile aeropulse-login` ne doit plus répondre `NotSignedUp`.
   - Sur le Free plan, la carte n'est débitée qu'en cas de passage au plan payant ; une retenue de vérification de 1 USD au plus peut apparaître. Ne pas cliquer sur « Upgrade plan » sans décision.
   - Après activation : vérifier si le compte est limité à une seule région, ce qui exclurait `us-east-1` ([decisions-pending.md](05-decisions/decisions-pending.md) §2).
2. **Vous — ne pas déployer en root.**
   - Créer un utilisateur IAM administrateur avec MFA, et activer le MFA sur root. IAM Identity Center n'est pas proposé sur le Free plan de la nouvelle inscription.
   - Se connecter avec ce compte et définir `AWS_PROFILE` : le profil `default` porte d'anciennes clés refusées.
   - Pour que boto3 lise une session `aws login`, il faut `botocore[crt]` : c'est une dépendance à décider.
3. **Vous — démarrer Docker Desktop**, puis lancer `.\scripts\aws\deploy.ps1 -BudgetEmail "<adresse 1>", "<adresse 2>"` ([infra/README.md](../infra/README.md)). Chaque adresse doit confirmer l'abonnement SNS reçu par e-mail.
4. **Vous — modèle Bedrock (T8.1, ADR-0012)** pour activer l'assistant de test (`-c bedrock_model_id=...`, [infra/README.md](../infra/README.md)) ; à écrire ensuite : le jeu d'évaluation de l'assistant (≥ 20 questions étiquetées, IR-04, AC-14, AC-16).
5. Après déploiement : première exécution du pipeline (`start-pipeline`), mesures réelles (durées, démarrage à froid, p95 ; T7.8), facture du premier mois (recalcul de G0), parité DuckDB/Athena (T6.3), revue IAM (T6.7, G4), test de `destroy` (AC-12).
6. ~~Nouvelles variables~~ : **faites le 2026-12-07 / 08** (ADR-0024, modèle v2 en service, PR-AUC 0,486). Pistes restantes, non testées ([eda-report.md](04-quality/eda-report.md) §10) : météo des aéroports de destination (téléchargement NOAA supplémentaire). Un retour à la v1 (`rollback`) exigerait aussi de redéployer l'ancien code, qui lit 25 variables.
   - **Vous, en root** — activer l'accès IAM aux informations de facturation : Compte → « Accès des utilisateurs et rôles IAM aux informations de facturation » → Modifier → Activer. **Toujours pas actif le 2026-12-08** : la console refuse les factures à `dev`. `dev` ayant `AdministratorAccess`, aucune politique n'est à ajouter.
   - Ensuite, refaire en une connexion les captures ratées : déploiement 25–26, réentraînement 29, 30 et 33–38. Le script est prêt hors dépôt (`capture_redo.py`).
7. ~~Piste T-1h~~ : **faite le 2026-12-07**, en remplacement du T-2h (ADR-0023). À décider : un autre point de fonctionnement du seuil, par exemple une précision d'au moins 0,40 ([model-report.md](04-quality/model-report.md) §13), modifierait ADR-0015.
8. **Vous — site 3D** : arbitrer D-04 (React, ou TypeScript sans framework comme aujourd'hui) ; avant tout déploiement du site, servir `flights-*.json` et `departures-*.json` derrière la clé d'API (D-24 : jamais dans un bucket public).
9. Relecture de non-fuite (T0.7) ; révoquer la clé Mostly Right exposée ; confirmer U-09 (langue de l'interface : le registre dit « français proposé », le site a été refait en anglais à la demande du propriétaire) ; ADR-0019 (RAG local) à accepter ou amender.

## Blocages et vérifications en attente

| Sujet | État | Détail |
|---|---|---|
| Stratégie d'acquisition (D-18) et D-19 | **Approuvées le 2026-11-06** | — |
| Licence NOAA Global Hourly | **Lue** : ouverte, attribution demandée | Citer NOAA dans les livrables |
| Licence BTS On-Time | Sans objet tant que BTS n'est pas téléchargé (optionnel) | — |
| Licence de la table Mostly Right | `license` = null ; **dépôt dans le bucket privé autorisé, risque accepté** (D-24, 2026-11-25) ; jamais de publication des fichiers vol par vol | Confirmation de l'éditeur souhaitable avant toute mise en ligne publique |
| Horodatages météo / T-2h (D-01) | **Vérifié le 2026-11-13** | Seuil d'âge maximal à décider |
| Couverture NOAA 2025 | **Vérifiée** (jusqu'à fin août 2025) | — |
| Dates exactes du découpage (D-17) | **Approuvées le 2026-11-14** | — |
| Modèle Bedrock (D-12c) | **En attente de vérification** | [ADR-0012](05-decisions/adr/0012-bedrock-model-selection.md) |
| Estimation de coûts vs 100 USD/mois | **G0 levé pour l'environnement de test le 2026-11-21** (demande explicite) ; hypothèses validées le 2026-11-25 | Recalcul pour ADR-0018 : 2,44 USD/mois hors Bedrock, ECR et CloudFront non relevés ([cost-estimate.md](04-quality/cost-estimate.md) §10) |
| **Compte AWS** | **Fourni le 2026-11-25** (176713589799, connexion root par `aws login`) mais **non activé** (`NotSignedUp`, `SubscriptionRequired`) ; **revérifié le 2026-12-01 : toujours non activé** (S3 `NotSignedUp` ; SageMaker et Lambda `SubscriptionRequiredException`, CloudFormation `OptInRequired`, en `us-east-1` comme en `eu-north-1` ; aucun plan trouvé par `freetier get-account-plan-state`) alors que la console s'ouvre | Bloque le déploiement et le test SageMaker ; AWS CLI 2.42.2 ; profil `default` = anciennes clés refusées ; le profil local `AdministratorAccess-136609826386` (SSO) vise **un autre compte**, non utilisé |
| Date limite, temps disponible | Non fournis | Calendrier |
| Environnement Python local | Installé (`uv sync`) | — |

## Sécurité

Une clé API Mostly Right (`mr_use_…`) a été collée en clair dans la conversation. Elle n'a pas été utilisée ni écrite dans le dépôt. **Il est recommandé de la révoquer et de la regénérer.**

## Suivi des coûts AWS

Budget cible : 100 USD/mois, alertes AWS Budgets à 50 %, 80 %, 100 % et prévision à 100 % (`BudgetStack` en `us-east-1`, T0.6 ; elles ne coupent pas les dépenses). **Depuis le 2026-12-04, une seule adresse**, choisie par le propriétaire et non écrite dans le dépôt ; **elle doit être vérifiée** depuis l'e-mail d'AWS. Le budget compte le coût après crédits. Aucun abonnement Mostly Right.

**Ressources AWS actives (2026-12-08)**, compte 176713589799 :
- En `eu-north-1` : stacks `CDKToolkit`, `AeroPulse-Data`, `-ML`, `-Backend`, `-Frontend` et `-Monitoring`. Elles comprennent :
  - le bucket de données (environ 284 Mo : bundles des modèles v1 et v2, sorties des exécutions, `site/` de 4,8 Mo, privé) ;
  - l'image ECR (environ 660 Mo par version) ;
  - les Lambdas `predict`, `stats`, `chat` (assistant Nova Pro), `promote` et le garde-fou ;
  - l'API REST avec sa clé ;
  - la distribution CloudFront https://d3b4x9aehmcz5i.cloudfront.net (site 3D, console de test sous `/console/index.html`) ;
  - le pipeline SageMaker (exécutions `sj89h8vesa4v` et `y5f65utaqdsc` le 2026-12-07 ; registre : versions 1 et 2 approuvées, **v2 servie** depuis le 2026-12-08), 6 alarmes (dont celle de l'assistant) et un sujet SNS ;
  - ECR : **9 images** d'environ 660 Mo compressées le 2026-12-08, dont `e53368ff…` en service et une image poussée à 13:05 UTC mais jamais utilisée. Les anciennes restent stockées ; le coût du stockage est à chiffrer ([cost-estimate.md](04-quality/cost-estimate.md)).
- En `us-east-1` : `AeroPulse-Budget` (une adresse, non écrite ici).
- **Aucun endpoint SageMaker.** Pour tout supprimer : `destroy.ps1`. Checklist : [cost-estimate.md](04-quality/cost-estimate.md).
