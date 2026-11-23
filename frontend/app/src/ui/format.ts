// Formats d'affichage (interface en anglais). Module pur, testé directement.

import { LATE_AFTER_MIN } from "../config";
import type { Band, Weather } from "../data/types";

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const decimal1 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

export const formatInt = (x: number): string => integer.format(x);

/** 0,2094 → « 21% » ; `null` (moins de 30 vols) → « – ». */
export function formatPct(x: number | null): string {
  return x === null ? "–" : `${Math.round(x * 100)}%`;
}

/** Durée en minutes, lisible : 42 → « 42 min », 1136 → « 18 h 56 min ». */
export function formatDuration(minutes: number): string {
  const m = Math.round(Math.abs(minutes));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h} h` : `${h} h ${rest} min`;
}

export function formatAvgDelay(x: number | null): string {
  return x === null ? "–" : `${decimal1.format(x)} min`;
}

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

/** `2024-07` → « July 2024 » ; `all` → « All months ». */
export function periodLabel(period: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(period);
  if (!m) return "All months";
  return `${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/** `2025-04-17` → « 17 April 2025 » (date calendaire, sans fuseau). */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/** `2023-01-01`, `2025-07-31` → « January 2023 – July 2025 ». */
export function formatPeriod(start: string, end: string): string {
  return `${periodLabel(start.slice(0, 7))} – ${periodLabel(end.slice(0, 7))}`;
}

export const BAND_LABEL: Readonly<Record<Band, string>> = { low: "Low", medium: "Medium", high: "High" };

/** Le risque en mots simples. */
export const BAND_WORDS: Readonly<Record<Band, string>> = {
  low: "Likely to leave on time",
  medium: "Some risk of delay",
  high: "High risk of delay",
};

export interface ActualOutcome {
  text: string;
  /** Vrai si le vol est parti avec plus de 15 min de retard. */
  late: boolean | null;
}

/** Résultat réel d'un vol, à partir de son retard au départ (minutes). */
export function actualOutcome(delay: number | null): ActualOutcome {
  if (delay === null) return { text: "No departure time recorded", late: null };
  if (delay <= 0) return { text: delay < 0 ? `Left on time (${formatDuration(delay)} early)` : "Left on time", late: false };
  return { text: `Left ${formatDuration(delay)} late`, late: delay > LATE_AFTER_MIN };
}

/** Lignes « Météo utilisée » : libellé → valeur. */
export function weatherRows(w: Weather): Array<[string, string]> {
  const rows: Array<[string, string]> = [];
  const add = (label: string, value: number | null, unit: string): void => {
    rows.push([label, value === null ? "not reported" : `${decimal1.format(value)} ${unit}`]);
  };
  add("Temperature", w.temperature_c, "°C");
  add("Wind", w.wind_mps, "m/s");
  add("Visibility", w.visibility_km, "km");
  rows.push(["Low clouds", w.cloud_base_m === null ? "none" : `from ${formatInt(w.cloud_base_m)} m`]);
  return rows;
}
