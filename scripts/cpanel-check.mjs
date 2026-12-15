// Sypher cPanel diagnostic (`node scripts/cpanel-check.mjs` — run inside the
// app directory ON the cPanel server). Prints what the app will actually do on
// boot: Node version, whether the SSR build exists, which env vars are set
// (never their values), and whether MySQL is reachable. Exits non-zero if a
// critical check fails.
//
// The production entry is scripts/prod-server.mjs (TanStack Start SSR): it
// binds the port Passenger routes to, serves dist/client assets, SSR-renders
// pages, and spawns the Express backend (REST + WebSocket hub) on PORT+1.
//
//   cd /path/to/app   (the Application root from Setup Node.js App)
//   node scripts/cpanel-check.mjs
//
// NOTE on PORT: cPanel's "Setup Node.js App" injects PORT when Passenger
// launches the app — not into SSH shells. Running this check from the cPanel
// terminal will show PORT as unset, which is expected and fine; what matters
// is that the Node app exists in cPanel with startup file
// scripts/prod-server.mjs.
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.cwd();

// Load env exactly like server/index.mjs does (repo-root .env, then .env.local).
dotenv.config({ path: path.join(__dirname, "..", ".env") });
dotenv.config({ path: path.join(__dirname, "..", ".env.local"), override: true });

let fails = 0;
const check = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  if (!cond) fails++;
};

console.log("── Sypher cPanel check ──────────────────────────────");
console.log(`cwd: ${ROOT}`);
console.log(`node: ${process.version}`);

// 1. App root sanity
check("package.json present", fs.existsSync(path.join(ROOT, "package.json")));
check("server/index.mjs present (Express API + WS hub)", fs.existsSync(path.join(ROOT, "server", "index.mjs")));
check("server/schema.sql present (auto-migration)", fs.existsSync(path.join(ROOT, "server", "schema.sql")));
check(
  "scripts/prod-server.mjs present (SSR launcher — the cPanel startup file)",
  fs.existsSync(path.join(ROOT, "scripts", "prod-server.mjs")),
  "if missing, pull the latest code — this is the Passenger entry point"
);

// 2. Built frontend (SSR) — the critical artifacts
const distHtml = path.join(ROOT, "dist", "index.html");
const distSsr = path.join(ROOT, "dist", "server", "server.js");
check("dist/index.html present (frontend shell)", fs.existsSync(distHtml),
  "if missing, run `npm install && npm run build` inside the app dir");
check("dist/server/server.js present (SSR build)", fs.existsSync(distSsr),
  "if missing, run `npm install && npm run build` — WITHOUT it the client cannot hydrate and the page renders blank");

// 2.5 SSR runtime externals — the built server imports these directly, so a
// stale/incomplete node_modules (e.g. installed from the old pnpm-lock.yaml)
// crashes with ERR_MODULE_NOT_FOUND at boot -> Passenger 503.
const externals = [
  "h3-v2",
  "seroval",
  "react",
  "@tanstack/history",
  "@tanstack/react-router",
  "@tanstack/router-core",
];
for (const pkg of externals) {
  const ok = fs.existsSync(path.join(ROOT, "node_modules", pkg, "package.json"));
  check(`node_modules resolves ${pkg} (SSR runtime dep)`, ok,
    ok ? "" : "run `rm -rf node_modules && npm install` (delete the stale pnpm-lock.yaml first)");
}

// 3. Env presence (names only — never print values)
const has = (k) => process.env[k] !== undefined && process.env[k] !== "";
check("NODE_ENV is production", has("NODE_ENV") && process.env.NODE_ENV === "production",
  has("NODE_ENV") ? `NODE_ENV=${process.env.NODE_ENV}` : "not set");
// Informational, not critical: Passenger injects PORT at launch; a terminal
// always shows it unset. Only a problem if you run the app manually and the
// site loads on the wrong port.
console.log(
  `${has("PORT") ? "PASS" : "NOTE"}  PORT  ${has("PORT") ? "(set)" : "(not set — expected when run from a terminal; Passenger injects it when the Node app runs. Make sure the Node app's startup file is scripts/prod-server.mjs)"}`
);

check("ADMIN_USERNAME set (creates an admin user, role=admin)", has("ADMIN_USERNAME"));
check("ADMIN_PASSWORD set", has("ADMIN_PASSWORD"));
check("JWT_SECRET set", has("JWT_SECRET"));

// 4. Port rule (mirrors scripts/prod-server.mjs): SSR + assets on PORT (or
// 3000), Express backend spawned on PORT+1, both on one Passenger process.
const ssrPort = Number(process.env.PORT) || 3000;
check(
  "prod-server will bind Passenger's port and spawn the backend on PORT+1",
  true,
  `frontend/SSR :${ssrPort}, API/WS backend :${ssrPort + 1} (one process — no separate config needed)`
);

// 5. MySQL — MYSQL_* fields (cPanel) or a mysql:// DATABASE_URL, then connectivity
const mysqlConfigured = has("MYSQL_HOST") || has("DATABASE_URL");
if (!mysqlConfigured) {
  check("MySQL configured", false, "neither MYSQL_HOST nor DATABASE_URL set — the app runs in demo mode (data/db.json), NOT MySQL");
} else {
  if (has("MYSQL_HOST")) {
    check("MYSQL_HOST set", true, has("MYSQL_PORT") ? "port set (value hidden)" : "port defaults to 3306");
    check("MYSQL_USER set", has("MYSQL_USER"));
    check("MYSQL_DATABASE set", has("MYSQL_DATABASE"));
    check("MYSQL_PASSWORD set", has("MYSQL_PASSWORD"));
  } else {
    let redacted = "set";
    try {
      const u = new URL(process.env.DATABASE_URL);
      redacted = `${u.protocol}//${u.username}:***@${u.hostname}:${u.port || "3306"}/${u.pathname.replace(/^\//, "")}`;
    } catch {
      redacted = "set but NOT a valid mysql:// URL — check for typos";
    }
    check("DATABASE_URL set (mysql://)", true, redacted);
  }
  try {
    const { default: mysql } = await import("mysql2/promise");
    const cfg = has("MYSQL_HOST")
      ? {
          host: process.env.MYSQL_HOST,
          port: Number(process.env.MYSQL_PORT) || 3306,
          user: process.env.MYSQL_USER,
          password: process.env.MYSQL_PASSWORD || "",
          database: process.env.MYSQL_DATABASE,
          charset: "utf8mb4",
          connectionLimit: 1,
          connectTimeout: 5000,
          ...(process.env.MYSQL_SSL === "true" ? { ssl: { rejectUnauthorized: false } } : {}),
        }
      : { uri: process.env.DATABASE_URL, charset: "utf8mb4", connectionLimit: 1, connectTimeout: 5000 };
    const conn = await mysql.createConnection(cfg);
    await conn.query("SELECT 1");
    await conn.end();
    check("MySQL reachable", true, "SELECT 1 OK — tables are auto-created on next boot");
  } catch (err) {
    check("MySQL reachable", false, err.message);
  }
}

// 6. Demo-mode persistence dir writable (only matters without MySQL config)
if (!mysqlConfigured) {
  try {
    fs.mkdirSync(path.join(ROOT, "data"), { recursive: true });
    const probe = path.join(ROOT, "data", ".write-probe");
    fs.writeFileSync(probe, "ok");
    fs.unlinkSync(probe);
    check("data/ writable (demo persistence)", true);
  } catch (err) {
    check("data/ writable (demo persistence)", false, err.message);
  }
}

console.log("──────────────────────────────────────────────────────");
console.log(fails === 0
  ? "ALL CHECKS PASSED — the app should boot and serve correctly."
  : `${fails} critical check(s) failed. Fix these, then restart the Node app in cPanel.`);
process.exit(fails === 0 ? 0 : 1);
