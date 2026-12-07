# Plan de la présentation — 10 minutes (+ démo de 5 minutes)

Huit diapositives, dont une pause pour la démo ([demo-script.md](demo-script.md)). Les chiffres viennent des rapports du dépôt ; la source est indiquée sous chaque diapositive. Si la démo doit tenir **dans** les 10 minutes, voir la version courte en fin de document.

| # | Durée | Diapositive | Message et contenu |
|---|---|---|---|
| 1 | 0:30 | **AeroPulse** | Titre, équipe, une phrase : « Estimer, une heure avant le départ, le risque qu'un vol de New York parte avec plus de 15 minutes de retard, et dire pourquoi. » |
| 2 | 1:00 | **Le problème** | Question du voyageur ; trois aéroports (JFK, Newark, LaGuardia) ; **21 %** des vols de JFK partent avec plus de 15 min de retard. Contrainte clé : **T-1h**, n'utiliser que ce qui est connu une heure avant (horaire, compagnie, ligne, dernière météo, historique récent). |
| 3 | 1:15 | **Les données** | **1 056 897 vols** de janvier 2023 à juillet 2025, plus la météo NOAA horaire. Découpage **chronologique** : entraînement 621 512 vols (2023-01 → 2024-06), validation 205 657 (2024-07 → 12), test 200 417 (2025-01 → 07), utilisé **une seule fois**. Météo prise à T-1h : 0 observation postérieure au seuil ; même instant de coupure que la base Mostly Right, même observation pour 95 % des vols. |
| 4 | 1:30 | **Le modèle et ses résultats** | Classifieur XGBoost, 25 variables, explications SHAP. Modèle servi (T-1h, entraîné sur SageMaker), **sur la validation** : **PR-AUC 0,390** contre 0,279 pour la méthode de référence (aéroport × heure), soit **+40 %** ; ROC-AUC 0,718. Le test 2025 a servi une seule fois, au modèle T-2h : PR-AUC 0,415 contre 0,309 (+34 %). Il n'est pas réutilisé. **Honnêteté** : au seuil 0,18, environ 2 alertes sur 3 sont fausses (précision 0,33, rappel 0,61). Le réglage des hyperparamètres n'apporte rien (validation croisée temporelle, 31 essais). D'où des **bandes de risque vérifiées** plutôt qu'un oui/non : 12 %, 29 % et 51 % de retards réels en Low, Medium et High. |
| 5 | 1:30 | **Architecture AWS** (schéma) | **S3 privé** (données brutes, Parquet, catalogue Glue/Athena). **Pipeline SageMaker** : Prepare → Train → Evaluate → contrôle qualité D-22 → Model Registry, avec **approbation humaine**. Puis **EventBridge** → Lambda *Promote* → bundle du modèle dans S3. **Lambda** de prédiction (modèle chargé en mémoire, **aucun endpoint** permanent). **API Gateway** (clé, 5 req/s, 2 000/jour). **CloudFront** (site 3D + `/v1`). Région `eu-north-1`. |
| — | 5:00 | **Démo** | [demo-script.md](demo-script.md) |
| 6 | 1:15 | **MLOps vérifié sur AWS** | Réentraînement réel sur SageMaker le 2026-12-07 (exécution `sj89h8vesa4v`) : entraînement sur `ml.m5.large`, **103 s facturées**, toutes les étapes réussies. Hyperparamètres et métriques (PR-AUC, F1, précision, rappel) visibles dans la console. Contrôle qualité D-22 réussi (8 tests de non-fuite sur 8). Approbation → modèle servi par l'API en quelques secondes. Test de fumée 16/16. Coût du pipeline : environ **0,01 USD**. |
| 7 | 1:00 | **Coûts et sécurité** | Estimation d'environ **2,5 USD/mois** hors assistant, pour un budget de 100 USD/mois avec alertes à 50, 80 et 100 % ; aucun endpoint SageMaker laissé actif. Sécurité : buckets privés, IAM au moindre privilège (testé), CSP stricte, clé d'API et quotas. Les données sous licence passent derrière la clé, jamais en public. Le LLM (Amazon Nova Pro, données dans l'UE) n'a **aucun accès SQL libre** : seulement des outils nommés avec listes blanches, et environ 0,0035 USD par question. |
| 8 | 1:00 | **Limites et suite** | Données historiques, pas de temps réel. Performance modeste vol par vol. Assistant Bedrock (Amazon Nova Pro) évalué sur 8 questions seulement ; jeu d'évaluation complet à écrire. Pistes mesurées : les retards du jour même avant l'horizon font passer la PR-AUC de validation de **0,390 à 0,457** (+17 %, mesuré à T-2h, [eda-report.md](../04-quality/eda-report.md)). |

Total : 9:00 de diapositives + 5:00 de démo, avec une marge d'une minute.

## Sources des chiffres

- Données, météo à l'horizon et découpage : [dataset-card.md](../dataset-card.md).
- Résultats du test (exécution unique, modèle T-2h, verdict G3) et du modèle T-1h (§13) : [model-report.md](../04-quality/model-report.md) ; horizon : [ADR-0023](../05-decisions/adr/0023-horizon-t-minus-1h.md).
- Bandes de risque : `about.json` exporté ([frontend/app/README.md](../../frontend/app/README.md)).
- Exécution AWS : [PROGRESS.md](../PROGRESS.md), entrée du 2026-12-04.
- Coûts : [cost-estimate.md](../04-quality/cost-estimate.md) §11.

## Questions probables du jury

| Question | Réponse courte |
|---|---|
| Pourquoi 1 heure avant ? | C'est le même horizon que la base Mostly Right (contrôle croisé de la météo possible sur 100 % des vols). On ne peut pas tricher avec l'information du futur : la règle est testée automatiquement (colonnes interdites, météo ≤ T-1h). Passer de 2 h à 1 h n'a pas amélioré le modèle (PR-AUC 0,390 dans les deux cas) : il ne lit rien du jour même. |
| 2 alertes sur 3 fausses, est-ce utile ? | C'est un indicateur de risque, pas une décision. Les bandes sont vérifiées : un vol High est réellement en retard 51 % du temps, contre 12 % pour un vol Low. Et le modèle bat la référence de 40 % sur la validation (34 % sur le test pour le modèle T-2h). |
| Pourquoi pas d'endpoint SageMaker ? | Le modèle tient dans une Lambda. Un endpoint coûte même sans trafic, ce qui contredit le budget. SageMaker sert à l'entraînement, à l'évaluation et au registre. |
| Que se passe-t-il si un nouveau modèle est moins bon ? | Le contrôle D-22 l'arrête avant le registre. Sinon, il reste en attente d'approbation humaine. Un retour au modèle précédent prend une commande (`rollback`). |
| Le LLM peut-il inventer des chiffres ? | Il n'a que des outils nommés, sans SQL. Une réponse qui cite un chiffre absent des résultats des outils est retirée. Au banc d'évaluation, Nova Pro a donné 8 réponses sourcées sur 8 ; un modèle plus petit (Nova 2 Lite) a donné une réponse fausse, et c'est pour cela qu'il a été écarté. |
| Ces données ont-elles une licence ? | Licence de la table de vols non établie : stockage dans un bucket **privé** seulement, servi derrière la clé, jamais publié (décision D-24). |

## Version courte (démo comprise dans les 10 minutes)

Diapositives 1, 2, 4 et 5 condensées en 3 minutes, puis la démo en 5 minutes (la partie *Airports* raccourcie), puis les diapositives 7 et 8 en 2 minutes.
