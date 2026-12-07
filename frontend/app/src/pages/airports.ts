// Page Airports : choix d'un aéroport → tableau de bord (filtre par mois) → une compagnie et ses
// vols les plus en retard → fiche d'un vol dans le panneau latéral.
// Chiffres de `airports.json` (agrégés) et `flights-<AP>.json` (vol par vol, chargé à la demande).

import type { AppContext, Page } from "../app";
import { aboutOrNull, failure, loading, riskScale } from "../app";
import { AIRPORT_CODES, HORIZON_LABEL, HORIZON_TEXT } from "../config";
import type { AirportCode } from "../config";
import type { AirportStats, FlightRecord, GroupRow, NamesFile, RateBlock } from "../data/types";
import { routeHash } from "../router";
import type { Route } from "../router";
import { bandPill, barList, hourChart } from "../ui/charts";
import { byId, h } from "../ui/dom";
import { flightDetails } from "../ui/flight";
import { actualOutcome, formatAvgDelay, formatDate, formatInt, formatPct, periodLabel } from "../ui/format";

function kpis(block: RateBlock): HTMLElement {
  const tile = (label: string, value: string, note?: string): HTMLElement =>
    h("div", { class: "kpi" }, [h("span", { class: "kpi-label", text: label }), h("strong", { class: "kpi-value", text: value }), note ? h("small", { text: note }) : null]);
  return h("div", { class: "kpis" }, [
    tile("Flights", formatInt(block.flights)),
    tile("Left 15+ min late", formatPct(block.delay_rate)),
    tile("Average delay", formatAvgDelay(block.avg_delay_min)),
    tile("Cancelled", formatPct(block.cancel_rate)),
  ]);
}

function card(title: string, body: HTMLElement, id?: string): HTMLElement {
  return h("section", { class: "card", "aria-label": title, id }, [h("h2", { text: title }), body]);
}

function crumbs(items: Array<[string, string | null]>): HTMLElement {
  return h("nav", { class: "crumbs", "aria-label": "Breadcrumb" }, [
    h(
      "ol",
      {},
      items.map(([label, href]) => h("li", {}, [href ? h("a", { href, text: label }) : h("span", { "aria-current": "page", text: label })])),
    ),
  ]);
}

export function createAirportsPage(ctx: AppContext): Page {
  const view = byId("airports-view", HTMLDivElement);
  let viewKey = "";
  let token = 0;
  let names: NamesFile | null = null;

  const airlineName = (code: string): string => names?.airlines[code] ?? code;
  const airportName = (code: string): string => names?.airports[code] ?? code;

  function heading(text: string, extra?: HTMLElement | null): HTMLElement {
    const title = h("h1", { tabindex: "-1", text });
    return h("div", { class: "page-head" }, [title, extra ?? null]);
  }

  function monthSelect(stats: AirportStats, airport: AirportCode, month: string, airline?: string): HTMLElement {
    const months = Object.keys(stats.periods).filter((k) => k !== "all").sort().reverse();
    const select = h("select", { id: "month-filter" }, [
      h("option", { value: "all", text: "All months" }),
      ...months.map((m) => h("option", { value: m, text: periodLabel(m) })),
    ]);
    select.value = month;
    select.addEventListener("change", () => {
      ctx.navigate(routeHash("airports", airport, { month: select.value, airline }));
    });
    return h("div", { class: "filter" }, [h("label", { for: "month-filter", text: "Month" }), select]);
  }

  function renderChooser(all: Record<string, AirportStats>): void {
    const cards = AIRPORT_CODES.map((code) => {
      const stats = all[code];
      const s = stats?.periods["all"]?.summary;
      return h("a", { class: "airport-card", href: routeHash("airports", code) }, [
        h("span", { class: "airport-code", text: code }),
        h("span", { class: "airport-name", text: stats?.name ?? code }),
        s ? h("span", { class: "airport-rate" }, [h("strong", { text: formatPct(s.delay_rate) }), " of flights left 15+ min late"]) : null,
        s ? h("small", { class: "muted", text: `${formatInt(s.flights)} flights` }) : null,
      ]);
    });
    view.replaceChildren(
      heading("Airports"),
      h("p", { class: "lead", text: "Pick an airport to see how often its flights leave late, at what time of day, and with which airlines." }),
      h("div", { class: "airport-cards" }, cards),
    );
  }

  function renderDashboard(airport: AirportCode, stats: AirportStats, month: string): void {
    const period = stats.periods[month] ?? stats.periods["all"];
    if (!period) return;
    view.replaceChildren(
      crumbs([["Airports", routeHash("airports")], [airport, null]]),
      heading(`${stats.name} (${airport})`, monthSelect(stats, airport, month)),
      h("p", { class: "muted period-note", text: month === "all" ? "All months" : periodLabel(month) }),
      kpis(period.summary),
      card("When do delays happen?", hourChart(period.by_hour)),
      card(
        "Airlines",
        barList(period.by_airline, {
          caption: "Share of each airline's flights leaving 15+ min late. Pick an airline to see its most delayed flights.",
          onSelect: (row) => ctx.navigate(routeHash("airports", airport, { month, airline: row.code })),
        }),
      ),
      card(
        "Most delayed destinations",
        barList(
          period.top_destinations.map((d) => ({ ...d, name: d.name || airportName(d.code) })),
          { caption: "Destinations with at least 30 flights in this period." },
        ),
      ),
    );
  }

  function flightTable(airport: AirportCode, month: string, airline: string, flights: readonly FlightRecord[]): HTMLElement {
    const rows = flights.map((f) => {
      const open = h("button", { type: "button", class: "link-btn", text: f.flight, "aria-label": `${f.flight} on ${formatDate(f.date)}: open details` });
      open.addEventListener("click", () => ctx.navigate(routeHash("airports", airport, { month, airline, flight: f.id })));
      const outcome = actualOutcome(f.actual_delay_min);
      const tr = h("tr", { class: "clickable" }, [
        h("td", { text: formatDate(f.date) }),
        h("td", { class: "num", text: f.time }),
        h("td", {}, [open]),
        h("td", { title: airportName(f.destination), text: f.destination }),
        h("td", { class: outcome.late ? "late" : "", text: outcome.text.replace(/^Left /, "") }),
        h("td", {}, [bandPill(f.band)]),
      ]);
      tr.addEventListener("click", (event) => {
        if (event.target !== open) open.click();
      });
      return tr;
    });
    return h("div", { class: "table-wrap" }, [
      h("table", { class: "table" }, [
        h("thead", {}, [h("tr", {}, ["Date", "Time", "Flight", "To", "Actual", `Risk at ${HORIZON_LABEL}`].map((c) => h("th", { scope: "col", text: c })))]),
        h("tbody", {}, rows),
      ]),
    ]);
  }

  function renderAirline(airport: AirportCode, stats: AirportStats, month: string, airline: string, flights: readonly FlightRecord[]): void {
    const period = stats.periods[month] ?? stats.periods["all"];
    const row: GroupRow | undefined = period?.by_airline.find((a) => a.code === airline);
    const name = airlineName(airline);
    const parts: Array<HTMLElement | null> = [
      crumbs([["Airports", routeHash("airports")], [airport, routeHash("airports", airport, { month })], [name, null]]),
      heading(`${name} at ${airport}`, monthSelect(stats, airport, month, airline)),
      h("p", { class: "muted period-note", text: month === "all" ? "All months" : periodLabel(month) }),
    ];
    if (!row) {
      parts.push(h("p", { class: "notice", text: `${name} has no flights from ${airport} in ${periodLabel(month)}.` }));
    } else {
      parts.push(kpis(row));
      const title = month === "all" ? `Most delayed flights` : `Most delayed flights in ${periodLabel(month)}`;
      parts.push(
        card(
          title,
          flights.length
            ? h("div", {}, [
                flightTable(airport, month, airline, flights),
                h("p", { class: "fine", text: `Pick a flight to see what the model expected ${HORIZON_TEXT} before departure, and why.` }),
              ])
            : h("p", { class: "muted", text: "No flight to show for this period." }),
        ),
      );
    }
    parts.push(h("p", {}, [h("a", { href: routeHash("airports", airport, { month }), text: `← All airlines at ${airport}` })]));
    view.replaceChildren(...parts.filter((p): p is HTMLElement => p !== null));
  }

  async function openFlight(airport: AirportCode, month: string, airline: string, flight: FlightRecord): Promise<void> {
    const scale = riskScale(await aboutOrNull(ctx));
    ctx.drawer.open(
      `${flight.flight}`,
      flightDetails(flight, {
        airport,
        airlineName: airlineName(flight.carrier),
        destinationName: airportName(flight.destination),
        bands: scale.bands,
        bandChecks: scale.checks,
        live: ctx.live,
      }),
      () => ctx.navigate(routeHash("airports", airport, { month, airline }), true),
    );
    ctx.cockpit({ flight: `${flight.flight} → ${flight.destination}`, time: flight.time, risk: flight.risk, band: flight.band });
  }

  async function show(route: Route): Promise<void> {
    const airport = route.airport;
    const month = route.query.month ?? "all";
    const airline = airport ? route.query.airline : undefined;
    const key = `${airport ?? ""}|${month}|${airline ?? ""}`;
    const current = ++token;
    const sameView = key === viewKey;
    if (!sameView) {
      viewKey = key;
      view.replaceChildren(loading());
      window.scrollTo({ top: 0 });
    }
    try {
      const [all, loadedNames] = await Promise.all([ctx.data.airports(), ctx.data.names()]);
      names = loadedNames;
      if (current !== token) return;
      if (!airport) {
        if (!sameView) renderChooser(all);
        ctx.drawer.close();
        return focusHeading(sameView);
      }
      const stats = all[airport];
      if (!stats) throw new Error(`No figures for ${airport}.`);
      if (!airline) {
        if (!sameView) renderDashboard(airport, stats, month);
        ctx.drawer.close();
        return focusHeading(sameView);
      }
      const flights = (await ctx.data.flights(airport))[airline]?.[month] ?? [];
      if (current !== token) return;
      if (!sameView) renderAirline(airport, stats, month, airline, flights);
      focusHeading(sameView);
      const selected = route.query.flight ? flights.find((f) => f.id === route.query.flight) : undefined;
      if (selected) await openFlight(airport, month, airline, selected);
      else ctx.drawer.close();
    } catch (err) {
      if (current !== token) return;
      viewKey = "";
      view.replaceChildren(failure(err, () => void show(route)));
    }
  }

  function focusHeading(sameView: boolean): void {
    if (!sameView) view.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }

  return {
    show(route) {
      void show(route);
    },
  };
}
