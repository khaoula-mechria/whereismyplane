# ADR-0007 — Endpoints SageMaker temporaires (initialement : deux modèles, deux endpoints)

- **Statut** : **Remplacée pour le déploiement de test par [ADR-0018](0018-aws-test-deployment-architecture.md) (acceptée le 2026-11-25)** : aucun endpoint SageMaker, modèle et SHAP exécutés dans la Lambda (D-06 et D-07 modifiées) ; revenir à un endpoint reste possible par le contrat `ModelBackend`. Historique : acceptée, **modifiée par [ADR-0017](0017-regression-postponed.md) (2026-11-14) : un seul modèle, donc un seul endpoint de classification** ; le texte ci-dessous décrit le plan initial à deux endpoints. Acceptée — deux endpoints (synthèse), SHAP dans l'inférence (D-06 tranchée), endpoints temporaires (D-07 tranchée). L'**évaluation de l'inférence serverless** reste à faire (T5.7)
- **Date** : 2026-11-05 (formalisation)

## Contexte

Deux tâches (classification, régression) à servir. Un endpoint temps réel permanent coûte en continu, même sans trafic.

## Décision

Un endpoint de classification et un de régression, enregistrés dans le Model Registry et déployés après approbation manuelle. Les endpoints sont **éphémères** : créés pour tests et démonstrations, supprimés ensuite (C-09).

## Options d'hébergement comparées

| Option | Avantage | Inconvénient |
|---|---|---|
| Deux endpoints temps réel (retenu) | Séparation nette, MLOps cohérent | Coût continu tant qu'ils existent |
| Inférence serverless | Pas de coût à l'arrêt | Démarrage à froid ; limites de taille/conteneur à vérifier |
| Un seul endpoint (multi-modèles ou modèle combiné) | Moins de ressources | Couplage ; moins lisible |
| Modèle embarqué dans Lambda | Très économique | Sort du périmètre SageMaker confirmé |

## Décisions annexes (approuvées)

- **SHAP calculé dans le script d'inférence SageMaker** (D-06) : les explications correspondent exactement au modèle servi.
- **Endpoints temps réel activés temporairement** pendant les démonstrations et tests (D-07), pour tenir le budget de 100 USD/mois ([ADR-0011](0011-region-budget-cost-guardrails.md)). **L'évaluation de l'inférence serverless** pour réduire les coûts reste à faire en T5.7 ; ses limites et son coût réel ne sont pas supposés ici.

## Conséquences

- (+) Architecture conforme à la synthèse, coûts maîtrisés par le cycle de vie.
- (−) Le service est indisponible quand les endpoints sont supprimés : `503 model_unavailable` explicite et procédure de démonstration ([deployment-strategy.md](../../04-quality/deployment-strategy.md)).


## Note du 2026-11-14 — hébergement de la route de prédiction

La route `POST /v1/predict` est une **Lambda en image conteneur** (option A, choisie par le propriétaire : les dépendances du modèle, environ 316 Mo mesurés sur Windows, dépassent la limite de 250 Mo d'un paquet zip). L'appel au modèle passe par le contrat `ModelBackend` : modèle en processus pour les tests locaux et LocalStack, endpoint SageMaker temporaire ensuite (inchangé par rapport à cet ADR). Le choix « modèle hébergé dans Lambda plutôt que SageMaker » reste une question ouverte, non décidée.

## Note du 2026-11-25 — question tranchée

Le propriétaire a accepté [ADR-0018](0018-aws-test-deployment-architecture.md) : pour le déploiement de test, le modèle est servi **dans la Lambda** à partir d'un bundle S3 promu depuis le Model Registry. Aucun endpoint n'est créé ; l'évaluation de l'inférence serverless (T5.7) n'est plus nécessaire pour cet environnement.
