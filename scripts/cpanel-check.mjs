// Nefonym cPanel diagnostic (`node scripts/cpanel-check.mjs` — run inside the
// app directory ON the cPanel server). Prints what the app will actually do on
// boot: Node version, whether dist/ (the built frontend) exists, which env vars
// are set (never their values), which port rule the server will use, and
// whether PostgreSQL is reachable. Exits non-zero if a critical check fails.
//
//   cd /path/to/app   (the Application root from Setup Node.js App)
//   node scripts/cpanel-check.mjs
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Load env exactly like server/index.mjs does.
dotenv.config();
dotenv.config({ path: ".env.local", override: true });

const ROOT = process.cwd();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

let fails = 0;
const check = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
  if (!cond) fails++;
};

console.log("── Nefonym cPanel check ──────────────────────────────");
console.log(`cwd: ${ROOT}`);
console.log(`node: ${process.version}`);

// 1. App root sanity
check("package.json present", fs.existsSync(path.join(ROOT, "package.json")));
check("server/index.mjs present", fs.existsSync(path.join(ROOT, "server", "index.mjs")));
check("server/schema.sql present (auto-migration)", fs.existsSync(path.join(ROOT, "server", "schema.sql")));

// 2. Built frontend
const distHtml = path.join(ROOT, "dist", "index.html");
check(
  "dist/index.html present (built frontend)",
  fs.existsSync(distHtml),
  "if missing, run `npm install && npm run build` inside the app dir"
);

// 3. Env presence (names only — never print values)
const has = (k) => process.env[k] !== undefined && process.env[k] !== "";
check("NODE_ENV is production", has("NODE_ENV") && process.env.NODE_ENV === "production",
  has("NODE_ENV") ? `NODE_ENV=${process.env.NODE_ENV}` : "not set");
check("PORT set (Passenger injects this)", has("PORT"),
  has("PORT") ? "set (value hidden)" : "not set — Passenger should inject it");
check("ADMIN_USERNAME set", has("ADMIN_USERNAME"));
check("ADMIN_PASSWORD set", has("ADMIN_PASSWORD"));
check("JWT_SECRET set", has("JWT_SECRET"));

// 4. Port rule the server will use (mirrors server/index.mjs resolvePort)
const back = has("BACKEND_PORT") ? Number(process.env.BACKEND_PORT) : null;
const prod = process.env.NODE_ENV === "production" || (has("PORT") && fs.existsSync(distHtml));
const port = back ?? (prod ? Number(process.env.PORT) || 3001 : (has("PORT") ? Number(process.env.PORT) + 1 : 3001));
const why = back ? "BACKEND_PORT" : prod ? "production (PORT)" : "dev (PORT+1)";
check("server will bind the port Passenger routes to", !back && prod, `binds ${port} (${why})`);

// 5. DATABASE_URL — presence + redacted parse + connectivity
if (!has("DATABASE_URL")) {
  check("DATABASE_URL set", false, "not set — the app runs in demo mode (data/db.json), NOT PostgreSQL");
} else {
  let redacted = "set";
  try {
    const u = new URL(process.env.DATABASE_URL);
    redacted = `${u.protocol}//${u.username}:***@${u.hostname}:${u.port || "5432"}/${u.pathname.replace(/^\//, "")}`;
  } catch {
    redacted = "set but NOT a valid URL — check for typos";
  }
  check("DATABASE_URL set", true, redacted);
  try {
    const { default: pg } = await import("pg");
    const pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
      connectionTimeoutMillis: 5000,
      ssl: { rejectUnauthorized: false },
    });
    await pool.query("SELECT 1");
    await pool.end();
    check("PostgreSQL reachable", true, "SELECT 1 OK — tables are auto-created on next boot");
  } catch (err) {
    check("PostgreSQL reachable", false, err.message);
  }
}

// 6. Demo-mode persistence dir writable (only matters without DATABASE_URL)
if (!has("DATABASE_URL")) {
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
