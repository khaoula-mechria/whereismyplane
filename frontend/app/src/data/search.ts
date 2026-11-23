// Recherche d'un vol dans le tableau des départs (page My flight). Module pur, testé directement.
// On peut taper le numéro de vol (« B6 2073 », « b62073 », « 2073 »), la compagnie ou la
// destination (code ou nom).

import type { FlightRecord } from "./types";

export const SEARCH_LIMIT = 8;

/** Minuscules, sans espaces ni ponctuation : « B6 2073 » → « b62073 ». */
export function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** Pertinence d'un vol pour la requête (plus petit = meilleur), `null` s'il ne correspond pas. */
function rank(f: FlightRecord, q: string, airline: string, destination: string): number | null {
  const full = normalize(f.flight);
  const number = normalize(f.flight.split(" ")[1] ?? "");
  const dest = normalize(f.destination);
  if (full === q) return 0;
  if (number === q || full.startsWith(q)) return 1;
  if (dest === q || number.startsWith(q)) return 2;
  if (normalize(airline).includes(q) || normalize(destination).includes(q) || dest.startsWith(q)) return 3;
  return null;
}

export function searchFlights(
  flights: readonly FlightRecord[],
  query: string,
  airlineName: (code: string) => string,
  airportName: (code: string) => string,
  limit = SEARCH_LIMIT,
): FlightRecord[] {
  const q = normalize(query);
  if (!q) return [];
  const hits: Array<{ f: FlightRecord; r: number }> = [];
  for (const f of flights) {
    const r = rank(f, q, airlineName(f.carrier), airportName(f.destination));
    if (r !== null) hits.push({ f, r });
  }
  hits.sort((a, b) => a.r - b.r || a.f.time.localeCompare(b.f.time));
  return hits.slice(0, limit).map((h) => h.f);
}
