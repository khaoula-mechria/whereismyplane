// Réglages du site (connexion à l'API et affichage). La clé d'API est saisie par l'utilisateur et gardée en
// `sessionStorage` (effacée à la fermeture de l'onglet) ; elle n'est jamais écrite en dur,
// jamais journalisée. Seule exception à « jamais dans une URL » : le lien de démo
// `https://…/#key=<clé>` (ADR-0022). L'ancre n'est jamais envoyée au serveur ; la clé est lue au
// démarrage puis aussitôt effacée de l'adresse. Elle limite l'abus, elle n'authentifie pas un
// utilisateur (D-05).

export interface Settings {
  /** Base de l'API ; vide = même origine (appels relatifs `/v1/...`). */
  baseUrl: string;
  apiKey: string;
  /** Pas de vol de caméra, en plus de `prefers-reduced-motion`. */
  reduceMotion: boolean;
  /** Désactive la scène 3D (appareils modestes). */
  disable3d: boolean;
}

/** Même nom que la console de test : une clé saisie dans l'une sert à l'autre (même origine). */
export const KEY_STORAGE = "aeropulse-key";
export const PREFS_STORAGE = "aeropulse-prefs";

export const DEFAULT_SETTINGS: Settings = {
  baseUrl: "",
  apiKey: "",
  reduceMotion: false,
  disable3d: false,
};

export class InvalidBaseUrlError extends Error {}

/** Ancre d'un lien de démo : `#key=<clé>` (clé générée par API Gateway : lettres et chiffres). */
const DEMO_HASH = /^#key=([A-Za-z0-9]{20,128})$/;

/**
 * Lien de démo : la clé si l'ancre est `#key=<clé>` valide, `null` sinon. `isDemoHash` dit s'il
 * faut effacer l'ancre (même une clé mal formée ne doit pas rester dans la barre d'adresse).
 */
export function keyFromHash(hash: string): string | null {
  return DEMO_HASH.exec(hash)?.[1] ?? null;
}

export function isDemoHash(hash: string): boolean {
  return hash.startsWith("#key=");
}

/**
 * Normalise l'URL de base : vide (même origine) ou URL http(s) sans identifiants, sans requête,
 * sans fragment ; le `/` final et un éventuel suffixe `/v1` sont retirés.
 */
export function normalizeBaseUrl(input: string): string {
  const raw = input.trim();
  if (raw === "") return "";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new InvalidBaseUrlError("Not a valid address, e.g. https://example.cloudfront.net");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new InvalidBaseUrlError("Only http and https addresses are accepted");
  }
  if (url.username || url.password) {
    throw new InvalidBaseUrlError("The address must not contain a user name or password");
  }
  if (url.search || url.hash) {
    throw new InvalidBaseUrlError("The address must not contain ? or #");
  }
  let path = url.pathname.replace(/\/+$/, "");
  if (path.endsWith("/v1")) path = path.slice(0, -3);
  return `${url.origin}${path}`;
}

/** Accès au stockage protégé : navigation privée, stockage bloqué, absence de `window`. */
function safeGet(storage: Storage | null, key: string): string | null {
  try {
    return storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSet(storage: Storage | null, key: string, value: string | null): void {
  try {
    if (!storage) return;
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  } catch {
    /* stockage indisponible : le réglage vaut pour la page en cours seulement */
  }
}

type Listener = (settings: Settings) => void;

export class SettingsStore {
  private current: Settings;
  private readonly listeners = new Set<Listener>();

  constructor(private readonly storage: Storage | null) {
    this.current = { ...DEFAULT_SETTINGS, ...this.readPrefs() };
    this.current.apiKey = safeGet(storage, KEY_STORAGE) ?? "";
  }

  get(): Settings {
    return { ...this.current };
  }

  hasKey(): boolean {
    return this.current.apiKey.trim() !== "";
  }

  update(patch: Partial<Settings>): Settings {
    const next = { ...this.current, ...patch };
    if (patch.baseUrl !== undefined) next.baseUrl = normalizeBaseUrl(patch.baseUrl);
    if (patch.apiKey !== undefined) next.apiKey = patch.apiKey.trim();
    this.current = next;
    safeSet(this.storage, KEY_STORAGE, next.apiKey === "" ? null : next.apiKey);
    const { apiKey: _omit, ...prefs } = next;
    safeSet(this.storage, PREFS_STORAGE, JSON.stringify(prefs));
    for (const listener of this.listeners) listener(this.get());
    return this.get();
  }

  clearKey(): Settings {
    return this.update({ apiKey: "" });
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private readPrefs(): Partial<Settings> {
    const raw = safeGet(this.storage, PREFS_STORAGE);
    if (!raw) return {};
    try {
      const data: unknown = JSON.parse(raw);
      if (typeof data !== "object" || data === null) return {};
      const d = data as Record<string, unknown>;
      const prefs: Partial<Settings> = {};
      if (typeof d["baseUrl"] === "string") {
        try {
          prefs.baseUrl = normalizeBaseUrl(d["baseUrl"]);
        } catch {
          /* valeur stockée invalide : ignorée */
        }
      }
      if (typeof d["reduceMotion"] === "boolean") prefs.reduceMotion = d["reduceMotion"];
      if (typeof d["disable3d"] === "boolean") prefs.disable3d = d["disable3d"];
      return prefs;
    } catch {
      return {};
    }
  }
}
