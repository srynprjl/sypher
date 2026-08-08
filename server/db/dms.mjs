// Direct messages — conversations between two logged-in users.
// Conversations always store the pair as (user_a < user_b) so the unique key
// dedupes both directions. Bodies are encrypted at rest like channel messages
// (server/crypto.mjs); the server decrypts on read so the API surface is
// identical to channel messages.
import { isMysql, memory, persistMemory, run, select, sequence } from "./index.mjs";
import { decryptText, encryptText } from "../crypto.mjs";

const pair = (a, b) => {
  const na = Number(a);
  const nb = Number(b);
  return na < nb ? [na, nb] : [nb, na];
};

export async function getOrCreateConversation(userA, userB) {
  const [a, b] = pair(userA, userB);
  const existing = await findConversation(a, b);
  if (existing) return existing;
  if (isMysql()) {
    const res = await run("INSERT INTO conversations (user_a, user_b) VALUES (?,?)", [a, b]);
    const rows = await select("SELECT * FROM conversations WHERE id = ?", [res.insertId]);
    return rows[0];
  }
  const c = { id: ++sequence.conversations, user_a: a, user_b: b, created_at: new Date().toISOString() };
  memory.conversations.push(c);
  persistMemory();
  return c;
}

export async function findConversation(userA, userB) {
  const [a, b] = pair(userA, userB);
  if (isMysql()) {
    const rows = await select("SELECT * FROM conversations WHERE user_a = ? AND user_b = ?", [a, b]);
    return rows[0] || null;
  }
  return memory.conversations.find((c) => c.user_a === a && c.user_b === b) || null;
}

export async function getConversation(id) {
  if (isMysql()) {
    const rows = await select("SELECT * FROM conversations WHERE id = ?", [id]);
    return rows[0] || null;
  }
  return memory.conversations.find((c) => c.id === Number(id)) || null;
}

// Is this user a participant? (Admins may moderate any conversation.)
export function isParticipant(conv, userId, isAdmin = false) {
  if (!conv) return false;
  if (isAdmin) return true;
  const n = Number(userId);
  return Number(conv.user_a) === n || Number(conv.user_b) === n;
}

export async function listMyConversations(userId) {
  const n = Number(userId);
  if (isMysql()) {
    return select(
      `SELECT * FROM conversations WHERE user_a = ? OR user_b = ? ORDER BY id DESC`,
      [n, n]
    );
  }
  return memory.conversations
    .filter((c) => Number(c.user_a) === n || Number(c.user_b) === n)
    .sort((a, b) => b.id - a.id);
}

export async function createDmMessage({ conversation_id, sender_id, content }) {
  const content_enc = encryptText(content);
  if (isMysql()) {
    const res = await run(
      "INSERT INTO dm_messages (conversation_id, sender_id, content, content_enc) VALUES (?,?,?,?)",
      [conversation_id, sender_id, "", content_enc]
    );
    const rows = await select("SELECT * FROM dm_messages WHERE id = ?", [res.insertId]);
    return rows[0];
  }
  const m = {
    id: ++sequence.dm_messages,
    conversation_id,
    sender_id,
    content: "",
    content_enc,
    created_at: new Date().toISOString(),
  };
  memory.dm_messages.push(m);
  persistMemory();
  return m;
}

export async function getDmMessages(conversationId, { before = null, limit = 40 } = {}) {
  if (isMysql()) {
    const params = [conversationId];
    let sql = "SELECT * FROM dm_messages WHERE conversation_id = ?";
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
  let msgs = memory.dm_messages.filter((m) => m.conversation_id === Number(conversationId));
  if (before) msgs = msgs.filter((m) => m.id < Number(before));
  return msgs.slice(-limit);
}

export async function getLastDmMessage(conversationId) {
  if (isMysql()) {
    const rows = await select("SELECT * FROM dm_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 1", [conversationId]);
    return rows[0] || null;
  }
  const list = memory.dm_messages.filter((m) => m.conversation_id === Number(conversationId));
  return list[list.length - 1] || null;
}

// Public shape for a DM message: body decrypted, sender as "u:<id>".
export function publicDmMessage(m, meId) {
  return {
    id: m.id,
    conversation_id: m.conversation_id,
    sender_id: `u:${m.sender_id}`,
    content: decryptText(m.content_enc) ?? m.content,
    created_at: m.created_at,
    mine: Number(m.sender_id) === Number(meId),
  };
}
