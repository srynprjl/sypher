// Messages.
import { isMysql, memory, persistMemory, run, select, sequence } from "./index.mjs";
import { decryptText, encryptText } from "../crypto.mjs";

// attachment is a JSON blob in MySQL and a plain object in memory mode.
// Exported so route code (e.g. deleting a message and its file) can normalize
// either representation without duplicating the parse.
export function parseAttachment(a) {
  if (!a) return null;
  try {
    const v = typeof a === "string" ? JSON.parse(a) : a;
    return v && typeof v.url === "string" && typeof v.kind === "string" ? v : null;
  } catch {
    return null;
  }
}

function publicMessage(m, identityId) {
  return {
    id: m.id,
    channel_id: m.channel_id,
    sender_id: m.sender_id,
    display_name: m.display_name,
    is_anon: Boolean(m.is_anon),
    // At-rest encryption: content_enc holds the ciphertext for new rows;
    // legacy rows keep plaintext in content.
    content: decryptText(m.content_enc) ?? m.content,
    attachment: parseAttachment(m.attachment),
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
            sender_id: parent.sender_id,
            display_name: parent.display_name,
            is_anon: Boolean(parent.is_anon),
            content: decryptText(parent.content_enc) ?? parent.content,
            created_at: parent.created_at,
          }
        : null; // parent deleted
    }
    out.push(pm);
  }
  return out;
}

export async function getMessages(channelId, { before = null, limit = 40 } = {}) {
  if (isMysql()) {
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
  if (isMysql()) {
    const rows = await select("SELECT * FROM messages WHERE id = ?", [id]);
    return rows[0] || null;
  }
  return memory.messages.find((m) => m.id === id) || null;
}

export async function createMessage({ channel_id, sender_id, display_name, is_anon, content, attachment, reply_to, ip_hash }) {
  // Encrypt the body before it touches storage — see server/crypto.mjs.
  const content_enc = encryptText(content);
  if (isMysql()) {
    const res = await run(
      "INSERT INTO messages (channel_id, sender_id, display_name, is_anon, content, content_enc, attachment, reply_to, ip_hash) VALUES (?,?,?,?,?,?,?,?,?)",
      [channel_id, sender_id, display_name, is_anon ? 1 : 0, "", content_enc, attachment ? JSON.stringify(attachment) : null, reply_to || null, ip_hash]
    );
    return getMessage(res.insertId);
  }
  const m = {
    id: ++sequence.messages,
    channel_id,
    sender_id,
    display_name,
    is_anon,
    content: "", // plaintext only lives in content_enc
    content_enc,
    attachment: attachment || null,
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
  const content_enc = encryptText(content);
  if (isMysql()) {
    await run("UPDATE messages SET content = '', content_enc = ?, edited_at = CURRENT_TIMESTAMP(3) WHERE id = ?", [content_enc, id]);
    return getMessage(id);
  }
  const m = memory.messages.find((x) => x.id === id);
  if (!m) return null;
  m.content = "";
  m.content_enc = content_enc;
  m.edited_at = new Date().toISOString();
  persistMemory();
  return m;
}

export async function deleteMessage(id) {
  if (isMysql()) {
    await run("DELETE FROM messages WHERE id = ?", [id]);
    return;
  }
  memory.messages = memory.messages.filter((m) => m.id !== id);
  persistMemory();
}
