# Analyse exploratoire des données (EDA) — horizon T-1h

> Date : 2026-12-07, refaite à **T-1h** ([ADR-0023](../05-decisions/adr/0023-horizon-t-minus-1h.md)) ; remplace l'analyse à T-2h du 2026-11-18, consultable dans l'historique Git.
>
> **Périmètre : entraînement (2023-01 → 2024-06, 621 512 vols) et validation (2024-07 → 2024-12, 205 657 vols) uniquement.** Le jeu de test 2025 a déjà servi une fois (T4.6) : ses étiquettes ne sont pas lues ici.
>
> Scripts : [scripts/eda/](../../scripts/eda/README.md), horizon lu dans `config`. Graphiques : [eda/](eda/).
>
> Statut : **analyse terminée** ; variables du jour **adoptées** pour l'entraînement ([ADR-0024](../05-decisions/adr/0024-same-day-features-at-t1h.md)) ; mise en service à l'approbation du modèle.

## 1. En bref

- Le modèle à 25 variables (PR-AUC 0,389 sur la validation) est limité par **ce qu'on lui donne** :
  - ni l'horizon T-1h ni le réglage des hyperparamètres ne l'ont amélioré (ADR-0023) ;
  - il ne voit que les jours précédents, alors que les retards dépendent surtout du **jour même**.
- À T-1h, le **tableau des départs** de l'aéroport est connu : les vols déjà partis, avec leur retard, et les vols programmés qui ne sont pas encore partis.
- Une seule de ces variables (la part de départs en retard dans les 3 h précédentes) atteint seule une PR-AUC de **0,392**, autant que tout le modèle. À T-2h, elle n'atteignait que 0,332 : une heure plus près du départ, le signal du jour est plus fort.
- Avec 19 variables du jour, la PR-AUC de validation passe de **0,389 à 0,485 (+25 %)**, le ROC-AUC de 0,718 à 0,758 et la précision au seuil F1 de 0,35 à 0,42.
- Les phénomènes météo et l'historique du numéro de vol n'ajoutent rien d'utile une fois le jour connu. La saisonnalité reste instable d'une année à l'autre.

## 2. La cible

![distribution](eda/01_distribution_retard.png)

| Mesure (entraînement) | Valeur |
|---|---|
| Vols retardés de plus de 15 min | 20,4 % |
| Vols partis en avance | 61,3 % |
| Médiane du retard | −3 min |
| 90e / 99e centile | 49 min / 228 min |
| Retards de plus de 60 min | 8,2 % des vols, **75 % des minutes de retard** |
| Vols annulés (tous les vols) | 2,5 % |

La classe « retardé » est minoritaire mais pas rare : le déséquilibre n'est pas le problème (confirmé en T4.4). La distribution très asymétrique explique l'échec de la régression des minutes (ADR-0017). La cible ne dépend pas de l'horizon : ces chiffres sont identiques à ceux de l'analyse à T-2h.

## 3. Les effets principaux

![heure](eda/02_taux_par_heure.png)

| Facteur | Constat |
|---|---|
| Heure de départ | Le retard s'accumule dans la journée : 8 % à 6 h, 25 % à 16 h, 36 % à 23 h. C'est l'effet le plus régulier |
| Compagnie | De 11 % (YX, G4) à 31 % (B6) et 42 % (F9, peu de vols) |
| Aéroport | LGA 18 %, EWR 22 %, JFK 22 % |
| Jour de la semaine | Faible : de 18 % (mardi) à 23 % (dimanche) |
| Jours fériés | **Aucun effet** (20,3 % contre 20,4 %) |
| Charge programmée (départs à ± 30 min) | **Aucun effet utile** (PR-AUC seule 0,193, sous le hasard) |

## 4. Le constat central : les retards dépendent surtout du jour

![journalier](eda/04_variabilite_journaliere.png)

Le taux de retard d'un aéroport varie énormément d'un jour à l'autre :

- 10 % un jour calme (10e centile) ;
- 37 % un mauvais jour (90e centile) ;
- jusqu'à 76 %.

Connaître seulement le taux de retard du jour même à l'aéroport donnerait une PR-AUC de 0,372, presque celle du modèle complet. L'historique sur 28 jours ne suit ce taux qu'avec une corrélation de 0,41.

**Ce qui est légitimement connu à T-1h**, c'est ce que montre le tableau des départs de l'aéroport à l'instant de coupure `c` (départ programmé − 1 h) :

1. les vols **déjà partis** (départ réel ≤ `c`) et leur retard, un fait observé ;
2. les vols programmés avant `c` et **pas encore partis** : retardés ou annulés, peu importe lequel des deux. Il n'est pas nécessaire de savoir quand une annulation a été connue.

Contrôles sur les données :

- aucun vol ne part plus d'une heure en avance, donc le vol à prédire ne se voit jamais lui-même ;
- aucun retard ne manque en dehors des annulations.

![retards du jour](eda/05_retards_du_jour.png)

| Variable (entraînement) | Couverture | PR-AUC seule | ROC seule |
|---|---|---|---|
| Part des départs en retard, 3 h avant T-1h | 96,5 % | **0,392** (T-2h : 0,332) | 0,689 |
| Retard moyen des départs, 3 h | 96,5 % | 0,364 | 0,683 |
| Retard moyen des départs, 18 h | 100 % | 0,270 | 0,599 |
| Part des départs en retard, 18 h | 100 % | 0,261 | 0,598 |
| Nombre de départs, 3 h | 100 % | 0,201 | 0,517 |

Les deux familles donnent le même gradient. Selon la part des départs des 3 dernières heures en retard, le taux de retard passe de **10 %** (0–5 %) à **66 %** (plus de 50 %). Selon la part des vols de l'heure précédente pas encore partis, il passe de **11 % à 67 %**.

L'information du jour profite surtout aux vols de l'après-midi et du soir. Le matin, peu de vols sont déjà partis. PR-AUC du modèle complet par tranche horaire, sur la validation :

| Tranche (heure locale) | Vols | Taux de retard | PR-AUC |
|---|---|---|---|
| 5 h – 9 h | 46 482 | 9,7 % | 0,238 |
| 9 h – 12 h | 38 045 | 13,6 % | 0,306 |
| 12 h – 16 h | 48 063 | 19,7 % | 0,425 |
| 16 h – 20 h | 50 312 | 26,1 % | 0,557 |
| 20 h – 24 h | 22 755 | 30,6 % | 0,660 |

## 5. La météo : les phénomènes comptent, mais n'ajoutent rien une fois le jour connu

![météo](eda/06_phenomenes_meteo.png)

Les variables météo du contrat (température, vent moyen, visibilité, plafond, pression) ont toutes une corrélation inférieure à 0,1 avec la cible. Les **phénomènes** décodés du bulletin METAR (champ `REM` de NOAA) sont plus parlants quand ils sont observés dans les 3 heures avant T-1h :

| Phénomène | Retards quand présent | Part des vols |
|---|---|---|
| Pluie ou bruine verglaçante | 77 % | 0,07 % |
| Orage | 57 % | 1,4 % |
| Précipitation forte | 40 % | 2,0 % |
| Rafales > 16 m/s (max sur 3 h) | 36 % | 2,9 % |
| Neige | 35 % | 1,7 % |
| Brouillard | 31 % | 0,7 % |
| Pluie | 29 % | 14,3 % |
| (moyenne) | 20 % | — |

Seuls, ils ajoutent +0,012 de PR-AUC au modèle à 25 variables, mais **+0,0003** une fois les variables du jour présentes. Leur effet passe déjà par les retards observés : un orage retarde les départs, et le tableau le montre.

Diagnostic, jamais utilisé comme variable : un orage dans les 3 h avant le **départ** donne 57,7 % de retards, contre 57,2 % s'il est vu avant T-1h. Ce qui manque reste la météo **ailleurs** (aéroports de destination, programmes de régulation du trafic), absente du jeu de données.

## 6. Corrélations et stabilité dans le temps

![corrélations](eda/07_correlations.png)

- **Doublons** :
  - distance et durée programmée (ρ = 0,99) ;
  - part et retard moyen des départs des 3 dernières heures (0,91) ;
  - température et point de rosée (0,84) ;
  - heure et historique aéroport × heure (0,78) ;
  - jour de la semaine et week-end (0,76).

  Les retirer ne change rien : 0,491 contre 0,490 en PR-AUC, 0,004 contre 0,006 d'écart de calibration. Ils sont donc gardés, pour ne pas modifier davantage le contrat.
- **Les variables du jour sont les plus liées à la cible**, et liées à l'heure (0,70) : les retards s'accumulent dans la journée.
- **Saisonnalité instable** :

![saison](eda/03_saisonnalite_instable.png)

Le même mois diffère beaucoup d'une année à l'autre : septembre 22 % → 12 %, décembre 17 % → 23 %, mai 17 % → 21 %. La variable « mois » apprend donc les particularités de 2023.

- **Qualité des données** :
  - une seule durée programmée ≤ 0, aucune distance aberrante ;
  - météo à T-1h disponible pour **99,96 %** des vols (345 vols manquants sur 827 169, âge maximal 3 h, D-20).

## 7. Pourquoi le modèle à 25 variables plafonnait

1. **L'information du jour même était exclue.** Les retards se propagent dans la journée (avions, équipages, régulation du trafic). Le modèle ne voyait que la veille et les 28 jours précédents.
2. **La météo utilisée est peu informative** : des mesures continues. Les phénomènes le sont davantage, mais redondants avec les retards observés (§5).
3. **Des causes majeures sont absentes du jeu de données** :
   - retard de l'avion à l'arrivée (numéro d'immatriculation absent) ;
   - météo et congestion aux aéroports de destination ;
   - programmes de régulation de la FAA ;
   - problèmes d'équipage ou techniques.

   Une partie du retard reste **imprévisible à T-1h avec ces sources**.
4. **La saisonnalité change d'une année à l'autre.**
5. Le réglage ne pouvait pas compenser. Par validation croisée temporelle, sur le modèle à 25 variables comme sur celui à 44, les meilleurs essais ne dépassent les paramètres actuels que de 0,002 au plus.

## 8. Variables testées et gains mesurés (validation)

![gains](eda/08_gains_validation.png)

Même modèle XGBoost, mêmes hyperparamètres ([tuned_params.json](../../src/aeropulse/models/tuned_params.json)), ajusté sur l'entraînement, mesuré sur la validation, seuil F1 ([eda5_t1h.py](../../scripts/eda/eda5_t1h.py)) :

| Variante | Variables | PR-AUC | ROC-AUC | F1 | Précision | Rappel | Calibration |
|---|---|---|---|---|---|---|---|
| Modèle à 25 variables | 25 | 0,389 | 0,718 | 0,428 | 0,347 | 0,561 | −0,012 |
| + départs réels du jour (nombre, part > 15 min, retard moyen ; 1 h, 3 h, 18 h) | 33 | 0,460 | 0,747 | 0,460 | 0,393 | 0,555 | −0,007 |
| + vols pas encore partis seuls (programmés, part, attente ; 1 h, 3 h) | 32 | 0,470 | 0,749 | 0,464 | 0,397 | 0,557 | −0,006 |
| + les deux | 40 | 0,475 | 0,754 | 0,468 | 0,429 | 0,516 | −0,006 |
| + même compagnie à l'aéroport | 43 | 0,485 | 0,758 | 0,475 | 0,432 | 0,527 | −0,006 |
| + phénomènes météo seuls (sans le jour) | 32 | 0,401 | 0,722 | 0,432 | 0,340 | 0,593 | −0,013 |
| + historique du numéro de vol seul (28 jours) | 26 | 0,397 | 0,723 | 0,434 | 0,341 | 0,598 | −0,016 |
| Tout | 51 | 0,490 | 0,762 | 0,479 | 0,430 | 0,540 | −0,006 |
| Tout, sans mois ni doublons | 47 | 0,491 | 0,762 | 0,478 | 0,409 | 0,576 | −0,004 |

Compléments mesurés sur le contrat retenu (44 variables) :

| Variante | PR-AUC |
|---|---|
| Contrat retenu | 0,4850 |
| + phénomènes météo | 0,4853 |
| Profondeur 6, pas 0,05, 400 arbres | 0,4861 |
| Profondeur 6, pas 0,05, 800 arbres | 0,4837 |
| Profondeur 8, pas 0,03, 800 arbres | 0,4829 |

Variables les plus utiles (gain XGBoost, modèle « tout ») :

1. retard moyen de la compagnie sur 6 h ;
2. part de ses départs en retard sur 3 h ;
3. nombre de vols pas encore partis sur 3 h ;
4. part de vols pas encore partis sur 1 h.

Précautions :

- La validation a servi à **choisir** les familles de variables : ses chiffres sont légèrement optimistes. Aucune variante n'utilise la validation pour l'arrêt anticipé.
- Les variables ne lisent que des faits connus à la coupure. Les tests de non-fuite sont écrits ([tests/test_intraday.py](../../tests/test_intraday.py)).
- **Limite d'usage** : en production réelle, les variables du jour exigeraient un flux de départs en temps réel, que le projet n'a pas. Dans le cadre actuel (données historiques, mode rejeu, saisie d'une date couverte), elles sont reconstruites depuis les données et légitimes.

## 9. Décision et intégration

Le contrat retenu ajoute **19 variables** (départs réels, vols pas encore partis, même compagnie) aux 25 existantes ([ADR-0024](../05-decisions/adr/0024-same-day-features-at-t1h.md), D-26). Les phénomènes météo et l'historique du numéro de vol sont écartés : le premier n'apporte rien une fois le jour connu, le second ne peut pas être calculé par le service.

- **Code partagé** : [features/intraday.py](../../src/aeropulse/features/intraday.py), utilisé par l'entraînement (`features/build.py`) et par le service (`features/serving.py`). Le service lit la table `departures.parquet`, sans numéro de vol.
- **Parité** : 100 % de valeurs identiques entre l'analyse et le module, sur 1 027 586 vols ; identité entre la saisie manuelle et le jeu ML sur 400 vols réels de la validation.
- **Modèle local**, hyperparamètres inchangés :

  | PR-AUC | ROC-AUC | F1 | Précision | Rappel | Seuil |
  |---|---|---|---|---|---|
  | 0,486 | 0,758 | 0,476 | 0,419 | 0,550 | 0,232 |

  Brier 0,128 (prédiction constante : 0,154) ; calibration par déciles presque exacte.
- **Exécution SageMaker** et contrôle D-22 : [model-report.md](model-report.md) §14.

## 10. Ce qu'on peut encore améliorer (non testé)

| Piste | Gain attendu | Effort / risque |
|---|---|---|
| Météo des principales destinations (NOAA, gratuite : ORD, ATL, MCO, LAX…) | Possiblement important (régulations du trafic) | Téléchargement NOAA supplémentaire ; pas de nouvelle licence |
| Retards du jour **à l'aéroport de destination** | — | Non disponible : le jeu ne contient que les départs de New York |
| Enchaînement de l'avion (retard du vol précédent) | Important dans la littérature | Numéro d'immatriculation absent du jeu |
| Flux de départs en temps réel | Nécessaire pour un usage réel | Hors périmètre (données historiques seulement) |
