// Channels.
import { isMysql, memory, persistMemory, run, select, sequence } from "./index.mjs";

export async function listChannels(serverId) {
  if (isMysql()) {
    return select("SELECT * FROM channels WHERE server_id = ? ORDER BY id", [serverId]);
  }
  return memory.channels.filter((c) => c.server_id === serverId);
}

export async function getChannel(id) {
  if (isMysql()) {
    const rows = await select("SELECT * FROM channels WHERE id = ?", [id]);
    return rows[0] || null;
  }
  return memory.channels.find((c) => c.id === id) || null;
}

export async function createChannel({ server_id, name, topic }) {
  if (isMysql()) {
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
  if (isMysql()) {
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
  if (isMysql()) {
    await run("DELETE FROM channels WHERE id = ?", [id]);
    return;
  }
  memory.messages = memory.messages.filter((m) => m.channel_id !== id);
  memory.channels = memory.channels.filter((c) => c.id !== id);
  persistMemory();
}
