// Fiche d'un vol : résultat réel, risque estimé à T-1h (mots, %, jauge), trois raisons, météo
// utilisée. Partagée par les pages Airports (tout est connu) et Departures (selon l'horloge).

import { formatLivePct, liveErrorText, sameEstimate } from "../api/live";
import type { LiveCheck, LiveResult } from "../api/live";
import type { BoardState } from "../data/board";
import { HORIZON_LABEL, HORIZON_TEXT } from "../config";
import type { BandCheck, FlightRecord } from "../data/types";
import { bandPill, riskGauge } from "./charts";
import { h, icon } from "./dom";
import { BAND_LABEL, BAND_WORDS, actualOutcome, formatDate, formatInt, formatPct, weatherRows } from "./format";

export interface FlightContext {
  airport: string;
  airlineName: string;
  destinationName: string;
  bands: { lowBelow: number; highFrom: number };
  /** Part réellement en retard par bande, vérifiée sur la validation (`about.json`). */
  bandChecks: readonly BandCheck[];
  /** État sur le tableau des départs ; absent = vol entièrement connu (page Airports). */
  state?: BoardState;
  /** Heure (HH:MM) à laquelle le risque devient disponible, pour l'état `early`. */
  riskAt?: string;
  onJump?: () => void;
  /** Vérification en direct par l'API (`POST /v1/predict`) ; absente = pas de bloc. */
  live?: LiveCheck;
}

export const REASONS_NOTE = "Reasons show what influenced the model, not the official cause.";

function outcomeBlock(f: FlightRecord, state: BoardState | undefined): HTMLElement | null {
  if (state === "early" || state === "estimated") return null;
  if (state === "waiting") {
    return h("p", { class: "outcome outcome-waiting" }, [icon("info"), h("span", { text: `Not left yet (scheduled ${f.time})` })]);
  }
  const outcome = actualOutcome(f.actual_delay_min);
  const kind = outcome.late === null ? "info" : outcome.late ? "warn" : "ok";
  return h("p", { class: `outcome outcome-${kind}` }, [
    icon(kind),
    h("span", {}, [h("strong", { text: "Actual: " }), outcome.text.charAt(0).toLowerCase() + outcome.text.slice(1)]),
  ]);
}

export function riskBlock(f: FlightRecord, ctx: FlightContext): HTMLElement {
  const check = ctx.bandChecks.find((b) => b.band === f.band);
  return h("section", { class: "flight-block", "aria-labelledby": `risk-${f.id}` }, [
    h("h3", { id: `risk-${f.id}`, text: `Delay risk, ${HORIZON_TEXT} before departure` }),
    h("p", { class: "risk-line" }, [
      bandPill(f.band),
      h("strong", { class: "risk-pct", text: formatPct(f.risk) }),
      h("span", { class: "muted", text: "chance of leaving 15+ min late" }),
    ]),
    h("p", { class: "risk-words", text: BAND_WORDS[f.band] }),
    riskGauge(f.risk, f.band, ctx.bands),
    check
      ? h("p", {
          class: "fine",
          text: `In our checks, ${formatPct(check.actually_late)} of flights rated ${BAND_LABEL[f.band]} actually left 15+ min late.`,
        })
      : null,
  ]);
}

function liveResult(f: FlightRecord, r: LiveResult): HTMLElement {
  const same = sameEstimate(r.probability, f.risk);
  return h("div", { class: "live-result" }, [
    h("p", { class: "risk-line" }, [
      h("strong", { class: "risk-pct", text: formatLivePct(r.probability) }),
      h("span", { class: "muted", text: `computed now by the API in ${r.ms} ms` }),
    ]),
    h("p", { class: `outcome outcome-${same ? "ok" : "info"}` }, [
      icon(same ? "ok" : "info"),
      h("span", { text: same ? "Same as the estimate above." : "Differs from the estimate above: the API serves another model version." }),
    ]),
    h("p", { class: "fine", text: `Model ${r.model}` }),
  ]);
}

/** Bloc « Live check » : l'API recalcule le risque de ce vol, à la demande (bouton). */
export function liveBlock(f: FlightRecord, live: LiveCheck): HTMLElement {
  const block = h("section", { class: "flight-block live-check", "aria-labelledby": `live-${f.id}` }, [
    h("h3", { id: `live-${f.id}`, text: "Live check" }),
  ]);
  if (!live.available()) {
    block.append(h("p", { class: "fine", text: "Add the API key in ⚙ Settings to have the AeroPulse API recompute this estimate now." }));
    return block;
  }
  const out = h("div", { role: "status" });
  const cached = live.cached(f.id);
  if (cached) out.append(liveResult(f, cached));
  const btn = h("button", { type: "button", class: "btn small", text: cached ? "Recompute again" : "Recompute with the API" });
  btn.addEventListener("click", () => {
    btn.disabled = true;
    out.replaceChildren(h("p", { class: "muted", text: "Asking the AeroPulse API…" }));
    live
      .run(f.id)
      .then(
        (r) => {
          out.replaceChildren(liveResult(f, r));
          btn.textContent = "Recompute again";
        },
        (err: unknown) => out.replaceChildren(h("p", { class: "msg-error" }, [icon("error"), h("span", { text: liveErrorText(err) })])),
      )
      .finally(() => {
        btn.disabled = false;
      });
  });
  block.append(h("p", { class: "fine", text: `The model runs again on AWS with the same inputs, known ${HORIZON_TEXT} before departure.` }), btn, out);
  return block;
}

export function reasonsBlock(f: FlightRecord): HTMLElement {
  return h("section", { class: "flight-block", "aria-labelledby": `why-${f.id}` }, [
    h("h3", { id: `why-${f.id}`, text: "Top 3 reasons" }),
    h(
      "ul",
      { class: "reasons" },
      f.reasons.map((r) =>
        h("li", { class: `reason reason-${r.direction}` }, [
          h("span", { class: "reason-arrow", "aria-hidden": "true", text: r.direction === "up" ? "↑" : "↓" }),
          h("span", {}, [
            h("span", { class: "reason-text", text: r.text }),
            h("small", { text: r.direction === "up" ? "raises the risk" : "lowers the risk" }),
          ]),
        ]),
      ),
    ),
    h("p", { class: "fine", text: REASONS_NOTE }),
  ]);
}

export function weatherBlock(f: FlightRecord, airport: string): HTMLElement {
  const w = f.weather;
  const block = h("section", { class: "flight-block", "aria-labelledby": `wx-${f.id}` }, [h("h3", { id: `wx-${f.id}`, text: "Weather used" })]);
  if (w.missing) {
    block.append(h("p", { class: "muted", text: "No weather report was available: the estimate was made without it." }));
    return block;
  }
  block.append(
    h("dl", { class: "weather" }, weatherRows(w).flatMap(([label, value]) => [h("dt", { text: label }), h("dd", { text: value })])),
  );
  if (w.report_age_min !== null) {
    block.append(h("p", { class: "fine", text: `Last weather report at ${airport}, taken ${formatInt(w.report_age_min)} min before the estimate.` }));
  }
  return block;
}

export function flightDetails(f: FlightRecord, context: FlightContext): HTMLElement {
  const root = h("div", { class: "flight" });
  root.append(
    h("p", { class: "flight-route" }, [
      h("strong", { text: `${context.airport} → ${f.destination}` }),
      h("span", { class: "muted", text: context.destinationName === f.destination ? "" : ` ${context.destinationName}` }),
    ]),
    h("p", { class: "muted", text: `${context.airlineName} · ${formatDate(f.date)} · scheduled ${f.time}` }),
  );
  const outcome = outcomeBlock(f, context.state);
  if (outcome) root.append(outcome);
  if (context.state === "early") {
    const box = h("div", { class: "notice" }, [
      h("p", {}, [
        h("strong", { text: "Risk not estimated yet. " }),
        `It is estimated ${HORIZON_TEXT} before departure, at ${context.riskAt ?? HORIZON_LABEL}.`,
      ]),
    ]);
    if (context.onJump) {
      const jump = context.onJump;
      const btn = h("button", { type: "button", class: "btn small", text: `Move the clock to ${context.riskAt ?? HORIZON_LABEL}` });
      btn.addEventListener("click", jump);
      box.append(btn);
    }
    root.append(box);
    return root;
  }
  root.append(riskBlock(f, context));
  if (context.live) root.append(liveBlock(f, context.live));
  root.append(reasonsBlock(f), weatherBlock(f, context.airport));
  if (context.state === "estimated") {
    root.append(h("p", { class: "fine", text: "The actual result appears once the flight has left." }));
  }
  return root;
}
