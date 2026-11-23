// Petits utilitaires DOM. Toute donnée venant de l'API est insérée avec `textContent`
// (jamais `innerHTML`) : une réponse ne peut pas injecter de balisage.

type Child = Node | string | null | undefined | false;

export interface Attrs {
  class?: string;
  id?: string;
  role?: string;
  text?: string;
  hidden?: boolean;
  [attr: string]: string | boolean | undefined;
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  children: Child[] = [],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (name === "text") el.textContent = String(value);
    else if (name === "class") el.className = String(value);
    else if (name === "hidden") el.hidden = Boolean(value);
    else el.setAttribute(name, value === true ? "" : String(value));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child);
  }
  return el;
}

const SVG_NS = "http://www.w3.org/2000/svg";

export function svg(tag: string, attrs: Record<string, string | number> = {}): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  return el;
}

/** Icône simple (cercle validé, triangle d'alerte, info) : la couleur n'est jamais seule porteuse. */
export function icon(kind: "ok" | "warn" | "info" | "error"): SVGElement {
  const root = svg("svg", { viewBox: "0 0 16 16", width: 16, height: 16, "aria-hidden": "true", class: `icon icon-${kind}` });
  if (kind === "ok") {
    root.append(svg("circle", { cx: 8, cy: 8, r: 7, fill: "none", stroke: "currentColor", "stroke-width": 1.6 }));
    root.append(svg("path", { d: "M4.6 8.3l2.2 2.2 4.6-4.8", fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" }));
  } else if (kind === "warn") {
    root.append(svg("path", { d: "M8 1.6l6.6 12.2H1.4z", fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linejoin": "round" }));
    root.append(svg("path", { d: "M8 6v3.6M8 11.4v.4", stroke: "currentColor", "stroke-width": 1.7, "stroke-linecap": "round" }));
  } else if (kind === "error") {
    root.append(svg("circle", { cx: 8, cy: 8, r: 7, fill: "none", stroke: "currentColor", "stroke-width": 1.6 }));
    root.append(svg("path", { d: "M5.5 5.5l5 5M10.5 5.5l-5 5", stroke: "currentColor", "stroke-width": 1.7, "stroke-linecap": "round" }));
  } else {
    root.append(svg("circle", { cx: 8, cy: 8, r: 7, fill: "none", stroke: "currentColor", "stroke-width": 1.6 }));
    root.append(svg("path", { d: "M8 7.2v4.2M8 4.6v.4", stroke: "currentColor", "stroke-width": 1.7, "stroke-linecap": "round" }));
  }
  return root;
}

export function byId<T extends HTMLElement>(id: string, ctor: { new (): T; prototype: T }): T {
  const el = document.getElementById(id);
  if (!(el instanceof ctor)) throw new Error(`élément #${id} introuvable ou de mauvais type`);
  return el;
}

export function clear(el: Element): void {
  el.replaceChildren();
}
