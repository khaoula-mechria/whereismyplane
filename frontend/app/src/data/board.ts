// Logique du tableau des départs (module pur) : horloge de la journée, état de chaque vol.
//
// Règle T-1h : le risque d'un vol n'est montré qu'à partir d'une heure avant son départ
// programmé ; le résultat réel n'apparaît qu'une fois le vol réellement parti (heure programmée
// + retard observé). Entre les deux, le vol est « pas encore parti ».

import { HORIZON_MIN } from "../config";

/**
 * - `early` : plus de `HORIZON_MIN` minutes avant le départ programmé, risque pas encore estimé ;
 * - `estimated` : risque estimé, départ programmé pas encore atteint ;
 * - `waiting` : heure programmée passée, vol pas encore parti ;
 * - `departed` : vol parti (ou sans heure de départ réelle, après l'heure programmée).
 */
export type BoardState = "early" | "estimated" | "waiting" | "departed";

/** Plage de l'horloge (minutes depuis minuit) et pas du curseur. */
export const CLOCK = { min: 3 * 60, max: 23 * 60 + 55, step: 5, start: 8 * 60 } as const;

/** `HH:MM` → minutes depuis minuit. */
export function toMinutes(time: string): number {
  const m = /^(\d{2}):(\d{2})$/.exec(time);
  if (!m) throw new Error(`invalid time: ${time}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Minutes depuis minuit → `HH:MM` (bornées à la journée). */
export function clockText(minutes: number): string {
  const m = Math.min(Math.max(Math.round(minutes), 0), 24 * 60 - 1);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function boardState(departure: string, delay: number | null, clock: number): BoardState {
  const dep = toMinutes(departure);
  if (clock < dep - HORIZON_MIN) return "early";
  const left = dep + (delay ?? 0);
  if (clock >= left && (clock >= dep || delay !== null)) return "departed";
  return clock >= dep ? "waiting" : "estimated";
}

/** Heure à laquelle le risque d'un vol devient disponible (T-1h). */
export function riskAvailableAt(departure: string): number {
  return Math.max(0, toMinutes(departure) - HORIZON_MIN);
}

/** Indice du premier vol qui n'est pas encore parti (liste triée par heure). */
export function firstUpcoming(times: readonly string[], clock: number): number {
  const i = times.findIndex((t) => toMinutes(t) > clock);
  return i < 0 ? times.length : i;
}
