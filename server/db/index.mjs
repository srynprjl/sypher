// Sypher data layer core — owns the MySQL pool, the in-memory demo store,
// demo-mode persistence, and the schema migration. Domain modules under
// ./ (servers, channels, messages, …) import the shared bits from here and
// implement the actual queries. Keeping the store state in one module avoids
// circular imports: the core never imports the domain modules.
//
// MySQL connection (cPanel friendly):
//   MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE
//   (or a single mysql:// URL in DATABASE_URL as a fallback)
//   MYSQL_SSL=true to enable TLS (hosts that require it).
//
// Server ids are UUIDs (CHAR(36)). Existing databases that were created with
// integer ids are ALTERed in place on boot (migrateExistingDb) — old ids stay
// valid as strings, new servers get fresh UUIDs.

import mysql from "mysql2/promise";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let pool = null;
let mode = "memory";
let dbError = null; // set when MySQL is configured but the connection failed

export const getDbError = () => dbError;
export const getMode = () => mode;
export const newId = () => crypto.randomUUID();

export const sequence = {
  channels: 0,
  messages: 0,
  payments: 0,
  visits: 0,
  users: 0,
  user_servers: 0,
  conversations: 0,
  dm_messages: 0,
};
export const memory = {
  servers: [],
  channels: [],
  messages: [],
  payments: [],
  visits: [],
  users: [],
  user_servers: [],
  conversations: [],
  dm_messages: [],
};

// ── Demo-mode persistence ────────────────────────────────────────────
// The in-memory store normally dies with the process, which made servers and
// channels "disappear" on every restart. When not in test mode we snapshot the
// store to data/db.json (gitignored) on each change and restore it on boot.
const DATA_DIR = path.join(__dirname, "..", "..", "data");
const DATA_FILE = path.join(DATA_DIR, "db.json");
const persistent = process.env.NODE_ENV !== "test";

export function persistMemory() {
  if (!persistent) return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify({ ...memory, seq: sequence }, null, 2));
  } catch (err) {
    console.warn("[db] could not save demo data:", err.message);
  }
}

function loadMemory() {
  if (!persistent) return;
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const saved = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (!saved || typeof saved !== "object") return;
    memory.servers = Array.isArray(saved.servers) ? saved.servers : [];
    memory.channels = Array.isArray(saved.channels) ? saved.channels : [];
    memory.messages = Array.isArray(saved.messages) ? saved.messages : [];
    memory.payments = Array.isArray(saved.payments) ? saved.payments : [];
    memory.visits = Array.isArray(saved.visits) ? saved.visits : [];
    memory.users = Array.isArray(saved.users) ? saved.users : [];
    memory.user_servers = Array.isArray(saved.user_servers) ? saved.user_servers : [];
    // Migrate pre-UUID demo data: numeric ids become strings, legacy
    // admin-created rows become visibility 'public', users get a role.
    for (const s of memory.servers) {
      s.id = String(s.id);
      if (typeof s.visibility !== "string") s.visibility = "public";
      if (typeof s.welcome_text !== "string") s.welcome_text = "";
      if (s.owner_id !== null && s.owner_id !== undefined && typeof s.owner_id !== "number") s.owner_id = null;
      if (s.slug === undefined) s.slug = null; // post-encryption/feature fields
    }
    for (const c of memory.channels) c.server_id = String(c.server_id);
    for (const u of memory.user_servers) {
      u.server_id = String(u.server_id);
      if (typeof u.user_id !== "number") u.user_id = Number(u.user_id);
    }
    for (const u of memory.users) {
      if (u.role !== "admin") u.role = "user";
      if (u.custom_badge === undefined) u.custom_badge = null;
    }
    for (const m of memory.messages) {
      if (m.content_enc === undefined) m.content_enc = null;
    }
    for (const d of memory.dm_messages) {
      if (d.content_enc === undefined) d.content_enc = null;
    }
    sequence.channels = saved.seq?.channels ?? memory.channels.reduce((m, s) => Math.max(m, s.id), 0);
    sequence.messages = saved.seq?.messages ?? memory.messages.reduce((m, s) => Math.max(m, s.id), 0);
    sequence.payments = saved.seq?.payments ?? memory.payments.reduce((m, s) => Math.max(m, s.id), 0);
    sequence.visits = saved.seq?.visits ?? memory.visits.reduce((m, s) => Math.max(m, s.id), 0);
    sequence.users = saved.seq?.users ?? memory.users.reduce((m, s) => Math.max(m, s.id), 0);
    sequence.user_servers = saved.seq?.user_servers ?? memory.user_servers.reduce((m, s) => Math.max(m, s.id), 0);
    sequence.conversations = saved.seq?.conversations ?? memory.conversations.reduce((m, s) => Math.max(m, s.id), 0);
    sequence.dm_messages = saved.seq?.dm_messages ?? memory.dm_messages.reduce((m, s) => Math.max(m, s.id), 0);
    console.log(`[db] Demo store restored ${memory.servers.length} server(s) from data/db.json`);
  } catch (err) {
    console.warn("[db] could not load demo data:", err.message);
  }
}

function mysqlConfig() {
  if (process.env.MYSQL_HOST) {
    return {
      host: process.env.MYSQL_HOST,
      port: Number(process.env.MYSQL_PORT) || 3306,
      user: process.env.MYSQL_USER,
      password: process.env.MYSQL_PASSWORD || "",
      database: process.env.MYSQL_DATABASE,
      charset: "utf8mb4",
      connectionLimit: 10,
      ...(process.env.MYSQL_SSL === "true" ? { ssl: { rejectUnauthorized: false } } : {}),
    };
  }
  if (process.env.DATABASE_URL) {
    return { uri: process.env.DATABASE_URL, charset: "utf8mb4", connectionLimit: 10 };
  }
  return null;
}

async function runMigration(sql) {
  // Strip full-line "--" comments FIRST, then split on ";". Without this, a
  // semicolon inside a comment would cut a CREATE TABLE statement in half.
  const clean = sql
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  for (const stmt of clean.split(";")) {
    const s = stmt.trim();
    if (s) await pool.query(s);
  }
}

// Existing databases may predate UUID server ids (INT) and the role /
// welcome_text / plan columns. ALTER them in place — old numeric ids remain
// valid opaque strings, so nothing breaks.
async function migrateExistingDb() {
  const columnType = async (table, column) => {
    const rows = await pool.query(`SHOW COLUMNS FROM \`${table}\` LIKE '${column}'`);
    return rows[0][0]?.Type ?? null;
  };
  const hasColumn = (t, c) => columnType(t, c).then((t2) => Boolean(t2));

  if ((await columnType("servers", "id"))?.startsWith("int")) {
    await pool.query("ALTER TABLE servers MODIFY id CHAR(36) NOT NULL");
  }
  for (const [t, c] of [["channels", "server_id"], ["user_servers", "server_id"]]) {
    if ((await columnType(t, c))?.startsWith("int")) {
      await pool.query(`ALTER TABLE \`${t}\` MODIFY \`${c}\` CHAR(36) NOT NULL`);
    }
  }
  if (!(await hasColumn("servers", "welcome_text"))) {
    await pool.query("ALTER TABLE servers ADD COLUMN welcome_text VARCHAR(400) NOT NULL DEFAULT '' AFTER description");
  }
  if (!(await hasColumn("users", "role"))) {
    await pool.query("ALTER TABLE users ADD COLUMN role ENUM('user','admin') NOT NULL DEFAULT 'user' AFTER password_hash");
  }
  if (!(await hasColumn("payments", "plan"))) {
    await pool.query("ALTER TABLE payments ADD COLUMN plan VARCHAR(20) NOT NULL DEFAULT 'boost' AFTER cvv_hash");
  }
  // Media attachments: JSON blob (image/audio/file) attached to a message.
  if (!(await hasColumn("messages", "attachment"))) {
    await pool.query("ALTER TABLE messages ADD COLUMN attachment TEXT NULL AFTER reply_to");
  }
  // At-rest encrypted message body (AES-256-GCM) — new rows write content_enc.
  if (!(await hasColumn("messages", "content_enc"))) {
    await pool.query("ALTER TABLE messages ADD COLUMN content_enc TEXT NULL AFTER content");
  }
  // User self-set badge.
  if (!(await hasColumn("users", "custom_badge"))) {
    await pool.query("ALTER TABLE users ADD COLUMN custom_badge VARCHAR(24) NULL AFTER role");
  }
  // Custom invite-link slug (unique; NULL = uuid link).
  if (!(await hasColumn("servers", "slug"))) {
    await pool.query("ALTER TABLE servers ADD COLUMN slug VARCHAR(64) NULL AFTER visibility");
    await pool.query("ALTER TABLE servers ADD UNIQUE KEY uq_servers_slug (slug)");
  }
}

export async function initDb() {
  // DB_MODE=memory forces the demo store even when MySQL is configured and
  // reachable — used by the smoke suite (scripts/smoke.mjs) so tests always
  // run against a clean, isolated store no matter what .env says.
  const cfg = process.env.DB_MODE === "memory" ? null : mysqlConfig();
  if (cfg) {
    try {
      pool = mysql.createPool({ ...cfg, waitForConnections: true, queueLimit: 0 });
      await pool.query("SELECT 1");
      const schema = fs.readFileSync(path.join(__dirname, "..", "schema.sql"), "utf8");
      await runMigration(schema); // CREATE TABLE IF NOT EXISTS — tables are auto-created here
      await migrateExistingDb(); // int id -> CHAR(36), new columns (no-op on fresh DBs)
      mode = "mysql";
      console.log("[db] Connected to MySQL — schema applied (tables ensured).");
      return;
    } catch (err) {
      dbError = err.message;
      console.error("[db] ⚠ MySQL is configured but the connection FAILED.");
      console.error("[db]    Reason:", err.message);
      console.error("[db]    No tables were created. Falling back to in-memory demo mode.");
      console.error("[db]    Fix: verify MYSQL_HOST/PORT/USER/PASSWORD/DATABASE (or DATABASE_URL) and that the DB is reachable, then restart.");
    }
  } else {
    console.log("[db] No MySQL config — using in-memory demo store (persistent to data/db.json).");
  }
  mode = "memory";
  loadMemory();
}

// Shared query helpers — select returns rows, run returns a ResultSetHeader.
export const select = async (sql, params = []) => (await pool.query(sql, params))[0];
export const run = async (sql, params = []) => (await pool.query(sql, params))[0];

export const isMysql = () => mode === "mysql";
