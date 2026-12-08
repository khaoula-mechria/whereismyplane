// Boîte de dialogue ⚙ : clé d'API, adresse de l'API, préférences d'affichage, et onglet ⓘ About
// (seul endroit du site où figure la période des données, avec les bandes de risque vérifiées).

import { InvalidBaseUrlError } from "../api/settings";
import type { AppContext } from "../app";
import { HORIZON_TEXT } from "../config";
import { aboutOrNull } from "../app";
import type { AboutFile } from "../data/types";
import { byId, h } from "./dom";
import { BAND_LABEL, formatDate, formatPct, formatPeriod } from "./format";
import { REASONS_NOTE } from "./flight";

function aboutContent(about: AboutFile | null): HTMLElement[] {
  const intro = h("p", {
    text: `AeroPulse estimates, ${HORIZON_TEXT} before the scheduled departure, the chance that a flight from JFK, Newark or LaGuardia leaves more than 15 minutes late, and shows what influenced each estimate.`,
  });
  if (!about) return [intro, h("p", { class: "muted", text: "Details could not be loaded." })];
  const rb = about.risk_bands;
  const range: Record<string, string> = {
    low: `below ${formatPct(rb.low_below)}`,
    medium: `${formatPct(rb.low_below)} to ${formatPct(rb.high_from)}`,
    high: `${formatPct(rb.high_from)} or more`,
  };
  return [
    intro,
    h("h3", { text: "Data" }),
    h("dl", { class: "facts" }, [
      h("dt", { text: "Period" }),
      h("dd", { text: formatPeriod(about.period.start, about.period.end) }),
      h("dt", { text: "Airports" }),
      h("dd", { text: about.airports.map((a) => `${a.name} (${a.code})`).join(", ") }),
      h("dt", { text: "Departures board" }),
      h("dd", { text: formatDate(about.departures_day) }),
      h("dt", { text: "Model" }),
      h("dd", {}, [h("code", { text: about.model_version })]),
    ]),
    h("h3", { text: "Risk levels" }),
    h("div", { class: "table-wrap" }, [
      h("table", { class: "table compact" }, [
        h("thead", {}, [h("tr", {}, ["Level", "Estimated chance", "Share of flights", "Actually left 15+ min late"].map((t) => h("th", { scope: "col", text: t })))]),
        h(
          "tbody",
          {},
          rb.bands.map((b) =>
            h("tr", {}, [
              h("td", { text: BAND_LABEL[b.band] }),
              h("td", { text: range[b.band] ?? "" }),
              h("td", { class: "num", text: formatPct(b.share_of_flights) }),
              h("td", { class: "num", text: formatPct(b.actually_late) }),
            ]),
          ),
        ),
      ]),
    ]),
    h("p", { class: "fine", text: "Checked on a set of flights kept aside from training (validation set)." }),
    h("h3", { text: "Good to know" }),
    h("ul", { class: "plain" }, [
      h("li", { text: "An estimate is a probability, not a promise." }),
      h("li", { text: `The model only uses what is known ${HORIZON_TEXT} before departure: schedule, airline, route, the last weather report, recent delays and the airport's departure board at that time (flights already gone, flights still waiting).` }),
      h("li", { text: REASONS_NOTE }),
      h("li", { text: "The assistant only quotes numbers returned by its tools; it cannot run free queries on the data." }),
    ]),
  ];
}

export function initSettingsDialog(ctx: AppContext): { open(tab?: "settings" | "about"): void } {
  const dialog = byId("settings", HTMLDialogElement);
  const form = byId("settings-form", HTMLFormElement);
  const key = byId("set-key", HTMLInputElement);
  const url = byId("set-url", HTMLInputElement);
  const motion = byId("set-motion", HTMLInputElement);
  const no3d = byId("set-3d", HTMLInputElement);
  const error = byId("set-error", HTMLParagraphElement);
  const saved = byId("set-saved", HTMLParagraphElement);
  const forget = byId("set-forget", HTMLButtonElement);
  const reveal = byId("set-reveal", HTMLButtonElement);
  const aboutPane = byId("pane-about", HTMLElement);
  const tabs = [byId("tab-settings", HTMLButtonElement), byId("tab-about", HTMLButtonElement)];
  let aboutLoaded = false;

  function fill(): void {
    const s = ctx.settings.get();
    key.value = s.apiKey;
    url.value = s.baseUrl;
    motion.checked = s.reduceMotion;
    no3d.checked = s.disable3d;
    error.textContent = "";
    saved.textContent = "";
  }

  function selectTab(which: "settings" | "about"): void {
    for (const tab of tabs) {
      const on = tab.id === `tab-${which}`;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      const pane = document.getElementById(tab.getAttribute("aria-controls") ?? "");
      if (pane) pane.hidden = !on;
    }
    if (which === "about" && !aboutLoaded) {
      aboutLoaded = true;
      void aboutOrNull(ctx).then((about) => aboutPane.replaceChildren(...aboutContent(about)));
    }
  }

  for (const tab of tabs) {
    tab.addEventListener("click", () => selectTab(tab.id === "tab-about" ? "about" : "settings"));
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const other = tabs.find((t) => t !== tab);
      other?.focus();
      other?.click();
    });
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      ctx.settings.update({ apiKey: key.value, baseUrl: url.value });
      url.value = ctx.settings.get().baseUrl;
      error.textContent = "";
      saved.textContent = ctx.settings.hasKey() ? "Saved. The key stays in this tab only." : "Saved.";
    } catch (err) {
      saved.textContent = "";
      error.textContent = err instanceof InvalidBaseUrlError ? err.message : "Could not save these settings.";
      url.focus();
    }
  });
  forget.addEventListener("click", () => {
    ctx.settings.clearKey();
    key.value = "";
    saved.textContent = "Key forgotten.";
  });
  reveal.addEventListener("click", () => {
    const show = key.type === "password";
    key.type = show ? "text" : "password";
    reveal.textContent = show ? "Hide" : "Show";
    reveal.setAttribute("aria-pressed", String(show));
  });
  motion.addEventListener("change", () => ctx.settings.update({ reduceMotion: motion.checked }));
  no3d.addEventListener("change", () => ctx.settings.update({ disable3d: no3d.checked }));
  dialog.addEventListener("close", () => {
    key.type = "password";
    reveal.textContent = "Show";
  });

  return {
    open(tab = "settings") {
      fill();
      selectTab(tab);
      if (!dialog.open) dialog.showModal();
    },
  };
}
