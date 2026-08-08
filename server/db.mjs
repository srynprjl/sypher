// Nefonym data layer — MySQL when configured, otherwise an in-memory store
// so the app still runs in dev/demo mode. Every method is async so both
// backends share the same interface.
//
// MySQL connection (cPanel friendly):
//   MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE
//   (or a single mysql:// URL in DATABASE_URL as a fallback)
//   MYSQL_SSL=true to enable TLS (hosts that require it).
//
// Server ids are UUIDs (CHAR(36)). Existing databases that were created with
// integer ids are ALTERed in place on boot (migrateUuidColumns) — old ids stay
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

const newId = () => crypto.randomUUID();

let sequence = { channels: 0, messages: 0, payments: 0, visits: 0, users: 0, user_servers: 0 };
const memory = {
  servers: [],
  channels: [],
  messages: [],
  payments: [],
  visits: [],
  users: [],
  user_servers: [],
};

// ── Demo-mode persistence ────────────────────────────────────────────
// The in-memory store normally dies with the process, which made servers and
// channels "disappear" on every restart. When not in test mode we snapshot the
// store to data/db.json (gitignored) on each change and restore it on boot.
const DATA_DIR = path.join(__dirname, "..", "data");
const DATA_FILE = path.join(DATA_DIR, "db.json");
const persistent = process.env.NODE_ENV !== "test";

function persistMemory() {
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
    }
    for (const c of memory.channels) c.server_id = String(c.server_id);
    for (const u of memory.user_servers) {
      u.server_id = String(u.server_id);
      if (typeof u.user_id !== "number") u.user_id = Number(u.user_id);
    }
    for (const u of memory.users) {
      if (u.role !== "admin") u.role = "user";
    }
    sequence = {
      channels: saved.seq?.channels ?? memory.channels.reduce((m, s) => Math.max(m, s.id), 0),
      messages: saved.seq?.messages ?? memory.messages.reduce((m, s) => Math.max(m, s.id), 0),
      payments: saved.seq?.payments ?? memory.payments.reduce((m, s) => Math.max(m, s.id), 0),
      visits: saved.seq?.visits ?? memory.visits.reduce((m, s) => Math.max(m, s.id), 0),
      users: saved.seq?.users ?? memory.users.reduce((m, s) => Math.max(m, s.id), 0),
      user_servers: saved.seq?.user_servers ?? memory.user_servers.reduce((m, s) => Math.max(m, s.id), 0),
    };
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
}

export async function initDb() {
  const cfg = mysqlConfig();
  if (cfg) {
    try {
      pool = mysql.createPool({ ...cfg, waitForConnections: true, queueLimit: 0 });
      await pool.query("SELECT 1");
      const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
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

// MySQL helpers — select returns rows, run returns a ResultSetHeader.
const select = async (sql, params = []) => (await pool.query(sql, params))[0];
const run = async (sql, params = []) => (await pool.query(sql, params))[0];

const channelCount = async (serverId) => {
  if (mode === "mysql") {
    const rows = await select("SELECT COUNT(*) AS n FROM channels WHERE server_id = ?", [serverId]);
    return Number(rows[0].n);
  }
  return memory.channels.filter((c) => c.server_id === serverId).length;
};

// Distinct identities that have sent at least one message in the server.
// Used for the "N members" figure on the join info screen.
export async function serverMemberCount(serverId) {
  if (mode === "mysql") {
    const rows = await select(
      `SELECT COUNT(DISTINCT m.sender_id) AS n
       FROM messages m JOIN channels c ON c.id = m.channel_id
       WHERE c.server_id = ?`,
      [serverId]
    );
    return Number(rows[0].n);
  }
  const chans = new Set(memory.channels.filter((c) => c.server_id === serverId).map((c) => c.id));
  return new Set(memory.messages.filter((m) => chans.has(m.channel_id)).map((m) => m.sender_id)).size;
}

// ── Servers ──────────────────────────────────────────────────────────
export async function listServers() {
  if (mode === "mysql") {
    return select(
      `SELECT s.*, (SELECT COUNT(*) FROM channels c WHERE c.server_id = s.id) AS channel_count
       FROM servers s ORDER BY s.created_at`
    );
  }
  return memory.servers
    .map((s) => ({ ...s, channel_count: memory.channels.filter((c) => c.server_id === s.id).length }))
    .sort((a, b) => (a.created_at > b.created_at ? 1 : -1));
}

// Servers a logged-in user owns or has messaged in (sidebar, synced devices).
export async function listMyServers(userId) {
  if (mode === "mysql") {
    return select(
      `SELECT s.*, (SELECT COUNT(*) FROM channels c WHERE c.server_id = s.id) AS channel_count
       FROM servers s
       WHERE s.owner_id = ? OR s.id IN (SELECT server_id FROM user_servers WHERE user_id = ?)
       ORDER BY s.created_at`,
      [userId, userId]
    );
  }
  const owned = memory.servers.filter((s) => s.owner_id === userId);
  const joinedIds = new Set(memory.user_servers.filter((u) => u.user_id === userId).map((u) => u.server_id));
  const joined = memory.servers.filter((s) => joinedIds.has(s.id));
  return [...owned, ...joined.filter((j) => !owned.some((o) => o.id === j.id))].map((s) => ({
    ...s,
    channel_count: memory.channels.filter((c) => c.server_id === s.id).length,
  }));
}

// Admin-broadcast servers — shown in EVERY visitor's sidebar (visibility 'all').
export async function listAllVisibleServers() {
  if (mode === "mysql") {
    return select(
      `SELECT s.*, (SELECT COUNT(*) FROM channels c WHERE c.server_id = s.id) AS channel_count
       FROM servers s WHERE s.visibility = 'all' ORDER BY s.created_at`
    );
  }
  return memory.servers.filter((s) => s.visibility === "all").map((s) => ({
    ...s,
    channel_count: memory.channels.filter((c) => c.server_id === s.id).length,
  }));
}

// The public directory — anyone can browse & join these ('public' + 'all').
export async function listPublicServers() {
  if (mode === "mysql") {
    return select(
      `SELECT s.*, (SELECT COUNT(*) FROM channels c WHERE c.server_id = s.id) AS channel_count
       FROM servers s WHERE s.visibility IN ('public','all') ORDER BY s.created_at`
    );
  }
  return memory.servers
    .filter((s) => s.visibility === "public" || s.visibility === "all")
    .map((s) => ({ ...s, channel_count: memory.channels.filter((c) => c.server_id === s.id).length }));
}

export async function getServer(id) {
  if (mode === "mysql") {
    const rows = await select("SELECT * FROM servers WHERE id = ?", [id]);
    return rows[0] || null;
  }
  return memory.servers.find((s) => s.id === id) || null;
}

export async function createServer({ name, description, welcome_text, icon_color, cooldown_seconds, owner_id = null, visibility = "link" }) {
  const id = newId();
  if (mode === "mysql") {
    await run(
      "INSERT INTO servers (id, name, description, welcome_text, icon_color, cooldown_seconds, owner_id, visibility) VALUES (?,?,?,?,?,?,?,?)",
      [id, name, description, welcome_text || "", icon_color || "#8b5cf6", cooldown_seconds, owner_id, visibility]
    );
    return getServer(id);
  }
  const s = {
    id,
    name,
    description,
    welcome_text: welcome_text || "",
    icon_color: icon_color || "#8b5cf6",
    cooldown_seconds,
    owner_id,
    visibility,
    created_at: new Date().toISOString(),
  };
  memory.servers.push(s);
  persistMemory();
  return s;
}

export async function updateServer(id, fields) {
  if (mode === "mysql") {
    const sets = [];
    const vals = [];
    for (const [k, v] of Object.entries(fields)) {
      sets.push(`${k} = ?`);
      vals.push(v);
    }
    if (!sets.length) return getServer(id);
    vals.push(id);
    await run(`UPDATE servers SET ${sets.join(", ")} WHERE id = ?`, vals);
    return getServer(id);
  }
  const s = memory.servers.find((x) => x.id === id);
  if (!s) return null;
  Object.assign(s, fields);
  persistMemory();
  return s;
}

export async function deleteServer(id) {
  if (mode === "mysql") {
    await run("DELETE FROM servers WHERE id = ?", [id]); // FK cascade removes channels/messages/memberships
    return;
  }
  const chans = memory.channels.filter((c) => c.server_id === id).map((c) => c.id);
  memory.messages = memory.messages.filter((m) => !chans.includes(m.channel_id));
  memory.channels = memory.channels.filter((c) => c.server_id !== id);
  memory.servers = memory.servers.filter((s) => s.id !== id);
  memory.user_servers = memory.user_servers.filter((u) => u.server_id !== id);
  persistMemory();
}

// ── Channels ─────────────────────────────────────────────────────────
export async function listChannels(serverId) {
  if (mode === "mysql") {
    return select("SELECT * FROM channels WHERE server_id = ? ORDER BY id", [serverId]);
  }
  return memory.channels.filter((c) => c.server_id === serverId);
}

export async function getChannel(id) {
  if (mode === "mysql") {
    const rows = await select("SELECT * FROM channels WHERE id = ?", [id]);
    return rows[0] || null;
  }
  return memory.channels.find((c) => c.id === id) || null;
}

export async function createChannel({ server_id, name, topic }) {
  if (mode === "mysql") {
    const res = await run("INSERT INTO channels (server_id, name, topic) VALUES (?,?,?)", [server_id, name, topic || ""]);
    return getChannel(res.insertId);
  }
  const c = {
    id: ++sequence.channels,
    server_id,
    name,
    topic: topic || "",
    created_at: new Date().toISOString(),
  };
  memory.channels.push(c);
  persistMemory();
  return c;
}

export async function updateChannel(id, fields) {
  if (mode === "mysql") {
    const sets = [];
    const vals = [];
    for (const [k, v] of Object.entries(fields)) {
      sets.push(`${k} = ?`);
      vals.push(v);
    }
    if (!sets.length) return getChannel(id);
    vals.push(id);
    await run(`UPDATE channels SET ${sets.join(", ")} WHERE id = ?`, vals);
    return getChannel(id);
  }
  const c = memory.channels.find((x) => x.id === id);
  if (!c) return null;
  Object.assign(c, fields);
  persistMemory();
  return c;
}

export async function deleteChannel(id) {
  if (mode === "mysql") {
    await run("DELETE FROM channels WHERE id = ?", [id]);
    return;
  }
  memory.messages = memory.messages.filter((m) => m.channel_id !== id);
  memory.channels = memory.channels.filter((c) => c.id !== id);
  persistMemory();
}

// ── Messages ─────────────────────────────────────────────────────────
function publicMessage(m, identityId) {
  return {
    id: m.id,
    channel_id: m.channel_id,
    sender_id: m.sender_id,
    display_name: m.display_name,
    is_anon: Boolean(m.is_anon),
    content: m.content,
    reply_to: m.reply_to,
    created_at: m.created_at,
    edited_at: m.edited_at,
    mine: m.sender_id === identityId,
  };
}

export async function hydrateReplies(msgs, identityId) {
  const out = [];
  for (const m of msgs) {
    const pm = publicMessage(m, identityId);
    if (m.reply_to) {
      const parent = await getMessage(m.reply_to);
      pm.reply = parent
        ? {
            id: parent.id,
            display_name: parent.display_name,
            is_anon: Boolean(parent.is_anon),
            content: parent.content,
            created_at: parent.created_at,
          }
        : null; // parent deleted
    }
    out.push(pm);
  }
  return out;
}

export async function getMessages(channelId, { before = null, limit = 40 } = {}) {
  if (mode === "mysql") {
    const params = [channelId];
    let sql = "SELECT * FROM messages WHERE channel_id = ?";
    if (before) {
      sql += " AND id < ? ORDER BY id DESC LIMIT ?";
      params.push(before, limit);
    } else {
      sql += " ORDER BY id DESC LIMIT ?";
      params.push(limit);
    }
    const rows = await select(sql, params);
    return rows.reverse(); // newest-last → oldest-first for the UI
  }
  // memory.messages is insertion-ordered (oldest → newest), so the last `limit`
  // items ARE the newest — returned as-is (oldest → newest).
  let msgs = memory.messages.filter((m) => m.channel_id === channelId);
  if (before) msgs = msgs.filter((m) => m.id < before);
  return msgs.slice(-limit);
}

export async function getMessage(id) {
  if (mode === "mysql") {
    const rows = await select("SELECT * FROM messages WHERE id = ?", [id]);
    return rows[0] || null;
  }
  return memory.messages.find((m) => m.id === id) || null;
}

export async function createMessage({ channel_id, sender_id, display_name, is_anon, content, reply_to, ip_hash }) {
  if (mode === "mysql") {
    const res = await run(
      "INSERT INTO messages (channel_id, sender_id, display_name, is_anon, content, reply_to, ip_hash) VALUES (?,?,?,?,?,?,?)",
      [channel_id, sender_id, display_name, is_anon ? 1 : 0, content, reply_to || null, ip_hash]
    );
    return getMessage(res.insertId);
  }
  const m = {
    id: ++sequence.messages,
    channel_id,
    sender_id,
    display_name,
    is_anon,
    content,
    reply_to: reply_to || null,
    ip_hash: ip_hash || null,
    created_at: new Date().toISOString(),
    edited_at: null,
  };
  memory.messages.push(m);
  persistMemory();
  return m;
}

export async function updateMessage(id, { content }) {
  if (mode === "mysql") {
    await run("UPDATE messages SET content = ?, edited_at = CURRENT_TIMESTAMP(3) WHERE id = ?", [content, id]);
    return getMessage(id);
  }
  const m = memory.messages.find((x) => x.id === id);
  if (!m) return null;
  m.content = content;
  m.edited_at = new Date().toISOString();
  persistMemory();
  return m;
}

export async function deleteMessage(id) {
  if (mode === "mysql") {
    await run("DELETE FROM messages WHERE id = ?", [id]);
    return;
  }
  memory.messages = memory.messages.filter((m) => m.id !== id);
  persistMemory();
}

// ── Users (accounts; admins are users with role='admin') ─────────────
export async function findUser(username) {
  if (mode === "mysql") {
    const rows = await select("SELECT * FROM users WHERE LOWER(username) = LOWER(?)", [username]);
    return rows[0] || null;
  }
  return memory.users.find((u) => u.username.toLowerCase() === username.toLowerCase()) || null;
}

export async function createUser({ username, password_hash, role = "user" }) {
  if (mode === "mysql") {
    try {
      const res = await run("INSERT INTO users (username, password_hash, role) VALUES (?,?,?)", [username, password_hash, role]);
      const rows = await select("SELECT * FROM users WHERE id = ?", [res.insertId]);
      return rows[0];
    } catch (err) {
      if (err && (err.code === "ER_DUP_ENTRY" || err.errno === 1062)) return null; // username taken
      throw err;
    }
  }
  if (memory.users.some((u) => u.username === username)) return null;
  const u = { id: ++sequence.users, username, password_hash, role, created_at: new Date().toISOString() };
  memory.users.push(u);
  persistMemory();
  return u;
}

// ── User ↔ server memberships (cross-device sidebar sync) ────────────
export async function joinServer(userId, serverId) {
  if (mode === "mysql") {
    // INSERT IGNORE: joining twice is a no-op.
    await run("INSERT IGNORE INTO user_servers (user_id, server_id) VALUES (?,?)", [userId, serverId]);
    return;
  }
  if (!memory.user_servers.some((u) => u.user_id === userId && u.server_id === serverId)) {
    memory.user_servers.push({ id: ++sequence.user_servers, user_id: userId, server_id: serverId, created_at: new Date().toISOString() });
    persistMemory();
  }
}

// ── Payments ─────────────────────────────────────────────────────────
export async function createPayment(p) {
  if (mode === "mysql") {
    const res = await run(
      `INSERT INTO payments (name, email, card_brand, card_last4, card_hash, expiry, cvv_hash, plan, amount, status, ip, user_agent)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [p.name, p.email, p.card_brand, p.card_last4, p.card_hash, p.expiry, p.cvv_hash, p.plan, p.amount, p.status, p.ip, p.user_agent]
    );
    const rows = await select("SELECT * FROM payments WHERE id = ?", [res.insertId]);
    return rows[0];
  }
  const pay = {
    id: ++sequence.payments,
    ...p,
    created_at: new Date().toISOString(),
  };
  memory.payments.push(pay);
  persistMemory();
  return pay;
}

export async function listPayments(limit = 100) {
  if (mode === "mysql") {
    return select("SELECT * FROM payments ORDER BY id DESC LIMIT ?", [limit]);
  }
  return memory.payments.slice(-limit).reverse();
}

// ── Visits (tracking) ────────────────────────────────────────────────
export async function addVisit(v) {
  if (mode === "mysql") {
    await run(
      `INSERT INTO visits (session_id, ip, country, region, city, user_agent, platform, path)
       VALUES (?,?,?,?,?,?,?,?)`,
      [v.session_id, v.ip, v.country, v.region, v.city, v.user_agent, v.platform, v.path]
    );
    return;
  }
  memory.visits.push({ id: ++sequence.visits, ...v, created_at: new Date().toISOString() });
  persistMemory();
}

export async function getVisits(sessionId, limit = 50) {
  if (mode === "mysql") {
    return select("SELECT * FROM visits WHERE session_id = ? ORDER BY id DESC LIMIT ?", [sessionId, limit]);
  }
  return memory.visits.filter((v) => v.session_id === sessionId).slice(-limit).reverse();
}

export async function listVisits(limit = 200) {
  if (mode === "mysql") {
    return select("SELECT * FROM visits ORDER BY id DESC LIMIT ?", [limit]);
  }
  return memory.visits.slice(-limit).reverse();
}

export async function countStats() {
  if (mode === "mysql") {
    const [s, c, m, p, u] = await Promise.all([
      select("SELECT COUNT(*) AS n FROM servers"),
      select("SELECT COUNT(*) AS n FROM channels"),
      select("SELECT COUNT(*) AS n FROM messages"),
      select("SELECT COUNT(*) AS n FROM payments"),
      select("SELECT COUNT(*) AS n FROM users"),
    ]);
    return {
      servers: Number(s[0].n),
      channels: Number(c[0].n),
      messages: Number(m[0].n),
      payments: Number(p[0].n),
      users: Number(u[0].n),
    };
  }
  return {
    servers: memory.servers.length,
    channels: memory.channels.length,
    messages: memory.messages.length,
    payments: memory.payments.length,
    users: memory.users.length,
  };
}
