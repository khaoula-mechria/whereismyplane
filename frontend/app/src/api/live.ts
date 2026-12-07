// Vérification en direct d'un vol : l'API recalcule son risque (`POST /v1/predict`, mode rejeu,
// mêmes variables T-1h) avec le modèle qu'elle sert. Montre que le backend tourne ; ne remplace
// jamais le chiffre exporté, il s'affiche à côté et l'écart éventuel est dit (ADR-0022).

import { LIVE_MATCH_TOLERANCE } from "../config";
import type { ApiClient } from "./client";
import { ApiError } from "./errors";

export interface LiveResult {
  probability: number;
  model: string;
  /** Durée de l'aller-retour vu du navigateur (ms). */
  ms: number;
}

export interface LiveCheck {
  /** Une clé d'API est présente : la vérification est possible. */
  available(): boolean;
  /** Dernier résultat pour ce vol (la fiche peut être redessinée), `undefined` sinon. */
  cached(flightId: string): LiveResult | undefined;
  run(flightId: string): Promise<LiveResult>;
}

export interface LiveDeps {
  api: Pick<ApiClient, "predict">;
  hasKey(): boolean;
  now?: () => number;
}

export function createLiveCheck(deps: LiveDeps): LiveCheck {
  const now = deps.now ?? ((): number => performance.now());
  const results = new Map<string, LiveResult>();
  return {
    available: () => deps.hasKey(),
    cached: (flightId) => results.get(flightId),
    async run(flightId) {
      const start = now();
      const response = await deps.api.predict(flightId);
      const result: LiveResult = {
        probability: response.delay_probability,
        model: response.model_versions.classification,
        ms: Math.round(now() - start),
      };
      results.set(flightId, result);
      return result;
    },
  };
}

/** Le risque recalculé est-il celui affiché (export arrondi à 3 décimales) ? */
export function sameEstimate(live: number, shown: number): boolean {
  return Math.abs(live - shown) <= LIVE_MATCH_TOLERANCE + 1e-9;
}

/** 0,0643 → « 6.4% » (une décimale : on compare au chiffre exporté). */
export function formatLivePct(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}

/** Message lisible d'un échec, sans détail interne. */
export function liveErrorText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 400 || err.status === 404) return "A live check is not available for this flight.";
    if (err.code === "timeout") return "The API took too long (it may be starting up). Please try again.";
    return `${err.title}.`;
  }
  return "The live check failed. Please try again.";
}
