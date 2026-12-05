// Point d'entrée : réglages, données, pages (routeur par ancre) et scène 3D. La scène est chargée
// à part et reste facultative : sans WebGL ou désactivée, toutes les pages fonctionnent.
// Changer de page fait voler la caméra vers l'endroit de l'avion associé à la page.

import { createApiClient } from "./api/client";
import { createLiveCheck } from "./api/live";
import { SettingsStore, isDemoHash, keyFromHash } from "./api/settings";
import type { Settings } from "./api/settings";
import type { AppContext, Page } from "./app";
import { SITE_DATA_BASE } from "./config";
import { createSiteData } from "./data/site";
import { createAirportsPage } from "./pages/airports";
import { createAssistantPage } from "./pages/assistant";
import { createDeparturesPage } from "./pages/departures";
import { createMyFlightPage } from "./pages/my-flight";
import { PAGES, parseRoute } from "./router";
import type { PageId } from "./router";
import type { CockpitDisplay, SceneHandle } from "./scene/index";
import { PAGE_STOP } from "./tour/stops";
import { byId } from "./ui/dom";
import { createDrawer } from "./ui/drawer";
import { initSettingsDialog } from "./ui/settings-dialog";

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

const settings = new SettingsStore(sessionStore());
const fetchImpl: typeof fetch = (input, init) => window.fetch(input, init);
const api = createApiClient({ fetchImpl, settings: () => settings.get() });
const live = createLiveCheck({ api, hasKey: () => settings.hasKey() });
const data = createSiteData({ fetchImpl, base: SITE_DATA_BASE, apiKey: () => settings.get().apiKey });
const drawer = createDrawer();

// --- Scène 3D (facultative) ---
const canvas = byId("scene", HTMLCanvasElement);
const fallback = byId("scene-fallback", HTMLDivElement);
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
let scene: SceneHandle | null = null;
let sceneLoading = false;
let lastDisplay: CockpitDisplay | null = null;
let currentPage: PageId | null = null;

const reducedMotion = (): boolean => motionQuery.matches || settings.get().reduceMotion;

function showFallback(): void {
  canvas.hidden = true;
  fallback.hidden = false;
}

async function startScene(): Promise<void> {
  if (scene || sceneLoading) return;
  sceneLoading = true;
  try {
    const mod = await import("./scene/index");
    canvas.hidden = false;
    scene = mod.createScene(canvas, { reducedMotion: reducedMotion() });
    fallback.hidden = true;
    scene.goTo(PAGE_STOP[currentPage ?? "home"], false);
    scene.setCockpitDisplay(lastDisplay);
  } catch {
    scene = null;
    showFallback();
  } finally {
    sceneLoading = false;
  }
}

function applyPrefs(s: Settings): void {
  document.documentElement.classList.toggle("reduce-motion", reducedMotion());
  scene?.setReducedMotion(reducedMotion());
  if (s.disable3d) {
    scene?.dispose();
    scene = null;
    showFallback();
  } else {
    void startScene();
  }
}

// --- Pages et routeur ---
const ctx: AppContext = {
  data,
  api,
  live,
  settings,
  drawer,
  cockpit(info) {
    lastDisplay = info;
    scene?.setCockpitDisplay(info);
  },
  navigate(hash, replace = false) {
    if (hash === window.location.hash) return;
    if (replace) {
      history.replaceState(null, "", hash);
      route();
    } else {
      window.location.hash = hash;
    }
  },
};

const pages: Record<PageId, Page | null> = {
  home: null,
  flight: createMyFlightPage(ctx),
  airports: createAirportsPage(ctx),
  departures: createDeparturesPage(ctx),
  assistant: createAssistantPage(ctx),
};

const TITLES: Record<PageId, string> = {
  home: "AeroPulse — Will your flight leave on time?",
  flight: "My flight — AeroPulse",
  airports: "Airports — AeroPulse",
  departures: "Departures — AeroPulse",
  assistant: "Assistant — AeroPulse",
};

function route(): void {
  const next = parseRoute(window.location.hash);
  if (next.page !== currentPage) {
    if (currentPage) pages[currentPage]?.leave?.();
    drawer.close();
    for (const id of PAGES) {
      const section = document.getElementById(`page-${id}`);
      if (section) section.hidden = id !== next.page;
    }
    for (const link of document.querySelectorAll<HTMLAnchorElement>("a[data-nav]")) {
      if (link.dataset["nav"] === next.page) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    document.body.dataset["page"] = next.page;
    document.title = TITLES[next.page];
    // Premier affichage : la caméra est déjà en place ; ensuite, elle vole d'un arrêt à l'autre.
    scene?.goTo(PAGE_STOP[next.page], currentPage !== null);
    const first = currentPage === null;
    currentPage = next.page;
    window.scrollTo({ top: 0 });
    if (next.page === "home" && !first) byId("home-title", HTMLHeadingElement).focus({ preventScroll: true });
  }
  pages[next.page]?.show(next);
}

window.addEventListener("hashchange", route);

// --- Paramètres ---
const settingsDialog = initSettingsDialog(ctx);
byId("btn-settings", HTMLButtonElement).addEventListener("click", () => settingsDialog.open("settings"));
byId("btn-about", HTMLButtonElement).addEventListener("click", () => settingsDialog.open("about"));

// --- Regard libre : glisser à la souris sur la vue 3D, double-clic pour recentrer ---
let drag: { id: number; x: number; y: number } | null = null;
canvas.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "touch" || event.button !== 0) return;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
  canvas.classList.add("dragging");
});
canvas.addEventListener("pointermove", (event) => {
  if (!drag || event.pointerId !== drag.id) return;
  scene?.look(-(event.clientX - drag.x) * 0.004, -(event.clientY - drag.y) * 0.004);
  drag.x = event.clientX;
  drag.y = event.clientY;
});
const endDrag = (event: PointerEvent): void => {
  if (drag && event.pointerId === drag.id) {
    drag = null;
    canvas.classList.remove("dragging");
  }
};
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("dblclick", () => scene?.recenter());

// --- Démarrage ---
// Lien de démo `#key=<clé>` (ADR-0022) : la clé passe dans l'onglet (sessionStorage) et l'ancre
// est aussitôt remplacée, pour qu'elle ne reste ni dans la barre d'adresse ni dans l'historique.
if (isDemoHash(window.location.hash)) {
  const demoKey = keyFromHash(window.location.hash);
  if (demoKey) settings.update({ apiKey: demoKey });
  history.replaceState(null, "", "#/home");
}
motionQuery.addEventListener("change", () => applyPrefs(settings.get()));
settings.subscribe(applyPrefs);
if (!window.location.hash) history.replaceState(null, "", "#/home");
route();
applyPrefs(settings.get());
