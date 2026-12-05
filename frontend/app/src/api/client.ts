// Client de l'API AeroPulse (assistant : `POST /v1/chat` ; vérification en direct : `POST /v1/predict`).
//
// - Appels relatifs par défaut (`/v1/...`, même origine que CloudFront) ; base configurable.
// - Clé d'API dans l'en-tête `x-api-key` uniquement (jamais dans l'URL), jamais journalisée :
//   ce module n'écrit rien dans la console et retire la clé de tout message d'erreur.
// - Aucune donnée inventée : une erreur est levée en `ApiError`, l'interface l'affiche.

import { TIMEOUT_MS } from "../config";
import { ApiError } from "./errors";
import type { Settings } from "./settings";
import type { ChatResponse, PredictResponse } from "./types";

export interface ClientDeps {
  fetchImpl: typeof fetch;
  settings: () => Settings;
}

export interface ApiClient {
  chat(message: string): Promise<ChatResponse>;
  /** Risque d'un vol de l'export recalculé par l'API (mode rejeu : mêmes variables T-2h). */
  predict(flightId: string): Promise<PredictResponse>;
}

/** Joint la base (vide = même origine) et le chemin `/v1/...`. */
export function joinUrl(baseUrl: string, path: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Retire toute occurrence de la clé d'une chaîne destinée à l'affichage. */
export function redact(text: string, secret: string): string {
  if (!secret) return text;
  return text.split(secret).join("••••");
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function errorFrom(status: number, body: unknown, key: string): ApiError {
  const root = asRecord(body);
  const error = asRecord(root?.["error"]);
  const str = (v: unknown): string | undefined => (typeof v === "string" ? redact(v, key) : undefined);
  if (error && typeof error["code"] === "string") {
    return new ApiError(status, error["code"], str(error["message"]) ?? "", str(error["correlation_id"]));
  }
  // Réponses propres à API Gateway : `{"message": "Forbidden"}`, `{"message": "Too Many Requests"}`.
  const message = str(root?.["message"]) ?? "";
  // Route absente du déploiement (ex. `/v1/chat` sans modèle Bedrock) : API Gateway répond 403.
  if (status === 403 && message === "Missing Authentication Token") return new ApiError(403, "not_deployed", message);
  if (status === 403) return new ApiError(403, "forbidden", message);
  if (status === 429) return new ApiError(429, "rate_limited", message);
  if (status === 504) return new ApiError(504, "timeout", message);
  return new ApiError(status, `http_${status}`, message);
}

export function createApiClient(deps: ClientDeps): ApiClient {
  async function post<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
    const settings = deps.settings();
    const key = settings.apiKey.trim();
    if (!key) throw new ApiError(403, "forbidden", "no API key");
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      let response: Response;
      try {
        response = await deps.fetchImpl(joinUrl(settings.baseUrl, path), {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json", "x-api-key": key },
          body: JSON.stringify(body),
          signal: controller.signal,
          credentials: "omit",
          cache: "no-store",
        });
      } catch {
        if (timedOut) throw new ApiError(504, "timeout", `no answer within ${Math.round(timeoutMs / 1000)} s`);
        throw new ApiError(0, "unreachable", "");
      }
      const text = await response.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        // HTML d'un serveur statique, page d'erreur d'un proxy… : ce n'est pas l'API.
        throw new ApiError(response.status, "unreachable", "");
      }
      if (!response.ok) throw errorFrom(response.status, parsed, key);
      if (asRecord(parsed) === null) throw new ApiError(response.status, "unreachable", "");
      return parsed as T;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    chat: (message) => post<ChatResponse>("/v1/chat", { message }, TIMEOUT_MS.chat),
    predict: (flightId) => post<PredictResponse>("/v1/predict", { flight_id: flightId }, TIMEOUT_MS.predict),
  };
}
