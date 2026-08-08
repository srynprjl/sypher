// Direct-message routes — private conversations between logged-in users, plus
// the small user lookups DMs and the badge setting need:
//   GET    /dm/conversations            my conversations (with other user + last msg)
//   POST   /dm/conversations            start (or reopen) a DM with {userId}
//   GET    /dm/conversations/:id/messages
//   POST   /dm/conversations/:id/messages   send (broadcasts dm:new to both users)
//   GET    /users/by-username/:username     resolve a username to start a DM
//   PATCH  /me/badge                        set your custom chat badge
// All require a logged-in account; admins may read any conversation (moderation).
import { Router } from "express";
import * as dbDms from "../db/dms.mjs";
import * as dbUsers from "../db/users.mjs";
import { BADGE_RE, isAdminUser, msgLimiter, requireUser } from "./helpers.mjs";

// Badge for a DM sender: custom badge, else ADMIN/USER (no server context here,
// so OWNER never applies).
async function dmBadge(userId) {
  const u = await dbUsers.getUserById(userId);
  if (!u) return "USER";
  return u.custom_badge || (u.role === "admin" ? "ADMIN" : "USER");
}

export function dmRoutes(hub) {
  const router = Router();

  // Enrich a conversation row with the other participant + last message.
  const enrich = async (conv, meId) => {
    const otherId = Number(conv.user_a) === Number(meId) ? conv.user_b : conv.user_a;
    const other = await dbUsers.getUserById(otherId);
    const last = await dbDms.getLastDmMessage(conv.id);
    return {
      id: conv.id,
      other: other ? { id: other.id, username: other.username, role: other.role, custom_badge: other.custom_badge } : { id: otherId, username: "user", role: "user", custom_badge: null },
      last_message: last ? { ...dbDms.publicDmMessage(last, meId), badge: await dmBadge(last.sender_id), display_name: last.sender_id === otherId && other ? other.username : "you" } : null,
    };
  };

  router.get("/dm/conversations", requireUser, async (req, res) => {
    const meId = Number(req.user.sub);
    const convs = await dbDms.listMyConversations(meId);
    res.json(await Promise.all(convs.map((c) => enrich(c, meId))));
  });

  router.post("/dm/conversations", requireUser, async (req, res) => {
    const meId = Number(req.user.sub);
    const otherId = Number(req.body?.userId);
    if (!Number.isInteger(otherId) || otherId < 1) return res.status(400).json({ error: "A valid user id is required" });
    if (otherId === meId) return res.status(400).json({ error: "You can't message yourself" });
    const other = await dbUsers.getUserById(otherId);
    if (!other) return res.status(404).json({ error: "User not found" });
    const conv = await dbDms.getOrCreateConversation(meId, otherId);
    res.status(201).json(await enrich(conv, meId));
  });

  const loadConv = async (req, res) => {
    const conv = await dbDms.getConversation(Number(req.params.id));
    if (!conv || !dbDms.isParticipant(conv, req.user.sub, isAdminUser(req))) {
      res.status(404).json({ error: "Conversation not found" });
      return null;
    }
    return conv;
  };

  router.get("/dm/conversations/:id/messages", requireUser, async (req, res) => {
    const conv = await loadConv(req, res);
    if (!conv) return;
    const meId = Number(req.user.sub);
    const before = req.query.before ? Number(req.query.before) : null;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
    const rows = await dbDms.getDmMessages(conv.id, { before, limit });
    const out = await Promise.all(
      rows.map(async (m) => {
        const senderId = Number(m.sender_id);
        const sender = await dbUsers.getUserById(senderId);
        return {
          ...dbDms.publicDmMessage(m, meId),
          display_name: sender ? sender.username : "user",
          badge: await dmBadge(senderId),
        };
      })
    );
    res.json({ messages: out, hasMore: rows.length === limit });
  });

  router.post("/dm/conversations/:id/messages", requireUser, msgLimiter, async (req, res) => {
    const conv = await loadConv(req, res);
    if (!conv) return;
    const meId = Number(req.user.sub);
    const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
    if (!content) return res.status(400).json({ error: "Message is empty" });
    if (content.length > 4000) return res.status(400).json({ error: "Message too long (max 4000 characters)" });
    const row = await dbDms.createDmMessage({ conversation_id: conv.id, sender_id: meId, content });
    const me = await dbUsers.getUserById(meId);
    const msg = {
      ...dbDms.publicDmMessage(row, meId),
      display_name: me ? me.username : "user",
      badge: await dmBadge(meId),
    };
    const otherId = Number(conv.user_a) === meId ? conv.user_b : conv.user_a;
    // Deliver to BOTH participants (the sender's own socket echoes back — the
    // client dedupes by message id, same as channel messages).
    hub.broadcastToUser(meId, { type: "dm:new", message: msg });
    hub.broadcastToUser(otherId, { type: "dm:new", message: msg });
    res.status(201).json(msg);
  });

  // Resolve a username to start a DM. Only returns the public handle — no
  // hashes, no emails.
  router.get("/users/by-username/:username", requireUser, async (req, res) => {
    const u = await dbUsers.findUser(String(req.params.username || "").trim());
    res.json(u ? { id: u.id, username: u.username, role: u.role } : null);
  });

  // Self-set chat badge (replaces the auto USER/OWNER/ADMIN badge).
  router.patch("/me/badge", requireUser, async (req, res) => {
    const raw = typeof req.body?.badge === "string" ? req.body.badge.trim() : "";
    if (raw && !BADGE_RE.test(raw)) return res.status(400).json({ error: "Badge must be ≤24 chars: letters, numbers, _ - +" });
    await dbUsers.setCustomBadge(Number(req.user.sub), raw || null);
    res.json({ ok: true, badge: raw || null });
  });

  return router;
}
