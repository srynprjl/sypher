import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Freebuff injects PORT for the preview; the Express backend (server/index.mjs)
// listens on BACKEND_PORT if set, otherwise on PORT + 1 in dev. Vite proxies to
// whichever port the backend actually chose.
const port = Number(process.env.PORT) || 5173;
const backendPort = Number(process.env.BACKEND_PORT) || port + 1;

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
