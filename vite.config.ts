import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Load the repo-root .env / .env.local so PORT, BACKEND_PORT and VITE_* are
// read from the same files the backend uses, no matter where Vite is started.
// Existing process env wins; .env.local overrides .env.
const ROOT = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(ROOT, ".env") });
dotenv.config({ path: path.join(ROOT, ".env.local"), override: true });

// Sypher on TanStack Start (migration branch).
//
// The Start plugin powers SSR + server functions + the Nitro dev server.
// While the API is being ported from Express to Nitro, the dev proxy below
// still forwards /api + /ws to the legacy Express backend (server/index.mjs
// on PORT+1) so the app stays runnable at every stage of the migration.
//
// Port rule (mirrors server/index.mjs):
//   BACKEND_PORT set      -> that port
//   PORT set (dev)        -> PORT (Vite) and PORT + 1 (backend)
//   neither set (local)   -> vite on 3000, backend on 3001
const port = Number(process.env.PORT) || 3000;
const backendPort =
  Number(process.env.BACKEND_PORT) || (process.env.PORT ? port + 1 : 3001);

console.log(
  `[sypher] vite on :${port} · proxying /api + /ws -> 127.0.0.1:${backendPort} (legacy Express, until the Nitro port lands)`,
);

export default defineConfig({
  server: {
    host: "0.0.0.0",
    port,
    // Allow tunnel hostnames (Cloudflare quick tunnels use *.trycloudflare.com,
    // named tunnels use your own domain). Vite 7 rejects unknown Host headers.
    allowedHosts: true,
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${backendPort}`,
        changeOrigin: true,
      },
      "/ws": {
        target: `ws://127.0.0.1:${backendPort}`,
        ws: true,
      },
    },
  },
  plugins: [
    // start's plugin must come BEFORE react's
    tanstackStart(),
    viteReact(),
  ],
});
