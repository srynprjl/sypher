// Aggregate counters for the admin console.
import { isMysql, memory, select } from "./index.mjs";

export async function countStats() {
  if (isMysql()) {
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
