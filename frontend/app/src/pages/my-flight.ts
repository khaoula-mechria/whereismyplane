// Page My flight (porte de l'avion) : on cherche son vol dans le tableau des départs de l'aéroport
// choisi et on obtient une carte d'embarquement avec le risque estimé 1 h avant le départ, les
// trois raisons et la météo utilisée. Le résultat réel reste replié sous « What happened ».

import type { AppContext, Page, RiskScale } from "../app";
import { aboutOrNull, failure, loading, riskScale } from "../app";
import { AIRPORT_CODES, AIRPORT_SHORT } from "../config";
import type { AirportCode } from "../config";
import { searchFlights } from "../data/search";
import type { DeparturesFile, FlightRecord, NamesFile } from "../data/types";
import { routeHash } from "../router";
import type { Route } from "../router";
import { bandPill } from "../ui/charts";
import { byId, h, icon } from "../ui/dom";
import { liveBlock, reasonsBlock, riskBlock, weatherBlock } from "../ui/flight";
import { actualOutcome, formatDate } from "../ui/format";

export function createMyFlightPage(ctx: AppContext): Page {
  const tabs = byId("pass-tabs", HTMLElement);
  const finder = byId("pass-finder", HTMLDivElement);
  const search = byId("pass-search", HTMLInputElement);
  const hint = byId("pass-hint", HTMLParagraphElement);
  const results = byId("pass-results", HTMLUListElement);
  const card = byId("pass-card", HTMLDivElement);
  const title = byId("flight-title", HTMLHeadingElement);

  let airport: AirportCode = "JFK";
  let file: DeparturesFile | null = null;
  let names: NamesFile | null = null;
  let scale: RiskScale = riskScale(null);
  /** Noms complets des aéroports de départ (`about.json`). */
  let originNames: Record<string, string> = {};
  let token = 0;

  const airlineName = (code: string): string => names?.airlines[code] ?? code;
  const airportName = (code: string): string => names?.airports[code] ?? code;
  const originName = (code: AirportCode): string => originNames[code] ?? AIRPORT_SHORT[code];

  function renderTabs(): void {
    tabs.replaceChildren(
      ...AIRPORT_CODES.map((code) =>
        h("a", { class: "tab", href: routeHash("flight", code), "aria-current": code === airport ? "page" : undefined }, [
          h("strong", { text: code }),
          h("span", { text: AIRPORT_SHORT[code] }),
        ]),
      ),
    );
  }

  function renderResults(): void {
    if (!file) return;
    const matches = searchFlights(file.flights, search.value, airlineName, airportName);
    const query = search.value.trim();
    hint.textContent = !query
      ? `Search the ${file.flights.length} departures from ${AIRPORT_SHORT[airport]} on ${file.label}.`
      : matches.length
        ? `${matches.length === 8 ? "First 8 matches" : `${matches.length} match${matches.length > 1 ? "es" : ""}`} for “${query}”.`
        : `No departure matches “${query}”. Try a flight number (B6 2073), an airline or a destination (LAX).`;
    results.replaceChildren(
      ...matches.map((f) => {
        const btn = h("button", { type: "button", class: "pass-result" }, [
          h("span", { class: "pass-result-time", text: f.time }),
          h("span", { class: "pass-result-main" }, [
            h("strong", { text: f.flight }),
            h("small", { text: `${airlineName(f.carrier)} · to ${airportName(f.destination)}` }),
          ]),
          h("span", { class: "pass-result-dest", text: f.destination }),
        ]);
        btn.addEventListener("click", () => ctx.navigate(routeHash("flight", airport, { flight: f.id })));
        return h("li", {}, [btn]);
      }),
    );
  }

  function boardingPass(f: FlightRecord): HTMLElement {
    const outcome = actualOutcome(f.actual_delay_min);
    const again = h("button", { type: "button", class: "btn small", text: "Find another flight" });
    again.addEventListener("click", () => {
      ctx.navigate(routeHash("flight", airport));
      search.focus();
    });
    const context = { airport, airlineName: airlineName(f.carrier), destinationName: airportName(f.destination), bands: scale.bands, bandChecks: scale.checks };
    return h("article", { class: "pass", "aria-label": `Boarding pass, ${f.flight}` }, [
      h("header", { class: "pass-head" }, [
        h("span", { class: "pass-airline", text: airlineName(f.carrier) }),
        h("span", { class: "pass-kind", text: "Boarding pass" }),
      ]),
      h("div", { class: "pass-route" }, [
        h("div", { class: "pass-end" }, [h("strong", { text: airport }), h("small", { text: originName(airport) })]),
        h("span", { class: "pass-plane", "aria-hidden": "true", text: "✈" }),
        h("div", { class: "pass-end pass-end-to" }, [h("strong", { text: f.destination }), h("small", { text: airportName(f.destination) })]),
      ]),
      h("dl", { class: "pass-facts" }, [
        h("div", {}, [h("dt", { text: "Flight" }), h("dd", { text: f.flight })]),
        h("div", {}, [h("dt", { text: "Date" }), h("dd", { text: formatDate(f.date) })]),
        h("div", {}, [h("dt", { text: "Departure" }), h("dd", { text: f.time })]),
        h("div", {}, [h("dt", { text: "Risk" }), h("dd", {}, [bandPill(f.band)])]),
      ]),
      h("div", { class: "pass-tear", "aria-hidden": "true" }),
      h("div", { class: "pass-body" }, [
        riskBlock(f, context),
        liveBlock(f, ctx.live),
        reasonsBlock(f),
        weatherBlock(f, airport),
        h("details", { class: "pass-actual" }, [
          h("summary", { text: "What happened" }),
          h("p", { class: `outcome outcome-${outcome.late === null ? "info" : outcome.late ? "warn" : "ok"}` }, [
            icon(outcome.late === null ? "info" : outcome.late ? "warn" : "ok"),
            h("span", { text: outcome.text }),
          ]),
        ]),
      ]),
      h("footer", { class: "pass-foot" }, [again]),
    ]);
  }

  function showPass(f: FlightRecord | undefined): void {
    if (!f) {
      card.replaceChildren();
      finder.hidden = false;
      renderResults();
      return;
    }
    finder.hidden = true;
    card.replaceChildren(boardingPass(f));
    ctx.cockpit({ flight: `${f.flight} → ${f.destination}`, time: f.time, risk: f.risk, band: f.band });
  }

  search.addEventListener("input", renderResults);
  search.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    results.querySelector<HTMLButtonElement>("button")?.click();
  });

  async function show(route: Route): Promise<void> {
    const wanted = route.airport ?? "JFK";
    const changed = wanted !== airport || !file;
    airport = wanted;
    renderTabs();
    const current = ++token;
    if (changed) {
      file = null;
      search.value = "";
      results.replaceChildren();
      card.replaceChildren(loading());
    }
    try {
      const [loaded, loadedNames, about] = await Promise.all([ctx.data.departures(wanted), ctx.data.names(), aboutOrNull(ctx)]);
      if (current !== token) return;
      file = loaded;
      names = loadedNames;
      scale = riskScale(about);
      originNames = Object.fromEntries((about?.airports ?? []).map((a) => [a.code, a.name]));
      const selected = route.query.flight ? loaded.flights.find((f) => f.id === route.query.flight) : undefined;
      if (changed) card.replaceChildren();
      showPass(selected);
      if (!selected) search.focus({ preventScroll: true });
      else title.focus({ preventScroll: true });
    } catch (err) {
      if (current !== token) return;
      card.replaceChildren(failure(err, () => void show(route)));
    }
  }

  return {
    show(route) {
      void show(route);
    },
  };
}
