import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Mirrors the backend's port resolution in server/index.mjs exactly:
//   BACKEND_PORT set      -> that port
//   PORT set (dev)        -> PORT + 1 (Vite takes PORT, backend takes PORT+1)
//   neither set (local)   -> vite on 5173, backend on 3001
const port = Number(process.env.PORT) || 5173;
const backendPort = Number(process.env.BACKEND_PORT) || (process.env.PORT ? port + 1 : 3001);

console.log(`[nefonym] vite on :${port} · proxying /api + /ws -> 127.0.0.1:${backendPort}`);

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port,
    hmr: false,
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
});
