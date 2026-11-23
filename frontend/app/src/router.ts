// Routes du site, dans l'ancre de l'URL : `#/airports/JFK?month=2024-07&airline=B6`.
// Module pur : chaque valeur lue dans l'URL est validée par une liste blanche ou un format strict
// avant d'être utilisée (une ancre modifiée à la main ne peut rien injecter).

import { AIRPORT_CODES } from "./config";
import type { AirportCode } from "./config";

export type PageId = "home" | "flight" | "airports" | "departures" | "assistant";
export const PAGES: readonly PageId[] = ["home", "flight", "airports", "departures", "assistant"];

export interface RouteQuery {
  /** `all` ou un mois `AAAA-MM`. */
  month?: string;
  /** Code de compagnie à 2 caractères. */
  airline?: string;
  /** Identifiant de vol exporté (`2025-04-17_B6119_JFK_0515`). */
  flight?: string;
  /** Heure de l'horloge du tableau des départs, `HH:MM`. */
  time?: string;
}

export interface Route {
  page: PageId;
  airport: AirportCode | null;
  query: RouteQuery;
}

const FORMATS: Readonly<Record<keyof RouteQuery, RegExp>> = {
  month: /^(all|\d{4}-(0[1-9]|1[0-2]))$/,
  airline: /^[A-Z0-9]{2}$/,
  flight: /^\d{4}-\d{2}-\d{2}_[A-Z0-9]{2}\d{1,4}_[A-Z]{3}_\d{4}$/,
  time: /^([01]\d|2[0-3]):[0-5]\d$/,
};

const KEYS = Object.keys(FORMATS) as Array<keyof RouteQuery>;

function isPage(value: string): value is PageId {
  return (PAGES as readonly string[]).includes(value);
}

export function isAirport(value: string): value is AirportCode {
  return (AIRPORT_CODES as readonly string[]).includes(value);
}

export function parseRoute(hash: string): Route {
  const raw = hash.replace(/^#\/?/, "");
  const cut = raw.indexOf("?");
  const path = cut < 0 ? raw : raw.slice(0, cut);
  const search = cut < 0 ? "" : raw.slice(cut + 1);
  const [first = "", second = ""] = path.split("/").filter(Boolean);
  const page = isPage(first) ? first : "home";
  const code = second.toUpperCase();
  const airport = page !== "home" && isAirport(code) ? code : null;
  const params = new URLSearchParams(search);
  const query: RouteQuery = {};
  for (const key of KEYS) {
    const value = params.get(key);
    if (value !== null && FORMATS[key].test(value)) query[key] = value;
  }
  return { page, airport, query };
}

export function routeHash(page: PageId, airport: AirportCode | null = null, query: RouteQuery = {}): string {
  let path = `#/${page}`;
  if (airport && page !== "home") path += `/${airport}`;
  const params = new URLSearchParams();
  for (const key of KEYS) {
    const value = query[key];
    if (value !== undefined && FORMATS[key].test(value)) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}
