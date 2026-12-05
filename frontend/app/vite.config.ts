// Configuration Vite + Vitest (non vérifiée par `tsc` : fichier exécuté par Vite lui-même).
//
// Données du site : `scripts/export_site_data.py` écrit `data/site/*.json` (non versionné). Le
// serveur de développement et `vite preview` les servent sous `/site-data/` par un middleware ;
// ils ne sont JAMAIS copiés dans `dist/` (licence, option a : pas de données vol par vol dans un
// build public). Déployés, ils sont servis par `GET /v1/site/{file}`, derrière la clé d'API
// (ADR-0022) : `__SITE_DATA_BASE__` vaut `v1/site` au build, `site-data` en développement.
//
// `AEROPULSE_API_PROXY` (variable d'environnement ou `.env.local`, jamais versionnée) peut désigner
// une API déployée : `/v1/*` est alors relayé par le serveur de développement (pas de CORS à ouvrir).
import { createReadStream, existsSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const DATA_DIR = fileURLToPath(new URL("../../data/site/", import.meta.url));
/** Liste blanche des fichiers servis (aucun chemin arbitraire). */
const DATA_FILE = /^\/site-data\/((?:airports|names|about|assistant)|(?:flights|departures)-(?:JFK|EWR|LGA))\.json$/;

function serveSiteData(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const path = (req.url ?? "").split("?")[0] ?? "";
  const match = DATA_FILE.exec(path);
  if (!match) return next();
  const file = join(DATA_DIR, `${match[1]}.json`);
  res.setHeader("Cache-Control", "no-store");
  if (!existsSync(file)) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: { code: "not_found", message: "run: uv run python scripts/export_site_data.py" } }));
    return;
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  createReadStream(file).pipe(res);
}

function siteData(): Plugin {
  return {
    name: "aeropulse-site-data",
    configureServer(server) {
      server.middlewares.use(serveSiteData);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveSiteData);
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, ".", "");
  const target = env.AEROPULSE_API_PROXY?.trim();
  return {
    base: "./",
    plugins: [siteData()],
    define: { __SITE_DATA_BASE__: JSON.stringify(command === "build" ? "v1/site" : "site-data") },
    server: target ? { proxy: { "/v1": { target, changeOrigin: true, secure: true } } } : {},
    build: {
      target: "es2022",
      sourcemap: false,
      // Three.js pèse ~600 Ko minifié : chargé à part (import dynamique), sans bloquer les pages.
      chunkSizeWarningLimit: 800,
    },
    test: {
      environment: "node",
      include: ["tests/**/*.test.ts"],
    },
  };
});
