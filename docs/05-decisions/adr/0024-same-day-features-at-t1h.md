# ADR-0024 — Variables du jour même connues à T-1h

- **Statut** : **Acceptée** (2026-12-07). Demande du propriétaire : « améliorer le modèle, faire une analyse sur la data puis réentraîner ». **En service depuis le 2026-12-08** : version 2 du Model Registry (`clf-0c10d71fa870`) approuvée par le propriétaire.
- **Date** : 2026-12-07
- **Décision couverte** : D-26
- **Modifie** : le point 2 d'[ADR-0023](0023-horizon-t-minus-1h.md), « aucune information du jour même n'entre dans les variables ». Les autres règles anti-fuite d'[ADR-0003](0003-t-minus-2h-horizon.md) et d'ADR-0023 sont inchangées.

## Contexte

Le modèle T-1h (`clf-3345b8581f96`) plafonne à une PR-AUC de 0,390 sur la validation. Ni le changement d'horizon ni le réglage des hyperparamètres ne l'ont amélioré (ADR-0023).

L'analyse refaite à T-1h ([eda-report.md](../../04-quality/eda-report.md)) montre que les retards dépendent surtout du **jour** :

- le taux de retard d'un aéroport varie de 10 % à 37 % d'un jour à l'autre (10e et 90e centiles) ;
- le modèle ne voyait que les jours précédents.

À T-1h, une information du jour est pourtant déjà connue : ce que montre le **tableau des départs** de l'aéroport.

## Décision

1. **19 variables du jour** sont ajoutées au contrat (`config.INTRADAY_FEATURES`, 25 → 44 variables), à l'aéroport de départ et à l'instant de coupure `c` = départ programmé − 1 h. Les fenêtres sont `(c − h, c]`.

   | Famille | Variables | Ce qui est lu |
   |---|---|---|
   | Départs réels | nombre, part > 15 min, retard moyen sur 1 h et 3 h ; part et retard moyen sur 18 h | vols **partis** avant `c` (départ réel ≤ `c`) et leur retard observé |
   | Vols pas encore partis | programmés, non partis (nombre et part), attente moyenne, sur 1 h et 3 h | vols programmés dans la fenêtre et **pas encore partis** à `c` (retardés ou annulés) |
   | Même compagnie | part > 15 min (3 h), retard moyen (6 h), part non partie (3 h) ; absentes sous 3 vols | idem, limité à la compagnie du vol |

2. **Règles de non-fuite** :
   - aucun départ réel postérieur à `c` n'est lu ;
   - un vol annulé n'est jamais « parti », et l'heure à laquelle l'annulation a été connue n'est pas nécessaire ;
   - l'issue du vol à prédire n'est jamais lue : son départ programmé est après `c`, et aucun vol des données ne part plus d'une heure en avance.

   Tests dédiés : [tests/test_intraday.py](../../../tests/test_intraday.py) (départ après la coupure, date d'annulation, issue du vol lui-même, autre aéroport, petits effectifs). Les colonnes interdites de `config` restent interdites : les nouvelles variables agrègent d'autres vols, déjà partis.

3. **Un seul code** : `features/intraday.py`.
   - Entraînement : `features/build.py` l'appelle sur le tableau des départs de tous les vols.
   - Service : `features/serving.py` l'appelle sur la table `departures.parquet` (origine, compagnie, départ programmé et départ réel en UTC, **sans numéro de vol**), ajoutée aux tables de service et au bundle.
   - Parité vérifiée le 2026-12-07 : 100 % identiques à l'analyse sur 1 027 586 vols, et 400 vols réels identiques entre la saisie manuelle et le jeu ML.

4. **Écartées après mesure** :

   | Piste | Gain mesuré | Raison |
   |---|---|---|
   | Phénomènes METAR (orage, neige, verglas, rafales) | +0,012 seuls, **+0,0003** avec les variables du jour | Aucun gain une fois le jour connu ; il faudrait décoder un champ NOAA de plus |
   | Historique du numéro de vol (28 jours) | +0,008 seul | Le service ne peut pas le calculer : la saisie manuelle ne contient pas de numéro de vol |
   | Modèle plus profond (profondeur 6–8, 400–800 arbres) | −0,002 à +0,001 | Aucun gain ; les hyperparamètres actuels sont conservés |

5. **Évaluation** inchangée : validation seulement, seuil F1 ([ADR-0015](0015-classification-threshold-selection.md)), contrôle D-22. Le test 2025 n'est pas réutilisé (ADR-0023).

## Résultats mesurés (validation, 205 657 vols, T-1h)

| Modèle | Variables | PR-AUC | ROC-AUC | F1 | Précision | Rappel | Seuil | Calibration |
|---|---|---|---|---|---|---|---|---|
| Servi avant (`clf-3345b8581f96`, SageMaker) | 25 | 0,390 | 0,718 | 0,428 | 0,331 | 0,606 | 0,183 | −0,015 |
| + départs réels du jour (analyse) | 33 | 0,460 | 0,747 | 0,460 | 0,393 | 0,555 | 0,220 | −0,007 |
| + vols pas encore partis (analyse) | 32 | 0,470 | 0,749 | 0,464 | 0,397 | 0,557 | 0,220 | −0,006 |
| Contrat retenu, entraîné en local | 44 | 0,486 | 0,758 | 0,476 | 0,419 | 0,550 | 0,232 | −0,006 |
| **Contrat retenu, SageMaker (`clf-0c10d71fa870`, servi)** | **44** | **0,486** | **0,758** | **0,475** | **0,405** | **0,575** | **0,220** | **−0,006** |

Le Brier score est de 0,128, contre 0,154 pour une prédiction constante. La calibration par déciles est presque exacte (décile le plus haut : 0,578 prédit, 0,584 observé). Exécution SageMaker `y5f65utaqdsc` (2026-12-07) : contrôle D-22 réussi (PR-AUC +0,207 sur la baseline, non-fuite 15/15), tables de service identiques octet pour octet au local, coût estimé 0,01 USD. Détail, approbation et mise en service : [model-report.md](../../04-quality/model-report.md) §14.

## Alternatives écartées

| Alternative | Raison |
|---|---|
| Garder le contrat de 25 variables | Plafond de 0,390 ; ni l'horizon ni le réglage ne l'améliorent |
| Annulations connues à leur heure programmée (testé à T-2h) | L'heure à laquelle une annulation est connue n'est pas dans les données : risque de fuite. Remplacé par « pas encore parti », exact à la coupure |
| Météo des aéroports de destination | Non disponible sans nouveau téléchargement NOAA ; non testée |

## Conséquences

- (+) PR-AUC +0,096 (0,390 → 0,486), précision +0,09, calibration meilleure.
- (+) Le modèle explique désormais son risque par des faits du jour lisibles, par exemple « 42 % des départs de JFK dans les 3 h précédentes sont partis en retard ».
- (−) **Limite d'usage** : en production réelle, ces variables exigeraient un **flux de départs en temps réel**, que le projet n'a pas. Ici, elles sont reconstruites depuis les données historiques, en mode rejeu ou en saisie manuelle d'une date couverte. Ce n'est pas une prédiction en temps réel (règle de CLAUDE.md).
- (−) Les premiers vols de la journée n'ont presque pas d'information du jour : PR-AUC 0,24 entre 5 h et 9 h, contre 0,66 après 20 h.
- (−) Le bundle grossit : `departures.parquet` pèse 12 Mo, pour 1 056 897 vols sans numéro. Il reste privé : bucket S3 et Lambda uniquement, jamais dans un emplacement public (D-24).
- (−) Le contrat de variables change. Un modèle à 25 variables est refusé par le service (`Predictor`) : il faut entraîner, enregistrer et approuver un nouveau modèle avant de servir les nouvelles tables. Fait le 2026-12-08 : approbation, puis déploiement immédiat du backend. Un retour à la v1 (`rollback`) exigerait aussi de redéployer l'ancien code.
