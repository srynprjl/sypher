// Nefonym data layer — PostgreSQL when DATABASE_URL is set, otherwise an
// in-memory store so the app still runs in dev/demo mode (the frontend
// shows a "demo mode" notice). Every method is async so both backends
// share the same interface.

import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

let pool = null;
let mode = "memory";
let dbError = null; // set when DATABASE_URL is provided but the connection failed

export const getDbError = () => dbError;
let sequence = { servers: 0, channels: 0, messages: 0, admins: 0, payments: 0, visits: 0 };
const memory = {
  servers: [],
  channels: [],
  messages: [],
  admins: [],
  payments: [],
  visits: [],
};

// ── Demo-mode persistence ────────────────────────────────────────────
// The in-memory store normally dies with the process, which made servers and
// channels "disappear" on every restart. When not in test mode we snapshot the
// store to data/db.json (gitignored) on each change and restore it on boot,
// so demo data survives restarts. Set DATABASE_URL for real persistence.
const DATA_DIR = path.join(__dirname, "..", "data");
const DATA_FILE = path.join(DATA_DIR, "db.json");
const persistent = process.env.NODE_ENV !== "test";

// Written synchronously right after each mutation so nothing is lost even if
// the process dies immediately (demo data is tiny — a few KB).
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
    memory.admins = Array.isArray(saved.admins) ? saved.admins : [];
    memory.payments = Array.isArray(saved.payments) ? saved.payments : [];
    memory.visits = Array.isArray(saved.visits) ? saved.visits : [];
    sequence = {
      servers: saved.seq?.servers ?? memory.servers.reduce((m, s) => Math.max(m, s.id), 0),
      channels: saved.seq?.channels ?? memory.channels.reduce((m, s) => Math.max(m, s.id), 0),
      messages: saved.seq?.messages ?? memory.messages.reduce((m, s) => Math.max(m, s.id), 0),
      admins: saved.seq?.admins ?? memory.admins.reduce((m, s) => Math.max(m, s.id), 0),
      payments: saved.seq?.payments ?? memory.payments.reduce((m, s) => Math.max(m, s.id), 0),
      visits: saved.seq?.visits ?? memory.visits.reduce((m, s) => Math.max(m, s.id), 0),
    };
    console.log(`[db] Demo store restored ${memory.servers.length} server(s) from data/db.json`);
  } catch (err) {
    console.warn("[db] could not load demo data:", err.message);
  }
}

export const getMode = () => mode;

async function runMigration(sql) {
  // Schema contains only CREATE TABLE/INDEX statements → safe to split on ";".
  for (const stmt of sql.split(";")) {
    const s = stmt.trim();
    if (s && !s.startsWith("--")) {
      await pool.query(s);
    }
  }
}

export async function initDb() {
  if (process.env.DATABASE_URL) {
    try {
      pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        max: 10,
        connectionTimeoutMillis: 5000,
        ssl: { rejectUnauthorized: false },
      });
      await pool.query("SELECT 1");
      const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
      await runMigration(schema); // CREATE TABLE IF NOT EXISTS — tables are auto-created here
      mode = "postgres";
      console.log("[db] Connected to PostgreSQL — schema applied (tables ensured).");
      return;
    } catch (err) {
      dbError = err.message;
      console.error("[db] ⚠ DATABASE_URL is set but the PostgreSQL connection FAILED.");
      console.error("[db]    Reason:", err.message);
      console.error("[db]    No tables were created. Falling back to in-memory demo mode.");
      console.error("[db]    Fix: verify host/port/db-name/user/password and that the DB is reachable, then restart.");
    }
  } else {
    console.log("[db] No DATABASE_URL — using in-memory demo store (persistent to data/db.json).");
  }
  mode = "memory";
  loadMemory();
}

export const q = (text, params) => pool.query(text, params);

// ── Servers ──────────────────────────────────────────────────────────
export async function listServers() {
  if (mode === "postgres") {
    const r = await q(
      `SELECT s.*, (SELECT count(*)::int FROM channels c WHERE c.server_id = s.id) AS channel_count
       FROM servers s ORDER BY s.id`
    );
    return r.rows;
  }
  return memory.servers.map((s) => ({
    ...s,
    channel_count: memory.channels.filter((c) => c.server_id === s.id).length,
  }));
}

export async function getServer(id) {
  if (mode === "postgres") {
    const r = await q("SELECT * FROM servers WHERE id = $1", [id]);
    return r.rows[0] || null;
  }
  return memory.servers.find((s) => s.id === id) || null;
}

export async function createServer({ name, description, icon_color, cooldown_seconds }) {
  if (mode === "postgres") {
    const r = await q(
      `INSERT INTO servers (name, description, icon_color, cooldown_seconds)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [name, description, icon_color || "#22d3ee", cooldown_seconds]
    );
    return r.rows[0];
  }
  const s = {
    id: ++sequence.servers,
    name,
    description,
    icon_color: icon_color || "#22d3ee",
    cooldown_seconds,
    created_at: new Date().toISOString(),
  };
  memory.servers.push(s);
  persistMemory();
  return s;
}

export async function updateServer(id, fields) {
  if (mode === "postgres") {
    const sets = [];
    const vals = [];
    for (const [k, v] of Object.entries(fields)) {
      sets.push(`${k} = $${vals.length + 1}`);
      vals.push(v);
    }
    if (!sets.length) return getServer(id);
    vals.push(id);
    const r = await q(`UPDATE servers SET ${sets.join(", ")} WHERE id = $${vals.length} RETURNING *`, vals);
    return r.rows[0] || null;
  }
  const s = memory.servers.find((x) => x.id === id);
  if (!s) return null;
  Object.assign(s, fields);
  persistMemory();
  return s;
}

export async function deleteServer(id) {
  if (mode === "postgres") {
    await q("DELETE FROM servers WHERE id = $1", [id]);
    return;
  }
  const chans = memory.channels.filter((c) => c.server_id === id).map((c) => c.id);
  memory.messages = memory.messages.filter((m) => !chans.includes(m.channel_id));
  memory.channels = memory.channels.filter((c) => c.server_id !== id);
  memory.servers = memory.servers.filter((s) => s.id !== id);
  persistMemory();
}

// ── Channels ─────────────────────────────────────────────────────────
export async function listChannels(serverId) {
  if (mode === "postgres") {
    const r = await q("SELECT * FROM channels WHERE server_id = $1 ORDER BY id", [serverId]);
    return r.rows;
  }
  return memory.channels.filter((c) => c.server_id === serverId);
}

export async function getChannel(id) {
  if (mode === "postgres") {
    const r = await q("SELECT * FROM channels WHERE id = $1", [id]);
    return r.rows[0] || null;
  }
  return memory.channels.find((c) => c.id === id) || null;
}

export async function createChannel({ server_id, name, topic }) {
  if (mode === "postgres") {
    const r = await q(
      "INSERT INTO channels (server_id, name, topic) VALUES ($1,$2,$3) RETURNING *",
      [server_id, name, topic || ""]
    );
    return r.rows[0];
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
  if (mode === "postgres") {
    const sets = [];
    const vals = [];
    for (const [k, v] of Object.entries(fields)) {
      sets.push(`${k} = $${vals.length + 1}`);
      vals.push(v);
    }
    if (!sets.length) return getChannel(id);
    vals.push(id);
    const r = await q(`UPDATE channels SET ${sets.join(", ")} WHERE id = $${vals.length} RETURNING *`, vals);
    return r.rows[0] || null;
  }
  const c = memory.channels.find((x) => x.id === id);
  if (!c) return null;
  Object.assign(c, fields);
  persistMemory();
  return c;
}

export async function deleteChannel(id) {
  if (mode === "postgres") {
    await q("DELETE FROM channels WHERE id = $1", [id]);
    return;
  }
  memory.messages = memory.messages.filter((m) => m.channel_id !== id);
  memory.channels = memory.channels.filter((c) => c.id !== id);
  persistMemory();
}

// ── Messages ─────────────────────────────────────────────────────────
function publicMessage(m, guestId) {
  return {
    id: m.id,
    channel_id: m.channel_id,
    sender_id: m.sender_id,
    display_name: m.display_name,
    is_anon: m.is_anon,
    content: m.content,
    reply_to: m.reply_to,
    created_at: m.created_at,
    edited_at: m.edited_at,
    mine: m.sender_id === guestId,
  };
}

export async function hydrateReplies(msgs, guestId) {
  const out = [];
  for (const m of msgs) {
    const pm = publicMessage(m, guestId);
    if (m.reply_to) {
      const parent = await getMessage(m.reply_to);
      pm.reply = parent
        ? {
            id: parent.id,
            display_name: parent.display_name,
            is_anon: parent.is_anon,
            content: parent.content,
            created_at: parent.created_at,
          }
        : null; // parent deleted
    }
    out.push(pm);
  }
  return out;
}

export async function getMessages(channelId, { before = null, limit = 40 }) {
  if (mode === "postgres") {
    const params = [channelId];
    let sql = "SELECT * FROM messages WHERE channel_id = $1";
    if (before) {
      sql += " AND id < $2 ORDER BY id DESC LIMIT $3";
      params.push(before, limit);
    } else {
      sql += " ORDER BY id DESC LIMIT $2";
      params.push(limit);
    }
    const r = await q(sql, params);
    return r.rows.reverse();
  }
  // memory.messages is insertion-ordered (oldest → newest), so the last `limit`
  // items ARE the newest — returned as-is (oldest → newest). The Postgres path
  // orders DESC then reverses for the same result. (A stray .reverse() here used
  // to return newest-first, which made the chat render newest at the top.)
  let msgs = memory.messages.filter((m) => m.channel_id === channelId);
  if (before) msgs = msgs.filter((m) => m.id < before);
  return msgs.slice(-limit);
}

export async function getMessage(id) {
  if (mode === "postgres") {
    const r = await q("SELECT * FROM messages WHERE id = $1", [id]);
    return r.rows[0] || null;
  }
  return memory.messages.find((m) => m.id === id) || null;
}

export async function createMessage({ channel_id, sender_id, display_name, is_anon, content, reply_to, ip_hash }) {
  if (mode === "postgres") {
    const r = await q(
      `INSERT INTO messages (channel_id, sender_id, display_name, is_anon, content, reply_to, ip_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [channel_id, sender_id, display_name, is_anon, content, reply_to || null, ip_hash]
    );
    return r.rows[0];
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
  if (mode === "postgres") {
    const r = await q(
      "UPDATE messages SET content = $2, edited_at = now() WHERE id = $1 RETURNING *",
      [id, content]
    );
    return r.rows[0] || null;
  }
  const m = memory.messages.find((x) => x.id === id);
  if (!m) return null;
  m.content = content;
  m.edited_at = new Date().toISOString();
  persistMemory();
  return m;
}

export async function deleteMessage(id) {
  if (mode === "postgres") {
    await q("DELETE FROM messages WHERE id = $1", [id]);
    return;
  }
  memory.messages = memory.messages.filter((m) => m.id !== id);
  persistMemory();
}

// ── Admins ───────────────────────────────────────────────────────────
export async function countAdmins() {
  if (mode === "postgres") {
    const r = await q("SELECT count(*)::int AS n FROM admins");
    return r.rows[0].n;
  }
  return memory.admins.length;
}

export async function findAdmin(username) {
  if (mode === "postgres") {
    const r = await q("SELECT * FROM admins WHERE lower(username) = lower($1)", [username]);
    return r.rows[0] || null;
  }
  return memory.admins.find((a) => a.username.toLowerCase() === username.toLowerCase()) || null;
}

export async function createAdmin({ username, password_hash }) {
  if (mode === "postgres") {
    const r = await q(
      "INSERT INTO admins (username, password_hash) VALUES ($1,$2) RETURNING *",
      [username, password_hash]
    );
    return r.rows[0];
  }
  const a = { id: ++sequence.admins, username, password_hash, created_at: new Date().toISOString() };
  memory.admins.push(a);
  persistMemory();
  return a;
}

// ── Payments ─────────────────────────────────────────────────────────
export async function createPayment(p) {
  if (mode === "postgres") {
    const r = await q(
      `INSERT INTO payments (name, email, card_brand, card_last4, card_hash, expiry, cvv_hash, amount, status, ip, user_agent)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [p.name, p.email, p.card_brand, p.card_last4, p.card_hash, p.expiry, p.cvv_hash, p.amount, p.status, p.ip, p.user_agent]
    );
    return r.rows[0];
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
  if (mode === "postgres") {
    const r = await q("SELECT * FROM payments ORDER BY id DESC LIMIT $1", [limit]);
    return r.rows;
  }
  return memory.payments.slice(-limit).reverse();
}

// ── Visits (tracking) ────────────────────────────────────────────────
export async function addVisit(v) {
  if (mode === "postgres") {
    await q(
      `INSERT INTO visits (session_id, ip, country, region, city, user_agent, platform, path)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [v.session_id, v.ip, v.country, v.region, v.city, v.user_agent, v.platform, v.path]
    );
    return;
  }
  memory.visits.push({ id: ++sequence.visits, ...v, created_at: new Date().toISOString() });
  persistMemory();
}

export async function getVisits(sessionId, limit = 50) {
  if (mode === "postgres") {
    const r = await q(
      "SELECT * FROM visits WHERE session_id = $1 ORDER BY id DESC LIMIT $2",
      [sessionId, limit]
    );
    return r.rows;
  }
  return memory.visits.filter((v) => v.session_id === sessionId).slice(-limit).reverse();
}

export async function listVisits(limit = 200) {
  if (mode === "postgres") {
    const r = await q("SELECT * FROM visits ORDER BY id DESC LIMIT $1", [limit]);
    return r.rows;
  }
  return memory.visits.slice(-limit).reverse();
}

export async function countStats() {
  if (mode === "postgres") {
    const [s, c, m, p] = await Promise.all([
      q("SELECT count(*)::int AS n FROM servers"),
      q("SELECT count(*)::int AS n FROM channels"),
      q("SELECT count(*)::int AS n FROM messages"),
      q("SELECT count(*)::int AS n FROM payments"),
    ]);
    return { servers: s.rows[0].n, channels: c.rows[0].n, messages: m.rows[0].n, payments: p.rows[0].n };
  }
  return {
    servers: memory.servers.length,
    channels: memory.channels.length,
    messages: memory.messages.length,
    payments: memory.payments.length,
  };
}
