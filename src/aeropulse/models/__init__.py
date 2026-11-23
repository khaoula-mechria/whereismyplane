"""Entraînement, évaluation et explicabilité (CMP-06, CMP-07).

Seule la classification est livrée (ADR-0017 ; le code de régression de ``train``, ``tune`` et
``final`` est conservé comme trace de recherche) : ``baselines``, ``train``, ``tune``, ``final``
(modèle figé, seuil), ``final_evaluation`` (test, usage unique), ``explain`` (SHAP), ``quality``
(contrôle D-22), ``release`` (export) et ``predict`` (prédicteur partagé avec le service).
"""
