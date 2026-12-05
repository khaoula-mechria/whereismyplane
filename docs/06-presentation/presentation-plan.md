# Plan de la présentation — 10 minutes (+ démo de 5 minutes)

Huit diapositives, dont une pause pour la démo ([demo-script.md](demo-script.md)). Les chiffres viennent des rapports du dépôt ; la source est indiquée sous chaque diapositive. Si la démo doit tenir **dans** les 10 minutes, voir la version courte en fin de document.

| # | Durée | Diapositive | Message et contenu |
|---|---|---|---|
| 1 | 0:30 | **AeroPulse** | Titre, équipe, une phrase : « Estimer, deux heures avant le départ, le risque qu'un vol de New York parte avec plus de 15 minutes de retard, et dire pourquoi. » |
| 2 | 1:00 | **Le problème** | Question du voyageur ; trois aéroports (JFK, Newark, LaGuardia) ; **21 %** des vols de JFK partent avec plus de 15 min de retard. Contrainte clé : **T-2h**, n'utiliser que ce qui est connu deux heures avant (horaire, compagnie, ligne, dernière météo, historique récent). |
| 3 | 1:15 | **Les données** | **1 056 897 vols** de janvier 2023 à juillet 2025, plus la météo NOAA horaire. Découpage **chronologique** : entraînement 621 512 vols (2023-01 → 2024-06), validation 205 657 (2024-07 → 12), test 200 417 (2025-01 → 07), utilisé **une seule fois**. Météo prise à T-2h : 0 observation postérieure au seuil. |
| 4 | 1:30 | **Le modèle et ses résultats** | Classifieur XGBoost, 25 variables, explications SHAP. Sur le test : **PR-AUC 0,415** contre 0,309 pour la méthode de référence (aéroport × heure), soit **+34 %** (IC 95 % : 0,410–0,420) ; ROC-AUC 0,719. **Honnêteté** : au seuil 0,20, environ 2 alertes sur 3 sont fausses (précision 0,32, rappel 0,72). D'où des **bandes de risque vérifiées** plutôt qu'un oui/non : 12 %, 29 % et 51 % de retards réels en Low, Medium et High. |
| 5 | 1:30 | **Architecture AWS** (schéma) | **S3 privé** (données brutes, Parquet, catalogue Glue/Athena). **Pipeline SageMaker** : Prepare → Train → Evaluate → contrôle qualité D-22 → Model Registry, avec **approbation humaine**. Puis **EventBridge** → Lambda *Promote* → bundle du modèle dans S3. **Lambda** de prédiction (modèle chargé en mémoire, **aucun endpoint** permanent). **API Gateway** (clé, 5 req/s, 2 000/jour). **CloudFront** (site 3D + `/v1`). Région `eu-north-1`. |
| — | 5:00 | **Démo** | [demo-script.md](demo-script.md) |
| 6 | 1:15 | **MLOps vérifié sur AWS** | Exécution réelle du 2026-12-04 : entraînement sur `ml.m5.large`, **88 s facturées**, toutes les étapes réussies ; contrôle qualité réussi (8 tests de non-fuite sur 8). Approbation → modèle servi par l'API en **13 s**. Test de fumée 8/8. Coût du pipeline : environ **0,01 USD**. |
| 7 | 1:00 | **Coûts et sécurité** | Estimation d'environ **2,5 USD/mois** hors assistant, pour un budget de 100 USD/mois avec alertes à 50, 80 et 100 % ; aucun endpoint SageMaker laissé actif. Sécurité : buckets privés, IAM au moindre privilège (testé), CSP stricte, clé d'API et quotas. Les données sous licence passent derrière la clé, jamais en public. Le LLM (Amazon Nova Pro, données dans l'UE) n'a **aucun accès SQL libre** : seulement des outils nommés avec listes blanches, et environ 0,0035 USD par question. |
| 8 | 1:00 | **Limites et suite** | Données historiques, pas de temps réel. Performance modeste vol par vol. Assistant Bedrock (Amazon Nova Pro) évalué sur 8 questions seulement ; jeu d'évaluation complet à écrire. Pistes mesurées : les retards du jour même avant T-2h font passer la PR-AUC de validation de **0,390 à 0,457** (+17 %, [eda-report.md](../04-quality/eda-report.md)) ; second modèle à T-1h. |

Total : 9:00 de diapositives + 5:00 de démo, avec une marge d'une minute.

## Sources des chiffres

- Données, météo à T-2h et découpage : [dataset-card.md](../dataset-card.md).
- Résultats du test (exécution unique, verdict G3) : [model-report.md](../04-quality/model-report.md).
- Bandes de risque : `about.json` exporté ([frontend/app/README.md](../../frontend/app/README.md)).
- Exécution AWS : [PROGRESS.md](../PROGRESS.md), entrée du 2026-12-04.
- Coûts : [cost-estimate.md](../04-quality/cost-estimate.md) §11.

## Questions probables du jury

| Question | Réponse courte |
|---|---|
| Pourquoi 2 heures avant ? | C'est assez tôt pour agir (partir plus tard à l'aéroport, prévoir une correspondance), et on ne peut pas tricher avec l'information du futur : la règle est testée automatiquement (colonnes interdites, météo ≤ T-2h). |
| 2 alertes sur 3 fausses, est-ce utile ? | C'est un indicateur de risque, pas une décision. Les bandes sont vérifiées : un vol High est réellement en retard 51 % du temps, contre 12 % pour un vol Low. Et le modèle bat la référence de 34 %. |
| Pourquoi pas d'endpoint SageMaker ? | Le modèle tient dans une Lambda. Un endpoint coûte même sans trafic, ce qui contredit le budget. SageMaker sert à l'entraînement, à l'évaluation et au registre. |
| Que se passe-t-il si un nouveau modèle est moins bon ? | Le contrôle D-22 l'arrête avant le registre. Sinon, il reste en attente d'approbation humaine. Un retour au modèle précédent prend une commande (`rollback`). |
| Le LLM peut-il inventer des chiffres ? | Il n'a que des outils nommés, sans SQL. Une réponse qui cite un chiffre absent des résultats des outils est retirée. Au banc d'évaluation, Nova Pro a donné 8 réponses sourcées sur 8 ; un modèle plus petit (Nova 2 Lite) a donné une réponse fausse, et c'est pour cela qu'il a été écarté. |
| Ces données ont-elles une licence ? | Licence de la table de vols non établie : stockage dans un bucket **privé** seulement, servi derrière la clé, jamais publié (décision D-24). |

## Version courte (démo comprise dans les 10 minutes)

Diapositives 1, 2, 4 et 5 condensées en 3 minutes, puis la démo en 5 minutes (la partie *Airports* raccourcie), puis les diapositives 7 et 8 en 2 minutes.
