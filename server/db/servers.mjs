// Servers + user↔server memberships.
import { isMysql, memory, newId, persistMemory, run, select, sequence } from "./index.mjs";

const channelCount = async (serverId) => {
  if (isMysql()) {
    const rows = await select("SELECT COUNT(*) AS n FROM channels WHERE server_id = ?", [serverId]);
    return Number(rows[0].n);
  }
  return memory.channels.filter((c) => c.server_id === serverId).length;
};

const withChannelCount = (s) => ({ ...s, channel_count: memory.channels.filter((c) => c.server_id === s.id).length });

export async function listServers() {
  if (isMysql()) {
    return select(
      `SELECT s.*, (SELECT COUNT(*) FROM channels c WHERE c.server_id = s.id) AS channel_count
       FROM servers s ORDER BY s.created_at`
    );
  }
  return memory.servers.map(withChannelCount).sort((a, b) => (a.created_at > b.created_at ? 1 : -1));
}

// Servers a logged-in user owns or has messaged in (sidebar, synced devices).
export async function listMyServers(userId) {
  if (isMysql()) {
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
  return [...owned, ...joined.filter((j) => !owned.some((o) => o.id === j.id))].map(withChannelCount);
}

// Admin-broadcast servers — shown in EVERY visitor's sidebar (visibility 'all').
export async function listAllVisibleServers() {
  if (isMysql()) {
    return select(
      `SELECT s.*, (SELECT COUNT(*) FROM channels c WHERE c.server_id = s.id) AS channel_count
       FROM servers s WHERE s.visibility = 'all' ORDER BY s.created_at`
    );
  }
  return memory.servers.filter((s) => s.visibility === "all").map(withChannelCount);
}

// The public directory — anyone can browse & join these ('public' + 'all').
export async function listPublicServers() {
  if (isMysql()) {
    return select(
      `SELECT s.*, (SELECT COUNT(*) FROM channels c WHERE c.server_id = s.id) AS channel_count
       FROM servers s WHERE s.visibility IN ('public','all') ORDER BY s.created_at`
    );
  }
  return memory.servers.filter((s) => s.visibility === "public" || s.visibility === "all").map(withChannelCount);
}

export async function getServer(id) {
  if (isMysql()) {
    const rows = await select("SELECT * FROM servers WHERE id = ?", [id]);
    return rows[0] || null;
  }
  return memory.servers.find((s) => s.id === id) || null;
}

// Resolve a custom invite-link slug (/c/<slug>).
export async function getServerBySlug(slug) {
  if (isMysql()) {
    const rows = await select("SELECT * FROM servers WHERE slug = ?", [slug]);
    return rows[0] || null;
  }
  return memory.servers.find((s) => s.slug === slug) || null;
}

// Is a slug already in use by another server? (409 on PATCH/create.)
export async function slugTaken(slug, exceptId = null) {
  if (isMysql()) {
    const rows = await select("SELECT id FROM servers WHERE slug = ? AND id <> ?", [slug, exceptId || ""]);
    return rows.length > 0;
  }
  return memory.servers.some((s) => s.slug === slug && s.id !== exceptId);
}

export async function createServer({ name, description, welcome_text, icon_color, cooldown_seconds, owner_id = null, visibility = "link", slug = null }) {
  const id = newId();
  if (isMysql()) {
    await run(
      "INSERT INTO servers (id, name, description, welcome_text, icon_color, cooldown_seconds, owner_id, visibility, slug) VALUES (?,?,?,?,?,?,?,?,?)",
      [id, name, description, welcome_text || "", icon_color || "#f97316", cooldown_seconds, owner_id, visibility, slug]
    );
    return getServer(id);
  }
  const s = {
    id,
    name,
    description,
    welcome_text: welcome_text || "",
    icon_color: icon_color || "#f97316",
    cooldown_seconds,
    owner_id,
    visibility,
    slug,
    created_at: new Date().toISOString(),
  };
  memory.servers.push(s);
  persistMemory();
  return s;
}

export async function updateServer(id, fields) {
  if (isMysql()) {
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
  if (isMysql()) {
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

// Distinct identities that have sent at least one message in the server.
// Used for the "N members" figure on the join info screen.
export async function serverMemberCount(serverId) {
  if (isMysql()) {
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

// ── User ↔ server memberships (cross-device sidebar sync) ────────────
export async function joinServer(userId, serverId) {
  if (isMysql()) {
    // INSERT IGNORE: joining twice is a no-op.
    await run("INSERT IGNORE INTO user_servers (user_id, server_id) VALUES (?,?)", [userId, serverId]);
    return;
  }
  if (!memory.user_servers.some((u) => u.user_id === userId && u.server_id === serverId)) {
    memory.user_servers.push({ id: ++sequence.user_servers, user_id: userId, server_id: serverId, created_at: new Date().toISOString() });
    persistMemory();
  }
}
