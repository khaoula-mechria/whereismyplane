// Chargement des fichiers exportés (`data/site/`), une seule fois par fichier.
//
// Licence (option a) : les fichiers vol par vol ne sont jamais copiés dans le build public.
// En développement, le serveur Vite les sert depuis `data/site/` ; une fois déployés, ils devront
// être servis derrière la clé d'API : la clé saisie dans ⚙ est donc jointe en en-tête
// (`x-api-key`, jamais dans l'URL) quand elle existe.

import { TIMEOUT_MS } from "../config";
import type { AirportCode } from "../config";
import type { AboutFile, AirportsFile, AssistantFile, DeparturesFile, FlightsFile, NamesFile } from "./types";

export class DataUnavailableError extends Error {
  override readonly name = "DataUnavailableError";

  constructor(
    readonly file: string,
    readonly status: number | null,
  ) {
    super(
      status === 401 || status === 403
        ? "These figures need an API key. Add it in ⚙ Settings."
        : "The figures could not be loaded. Please try again in a moment.",
    );
  }
}

export interface SiteDataDeps {
  fetchImpl: typeof fetch;
  base: string;
  /** Clé d'API facultative (envoyée en en-tête seulement). */
  apiKey(): string;
}

export interface SiteData {
  airports(): Promise<AirportsFile>;
  names(): Promise<NamesFile>;
  about(): Promise<AboutFile>;
  assistant(): Promise<AssistantFile>;
  flights(airport: AirportCode): Promise<FlightsFile>;
  departures(airport: AirportCode): Promise<DeparturesFile>;
}

export function dataUrl(base: string, file: string): string {
  const root = base.replace(/\/+$/, "");
  return root ? `${root}/${file}` : file;
}

export function createSiteData(deps: SiteDataDeps): SiteData {
  const cache = new Map<string, Promise<unknown>>();

  async function fetchJson(file: string): Promise<unknown> {
    const headers: Record<string, string> = { Accept: "application/json" };
    const key = deps.apiKey().trim();
    if (key) headers["x-api-key"] = key;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS.data);
    try {
      let response: Response;
      try {
        response = await deps.fetchImpl(dataUrl(deps.base, file), {
          headers,
          signal: controller.signal,
          credentials: "omit",
        });
      } catch {
        throw new DataUnavailableError(file, null);
      }
      if (!response.ok) throw new DataUnavailableError(file, response.status);
      try {
        const parsed: unknown = await response.json();
        if (typeof parsed !== "object" || parsed === null) throw new Error("not JSON data");
        return parsed;
      } catch {
        throw new DataUnavailableError(file, response.status);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  function load<T>(file: string): Promise<T> {
    let pending = cache.get(file);
    if (!pending) {
      pending = fetchJson(file);
      // Un échec n'est pas mémorisé : la prochaine demande réessaie.
      pending.catch(() => cache.delete(file));
      cache.set(file, pending);
    }
    return pending as Promise<T>;
  }

  return {
    airports: () => load<AirportsFile>("airports.json"),
    names: () => load<NamesFile>("names.json"),
    about: () => load<AboutFile>("about.json"),
    assistant: () => load<AssistantFile>("assistant.json"),
    flights: (airport) => load<FlightsFile>(`flights-${airport}.json`),
    departures: (airport) => load<DeparturesFile>(`departures-${airport}.json`),
  };
}
