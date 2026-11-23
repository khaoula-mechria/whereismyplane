// Graphiques en HTML/CSS : colonnes par heure, barres horizontales (compagnies, destinations) et
// jauge de risque. Une seule série par graphique (le titre la nomme : pas de légende), valeurs
// lisibles sans couleur, infobulle au survol ET au focus clavier. Les dimensions sont posées
// via le CSSOM (`style.setProperty`), compatible avec une CSP stricte.

import type { Band, GroupRow, HourRow } from "../data/types";
import { h } from "./dom";
import { BAND_LABEL, formatAvgDelay, formatInt, formatPct } from "./format";

function tooltipLines(row: HourRow | GroupRow, title: string): string[] {
  if (row.delay_rate === null) return [title, `${formatInt(row.scored)} flights: too few to measure`];
  return [
    title,
    `${formatPct(row.delay_rate)} left 15+ min late`,
    `${formatInt(row.scored)} flights · average delay ${formatAvgDelay(row.avg_delay_min)}`,
  ];
}

function attachTooltip(figure: HTMLElement, target: HTMLElement, lines: string[]): void {
  const show = (): void => {
    let tip = figure.querySelector<HTMLElement>(".chart-tip");
    if (!tip) {
      tip = h("div", { class: "chart-tip", role: "presentation" });
      figure.append(tip);
    }
    tip.replaceChildren(...lines.map((line, i) => h(i === 0 ? "strong" : "span", { text: line })));
    tip.hidden = false;
    const fig = figure.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    const left = Math.min(Math.max(box.left - fig.left + box.width / 2, 90), fig.width - 90);
    tip.style.setProperty("left", `${left}px`);
    tip.style.setProperty("top", `${box.top - fig.top}px`);
  };
  const hide = (): void => {
    const tip = figure.querySelector<HTMLElement>(".chart-tip");
    if (tip) tip.hidden = true;
  };
  target.addEventListener("pointerenter", show);
  target.addEventListener("pointerleave", hide);
  target.addEventListener("focus", show);
  target.addEventListener("blur", hide);
}

/** Taux de retard par heure de départ : une colonne par heure, le pic étiqueté directement. */
export function hourChart(rows: readonly HourRow[]): HTMLElement {
  const max = Math.max(0.01, ...rows.map((r) => r.delay_rate ?? 0));
  const peak = rows.reduce<HourRow | null>((best, r) => (r.delay_rate !== null && (!best || r.delay_rate > (best.delay_rate ?? 0)) ? r : best), null);
  const figure = h("figure", { class: "chart hour-chart" });
  const plot = h("div", { class: "columns", role: "list" });
  for (const row of rows) {
    const label = `${String(row.hour).padStart(2, "0")}:00`;
    const masked = row.delay_rate === null;
    const bar = h("span", { class: masked ? "col-bar masked" : "col-bar" });
    const track = h("span", { class: "col-track" }, [
      row === peak ? h("span", { class: "col-peak", text: formatPct(row.delay_rate) }) : null,
      bar,
    ]);
    // Hauteur posée sur la piste : la barre et l'étiquette du pic la lisent toutes deux.
    if (!masked) track.style.setProperty("--h", `${Math.max(2, ((row.delay_rate ?? 0) / max) * 100)}%`);
    const col = h("div", {
      class: "col",
      role: "listitem",
      tabindex: "0",
      "aria-label": `${label}: ${masked ? "too few flights" : `${formatPct(row.delay_rate)} late, ${formatInt(row.scored)} flights`}`,
    }, [
      track,
      h("span", { class: row.hour % 3 === 0 ? "col-label" : "col-label minor", text: String(row.hour).padStart(2, "0") }),
    ]);
    attachTooltip(figure, col, tooltipLines(row, `Around ${label}`));
    plot.append(col);
  }
  figure.append(plot, h("figcaption", { class: "chart-caption", text: "Share of flights leaving 15+ min late, by scheduled hour of departure." }));
  return figure;
}

export interface BarListOptions {
  /** Ligne cliquable (bouton) : ouvre le détail du groupe. */
  onSelect?: (row: GroupRow) => void;
  caption: string;
}

/** Barres horizontales triées : nom, barre, taux et nombre de vols écrits en clair. */
export function barList(rows: readonly GroupRow[], options: BarListOptions): HTMLElement {
  const max = Math.max(0.01, ...rows.map((r) => r.delay_rate ?? 0));
  const figure = h("figure", { class: "chart" });
  const list = h("ul", { class: "bars", role: "list" });
  for (const row of rows) {
    const masked = row.delay_rate === null;
    const fill = h("span", { class: masked ? "bar-fill masked" : "bar-fill" });
    if (!masked) fill.style.setProperty("--w", `${Math.max(1.5, ((row.delay_rate ?? 0) / max) * 100)}%`);
    const name = row.name && row.name !== row.code ? row.name : row.code;
    const content = [
      h("span", { class: "bar-label" }, [h("span", { class: "bar-name", text: name }), h("span", { class: "bar-code", text: row.code })]),
      h("span", { class: "bar-track" }, [fill]),
      h("span", { class: "bar-value" }, [
        h("strong", { text: masked ? "–" : formatPct(row.delay_rate) }),
        h("small", { text: `${formatInt(row.scored)} flights` }),
      ]),
      options.onSelect ? h("span", { class: "bar-go", "aria-hidden": "true", text: "›" }) : null,
    ];
    const lines = tooltipLines(row, name);
    let target: HTMLElement;
    if (options.onSelect) {
      const select = options.onSelect;
      target = h("button", { type: "button", class: "bar-row", "aria-label": `${name}: ${lines.slice(1).join(", ")}. Open details.` }, content);
      target.addEventListener("click", () => select(row));
    } else {
      target = h("div", { class: "bar-row", tabindex: "0", "aria-label": `${name}: ${lines.slice(1).join(", ")}` }, content);
    }
    attachTooltip(figure, target, lines);
    list.append(h("li", {}, [target]));
  }
  figure.append(list, h("figcaption", { class: "chart-caption", text: options.caption }));
  return figure;
}

/** Jauge du risque : trois zones (Low, Medium, High) et un repère à la valeur du vol. */
export function riskGauge(risk: number, band: Band, bands: { lowBelow: number; highFrom: number }): HTMLElement {
  const clamp = (x: number): number => Math.min(100, Math.max(0, x * 100));
  const track = h("span", { class: "gauge-track" }, [
    h("span", { class: "gauge-zone zone-low" }),
    h("span", { class: "gauge-zone zone-medium" }),
    h("span", { class: "gauge-zone zone-high" }),
  ]);
  track.style.setProperty("--low", `${clamp(bands.lowBelow)}%`);
  track.style.setProperty("--high", `${clamp(bands.highFrom)}%`);
  const marker = h("span", { class: `gauge-marker band-${band}` });
  marker.style.setProperty("--x", `${clamp(risk)}%`);
  track.append(marker);
  const tick = (x: number): HTMLElement => {
    const el = h("span", { class: "gauge-tick", text: formatPct(x) });
    el.style.setProperty("--x", `${clamp(x)}%`);
    return el;
  };
  const scale = h("span", { class: "gauge-scale", "aria-hidden": "true" }, [
    h("span", { text: "0%" }),
    tick(bands.lowBelow),
    tick(bands.highFrom),
    h("span", { class: "gauge-end", text: "100%" }),
  ]);
  return h("div", {
    class: "gauge",
    role: "img",
    "aria-label": `${BAND_LABEL[band]} risk: ${formatPct(risk)} chance of leaving 15+ min late. Low is below ${formatPct(bands.lowBelow)}, high from ${formatPct(bands.highFrom)}.`,
  }, [track, scale]);
}

/** Pastille de bande : point coloré + mot (la couleur n'est jamais seule). */
export function bandPill(band: Band): HTMLElement {
  return h("span", { class: `band band-${band}` }, [h("span", { class: "band-dot", "aria-hidden": "true" }), BAND_LABEL[band]]);
}
