# Maîtrise et estimation des coûts

> **Mise à jour du 2026-11-25 : hypothèses d'usage (§4) et recalcul du §10 validés par le propriétaire**, en même temps que l'acceptation d'[ADR-0018](../05-decisions/adr/0018-aws-test-deployment-architecture.md). ECR et CloudFront restent non relevés ; à remplacer par la facture réelle après le premier mois.
>
> **Mise à jour du 2026-11-21 : G0 levé pour l'environnement de test** (demande explicite du propriétaire). Le déploiement implémenté (ADR-0018, acceptée le 2026-11-25) **ne crée aucun endpoint SageMaker** : postes recalculés au §10.

> **Mise à jour du 2026-11-14 (ADR-0017) : un seul endpoint (classification) tant que la régression est reportée.** Un second endpoint ajouterait environ 0,92 USD (nominal) à 19,32 USD (oublié une semaine) par mois.** Les totaux ci-dessous sont recalculés pour un endpoint ; le coût d'entraînement est conservé tel quel (prudent).
>
> Statut : **estimation réalisée le 2026-11-14 à partir des tarifs officiels `us-east-1` (AWS Price List) — en attente d'approbation du propriétaire (G0).** Les tarifs sont relevés, les volumes d'usage sont des **hypothèses** à valider ; les postes non relevés sont signalés. Contrainte validée : **budget maximal 100 USD/mois** (développement et démonstrations), région `us-east-1` ([ADR-0011](../05-decisions/adr/0011-region-budget-cost-guardrails.md)).

## 1. Règle d'or

**Aucune ressource AWS payante n'est déployée tant que cette estimation n'est pas remplie, comparée à 100 USD/mois et approuvée par le propriétaire (point G0).** Phases A et B (local) : coût AWS nul.

## 2. Garde-fous

| Garde-fou | Détail | Limite |
|---|---|---|
| AWS Budgets | Budget mensuel de 100 USD avec alertes à **50 % (50 USD), 80 % (80 USD), 100 % (100 USD)** (T0.6) | Les alertes **notifient**, elles ne coupent pas les dépenses |
| Vérification régulière | Contrôle des ressources actives (liste ci-dessous) à la fin de chaque session de travail et avant chaque démonstration | Dépend de la discipline ; consigné dans [PROGRESS.md](../PROGRESS.md) |
| Étiquettes de coût | Étiquette de projet sur chaque ressource ; Cost Explorer pour la lecture | — |
| Endpoints temporaires | SageMaker créés pour tests/démonstrations, supprimés ensuite (D-07) | Un oubli coûte en continu |
| Plafonds applicatifs | Limitation de débit, boucle d'outils bornée, taille de réponse bornée | Protège Bedrock et SageMaker |
| Arrêt automatique | **À étudier** (par exemple les actions de budget) ; ne pas supposer qu'un arrêt automatique est garanti pour tous les services | Non retenu tant que non vérifié |

### Contrôle des ressources actives (à exécuter régulièrement)

1. Endpoints SageMaker : aucun actif hors démonstration.
2. Jobs d'entraînement ou de traitement en cours.
3. Knowledge Base et son magasin vectoriel (si créés).
4. Jobs Glue et sessions de développement Glue.
5. Passerelles NAT, VPC endpoints, adresses IP élastiques (ne devraient pas exister, C-08).
6. Buckets : volumes inattendus, versions anciennes.
7. Coût du mois en cours et prévision dans Cost Explorer.

## 3. Tarifs relevés (source officielle, `us-east-1`, à la demande, hors offre gratuite)

Source : fichiers publics AWS Price List (`pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<service>/current/us-east-1/index.json`), lus le 2026-11-14. Dates de publication des fichiers : S3 2026-11-09 · Glue 2026-11-08 · Athena 2026-09-11 · SageMaker 2026-11-14 · Lambda 2026-11-11 · API Gateway 2026-11-12 · CloudWatch 2026-11-04 · Secrets Manager 2026-11-11 · Bedrock (modèles de fondation) 2026-11-09. **L'offre gratuite n'est pas déduite** (estimation prudente). Les prix peuvent changer : recalculer à G0 et à chaque jalon.

| Service | Tarif relevé |
|---|---|
| S3 Standard | 0,023 USD/Go-mois (premiers 50 To) ; requêtes GET 0,004 USD / 10 000 |
| Glue (job ETL) | 0,44 USD/DPU-heure (version précédente) ; 0,308 USD/DPU-heure (Glue 6.0+) ; Flex 0,29 ; le plus cher est retenu |
| Athena | 5,00 USD/To analysé |
| SageMaker entraînement | ml.m5.xlarge 0,23 USD/h ; ml.m5.large 0,115 USD/h |
| SageMaker endpoint temps réel | ml.m5.large 0,115 USD/h ; ml.t2.medium 0,056 USD/h ; ml.c5.large 0,102 USD/h |
| SageMaker inférence serverless | 0,00006 USD/s (3 Go) ; 0,00002 USD/s (1 Go) ; 0,00012 USD/s (6 Go) |
| Lambda (x86) | 0,20 USD / million de requêtes ; 0,0000166667 USD/Go-seconde |
| API Gateway | REST 3,50 USD / million ; HTTP 1,00 USD / million |
| CloudWatch Logs | 0,50 USD/Go ingéré ; 0,03 USD/Go-mois stocké ; alarme 0,10 USD (poste à confirmer) |
| Secrets Manager | 0,40 USD/secret-mois ; 0,05 USD / 10 000 appels |
| Bedrock Claude Haiku 5.5 (régional, standard) | 0,11 USD / M jetons d'entrée ; 0,55 USD / M jetons de sortie |
| Bedrock Claude Sonnet 5.5 (régional, standard) | 2,20 USD / M jetons d'entrée ; 11,00 USD / M jetons de sortie |

**Non relevés (à compléter avant G0)** : **registre d'images ECR** (l'image Lambda de prédiction fait 2,18 Go non compressée : stockage mensuel à chiffrer), CloudFront (transfert sortant), Bedrock Knowledge Bases et son magasin vectoriel (RAG optionnel, D-15), durée minimale de facturation et nombre minimal de DPU de Glue, transfert de données sortant S3/API. **La présence d'un modèle dans la liste tarifaire ne prouve pas sa disponibilité, le Tool Calling ni la qualité en français** : le choix du modèle reste en attente ([ADR-0012](../05-decisions/adr/0012-bedrock-model-selection.md)).

## 4. Hypothèses d'usage (validées par le propriétaire le 2026-11-25)

Pour le déploiement de test, les lignes « Glue » et « Endpoint » ne s'appliquent plus (ADR-0018) : voir le §10.

| Hypothèse | Nominal | Pessimiste |
|---|---|---|
| Stockage S3 | 5 Go | 5 Go |
| Exécutions Glue (0,5 h, 2 DPU) | 4 / mois | 20 / mois |
| Données analysées par Athena | 2 Go | 50 Go |
| Entraînements SageMaker (ml.m5.xlarge) | 4 × 0,5 h | 20 × 1 h |
| Endpoint (1 × ml.m5.large) | 8 h de démonstration | **oublié une semaine** (168 h) |
| Requêtes API (1 s, 1 Go de Lambda) | 20 000 | 200 000 |
| Logs CloudWatch | 2 Go, 5 alarmes | 10 Go, 5 alarmes |
| Secrets | 2 | 2 |
| Conversations de l'assistant | 300 × (10 000 jetons en entrée, 1 500 en sortie) | 3 000 × (30 000 en entrée, 4 000 en sortie) |

## 5. Estimation (USD/mois) — calcul reproductible à partir des tarifs et hypothèses ci-dessus

| Poste | Nominal | Pessimiste (endpoints 1 semaine) |
|---|---|---|
| S3 | 0,11 | 0,11 |
| Glue | 1,76 | 8,80 |
| Athena | 0,01 | 0,25 |
| SageMaker — entraînement | 0,46 | 4,60 |
| SageMaker — endpoint | 0,92 | **19,32** |
| Lambda | 0,34 | 3,37 |
| API Gateway (REST) | 0,07 | 0,70 |
| CloudWatch | 1,56 | 5,80 |
| Secrets Manager | 0,80 | 0,80 |
| **Sous-total hors Bedrock** | **6,03** | **43,76** |
| Bedrock, modèle de classe Haiku 5.5 | 0,58 | 16,50 |
| Bedrock, modèle de classe Sonnet 5.5 | 11,55 | **330,00** |
| **Total avec Haiku** | **6,61** | **60,26** |
| **Total avec Sonnet** | **17,58** | **373,76** |

Cas extrême (endpoint oublié **tout le mois**, 730 h) : 83,95 USD pour le seul endpoint, 124,89 USD au total avec Haiku, hors budget.

## 6. Comparaison à 100 USD/mois et conclusion proposée (G0 : décision du propriétaire)

| Question | Réponse chiffrée |
|---|---|
| Le scénario nominal tient-il ? | **Oui** : 6,61 USD (Haiku) ou 17,58 USD (Sonnet) |
| Le scénario pessimiste tient-il ? | **Avec un modèle de classe Haiku : oui** (60,26 USD, marge de 40 USD). **Avec un modèle de classe Sonnet : non** (374 USD) : le volume de conversations pessimiste coûte 330 USD |
| Un endpoint permanent tient-il ? | **À peine, et sans marge** : un ml.m5.large permanent coûte environ 84 USD/mois (730 h × 0,115 USD), soit 84 % du budget ; avec le reste, le total dépasse 100 USD |
| Qu'est-ce qui domine le risque ? | Le volume de jetons Bedrock avec un modèle cher, puis un endpoint SageMaker oublié |

Conditions proposées pour lever G0 (à approuver ou amender par le propriétaire) :

1. **Aucun endpoint permanent** (même avec un seul, ADR-0017). Endpoints créés pour une démonstration puis supprimés (D-07), checklist exécutée à chaque session ; à comparer à l'**inférence serverless** (par exemple 3 Go à 0,00006 USD/s : 1,20 USD pour 20 000 requêtes d'une seconde, 12 USD pour 200 000). La compatibilité du serverless avec un script d'inférence personnalisé (prédiction + SHAP) **n'est pas vérifiée**.
2. **Modèle Bedrock de classe économique** par défaut, choix final dans ADR-0012 après vérification de disponibilité, Tool Calling et français.
3. **Plafonds applicatifs de jetons et de conversations** (limitation de débit, boucle d'outils bornée) : sans eux, un modèle plus cher fait dépasser le budget en usage intensif.
4. **Les alertes AWS Budgets ne coupent pas les dépenses** : elles ne protègent pas contre l'oubli d'un endpoint ; seule la discipline de suppression le fait.

## 7. Méthode d'estimation (rappel)

1. Hypothèses d'usage (§4) validées par le propriétaire.
2. Tarifs officiels `us-east-1` relevés et datés (§3) ; recalcul à G0.
3. Scénarios nominal et pessimiste (§5) ; le pessimiste doit rester sous le budget.
4. Approbation du propriétaire (G0), puis recalcul avec les coûts réels à chaque jalon.

## 8. Fonctionnalités susceptibles de dépasser le budget

| Fonctionnalité | Pourquoi | Alternative |
|---|---|---|
| Endpoints SageMaker permanents | Facturation continue | Endpoints temporaires, serverless à évaluer |
| Magasin vectoriel de la Knowledge Base | Coût de base potentiellement fixe | RAG optionnel, autre magasin, ou pas de RAG |
| Assistant très bavard ou boucle d'outils longue | Jetons | Plafonds, réponses courtes |
| NAT Gateway / VPC endpoints | Facturation à l'heure | Éviter le VPC (C-08) |
| Entraînements SageMaker répétés | Heures d'instance | Réglage local d'abord |
| Jobs Glue fréquents | Heures d'exécution | Exécutions ponctuelles |

## 9. Suivi

| Date | Mois | Dépense observée | Ressources actives | Commentaire |
|---|---|---|---|---|
| — | — | — | — | Aucune ressource AWS déployée |

## 10. Déploiement de test implémenté (ADR-0018, acceptée le 2026-11-25) — postes qui changent

Calcul avec les **tarifs du §3** ; les postes sans tarif relevé sont signalés, pas estimés.

| Poste | Estimation §5 (nominal) | Déploiement de test | Commentaire |
|---|---|---|---|
| SageMaker — endpoint | 0,92 USD | **0** | Aucun endpoint : inférence dans la Lambda. Le garde-fou quotidien signale tout endpoint présent |
| SageMaker — exécutions du pipeline | 0,46 USD (entraînement seul) | ≈ 0,35 USD | Hypothèse : 4 exécutions/mois × 3 étapes × 15 min en ml.m5.large au tarif d'entraînement (0,115 USD/h). **Tarif Processing ml.m5.large non relevé** ; durée réelle à mesurer à la première exécution (en local : 44 s de préparation, 34 s d'entraînement, hors démarrage des instances) |
| Glue (job ETL) | 1,76 USD | **0** | Pas de job Glue : préparation dans l'étape Processing. Le catalogue Glue (1 base, 1 table) reste ; tarif du catalogue non relevé (sous l'offre gratuite annoncée, non vérifié) |
| Secrets Manager | 0,80 USD | **0** | Aucun secret : la clé d'API est gérée par API Gateway |
| CloudWatch | 1,56 USD | inchangé | Les 5 alarmes (5 × 0,10 USD, tarif « à confirmer ») sont déjà comprises dans la ligne du §5 ; journaux conservés 14 jours |
| Lambda | 0,34 USD | même ordre | 1 536 Mo pour la prédiction, 1 024 Mo pour les statistiques ; démarrages à froid plus longs (image de 2 Go + bundle) |
| **ECR (image d'exécution)** | non relevé | **non relevé** | Une image (~2,2 Go non compressée) par version de code, dans le dépôt d'actifs de `cdk bootstrap`, **non supprimée par `cdk destroy`** ; taille compressée à mesurer après le premier envoi |
| **CloudFront** | non relevé | **non relevé** | Console de test et relais `/v1/*` ; transfert attendu très faible |
| AWS Budgets | — | non relevé | 1 budget, 4 notifications, envoyées à chaque adresse fournie au déploiement (2 prévues) |

Conclusion provisoire : le sous-total nominal hors Bedrock passe de 6,03 USD à **2,44 USD** (6,03 − 0,92 endpoint − 1,76 Glue − 0,80 secrets − 0,46 entraînement + 0,35 pipeline), **hors ECR et CloudFront** (non relevés), car il n'y a plus ni endpoint ni job Glue. Bedrock n'est pas déployé (ADR-0012). **Le risque principal « endpoint oublié » disparaît du déploiement**, mais il reste possible à la main (garde-fou quotidien). Ces chiffres sont **à remplacer par la facture réelle** après le premier mois (Cost Explorer, `aeropulse_aws.py check-resources --cost`).


## 11. Recalcul pour `eu-north-1` (Stockholm, ADR-0021, 2026-12-03)

Source : mêmes fichiers publics AWS Price List, région `eu-north-1` (`pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<service>/current/eu-north-1/index.json`), lus le 2026-12-03. Dates de publication : SageMaker 2026-12-03 · Lambda 2026-11-25 · API Gateway 2026-11-23 · S3 2026-11-29 · CloudWatch 2026-11-25 · Athena 2026-12-01 · ECR 2026-12-03 · Glue 2026-12-01. L'offre gratuite n'est pas déduite. Hypothèses d'usage : inchangées (§4 et §10).

| Service | `us-east-1` (§3) | `eu-north-1` |
|---|---|---|
| SageMaker `ml.m5.large`, entraînement | 0,115 USD/h | **0,122 USD/h** |
| SageMaker `ml.m5.large`, Processing | non relevé | **0,122 USD/h** |
| Lambda (x86) | 0,20 USD/M requêtes ; 0,0000166667 USD/Go-s | identique |
| API Gateway REST | 3,50 USD/M | identique |
| S3 Standard | 0,023 USD/Go-mois ; GET 0,004 USD/10 000 | identique |
| Athena | 5,00 USD/To analysé | identique |
| CloudWatch | journaux 0,50 USD/Go ingéré, 0,03 USD/Go-mois ; alarme 0,10 USD | journaux 0,50 USD/Go ingéré, **0,028** USD/Go-mois ; alarme standard **0,10 USD** (confirmé) |
| ECR (stockage d'images) | non relevé | **0,10 USD/Go-mois** |
| SageMaker `ml.t3.large`, Processing | non relevé | **0,104 USD/h** |
| SageMaker `ml.g6.xlarge`, entraînement (GPU) | non relevé | **1,195 USD/h** |
| Glue Data Catalog | non relevé | 1 USD / 100 000 objets-mois ; 1 USD / million de requêtes (offre gratuite annoncée, non déduite) |

| Poste (déploiement de test) | `us-east-1` (§10) | `eu-north-1` | Calcul |
|---|---|---|---|
| SageMaker, pipeline | ≈ 0,35 | **≈ 0,33** (CPU) ; **≈ 1,40** (entraînement sur GPU) | Quotas du compte : Processing sur `ml.t3.large` à 0,104 USD/h ; entraînement sur `ml.m5.large` à 0,122 USD/h une fois le quota accordé, sinon sur `ml.g6.xlarge` à 1,195 USD/h. 4 exécutions × (2 × 15 min × 0,104 + 15 min × prix de l'entraînement) |
| Lambda, API Gateway, S3, Athena | 0,53 | 0,53 | mêmes tarifs |
| CloudWatch | 1,56 | ≤ 1,56 | stockage des journaux un peu moins cher, alarmes au même prix |
| Glue (catalogue) | 0 | ≈ 0 | 1 base et 1 table, soit 2 objets |
| **ECR** | non relevé | **≤ 0,22 par version d'image conservée** | borne haute : 2,2 Go non compressés × 0,10 USD ; la taille compressée, plus faible, est à mesurer après le premier envoi. Les versions s'accumulent dans le dépôt d'actifs de `cdk bootstrap` |
| CloudFront | non relevé | non relevé | tarif par zone de diffusion, pas par région ; transfert attendu très faible |
| **Sous-total hors Bedrock** | **2,44** | **≈ 2,42 (CPU) à 3,49 (GPU) + ECR (≤ 0,22 par version)** | |

Conclusion : le passage à Stockholm ne change presque rien. On reste entre 2,4 et 3,5 USD/mois hors Bedrock, selon que l'entraînement tourne sur CPU ou sur GPU, avec une image conservée, soit loin des 100 USD. **La condition de coûts d'ADR-0021 est remplie.** Bedrock n'est pas chiffré pour `eu-north-1` : le modèle n'est pas choisi (ADR-0012). Ces chiffres seront remplacés par la facture réelle après le premier mois.

## 12. Assistant Bedrock : Amazon Nova Pro en `eu-north-1` (ADR-0012, 2026-12-05)

**Tarifs relevés** le 2026-12-05 dans l'API AWS Price List (`AmazonBedrock`, `regionCode = eu-north-1`, niveau standard à la demande) :

| Usage | Tarif |
|---|---|
| `EUN1-NovaPro-input-tokens` | **0,00087 USD / 1 000 jetons** (0,87 USD / million) |
| `EUN1-NovaPro-output-tokens` | **0,00348 USD / 1 000 jetons** (3,48 USD / million) |

**Consommation mesurée** le 2026-12-05 sur le banc de 8 questions (orchestrateur réel, outils réels) :
- par question : 3 395 jetons d'entrée et 164 de sortie en moyenne, au plus 4 798 en entrée ;
- 1 à 2 appels au modèle par question ;
- l'entrée domine : prompt système, définitions des 7 outils et résultats des outils.

| Scénario | Questions | Coût Bedrock |
|---|---|---|
| Coût moyen d'une question | 1 | 3 395 × 0,87 / 10⁶ + 164 × 3,48 / 10⁶ ≈ **0,0035 USD** (au plus ≈ 0,0050) |
| Répétitions et démo du mois | 200 | ≈ **0,70 USD/mois** |
| Usage de test soutenu | 2 000 | ≈ 7 USD/mois |
| **Pire cas : lien de démo détourné**, quota quotidien de l'API (2 000 requêtes, toutes routes) entièrement consommé par `/v1/chat` | 2 000 par jour | ≈ **7 USD/jour**, soit environ 210 USD/mois si cela dure tout un mois |

Conclusion : l'usage prévu (démo et tests) reste **sous 1 USD/mois**, ce qui est compatible avec le budget de 100 USD/mois. Le pire cas dépasse le budget seulement s'il dure plus de deux semaines. Les garde-fous sont les suivants :
- `/v1/chat` limité à 1 requête/s et le quota de 2 000 requêtes/jour par clé ;
- alertes du budget à 50, 80 et 100 USD ;
- clé à changer après la démo (ADR-0022) ;
- destruction de l'environnement après la soutenance.

À décider si l'environnement doit rester en ligne : abaisser le quota quotidien (`DAILY_QUOTA`), ou retirer l'assistant (redéployer sans `-BedrockModelId`).

Non retenus : **Claude Haiku 4.5 et Sonnet 4.6**, inaccessibles tant que le formulaire de cas d'usage Anthropic n'est pas déposé pour le compte (constaté le 2026-12-05), et Claude Haiku 5.5, « not available for this account ». **Nova 2 Lite**, moins cher, a donné 5 réponses sourcées sur 8 et une réponse fausse (Delta au lieu de JetBlue).
