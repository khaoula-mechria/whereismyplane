// Constantes d'affichage du frontend, regroupées ici (seul endroit côté navigateur).
//
// Les valeurs de référence sont dans `src/aeropulse/config.py` et `scripts/export_site_data.py` ;
// `about.json` (exporté) redonne au site la période, les bandes de risque et leur vérification.

/**
 * Dossier des données exportées par `scripts/export_site_data.py`, relatif à la page.
 * Déployé : `v1/site` (route `GET /v1/site/{file}`, derrière la clé, D-24, ADR-0022).
 * En développement : `site-data`, servi par Vite depuis `data/site/` (jamais copié dans `dist/`).
 */
export const SITE_DATA_BASE: string = __SITE_DATA_BASE__;

/** Aéroports de départ, dans l'ordre d'affichage. */
export const AIRPORT_CODES = ["JFK", "EWR", "LGA"] as const;
export type AirportCode = (typeof AIRPORT_CODES)[number];

/** Noms courts affichés (repli avant le chargement de `about.json`). */
export const AIRPORT_SHORT: Readonly<Record<AirportCode, string>> = {
  JFK: "JFK",
  EWR: "Newark",
  LGA: "LaGuardia",
};

/**
 * Bandes de risque (repli avant `about.json`) : Low sous le seuil de décision du modèle (0,20),
 * High à partir de 0,40. Mêmes valeurs que `LOW_MAX` et `MEDIUM_MAX` de l'export.
 */
export const RISK_BANDS = { lowBelow: 0.2, highFrom: 0.4 } as const;

/** Horizon de prédiction (minutes) : le risque d'un vol est estimé 1 h avant son départ (ADR-0023). */
export const HORIZON_MIN = 60;

/** Libellés de l'horizon, dérivés de `HORIZON_MIN` (ne pas les écrire en dur ailleurs). */
export const HORIZON_LABEL = `T-${HORIZON_MIN / 60}h`;
export const HORIZON_TEXT = HORIZON_MIN === 60 ? "1 hour" : `${HORIZON_MIN / 60} hours`;

/** Retard au-delà duquel un vol compte comme « en retard » (cible du modèle). */
export const LATE_AFTER_MIN = 15;

/** Limite de la route `/v1/chat` (côté serveur : `assistant_handler.MAX_MESSAGE_CHARS`). */
export const CHAT_MAX_CHARS = 1000;

/** Délais côté client (API Gateway coupe à 29 s). */
export const TIMEOUT_MS = { data: 15_000, predict: 30_000, chat: 30_000 } as const;

/** Écart toléré entre le risque exporté (3 décimales) et celui recalculé par l'API (4 décimales). */
export const LIVE_MATCH_TOLERANCE = 0.001;
