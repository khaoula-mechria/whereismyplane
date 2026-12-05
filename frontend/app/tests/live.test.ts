import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api/errors";
import { createLiveCheck, formatLivePct, liveErrorText, sameEstimate } from "../src/api/live";
import type { PredictResponse } from "../src/api/types";

const RESPONSE: PredictResponse = {
  mode: "replay",
  delay_probability: 0.0643,
  is_delayed_predicted: false,
  threshold: 0.2001,
  model_versions: { classification: "clf-f25ebbd328c5" },
};

describe("vérification en direct (POST /v1/predict)", () => {
  it("sans clé : indisponible, aucun appel", () => {
    const predict = vi.fn();
    const live = createLiveCheck({ api: { predict }, hasKey: () => false });
    expect(live.available()).toBe(false);
    expect(predict).not.toHaveBeenCalled();
  });

  it("résultat : probabilité, version du modèle, durée ; gardé pour la fiche redessinée", async () => {
    const times = [100, 420];
    const predict = vi.fn().mockResolvedValue(RESPONSE);
    const live = createLiveCheck({ api: { predict }, hasKey: () => true, now: () => times.shift() ?? 0 });
    expect(live.cached("2025-04-17_B6119_JFK_0515")).toBeUndefined();
    const result = await live.run("2025-04-17_B6119_JFK_0515");
    expect(predict).toHaveBeenCalledWith("2025-04-17_B6119_JFK_0515");
    expect(result).toEqual({ probability: 0.0643, model: "clf-f25ebbd328c5", ms: 320 });
    expect(live.cached("2025-04-17_B6119_JFK_0515")).toEqual(result);
  });

  it("un échec n'est pas gardé", async () => {
    const predict = vi.fn().mockRejectedValue(new ApiError(504, "timeout", ""));
    const live = createLiveCheck({ api: { predict }, hasKey: () => true });
    await expect(live.run("x")).rejects.toBeInstanceOf(ApiError);
    expect(live.cached("x")).toBeUndefined();
  });

  it("même estimation : export à 3 décimales contre API à 4 décimales", () => {
    expect(sameEstimate(0.0643, 0.064)).toBe(true);
    expect(sameEstimate(0.065, 0.064)).toBe(true);
    expect(sameEstimate(0.0655, 0.064)).toBe(false);
    expect(formatLivePct(0.0643)).toBe("6.4%");
  });

  it("messages d'échec lisibles, sans détail du serveur", () => {
    expect(liveErrorText(new ApiError(400, "invalid_parameter", "vol inconnu"))).toBe("A live check is not available for this flight.");
    expect(liveErrorText(new ApiError(504, "timeout", ""))).toContain("starting up");
    expect(liveErrorText(new ApiError(403, "forbidden", ""))).toBe("The API key was refused.");
    expect(liveErrorText(new Error("boom"))).not.toContain("boom");
  });
});
