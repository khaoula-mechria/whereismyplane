"""Gestionnaires AWS Lambda derrière API Gateway (CMP-11, CMP-15).

``predict_handler`` (``/v1/predict``, ``/v1/health``) s'appuie sur ``predict_service`` (contrat
``ModelBackend``, modèle en processus) ; ``stats_handler`` sert ``/v1/meta`` et
``/v1/stats/{dimension}`` ; ``assistant_handler`` sert ``/v1/chat`` (version de test).
"""
