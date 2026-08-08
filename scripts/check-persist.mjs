// One-off check: demo-mode persistence survives a backend restart.
// Boots on port 3997 WITHOUT NODE_ENV=test, creates a server, restarts,
// and verifies the server came back. Cleans up data/ afterwards.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, "data");
const BASE = "http://127.0.0.1:3997";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
} catch {}
let failures = 0;
const ok = (n, c, e = "") => {
  console.log(`${c ? "PASS" : "FAIL"}  ${n}${e ? "  (" + e + ")" : ""}`);
  if (!c) failures++;
};

async function boot() {
  const child = spawn("node", ["server/index.mjs"], {
    cwd: ROOT,
    env: { ...process.env, BACKEND_PORT: "3997", DB_MODE: "memory", ADMIN_USERNAME: "admin", ADMIN_PASSWORD: "secret123" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  const t0 = Date.now();
  while (!out.includes("listening") && Date.now() - t0 < 10000) await sleep(100);
  return { child, out };
}

let { child, out } = await boot();
// Admins are users — the same login endpoint creates the session cookie.
// Session + CSRF tokens travel together: echo the readable CSRF cookie back in
// the X-CSRF-Token header on state-changing requests (see server/routes/helpers.mjs).
let r = await fetch(`${BASE}/api/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username: "admin", password: "secret123" }),
});
const setCookie = r.headers.get("set-cookie") || "";
const cookie = setCookie.match(/(?:^|,\s*)sypher_user=([^;,]+)/)?.[1] || "";
const csrf = setCookie.match(/(?:^|,\s*)sypher_csrf=([^;,]+)/)?.[1] || "";
r = await fetch(`${BASE}/api/admin/servers`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Cookie: `sypher_user=${cookie}`,
    "X-CSRF-Token": decodeURIComponent(csrf),
  },
  body: JSON.stringify({ name: "Persistent Lounge", description: "should survive", cooldown_seconds: 5 }),
});
ok("create server", r.status === 201);
const sid = (await r.json()).id;
ok("server id is a uuid", typeof sid === "string" && /^[0-9a-f-]{36}$/.test(sid), sid);
child.kill("SIGTERM");
await sleep(700);

({ child, out } = await boot());
ok("restored from data/db.json", out.includes("restored"), "boot log");
// Admin-created servers default to public, so the public directory proves the
// server survived (guests no longer get servers from GET /api/servers).
r = await fetch(`${BASE}/api/servers/public`);
const list = await r.json();
ok("server survived restart", r.status === 200 && list.some((s) => s.id === sid && s.name === "Persistent Lounge"), JSON.stringify(list.map((s) => s.name)));
child.kill("SIGTERM");
await sleep(500);

try {
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
} catch {}
console.log(failures === 0 ? "PERSIST OK" : "PERSIST FAILED");
process.exit(failures === 0 ? 0 : 1);
