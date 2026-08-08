// Users (accounts; admins are users with role='admin').
import { isMysql, memory, persistMemory, run, select, sequence } from "./index.mjs";

export async function findUser(username) {
  if (isMysql()) {
    const rows = await select("SELECT * FROM users WHERE LOWER(username) = LOWER(?)", [username]);
    return rows[0] || null;
  }
  return memory.users.find((u) => u.username.toLowerCase() === username.toLowerCase()) || null;
}

export async function createUser({ username, password_hash, role = "user" }) {
  if (isMysql()) {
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
  const u = { id: ++sequence.users, username, password_hash, role, custom_badge: null, created_at: new Date().toISOString() };
  memory.users.push(u);
  persistMemory();
  return u;
}

// Single user lookup by id (badge computation, DMs, /auth/me enrichment).
export async function getUserById(id) {
  if (isMysql()) {
    const rows = await select("SELECT id, username, role, custom_badge FROM users WHERE id = ?", [id]);
    return rows[0] || null;
  }
  return memory.users.find((u) => u.id === Number(id)) || null;
}

// Batch lookup — badges on a message page touch up to `limit` users; one query
// instead of one per message.
export async function getUsersByIds(ids) {
  if (!ids.length) return [];
  if (isMysql()) {
    const placeholders = ids.map(() => "?").join(",");
    return select(`SELECT id, username, role, custom_badge FROM users WHERE id IN (${placeholders})`, ids);
  }
  const set = new Set(ids.map((i) => Number(i)));
  return memory.users.filter((u) => set.has(u.id));
}

// Set (or clear, with null/"") the user's self-chosen chat badge.
export async function setCustomBadge(userId, badge) {
  const value = badge ? String(badge).trim().slice(0, 24) : null;
  if (isMysql()) {
    await run("UPDATE users SET custom_badge = ? WHERE id = ?", [value, userId]);
    return value;
  }
  const u = memory.users.find((x) => x.id === Number(userId));
  if (u) {
    u.custom_badge = value;
    persistMemory();
  }
  return value;
}
