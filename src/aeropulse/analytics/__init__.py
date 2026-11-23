"""Statistiques de retards : seul module autorisé à contenir du SQL (CMP-04, T2.6–T2.7).

``queries`` construit les requêtes prédéfinies (listes blanches, valeurs liées, limite plafonnée) ;
``engine`` les exécute avec DuckDB en lecture seule. Le même SQL alimente les requêtes nommées
Athena (``infra/stacks/data_stack.py``).
"""
