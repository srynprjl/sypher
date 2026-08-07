// Nefonym server entry — Express API + WebSocket hub.
// Port resolution:
//   BACKEND_PORT set       -> that port
//   NODE_ENV=production    -> PORT (cPanel / host injects it) or 3001
//   otherwise (dev)        -> PORT + 1 (Vite takes PORT and proxies /api + /ws here)
import "dotenv/config";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { initDb, getMode, countAdmins, findAdmin, createAdmin } from "./db.mjs";
import { hashPassword } from "./auth.mjs";
import { createRoutes } from "./routes.mjs";
import { createHub } from "./ws.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

await initDb();

// Bootstrap admin account from env (only when the admin table is empty).
if (process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) {
  const existing = await findAdmin(process.env.ADMIN_USERNAME);
  if (!existing) {
    await createAdmin({
      username: String(process.env.ADMIN_USERNAME).trim(),
      password_hash: await hashPassword(process.env.ADMIN_PASSWORD),
    });
    console.log(`[auth] Bootstrap admin "${process.env.ADMIN_USERNAME}" created`);
  }
} else {
  console.warn("[auth] ADMIN_USERNAME / ADMIN_PASSWORD not set — no admin can log in yet.");
}
const adminCount = await countAdmins();
if (adminCount === 0) {
  console.warn("[auth] No admin accounts exist. Set ADMIN_USERNAME + ADMIN_PASSWORD and restart.");
}

const app = express();
app.set("trust proxy", 1); // correct client IP behind proxies (cPanel / reverse proxy)
app.disable("x-powered-by");
app.use(
  helmet({
    contentSecurityPolicy: false, // API responses only; the SPA is served with same-origin assets
  })
);
app.use(express.json({ limit: "32kb" }));
app.use(cookieParser());

const server = http.createServer(app);
const hub = createHub(server);
app.use("/api", createRoutes(hub));

// Production: serve the built frontend from dist/.
const dist = path.join(__dirname, "..", "dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api|ws).*/, (req, res) => {
    res.sendFile(path.join(dist, "index.html"));
  });
} else {
  app.get("/", (req, res) => {
    res
      .status(200)
      .type("text/plain")
      .send("Nefonym API is running. Frontend is served by the Vite dev server in development.");
  });
}

// 404 + error handling for the API
app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ error: status >= 500 ? "Internal server error" : err.message });
});

function resolvePort() {
  if (process.env.BACKEND_PORT) return Number(process.env.BACKEND_PORT);
  if (process.env.NODE_ENV === "production") return Number(process.env.PORT) || 3001;
  return Number(process.env.PORT) ? Number(process.env.PORT) + 1 : 3001;
}

const port = resolvePort();
server.listen(port, "0.0.0.0", () => {
  console.log(`[nefonym] API + WebSocket listening on 0.0.0.0:${port} (db: ${getMode()})`);
});

const shutdown = () => {
  console.log("[nefonym] shutting down…");
  hub.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
