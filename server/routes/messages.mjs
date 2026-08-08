// Message routes — list/send in a channel, edit/delete your own (or admin).
import { Router } from "express";
import * as dbChannels from "../db/channels.mjs";
import * as dbServers from "../db/servers.mjs";
import * as dbMessages from "../db/messages.mjs";
import * as dbUsers from "../db/users.mjs";
import { clientIp } from "../geo.mjs";
import { clamp, enforceCooldown, hash, isAdminUser, MAX_MSG, msgLimiter, resolveIdentity } from "./helpers.mjs";
import { deleteUploadByUrl, sanitizeAttachment } from "./upload.mjs";
import { parseAttachment } from "../db/messages.mjs";

// Identity badges shown next to a sender's name:
//   ANON  — anonymous visitor (display name "Anon")
//   GUEST — named visitor without an account
//   USER  — logged-in account (default)
//   OWNER — the account that owns this server
//   ADMIN — role=admin
//   <custom_badge> — the user's self-set badge replaces USER/OWNER/ADMIN
async function attachBadges(msgs, server) {
  const ids = [
    ...new Set(
      msgs
        .filter((m) => typeof m.sender_id === "string" && m.sender_id.startsWith("u:"))
        .map((m) => Number(m.sender_id.slice(2)))
    ),
  ];
  const users = ids.length ? await dbUsers.getUsersByIds(ids) : [];
  const byId = new Map(users.map((u) => [u.id, u]));
  for (const m of msgs) {
    if (m.is_anon) {
      m.badge = "ANON";
    } else if (typeof m.sender_id === "string" && m.sender_id.startsWith("u:")) {
      const u = byId.get(Number(m.sender_id.slice(2)));
      m.badge = !u
        ? "GUEST"
        : u.custom_badge ||
          (u.role === "admin" ? "ADMIN" : server && Number(server.owner_id) === Number(u.id) ? "OWNER" : "USER");
    } else {
      m.badge = "GUEST";
    }
  }
  return msgs;
}

export function messageRoutes(hub) {
  const router = Router();

  router.get("/channels/:id/messages", async (req, res) => {
    const channel = await dbChannels.getChannel(clamp(req.params.id, 1, 1e9, 0));
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    const ident = resolveIdentity(req, res);
    const before = req.query.before ? clamp(req.query.before, 1, 1e9, 0) : null;
    const limit = clamp(req.query.limit, 1, 100, 40);
    const msgs = await dbMessages.getMessages(channel.id, { before, limit });
    const hydrated = await dbMessages.hydrateReplies(msgs, ident.id);
    const server = await dbServers.getServer(channel.server_id);
    await attachBadges(hydrated, server);
    res.json({ messages: hydrated, hasMore: msgs.length === limit });
  });

  router.post("/channels/:id/messages", msgLimiter, async (req, res) => {
    const channel = await dbChannels.getChannel(clamp(req.params.id, 1, 1e9, 0));
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    const server = await dbServers.getServer(channel.server_id);
    const ident = resolveIdentity(req, res);

    const { content, display_name, reply_to } = req.body || {};
    const text = typeof content === "string" ? content.trim() : "";
    const attachment = sanitizeAttachment(req.body?.attachment);
    // A message must have text and/or an attachment.
    if (!text && !attachment) return res.status(400).json({ error: "Message is empty" });
    if (text.length > MAX_MSG)
      return res.status(400).json({ error: `Message too long (max ${MAX_MSG} characters)` });

    const { cooldown, wait } = await enforceCooldown(server, ident);
    if (wait > 0) {
      return res.status(429).json({ error: "Slow down", retryAfter: wait, cooldown });
    }

    let name = typeof display_name === "string" ? display_name.trim().slice(0, 32) : "";
    const isAnon = !name || name.toLowerCase() === "anon";
    if (isAnon) name = "Anon";

    if (reply_to) {
      const parent = await dbMessages.getMessage(clamp(reply_to, 1, 1e9, 0));
      if (!parent) return res.status(400).json({ error: "Reply target not found" });
    }

    const msg = await dbMessages.createMessage({
      channel_id: channel.id,
      sender_id: ident.id,
      display_name: name,
      is_anon: isAnon,
      content: text,
      attachment,
      reply_to: reply_to ? clamp(reply_to, 1, 1e9, 0) : null,
      ip_hash: hash(clientIp(req)).slice(0, 16),
    });

    // Logged-in users get this server added to their synced sidebar list.
    if (ident.kind === "user" && server) await dbServers.joinServer(ident.userId, server.id);

    const [hydrated] = await dbMessages.hydrateReplies([msg], ident.id);
    await attachBadges([hydrated], server); // badges are attached in-place
    hub.broadcastToChannel(channel.id, { type: "message:new", message: hydrated });
    res.status(201).json(hydrated);
  });

  const canModify = async (req, res) => {
    const msg = await dbMessages.getMessage(clamp(req.params.id, 1, 1e9, 0));
    if (!msg) {
      res.status(404).json({ error: "Message not found" });
      return null;
    }
    const ident = resolveIdentity(req, res);
    if (!isAdminUser(req) && msg.sender_id !== ident.id) {
      res.status(403).json({ error: "You can only modify your own messages" });
      return null;
    }
    return { msg, ident };
  };

  router.patch("/messages/:id", async (req, res) => {
    const ctx = await canModify(req, res);
    if (!ctx) return;
    const { content } = req.body || {};
    const text = typeof content === "string" ? content.trim() : "";
    if (!text) return res.status(400).json({ error: "Message is empty" });
    if (text.length > MAX_MSG)
      return res.status(400).json({ error: `Message too long (max ${MAX_MSG} characters)` });
    const updated = await dbMessages.updateMessage(ctx.msg.id, { content: text });
    const [hydrated] = await dbMessages.hydrateReplies([updated], ctx.ident.id);
    const channel = await dbChannels.getChannel(ctx.msg.channel_id);
    const server = channel ? await dbServers.getServer(channel.server_id) : null;
    await attachBadges([hydrated], server); // badges are attached in-place
    hub.broadcastToChannel(ctx.msg.channel_id, { type: "message:update", message: hydrated });
    res.json(hydrated);
  });

  router.delete("/messages/:id", async (req, res) => {
    const ctx = await canModify(req, res);
    if (!ctx) return;
    await dbMessages.deleteMessage(ctx.msg.id);
    // Free the stored file when an attached message is deleted. In MySQL mode
    // ctx.msg.attachment is the raw TEXT column (a JSON string), so normalize
    // it first — otherwise files would orphan on disk.
    const att = parseAttachment(ctx.msg.attachment);
    if (att?.url) deleteUploadByUrl(att.url);
    hub.broadcastToChannel(ctx.msg.channel_id, {
      type: "message:delete",
      id: ctx.msg.id,
      channelId: ctx.msg.channel_id,
    });
    res.json({ ok: true });
  });

  return router;
}
