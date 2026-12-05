import { describe, expect, it } from "vitest";
import { InvalidBaseUrlError, KEY_STORAGE, PREFS_STORAGE, SettingsStore, isDemoHash, keyFromHash, normalizeBaseUrl } from "../src/api/settings";

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

class BrokenStorage extends MemoryStorage {
  override getItem(): string | null {
    throw new Error("SecurityError");
  }
  override setItem(): void {
    throw new Error("QuotaExceededError");
  }
}

describe("URL de base", () => {
  it("vide = même origine", () => {
    expect(normalizeBaseUrl("   ")).toBe("");
  });

  it("retire le / final et le suffixe /v1", () => {
    expect(normalizeBaseUrl("https://d123.cloudfront.net/")).toBe("https://d123.cloudfront.net");
    expect(normalizeBaseUrl("https://d123.cloudfront.net/v1/")).toBe("https://d123.cloudfront.net");
    expect(normalizeBaseUrl("http://localhost:3000/api")).toBe("http://localhost:3000/api");
  });

  it.each(["pas une url", "ftp://exemple.test", "https://user:mdp@exemple.test", "https://exemple.test/?k=1", "javascript:alert(1)"])(
    "refuse %s",
    (value) => {
      expect(() => normalizeBaseUrl(value)).toThrow(InvalidBaseUrlError);
    },
  );
});

describe("stockage des réglages", () => {
  it("clé en sessionStorage sous sa propre entrée, jamais dans les préférences", () => {
    const storage = new MemoryStorage();
    const store = new SettingsStore(storage);
    store.update({ apiKey: "  ma-cle  ", baseUrl: "https://exemple.test/", reduceMotion: true });
    expect(storage.getItem(KEY_STORAGE)).toBe("ma-cle");
    const prefs = storage.getItem(PREFS_STORAGE) ?? "";
    expect(prefs).not.toContain("ma-cle");
    expect(JSON.parse(prefs)).toMatchObject({ baseUrl: "https://exemple.test", reduceMotion: true });

    const reloaded = new SettingsStore(storage).get();
    expect(reloaded).toMatchObject({ apiKey: "ma-cle", baseUrl: "https://exemple.test", reduceMotion: true });
  });

  it("effacer la clé supprime l'entrée", () => {
    const storage = new MemoryStorage();
    const store = new SettingsStore(storage);
    store.update({ apiKey: "cle" });
    store.clearKey();
    expect(storage.getItem(KEY_STORAGE)).toBeNull();
    expect(store.hasKey()).toBe(false);
  });

  it("ignore des préférences stockées corrompues", () => {
    const storage = new MemoryStorage();
    storage.setItem(PREFS_STORAGE, "{pas du json");
    expect(new SettingsStore(storage).get().baseUrl).toBe("");
    storage.setItem(PREFS_STORAGE, JSON.stringify({ baseUrl: "ftp://x", disable3d: "oui" }));
    expect(new SettingsStore(storage).get()).toMatchObject({ baseUrl: "", disable3d: false });
  });

  it("stockage indisponible (navigation privée) : aucun plantage", () => {
    const store = new SettingsStore(new BrokenStorage());
    expect(() => store.update({ apiKey: "cle" })).not.toThrow();
    expect(store.get().apiKey).toBe("cle");
    expect(new SettingsStore(null).get().apiKey).toBe("");
  });

  it("notifie les abonnés", () => {
    const store = new SettingsStore(new MemoryStorage());
    const seen: boolean[] = [];
    store.subscribe((s) => seen.push(s.disable3d));
    store.update({ disable3d: true });
    expect(seen).toEqual([true]);
  });
});

describe("lien de démo #key=<clé> (ADR-0022)", () => {
  it("lit une clé de lettres et de chiffres, rien d'autre", () => {
    expect(keyFromHash("#key=AbCdEf0123456789XyZ0123")).toBe("AbCdEf0123456789XyZ0123");
    expect(keyFromHash("#/home")).toBeNull();
    expect(keyFromHash("#key=short")).toBeNull();
    expect(keyFromHash("#key=abc<script>0123456789012345")).toBeNull();
    expect(keyFromHash("#key=AbCdEf0123456789XyZ0123&x=1")).toBeNull();
  });

  it("toute ancre #key=… est à effacer, même mal formée", () => {
    expect(isDemoHash("#key=short")).toBe(true);
    expect(isDemoHash("#/airports/JFK")).toBe(false);
  });
});
