# ADR-0023 — Horizon de prédiction T-1h (remplace le T-2h d'ADR-0003)

- **Statut** : **Acceptée** (2026-12-07, décision du propriétaire)
- **Date** : 2026-12-07
- **Décision couverte** : D-25
- **Remplace** : l'horizon d'[ADR-0003](0003-t-minus-2h-horizon.md) (les règles de prévention des fuites sont conservées, appliquées à T-1h)
- **Amende** : [ADR-0009](0009-weather-at-t2h.md) (météo ≤ T-1h), D-01, D-02, D-18 et D-20 pour la mention de l'horizon

## Contexte

Le propriétaire a demandé de relancer le modèle sur SageMaker pour améliorer ses métriques. Il a choisi deux leviers, le 2026-12-07 :

1. le **réglage des hyperparamètres et le seuil**, sans les nouvelles variables du jour même proposées par l'EDA ([eda-report.md](../../04-quality/eda-report.md) §10) ;
2. une **prédiction à T-1h avec la base Mostly Right**, en remplacement du T-2h pour tout le projet (option « Remplacer T-2h par T-1h », préférée à une simple mesure locale ou à un second modèle).

Le dataset Mostly Right est construit avec un cutoff de **T-1h** (`feature_cutoff_utc`, 3 600 s pour les 1 056 897 lignes, [dataset-card.md](../../dataset-card.md)). C'est pour cela que le projet recalculait sa météo à T-2h depuis NOAA ([ADR-0016](0016-dataset-acquisition-strategy.md)).

## Décision

1. **Horizon = 1 heure** avant le départ programmé : `config.PREDICTION_HORIZON = timedelta(hours=1)`, source unique. Tout le reste en dérive :
   - instant de coupure ;
   - jointure météo ;
   - contrôle anti-fuite ;
   - grounding de l'assistant ;
   - `horizon_hours` du bundle ;
   - horloge du site, via `HORIZON_MIN = 60` dans `frontend/app/src/config.ts`, et ses libellés.
2. **Prévention des fuites inchangée**, appliquée à T-1h :
   - colonnes interdites dans `config` ;
   - météo par jointure as-of ≤ T-1h, avec un âge maximal de 3 h (D-20) ;
   - statistiques historiques sur les **jours précédents seulement**.

   Aucune information du jour même n'entre dans les variables : les variables proposées par l'EDA restent **non adoptées**.
3. **Météo** : la jointure NOAA est conservée, avec un instant de coupure désormais **identique** à celui de Mostly Right. Vérification du 2026-12-07 sur les 1 056 897 vols :

   | Contrôle | Résultat |
   |---|---|
   | `feature_cutoff_utc` de Mostly Right = départ − horizon | **100 %** des vols |
   | Même observation météo que Mostly Right | **95,2 %** des vols, valeurs identiques à 100 % (température, vent, visibilité, plafond, point de rosée) |
   | Observation NOAA plus récente que celle de Mostly Right | 4,8 % : observations spéciales SPECI, toujours ≤ T-1h, que Mostly Right n'utilise pas (« routine » seulement) |

   Les colonnes météo de Mostly Right sont donc **reproduites**, pas lues directement. Un seul code sert à l'entraînement et au service (`features/serving.py`), avec en plus la pression au niveau de la mer et les SPECI.
4. **Évaluation** : sur la **validation seulement**. Le jeu de test 2025 a déjà servi une fois, au modèle T-2h (PR-AUC 0,415, le 2026-11-14) ; il n'est **pas** réutilisé. Le modèle T-1h n'a donc pas de mesure sur le test. Ce résultat T-2h reste historique.
5. **Modèle** :
   - hyperparamètres choisis par **validation croisée temporelle** sur l'entraînement (`models/tune.py`, `run_temporal_cv`), validation non lue ;
   - seuil F1 choisi sur la validation ([ADR-0015](0015-classification-threshold-selection.md), inchangée) ;
   - contrôle D-22 inchangé.

## Résultats mesurés (validation, 205 657 vols)

| Modèle | PR-AUC | ROC-AUC | F1 | Précision | Rappel | Seuil |
|---|---|---|---|---|---|---|
| T-2h, paramètres de T4.4 (`clf-f25ebbd328c5`) | 0,390 | 0,720 | 0,429 | 0,346 | 0,566 | 0,200 |
| T-1h, mêmes paramètres | 0,388 | 0,718 | 0,428 | 0,329 | 0,612 | 0,182 |
| T-1h, réglage par validation croisée temporelle (meilleur des 31 essais) | 0,383 | 0,716 | 0,426 | 0,333 | 0,592 | 0,188 |
| **T-1h entraîné sur SageMaker, servi (`clf-3345b8581f96`, 2026-12-07)** | **0,390** | **0,718** | **0,428** | **0,331** | **0,606** | **0,183** |

Constats : **le changement d'horizon seul n'améliore pas le modèle**, et **le réglage non plus** (paramètres conservés). Sans variable du jour même, une heure de météo plus fraîche n'apporte pas d'information utile (cohérent avec [eda-report.md](../../04-quality/eda-report.md) §5). Les résultats du réglage et de l'exécution SageMaker sont consignés dans [model-report.md](../../04-quality/model-report.md) §13.

## Alternatives écartées

| Alternative | Raison |
|---|---|
| Garder T-2h | Écartée par le propriétaire |
| Second modèle T-1h à côté du T-2h | Proposée, écartée par le propriétaire (deux horizons dans l'API, le site et le registre) |
| Lire directement les colonnes météo de Mostly Right | Pas de pression ni de SPECI ; il faudrait un second chemin de code au service pour une saisie manuelle ; 95,2 % identiques de toute façon |
| Réutiliser le test 2025 | Contraire à la règle d'usage unique (ADR-0004) ; non demandé |

## Conséquences

- (+) Horizon aligné sur la base Mostly Right. Contrôle croisé de la reconstruction météo possible sur 100 % des vols.
- (−) Le voyageur dispose d'une heure de moins pour réagir.
- (−) Aucun gain de métriques dû à l'horizon seul. Le gain mesuré par l'EDA (+0,06 de PR-AUC) viendrait des variables du jour même, non adoptées.
- (−) Pas de mesure sur le test pour le modèle T-1h ; les chiffres de validation sont légèrement optimistes, puisque le seuil y est choisi.
- **À mettre à jour** :
  - code, tests et site, dont la règle de l'horloge des départs ;
  - documents normatifs : CLAUDE.md, README, exigences, critères, architecture ;
  - script de démo et plan de présentation ;
  - réponse préparée « What does 'T-1h' mean? ».
- **À conserver tels quels** : les documents historiques qui décrivent des mesures faites à T-2h (EDA, étude d'acquisition, dataset card, rapport de modélisation §1–12). Chacun porte une note de renvoi.
- La description du groupe du Model Registry (« … à T-2h … ») est **figée**. La modifier remplacerait le groupe, au nom fixe, ce que CloudFormation refuse. Les paquets enregistrés portent la description T-1h.
