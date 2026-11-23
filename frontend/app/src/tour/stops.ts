// Arrêts de la caméra dans l'avion et page du site associée à chacun. L'ordre est celui du
// trajet (tarmac → porte → allée → cockpit) et des images clés entières de `path.ts`.

import type { PageId } from "../router";

export const STOP_PLACES = ["Tarmac", "Boarding door", "Rear cabin", "Mid cabin", "Front galley", "Cockpit"] as const;

export const LAST_STOP = STOP_PLACES.length - 1;

/** Où la caméra se rend pour chaque page. */
export const PAGE_STOP: Readonly<Record<PageId, number>> = {
  home: 0,
  flight: 1,
  airports: 3,
  assistant: 4,
  departures: 5,
};
