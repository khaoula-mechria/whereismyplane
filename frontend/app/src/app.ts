// Contexte partagé par les pages, et petits éléments d'interface communs.

import type { ApiClient } from "./api/client";
import type { LiveCheck } from "./api/live";
import type { SettingsStore } from "./api/settings";
import { RISK_BANDS } from "./config";
import type { SiteData } from "./data/site";
import type { AboutFile, BandCheck } from "./data/types";
import type { Route } from "./router";
import type { CockpitDisplay } from "./scene/index";
import type { Drawer } from "./ui/drawer";
import { h, icon } from "./ui/dom";

export interface AppContext {
  data: SiteData;
  api: ApiClient;
  /** Vérification en direct d'un vol par l'API (fiche d'un vol). */
  live: LiveCheck;
  settings: SettingsStore;
  drawer: Drawer;
  /** Écran central du cockpit (scène 3D facultative). */
  cockpit(info: CockpitDisplay | null): void;
  /** Change de route ; `replace` : sans nouvelle entrée d'historique. */
  navigate(hash: string, replace?: boolean): void;
}

export interface Page {
  show(route: Route): void;
  /** Appelé quand on quitte la page (arrêter une horloge, par exemple). */
  leave?(): void;
}

export interface RiskScale {
  bands: { lowBelow: number; highFrom: number };
  checks: readonly BandCheck[];
}

/** Bandes de risque de `about.json`, ou les valeurs de repli si le fichier manque. */
export function riskScale(about: AboutFile | null): RiskScale {
  if (!about) return { bands: RISK_BANDS, checks: [] };
  return {
    bands: { lowBelow: about.risk_bands.low_below, highFrom: about.risk_bands.high_from },
    checks: about.risk_bands.bands,
  };
}

export function loading(text = "Loading…"): HTMLElement {
  return h("p", { class: "loading", role: "status" }, [h("span", { class: "spinner", "aria-hidden": "true" }), text]);
}

export function failure(err: unknown, retry?: () => void): HTMLElement {
  const message = err instanceof Error ? err.message : "Something went wrong.";
  const box = h("div", { class: "error-box", role: "alert" }, [h("p", {}, [icon("error"), h("span", { text: message })])]);
  if (retry) {
    const btn = h("button", { type: "button", class: "btn small", text: "Try again" });
    btn.addEventListener("click", retry);
    box.append(btn);
  }
  return box;
}

/** Charge `about.json` sans bloquer la page : `null` s'il manque. */
export async function aboutOrNull(ctx: AppContext): Promise<AboutFile | null> {
  try {
    return await ctx.data.about();
  } catch {
    return null;
  }
}
