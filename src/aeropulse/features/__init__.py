"""Variables T-2h, partagées entre entraînement et service (CMP-05).

Une seule implémentation pour éviter tout écart entre entraînement et prédiction : ``build``
produit ``ml_dataset`` ; ``serving`` reconstruit les mêmes variables pour un vol saisi ou rejoué.
Ce paquet ne dépend d'aucune couche supérieure (vérifié par ``tests/test_architecture.py``).
"""
