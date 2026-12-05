// Page Departures : tableau des départs d'une journée de nos données pour l'aéroport choisi, avec le
// risque estimé par le modèle. Une horloge fait défiler la journée : le risque d'un vol apparaît
// 2 h avant son départ (T-2h), son résultat réel une fois qu'il est parti.

import type { AppContext, Page } from "../app";
import { aboutOrNull, failure, loading, riskScale } from "../app";
import type { RiskScale } from "../app";
import { AIRPORT_CODES, AIRPORT_SHORT } from "../config";
import type { AirportCode } from "../config";
import { CLOCK, boardState, clockText, firstUpcoming, riskAvailableAt } from "../data/board";
import type { BoardState } from "../data/board";
import type { DeparturesFile, FlightRecord, NamesFile } from "../data/types";
import { routeHash } from "../router";
import type { Route } from "../router";
import { bandPill } from "../ui/charts";
import { byId, h } from "../ui/dom";
import { flightDetails } from "../ui/flight";
import { actualOutcome } from "../ui/format";

const PLAY_STEP_MS = 450;

interface Row {
  flight: FlightRecord;
  tr: HTMLTableRowElement;
  risk: HTMLTableCellElement;
  status: HTMLTableCellElement;
  state: BoardState | null;
}

export function createDeparturesPage(ctx: AppContext): Page {
  const title = byId("dep-title", HTMLHeadingElement);
  const date = byId("dep-date", HTMLParagraphElement);
  const tabs = byId("dep-tabs", HTMLElement);
  const range = byId("clock-range", HTMLInputElement);
  const output = byId("clock-out", HTMLOutputElement);
  const play = byId("clock-play", HTMLButtonElement);
  const scroller = byId("dep-scroll", HTMLDivElement);
  const body = byId("dep-rows", HTMLTableSectionElement);
  const status = byId("dep-status", HTMLDivElement);

  let airport: AirportCode | null = null;
  let rows: Row[] = [];
  let names: NamesFile | null = null;
  let scale: RiskScale = riskScale(null);
  let clock: number = CLOCK.start;
  let selected: Row | null = null;
  let timer = 0;
  let token = 0;

  range.min = String(CLOCK.min);
  range.max = String(CLOCK.max);
  range.step = String(CLOCK.step);
  range.value = String(clock);

  const airlineName = (code: string): string => names?.airlines[code] ?? code;
  const airportName = (code: string): string => names?.airports[code] ?? code;

  function statusCell(row: Row, state: BoardState): void {
    row.status.className = "status";
    if (state === "early" || state === "estimated") {
      row.status.textContent = "Scheduled";
      return;
    }
    if (state === "waiting") {
      row.status.textContent = "Not left yet";
      row.status.classList.add("status-waiting");
      return;
    }
    const outcome = actualOutcome(row.flight.actual_delay_min);
    row.status.textContent = outcome.late === null ? "No departure recorded" : outcome.text.replace(/ \(.*\)$/, "");
    if (outcome.late) row.status.classList.add("status-late");
  }

  function riskCell(row: Row, state: BoardState): void {
    if (state === "early") {
      row.risk.replaceChildren(h("span", { class: "muted risk-later", text: `at ${clockText(riskAvailableAt(row.flight.time))}` }));
    } else {
      row.risk.replaceChildren(bandPill(row.flight.band));
    }
  }

  function refresh(scrollToNow: boolean): void {
    output.value = clockText(clock);
    output.textContent = clockText(clock);
    range.value = String(clock);
    range.setAttribute("aria-valuetext", clockText(clock));
    const next = firstUpcoming(rows.map((r) => r.flight.time), clock);
    rows.forEach((row, i) => {
      const state = boardState(row.flight.time, row.flight.actual_delay_min, clock);
      row.tr.classList.toggle("is-next", i === next);
      if (state === row.state) return;
      row.state = state;
      row.tr.dataset["state"] = state;
      riskCell(row, state);
      statusCell(row, state);
    });
    if (scrollToNow) {
      const target = rows[Math.max(0, next - 2)]?.tr;
      if (target) scroller.scrollTop = target.offsetTop - (scroller.querySelector("thead")?.offsetHeight ?? 0);
    }
    if (selected) renderSelected(false);
  }

  function setClock(minutes: number, scrollToNow = true): void {
    clock = Math.min(Math.max(minutes, CLOCK.min), CLOCK.max);
    refresh(scrollToNow);
  }

  function stop(): void {
    if (timer) window.clearInterval(timer);
    timer = 0;
    play.setAttribute("aria-pressed", "false");
    play.textContent = "▶ Play";
  }

  function start(): void {
    if (clock >= CLOCK.max) setClock(CLOCK.min);
    play.setAttribute("aria-pressed", "true");
    play.textContent = "❚❚ Pause";
    timer = window.setInterval(() => {
      if (clock >= CLOCK.max) stop();
      else setClock(clock + CLOCK.step);
    }, PLAY_STEP_MS);
  }

  play.addEventListener("click", () => (timer ? stop() : start()));
  range.addEventListener("input", () => {
    stop();
    setClock(Number(range.value));
  });

  let shownState: BoardState | null = null;

  function renderSelected(focus: boolean): void {
    const row = selected;
    if (!row || !airport) return;
    const state = boardState(row.flight.time, row.flight.actual_delay_min, clock);
    if (!focus && state === shownState && ctx.drawer.isOpen()) return;
    shownState = state;
    const f = row.flight;
    const riskAt = clockText(riskAvailableAt(f.time));
    const content = flightDetails(f, {
      airport,
      airlineName: airlineName(f.carrier),
      destinationName: airportName(f.destination),
      bands: scale.bands,
      bandChecks: scale.checks,
      state,
      riskAt,
      live: ctx.live,
      onJump: () => {
        stop();
        setClock(riskAvailableAt(f.time));
      },
    });
    if (focus || !ctx.drawer.isOpen()) ctx.drawer.open(f.flight, content, deselect);
    else ctx.drawer.update(f.flight, content);
    ctx.cockpit(state === "early" ? null : { flight: `${f.flight} → ${f.destination}`, time: f.time, risk: f.risk, band: f.band });
  }

  function deselect(): void {
    selected?.tr.classList.remove("is-selected");
    selected = null;
    shownState = null;
  }

  function select(row: Row): void {
    selected?.tr.classList.remove("is-selected");
    selected = row;
    row.tr.classList.add("is-selected");
    renderSelected(true);
  }

  function buildRows(file: DeparturesFile): void {
    rows = file.flights.map((flight) => {
      const open = h("button", {
        type: "button",
        class: "link-btn",
        text: flight.flight,
        "aria-label": `${flight.flight} to ${airportName(flight.destination)} at ${flight.time}: open details`,
      });
      const risk = h("td", { class: "risk" });
      const statusTd = h("td", { class: "status" });
      const tr = h("tr", { class: "clickable" }, [
        h("td", { class: "num time", text: flight.time }),
        h("td", {}, [open, h("small", { class: "row-airline", text: airlineName(flight.carrier) })]),
        h("td", { title: airportName(flight.destination) }, [
          h("span", { class: "dest-code", text: flight.destination }),
          airportName(flight.destination) !== flight.destination
            ? h("small", { class: "dest-name", text: airportName(flight.destination) })
            : null,
        ]),
        h("td", { class: "col-airline", text: airlineName(flight.carrier) }),
        risk,
        statusTd,
      ]);
      const row: Row = { flight, tr, risk, status: statusTd, state: null };
      open.addEventListener("click", () => select(row));
      tr.addEventListener("click", (event) => {
        if (event.target !== open) select(row);
      });
      return row;
    });
    body.replaceChildren(...rows.map((r) => r.tr));
  }

  function renderTabs(active: AirportCode): void {
    tabs.replaceChildren(
      ...AIRPORT_CODES.map((code) =>
        h("a", { class: "tab", href: routeHash("departures", code), "aria-current": code === active ? "page" : undefined }, [
          h("strong", { text: code }),
          h("span", { text: AIRPORT_SHORT[code] }),
        ]),
      ),
    );
  }

  async function show(route: Route): Promise<void> {
    const wanted = route.airport ?? "JFK";
    renderTabs(wanted);
    if (wanted === airport && rows.length) {
      refresh(false);
      return;
    }
    const current = ++token;
    stop();
    airport = null;
    deselect();
    ctx.drawer.close();
    rows = [];
    body.replaceChildren();
    status.replaceChildren(loading());
    try {
      const [file, loadedNames, about] = await Promise.all([ctx.data.departures(wanted), ctx.data.names(), aboutOrNull(ctx)]);
      if (current !== token) return;
      names = loadedNames;
      scale = riskScale(about);
      airport = wanted;
      const name = about?.airports.find((a) => a.code === wanted)?.name ?? AIRPORT_SHORT[wanted];
      title.textContent = `Departures · ${name}`;
      date.textContent = file.label;
      status.replaceChildren();
      buildRows(file);
      refresh(true);
      title.focus({ preventScroll: true });
    } catch (err) {
      if (current !== token) return;
      status.replaceChildren(failure(err, () => void show(route)));
    }
  }

  return {
    show(route) {
      void show(route);
    },
    leave() {
      stop();
      deselect();
    },
  };
}
