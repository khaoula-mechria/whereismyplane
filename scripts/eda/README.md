# Scripts d'exploration (EDA) à l'horizon de `config` (T-1h)

Exploratoires : ils lisent **l'entraînement et la validation uniquement** (le jeu de test 2025 n'est pas évalué) et écrivent leurs fichiers intermédiaires dans `data/eda/` (non versionné). L'horizon est lu dans `config.PREDICTION_HORIZON` (T-1h, ADR-0023) : aucun script ne code sa propre durée. Rapport : [docs/04-quality/eda-report.md](../../docs/04-quality/eda-report.md).

Ordre d'exécution (depuis la racine, après `aeropulse.data.pipeline` et `aeropulse.features.build`) :

```bash
mkdir -p data/eda
uv run python scripts/eda/eda1.py              # cible, effets principaux, variabilité journalière
uv run python scripts/eda/eda2.py              # retards du jour connus avant la coupure, charge programmée
uv run python scripts/eda/eda3.py              # phénomènes météo NOAA (METAR), rafales
uv run python scripts/eda/eda4.py              # corrélations, dérive mensuelle
uv run python scripts/eda/eda5_t1h.py          # variables candidates à T-1h et ablation (validation)
uv run --with matplotlib python scripts/eda/figs.py data/eda docs/04-quality/eda
```

`fe_exp.py` et `fe_exp2.py` sont les ablations de la première analyse (T-2h, 2026-11-18), désormais paramétrées par l'horizon de `config`. `eda5_t1h.py` les remplace : il ajoute les vols **pas encore partis** à la coupure et abandonne les « annulations connues à l'heure programmée », dont la date de connaissance n'est pas dans les données.

Les variables retenues font partie du contrat (`config.INTRADAY_FEATURES`, [ADR-0024](../../docs/05-decisions/adr/0024-same-day-features-at-t1h.md)) et sont calculées en production par `src/aeropulse/features/intraday.py`, testé par `tests/test_intraday.py`.
