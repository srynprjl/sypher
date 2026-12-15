// Sypher server entry — Express API + WebSocket hub.
// Port resolution:
//   BACKEND_PORT set       -> that port
//   NODE_ENV=production    -> PORT (cPanel / host injects it) or 3001
//   otherwise (dev)        -> PORT + 1 (Vite takes PORT and proxies /api + /ws here)
import dotenv from "dotenv";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { initDb, getMode } from "./db/index.mjs";
import { findUser, createUser } from "./db/users.mjs";
import { hashPassword } from "./auth.mjs";
import { createRoutes } from "./routes/index.mjs";
import { createHub } from "./ws.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");

// Load .env, then .env.local with .env.local winning — matching Vite's
// convention and the file Freebuff's env tooling writes. Paths are relative
// to the repo root, so the server sees the files from any working directory
// (cPanel/Passenger, systemd, scripts, ...). Existing process env still wins.
dotenv.config({ path: path.join(ROOT, ".env") });
dotenv.config({ path: path.join(ROOT, ".env.local"), override: true });

await initDb();

// Bootstrap the admin as a user with role="admin" (one account system).
// The admin logs in through the normal /auth/login flow.
if (process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) {
  const name = String(process.env.ADMIN_USERNAME).trim();
  const existing = await findUser(name);
  if (!existing) {
    await createUser({
      username: name,
      password_hash: await hashPassword(process.env.ADMIN_PASSWORD),
      role: "admin",
    });
    console.log(`[auth] Bootstrap admin user "${name}" created (role: admin)`);
  } else if (existing.role !== "admin") {
    console.warn(`[auth] User "${name}" already exists but is not an admin — ADMIN_* vars ignored.`);
  }
} else {
  console.warn("[auth] ADMIN_USERNAME / ADMIN_PASSWORD not set — no admin account yet.");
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

// CORS for separate frontend hosting. CORS_ORIGIN is a comma-separated list of
// allowed frontend origins, or "*" (which disables credentialed cookies). When
// set, the admin/guest cookies also switch to SameSite=None + Secure (auth.mjs).
const corsOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const allowAllOrigins = corsOrigins.includes("*");
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (corsOrigins.length && origin && (allowAllOrigins || corsOrigins.includes(origin))) {
    res.setHeader("Access-Control-Allow-Origin", allowAllOrigins ? "*" : origin);
    if (!allowAllOrigins) res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Guest-Id, X-CSRF-Token");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
    res.setHeader("Vary", "Origin");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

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
      .send("Sypher API is running. Frontend is served by the Vite dev server in development.");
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
  if (process.env.BACKEND_PORT) return { port: Number(process.env.BACKEND_PORT), why: "BACKEND_PORT" };
  // Production is when a built frontend exists (dist/) — Passenger/cPanel injects
  // PORT and routes to it. Treating PORT+dist as production fixes the silent
  // 502 when NODE_ENV isn't set in the cPanel env UI (a very common oversight,
  // since the startup file is server/index.mjs rather than `npm start`).
  const prod =
    process.env.NODE_ENV === "production" ||
    (process.env.PORT && fs.existsSync(dist));
  if (prod) {
    return {
      port: Number(process.env.PORT) || 3001,
      why: process.env.NODE_ENV === "production" ? "NODE_ENV=production" : "PORT set + dist/ present",
    };
  }
  return {
    port: Number(process.env.PORT) ? Number(process.env.PORT) + 1 : 3001,
    why: "dev (PORT+1, Vite proxies /api + /ws)",
  };
}

// If the preferred port is taken (stale process, another instance), fall back
// to the next free port instead of crashing — a crash here makes concurrently
// kill Vite too and the platform/script can loop restarting everything.
function listen(port, attemptsLeft = 5) {
  server.once("error", (err) => {
    if (err && err.code === "EADDRINUSE" && attemptsLeft > 0) {
      console.warn(`[sypher] port ${port} is already in use — trying ${port + 1} instead.`);
      listen(port + 1, attemptsLeft - 1);
    } else {
      console.error("[sypher] failed to bind a port:", err?.message || err);
      process.exit(1);
    }
  });
  server.listen(port, "0.0.0.0", () => {
    console.log(`[sypher] API + WebSocket listening on 0.0.0.0:${port} (db: ${getMode()}) [port rule: ${portWhy}]`);
  });
}

const { port: startPort, why: portWhy } = resolvePort();
listen(startPort);

const shutdown = () => {
  console.log("[sypher] shutting down…");
  hub.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
