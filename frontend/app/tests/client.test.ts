import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiClient, errorFrom, joinUrl, redact } from "../src/api/client";
import { ApiError } from "../src/api/errors";
import { DEFAULT_SETTINGS } from "../src/api/settings";
import type { Settings } from "../src/api/settings";

const KEY = "test-key-SECRET-0123456789";

function settings(patch: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, apiKey: KEY, ...patch };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function clientWith(fetchImpl: typeof fetch, patch: Partial<Settings> = {}) {
  return createApiClient({ fetchImpl, settings: () => settings(patch) });
}

const ANSWER = { answer: "At JFK, 30% of flights…", sources: [], tool_calls: 1, truncated: false, grounded: true };

afterEach(() => {
  vi.useRealTimers();
});

describe("assistant : POST /v1/chat", () => {
  it("sans clé : aucune requête, erreur « clé refusée »", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(clientWith(fetchImpl, { apiKey: "  " }).chat("hello")).rejects.toMatchObject({ code: "forbidden" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("clé dans l'en-tête seulement, jamais dans l'URL ; corps JSON", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, ANSWER));
    const result = await clientWith(fetchImpl, { baseUrl: "https://api.example.test" }).chat("Which airline?");
    expect(result).toEqual(ANSWER);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://api.example.test/v1/chat");
    expect(String(url)).not.toContain(KEY);
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>)["x-api-key"]).toBe(KEY);
    expect(JSON.parse(String(init?.body))).toEqual({ message: "Which airline?" });
    expect(init?.credentials).toBe("omit");
  });

  it("erreur au format commun : code conservé, clé masquée dans le détail", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(503, { error: { code: "assistant_unavailable", message: `disabled for ${KEY}`, correlation_id: "abc" } }),
    );
    const err = await clientWith(fetchImpl).chat("hi").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    const apiErr = err as ApiError;
    expect(apiErr.code).toBe("assistant_unavailable");
    expect(apiErr.title).toBe("The assistant is not switched on yet");
    expect(apiErr.detail).not.toContain(KEY);
    expect(apiErr.correlationId).toBe("abc");
  });

  it("réponses propres à API Gateway (403, 429)", () => {
    expect(errorFrom(403, { message: "Forbidden" }, KEY).code).toBe("forbidden");
    expect(errorFrom(429, { message: "Too Many Requests" }, KEY).code).toBe("rate_limited");
    expect(errorFrom(500, null, KEY).code).toBe("http_500");
  });

  it("API injoignable ou réponse qui n'est pas du JSON : « unreachable », rien d'inventé", async () => {
    const down = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(clientWith(down).chat("hi")).rejects.toMatchObject({ code: "unreachable" });
    const html = vi.fn<typeof fetch>().mockResolvedValue(new Response("<html></html>", { status: 200 }));
    await expect(clientWith(html).chat("hi")).rejects.toMatchObject({ code: "unreachable" });
  });

  it("délai dépassé : erreur 504", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn<typeof fetch>((_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      }),
    );
    const pending = clientWith(fetchImpl).chat("slow").catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(await pending).toMatchObject({ status: 504, code: "timeout" });
  });
});

describe("utilitaires", () => {
  it("jointure de l'URL", () => {
    expect(joinUrl("", "/v1/chat")).toBe("/v1/chat");
    expect(joinUrl("https://x.test/", "v1/chat")).toBe("https://x.test/v1/chat");
  });

  it("masquage de la clé", () => {
    expect(redact(`a ${KEY} b ${KEY}`, KEY)).toBe("a •••• b ••••");
    expect(redact("rien", "")).toBe("rien");
  });
});

describe("vérification en direct : POST /v1/predict", () => {
  it("rejeu par identifiant de vol, clé en en-tête", async () => {
    const body = { mode: "replay", delay_probability: 0.0643, is_delayed_predicted: false, threshold: 0.2, model_versions: { classification: "clf-x" } };
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, body));
    const result = await clientWith(fetchImpl).predict("2025-04-17_B6119_JFK_0515");
    expect(result.delay_probability).toBe(0.0643);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("/v1/predict");
    expect(JSON.parse(String(init?.body))).toEqual({ flight_id: "2025-04-17_B6119_JFK_0515" });
    expect((init?.headers as Record<string, string>)["x-api-key"]).toBe(KEY);
  });

  it("route absente du déploiement (403 « Missing Authentication Token ») : not_deployed, pas « clé refusée »", () => {
    const err = errorFrom(403, { message: "Missing Authentication Token" }, KEY);
    expect(err.code).toBe("not_deployed");
    expect(errorFrom(403, { message: "Forbidden" }, KEY).code).toBe("forbidden");
  });
});
