// Production server (stage 1 of the TanStack Start migration).
//
// The Start build emits dist/server/server.js — an SSR fetch handler with no
// listener and no static-file serving. This launcher turns it into a listening
// HTTP server and completes the picture:
//   - /assets/*            → static files from dist/client
//   - /api/* and /ws       → proxied to the Express backend (spawned below on
//                            PORT+1) which owns the REST API + WebSocket hub
//   - everything else      → SSR-rendered by the Start server
//
// It spawns the Express backend as a child process so a single `npm start`
// (one supervised process) runs the whole app — cPanel/Passenger friendly.
// Stage 2 removes the proxy + the child once the Express routers and the WS hub
// are ported into the Nitro/Start server itself.
import http from "node:http";
import { spawn } from "node:child_process";
import { createReadStream, existsSync, statSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import startServer from "../dist/server/server.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

// Same env loading as the backend: repo-root .env, then .env.local (wins).
dotenv.config({ path: join(ROOT, ".env") });
dotenv.config({ path: join(ROOT, ".env.local"), override: true });

const PORT = Number(process.env.PORT) || 3000;
const CLIENT_DIR = join(ROOT, "dist", "client");
const BACKEND_PORT = PORT + 1;
const API_TARGET = `http://127.0.0.1:${BACKEND_PORT}`;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".map": "application/json",
};

// ── helpers ────────────────────────────────────────────────────────────

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

// Full-duplex passthrough to the Express backend (keeps cookies/headers + WS).
function proxy(req, res) {
  const u = new URL(API_TARGET + req.url);
  const upstream = http.request(
    { hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: req.method, headers: { ...req.headers, host: u.host } },
    (r) => {
      res.writeHead(r.statusCode || 502, r.headers);
      r.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
    res.end("proxy error");
  });
  req.pipe(upstream);
}

function serveAsset(pathname, res) {
  const file = join(CLIENT_DIR, normalize(pathname).replace(/^(\.\.[/\\])+/, ""));
  if (!file.startsWith(CLIENT_DIR) || !existsSync(file) || !statSync(file).isFile()) return false;
  res.writeHead(200, {
    "content-type": MIME[extname(file).toLowerCase()] || "application/octet-stream",
    "cache-control": "public, max-age=31536000, immutable",
  });
  createReadStream(file).pipe(res);
  return true;
}

// ── spawn the Express backend (REST + WebSocket hub) ───────────────────
const backend = spawn(process.execPath, [join(ROOT, "server", "index.mjs")], {
  env: { ...process.env, PORT: String(PORT), BACKEND_PORT: String(BACKEND_PORT), NODE_ENV: "production" },
  stdio: "inherit",
});
backend.on("exit", (code) => {
  console.error(`[prod-server] backend exited (${code}) — shutting down.`);
  process.exit(code ?? 1);
});
process.on("SIGTERM", () => backend.kill("SIGTERM"));
process.on("SIGINT", () => backend.kill("SIGINT"));

// ── HTTP server: assets → proxy → SSR ─────────────────────────────────
const server = http.createServer(async (req, res) => {
  const pathname = (req.url || "/").split("?")[0];

  if (pathname.startsWith("/api") || pathname.startsWith("/ws")) return proxy(req, res);
  if (pathname.startsWith("/assets/") && serveAsset(pathname, res)) return;

  try {
    const host = req.headers.host || `localhost:${PORT}`;
    const body = req.method === "GET" || req.method === "HEAD" ? undefined : await readBody(req);
    const r = await startServer.fetch(
      new Request(`http://${host}${req.url}`, { method: req.method, headers: req.headers, body }),
    );
    res.writeHead(r.status, Object.fromEntries(r.headers.entries()));
    if (r.body) {
      const reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
    }
    res.end();
  } catch (err) {
    console.error("[prod-server] SSR error:", err);
    if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain" });
    res.end("Internal server error");
  }
});

// WebSocket upgrades → the Express hub.
server.on("upgrade", (req, socket, head) => {
  const u = new URL(API_TARGET + req.url);
  const upstream = http.request({
    hostname: u.hostname,
    port: u.port,
    path: u.pathname + u.search,
    method: req.method,
    headers: { ...req.headers, host: u.host },
  });
  upstream.on("upgrade", (upRes, upSocket, upHead) => {
    socket.write("HTTP/1.1 101 Switching Protocols\r\n");
    for (const [k, v] of Object.entries(upRes.headers)) socket.write(`${k}: ${v}\r\n`);
    socket.write("\r\n");
    socket.write(upHead);
    socket.pipe(upSocket);
    upSocket.pipe(socket);
  });
  upstream.on("error", () => socket.destroy());
  upstream.end();
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[prod-server] SSR + assets on :${PORT}, API/WS proxied -> :${BACKEND_PORT}`);
});
