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
  const u = { id: ++sequence.users, username, password_hash, role, created_at: new Date().toISOString() };
  memory.users.push(u);
  persistMemory();
  return u;
}
