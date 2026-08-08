// Nefonym REST API.
// Security notes:
//  - All SQL is parameterized.
//  - Message edit/delete is ownership-checked server-side (own message OR admin).
//  - Per-server send cooldown enforced server-side (configurable by admin).
//  - Payment fields are validated; card/CVV are hashed, only last4 kept.
//  - Rate limiting on login, message send and payment submit.
import { Router } from "express";
import crypto from "node:crypto";
import rateLimit from "express-rate-limit";
import * as db from "./db.mjs";
import { getMode } from "./db.mjs";
import { clientIp, lookupLocation } from "./geo.mjs";
import {
  GUEST_COOKIE,
  readAdminToken,
  readUserToken,
  verifyToken,
  signAdmin,
  signUser,
  hashPassword,
  verifyPassword,
  adminCookieOpts,
  userCookieOpts,
  guestCookieOpts,
  ADMIN_COOKIE,
  USER_COOKIE,
} from "./auth.mjs";

const GUEST_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const MAX_MSG = 4000;

// ── helpers ──────────────────────────────────────────────────────────
function currentAdmin(req) {
  const token = readAdminToken(req);
  return verifyToken(token);
}

// Logged-in user account (role "user") or null.
function currentUser(req) {
  const token = readUserToken(req);
  const u = verifyToken(token);
  return u && u.role === "user" ? u : null;
}

// The identity messages are attributed to: "u:<userId>" for logged-in users
// (so their edit/delete rights and message grouping follow them across
// devices), or the guest uuid for anonymous visitors.
function resolveIdentity(req, res) {
  const user = currentUser(req);
  if (user) return { kind: "user", userId: Number(user.sub), username: user.username, id: `u:${user.sub}` };
  const guestId = resolveGuestId(req, res);
  return { kind: "guest", guestId, id: guestId };
}

const USERNAME_RE = /^[a-zA-Z0-9_]{3,32}$/;

function resolveGuestId(req, res) {
  let id = req.headers["x-guest-id"];
  if (!GUEST_RE.test(String(id || ""))) id = null;
  if (!id) {
    const c = req.cookies?.[GUEST_COOKIE];
    if (c && GUEST_RE.test(c)) id = c;
  }
  if (!id) id = crypto.randomUUID();
  res.cookie(GUEST_COOKIE, id, guestCookieOpts);
  return id;
}

const clamp = (v, min, max, dflt) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, Math.round(n)));
};

function requireAdmin(req, res, next) {
  const admin = currentAdmin(req);
  if (!admin) return res.status(401).json({ error: "Not authorized" });
  req.admin = admin;
  next();
}

// per-server, per-session send cooldown
const cooldowns = new Map(); // serverId -> Map(sessionId -> lastTs)
// visit logging throttle
const lastVisits = new Map(); // sessionId -> ts

const msgLimiter = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false });
const paymentLimiter = rateLimit({ windowMs: 10 * 60_000, limit: 5, standardHeaders: true, legacyHeaders: false });
const loginLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 12, standardHeaders: true, legacyHeaders: false });

function detectBrand(cardNumber) {
  const n = cardNumber.replace(/\D/g, "");
  if (/^4/.test(n)) return "visa";
  if (/^5[1-5]/.test(n)) return "mastercard";
  if (/^3[47]/.test(n)) return "amex";
  if (/^6/.test(n)) return "discover";
  return "unknown";
}

const hash = (v) => crypto.createHash("sha256").update(String(v)).digest("hex");

// ── router factory ───────────────────────────────────────────────────
export function createRoutes(hub) {
  const router = Router();

  // Health — used by the frontend to detect "backend inactive".
  router.get("/health", (req, res) => {
    res.json({
      ok: true,
      db: getMode(), // "mysql" = connected & tables ensured | "memory" = demo mode
      dbError: db.getDbError(), // why the DB connection failed (null if fine)
      name: "nefonym",
      time: Date.now(),
    });
  });

  // ── Public: servers ──
  // The sidebar list: admins see everything; logged-in users see the servers
  // they own or have messaged in (synced across devices); guests manage their
  // own list in localStorage, so they get an empty list here.
  router.get("/servers", async (req, res) => {
    const admin = currentAdmin(req);
    if (admin) return res.json(await db.listServers());
    const user = currentUser(req);
    if (user) return res.json(await db.listMyServers(Number(user.sub)));
    return res.json([]);
  });

  // Public directory — anyone (guest or logged-in) can browse & join these.
  router.get("/servers/public", async (req, res) => {
    res.json(await db.listPublicServers());
  });

  // Logged-in users create servers. A "general" channel is auto-created so the
  // invite link works immediately, and the creator is added as a member.
  router.post("/servers", async (req, res) => {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: "Log in to create a server" });
    const { name, description, cooldown_seconds, visibility } = req.body || {};
    const n = typeof name === "string" ? name.trim() : "";
    if (n.length < 1 || n.length > 60) return res.status(400).json({ error: "Server name must be 1–60 chars" });
    const server = await db.createServer({
      name: n,
      description: typeof description === "string" ? description.trim().slice(0, 240) : "",
      cooldown_seconds: clamp(cooldown_seconds, 0, 120, 5),
      visibility: visibility === "public" ? "public" : "link",
      owner_id: Number(user.sub),
    });
    await db.createChannel({ server_id: server.id, name: "general", topic: "" });
    await db.joinServer(Number(user.sub), server.id);
    hub.broadcastAll({ type: "servers:changed" });
    res.status(201).json(server);
  });

  router.get("/servers/:id", async (req, res) => {
    const server = await db.getServer(clamp(req.params.id, 1, 1e9, 0));
    if (!server) return res.status(404).json({ error: "Server not found" });
    const channels = await db.listChannels(server.id);
    res.json({ ...server, channels });
  });

  // Logged-in users: save this server to your synced sidebar list.
  router.post("/servers/:id/join", async (req, res) => {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: "Log in to save servers across devices" });
    const server = await db.getServer(clamp(req.params.id, 1, 1e9, 0));
    if (!server) return res.status(404).json({ error: "Server not found" });
    await db.joinServer(Number(user.sub), server.id);
    res.json({ ok: true });
  });

  // Rename / toggle public · link / cooldown — owner or admin only.
  router.patch("/servers/:id", async (req, res) => {
    const server = await db.getServer(clamp(req.params.id, 1, 1e9, 0));
    if (!server) return res.status(404).json({ error: "Server not found" });
    const admin = currentAdmin(req);
    const user = currentUser(req);
    const isOwner = user && Number(server.owner_id) === Number(user.sub);
    if (!admin && !isOwner) return res.status(403).json({ error: "Only the owner or an admin can change this server" });
    const fields = {};
    const { name, description, cooldown_seconds, visibility } = req.body || {};
    if (typeof name === "string" && name.trim()) {
      if (name.trim().length > 60) return res.status(400).json({ error: "Name too long" });
      fields.name = name.trim();
    }
    if (typeof description === "string") fields.description = description.trim().slice(0, 240);
    if (cooldown_seconds !== undefined) fields.cooldown_seconds = clamp(cooldown_seconds, 0, 120, 5);
    if (visibility !== undefined) fields.visibility = visibility === "public" ? "public" : "link";
    const updated = await db.updateServer(server.id, fields);
    hub.broadcastAll({ type: "servers:changed" });
    res.json(updated);
  });

  router.delete("/servers/:id", async (req, res) => {
    const server = await db.getServer(clamp(req.params.id, 1, 1e9, 0));
    if (!server) return res.status(404).json({ error: "Server not found" });
    const admin = currentAdmin(req);
    const user = currentUser(req);
    const isOwner = user && Number(server.owner_id) === Number(user.sub);
    if (!admin && !isOwner) return res.status(403).json({ error: "Only the owner or an admin can delete this server" });
    await db.deleteServer(server.id);
    hub.broadcastAll({ type: "servers:changed" });
    res.json({ ok: true });
  });

  // ── Public: messages ──
  router.get("/channels/:id/messages", async (req, res) => {
    const channel = await db.getChannel(clamp(req.params.id, 1, 1e9, 0));
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    const ident = resolveIdentity(req, res);
    const before = req.query.before ? clamp(req.query.before, 1, 1e9, 0) : null;
    const limit = clamp(req.query.limit, 1, 100, 40);
    const msgs = await db.getMessages(channel.id, { before, limit });
    const hydrated = await db.hydrateReplies(msgs, ident.id);
    res.json({ messages: hydrated, hasMore: msgs.length === limit });
  });

  router.post("/channels/:id/messages", msgLimiter, async (req, res) => {
    const channel = await db.getChannel(clamp(req.params.id, 1, 1e9, 0));
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    const server = await db.getServer(channel.server_id);
    const ident = resolveIdentity(req, res);

    const { content, display_name, reply_to } = req.body || {};
    const text = typeof content === "string" ? content.trim() : "";
    if (!text) return res.status(400).json({ error: "Message is empty" });
    if (text.length > MAX_MSG)
      return res.status(400).json({ error: `Message too long (max ${MAX_MSG} characters)` });

    const cooldown = server?.cooldown_seconds ?? 5;
    if (cooldown > 0) {
      const last = cooldowns.get(server.id)?.get(ident.id) || 0;
      const elapsed = Date.now() - last;
      if (elapsed < cooldown * 1000) {
        return res.status(429).json({
          error: "Slow down",
          retryAfter: Math.ceil((cooldown * 1000 - elapsed) / 1000),
          cooldown,
        });
      }
    }

    let name = typeof display_name === "string" ? display_name.trim().slice(0, 32) : "";
    const isAnon = !name || name.toLowerCase() === "anon";
    if (isAnon) name = "Anon";

    if (reply_to) {
      const parent = await db.getMessage(clamp(reply_to, 1, 1e9, 0));
      if (!parent) return res.status(400).json({ error: "Reply target not found" });
    }

    const msg = await db.createMessage({
      channel_id: channel.id,
      sender_id: ident.id,
      display_name: name,
      is_anon: isAnon,
      content: text,
      reply_to: reply_to ? clamp(reply_to, 1, 1e9, 0) : null,
      ip_hash: hash(clientIp(req)).slice(0, 16),
    });

    // Logged-in users get this server added to their synced sidebar list.
    if (ident.kind === "user" && server) await db.joinServer(ident.userId, server.id);

    if (cooldown > 0) {
      if (!cooldowns.has(server.id)) cooldowns.set(server.id, new Map());
      cooldowns.get(server.id).set(ident.id, Date.now());
    }

    const [hydrated] = await db.hydrateReplies([msg], ident.id);
    hub.broadcastToChannel(channel.id, { type: "message:new", message: hydrated });
    res.status(201).json(hydrated);
  });

  const canModify = async (req, res, kind) => {
    const msg = await db.getMessage(clamp(req.params.id, 1, 1e9, 0));
    if (!msg) {
      res.status(404).json({ error: "Message not found" });
      return null;
    }
    const ident = resolveIdentity(req, res);
    const admin = currentAdmin(req);
    if (!admin && msg.sender_id !== ident.id) {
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
    const updated = await db.updateMessage(ctx.msg.id, { content: text });
    const [hydrated] = await db.hydrateReplies([updated], ctx.ident.id);
    hub.broadcastToChannel(ctx.msg.channel_id, { type: "message:update", message: hydrated });
    res.json(hydrated);
  });

  router.delete("/messages/:id", async (req, res) => {
    const ctx = await canModify(req, res);
    if (!ctx) return;
    await db.deleteMessage(ctx.msg.id);
    hub.broadcastToChannel(ctx.msg.channel_id, {
      type: "message:delete",
      id: ctx.msg.id,
      channelId: ctx.msg.channel_id,
    });
    res.json({ ok: true });
  });

  // ── Public: joke payment logging ──
  router.post("/payments", paymentLimiter, async (req, res) => {
    const { name, email, cardNumber, expiry, cvv } = req.body || {};
    if (typeof name !== "string" || name.trim().length < 1 || name.trim().length > 80)
      return res.status(400).json({ error: "Please enter a name" });
    const digits = String(cardNumber || "").replace(/\D/g, "");
    if (digits.length < 13 || digits.length > 19)
      return res.status(400).json({ error: "Card number looks wrong (13–19 digits)" });
    if (typeof expiry !== "string" || !/^\d{2}\/\d{2}$/.test(expiry))
      return res.status(400).json({ error: "Expiry must be MM/YY" });
    const cvvDigits = String(cvv || "").replace(/\D/g, "");
    if (cvvDigits.length < 3 || cvvDigits.length > 4)
      return res.status(400).json({ error: "CVV must be 3–4 digits" });

    const payment = await db.createPayment({
      name: name.trim().slice(0, 80),
      email: typeof email === "string" ? email.trim().slice(0, 120) : "",
      card_brand: detectBrand(digits),
      card_last4: digits.slice(-4),
      card_hash: hash(`${digits}:${process.env.JWT_SECRET || "nefonym"}`),
      expiry: expiry.trim().slice(0, 5),
      cvv_hash: hash(cvvDigits),
      amount: 999,
      status: "received",
      ip: clientIp(req),
      user_agent: String(req.headers["user-agent"] || "").slice(0, 240),
    });

    res.status(201).json({
      ok: true,
      status: "success",
      payment_id: payment.id,
      joke: "No money was charged — this checkout is a joke. Welcome to the club anyway! 🎉",
    });
  });

  // ── Public: tracking ("your footprint") ──
  router.post("/me/visit", async (req, res) => {
    const guestId = resolveGuestId(req, res);
    const now = Date.now();
    if ((lastVisits.get(guestId) || 0) > now - 60_000) return res.json({ ok: true, throttled: true });
    lastVisits.set(guestId, now);
    const pathStr = String(req.body?.path || "/").slice(0, 200);
    const loc = await lookupLocation(clientIp(req));
    const ua = String(req.headers["user-agent"] || "");
    await db.addVisit({
      session_id: guestId,
      ip: clientIp(req),
      country: loc.country,
      region: loc.region,
      city: loc.city,
      user_agent: ua.slice(0, 300),
      platform: ua.includes("iPhone") || ua.includes("Android") ? "mobile" : ua.includes("Mac") || ua.includes("Windows") || ua.includes("Linux") ? "desktop" : "unknown",
      path: pathStr,
    });
    res.json({ ok: true });
  });

  // Footprint viewer is admin-only. Tracking itself is still logged on every
  // visit (POST /me/visit above) for the admin console.
  router.get("/me/tracking", requireAdmin, async (req, res) => {
    const guestId = resolveGuestId(req, res);
    const visits = await db.getVisits(guestId, 100);
    const ip = clientIp(req);
    const loc = await lookupLocation(ip);
    res.json({
      session_id: guestId,
      ip,
      location: loc,
      user_agent: String(req.headers["user-agent"] || ""),
      visits,
    });
  });

  // ── User auth (open registration) ──
  router.post("/auth/register", loginLimiter, async (req, res) => {
    const { username, password } = req.body || {};
    const name = typeof username === "string" ? username.trim() : "";
    if (!USERNAME_RE.test(name))
      return res.status(400).json({ error: "Username must be 3–32 characters: letters, numbers or _" });
    if (typeof password !== "string" || password.length < 6 || password.length > 100)
      return res.status(400).json({ error: "Password must be 6–100 characters" });
    const user = await db.createUser({ username: name, password_hash: await hashPassword(password) });
    if (!user) return res.status(409).json({ error: "Username already taken" });
    res.cookie(USER_COOKIE, signUser(user.id, user.username), userCookieOpts);
    res.status(201).json({ id: user.id, username: user.username });
  });

  router.post("/auth/login", loginLimiter, async (req, res) => {
    const { username, password } = req.body || {};
    if (typeof username !== "string" || typeof password !== "string" || !username || !password)
      return res.status(400).json({ error: "Missing username or password" });
    const user = await db.findUser(username.trim());
    if (!user || !(await verifyPassword(password, user.password_hash)))
      return res.status(401).json({ error: "Invalid username or password" });
    res.cookie(USER_COOKIE, signUser(user.id, user.username), userCookieOpts);
    res.json({ id: user.id, username: user.username });
  });

  router.post("/auth/logout", (req, res) => {
    res.clearCookie(USER_COOKIE, { path: "/" });
    res.json({ ok: true });
  });

  // Returns { id, username } or null (HTTP 200) so the frontend's "am I logged
  // in?" check doesn't spam 401s.
  router.get("/auth/me", (req, res) => {
    const user = currentUser(req);
    res.json(user ? { id: Number(user.sub), username: user.username } : null);
  });

  // ── Admin auth ──
  router.post("/admin/login", loginLimiter, async (req, res) => {
    const { username, password } = req.body || {};
    if (typeof username !== "string" || typeof password !== "string" || !username || !password)
      return res.status(400).json({ error: "Missing username or password" });
    const admin = await db.findAdmin(username);
    if (!admin || !(await verifyPassword(password, admin.password_hash)))
      return res.status(401).json({ error: "Invalid username or password" });
    res.cookie(ADMIN_COOKIE, signAdmin(admin.id, admin.username), adminCookieOpts);
    res.json({ username: admin.username });
  });

  router.post("/admin/logout", (req, res) => {
    res.clearCookie(ADMIN_COOKIE, { path: "/" });
    res.json({ ok: true });
  });

  // Returns { username: null } (HTTP 200) for anonymous visitors so the
  // frontend's "am I logged in?" check doesn't spam 401s in the console.
  // All other admin routes still enforce auth via requireAdmin.
  router.get("/admin/me", (req, res) => {
    const admin = currentAdmin(req);
    res.json({ username: admin ? admin.username : null });
  });

  router.get("/admin/stats", requireAdmin, async (req, res) => {
    res.json(await db.countStats());
  });

  // ── Admin: servers ──
  router.post("/admin/servers", requireAdmin, async (req, res) => {
    const { name, description, cooldown_seconds, visibility } = req.body || {};
    const n = typeof name === "string" ? name.trim() : "";
    if (n.length < 1 || n.length > 60) return res.status(400).json({ error: "Server name must be 1–60 chars" });
    const server = await db.createServer({
      name: n,
      description: typeof description === "string" ? description.trim().slice(0, 240) : "",
      cooldown_seconds: clamp(cooldown_seconds, 0, 120, 5),
      visibility: visibility === "link" ? "link" : "public", // admin servers default to public (everyone can find them)
    });
    hub.broadcastAll({ type: "servers:changed" });
    res.status(201).json(server);
  });

  router.patch("/admin/servers/:id", requireAdmin, async (req, res) => {
    const fields = {};
    const { name, description, cooldown_seconds, visibility } = req.body || {};
    if (typeof name === "string" && name.trim()) {
      if (name.trim().length > 60) return res.status(400).json({ error: "Name too long" });
      fields.name = name.trim();
    }
    if (typeof description === "string") fields.description = description.trim().slice(0, 240);
    if (cooldown_seconds !== undefined) fields.cooldown_seconds = clamp(cooldown_seconds, 0, 120, 5);
    if (visibility !== undefined) fields.visibility = visibility === "public" ? "public" : "link";
    const server = await db.updateServer(clamp(req.params.id, 1, 1e9, 0), fields);
    if (!server) return res.status(404).json({ error: "Server not found" });
    hub.broadcastAll({ type: "servers:changed" });
    res.json(server);
  });

  router.delete("/admin/servers/:id", requireAdmin, async (req, res) => {
    await db.deleteServer(clamp(req.params.id, 1, 1e9, 0));
    hub.broadcastAll({ type: "servers:changed" });
    res.json({ ok: true });
  });

  // ── Admin: channels ──
  router.post("/admin/servers/:id/channels", requireAdmin, async (req, res) => {
    const server = await db.getServer(clamp(req.params.id, 1, 1e9, 0));
    if (!server) return res.status(404).json({ error: "Server not found" });
    const { name, topic } = req.body || {};
    const n = typeof name === "string" ? name.trim() : "";
    if (n.length < 1 || n.length > 60) return res.status(400).json({ error: "Channel name must be 1–60 chars" });
    const channel = await db.createChannel({
      server_id: server.id,
      name: n,
      topic: typeof topic === "string" ? topic.trim().slice(0, 160) : "",
    });
    hub.broadcastAll({ type: "servers:changed" });
    res.status(201).json(channel);
  });

  router.patch("/admin/channels/:id", requireAdmin, async (req, res) => {
    const fields = {};
    const { name, topic } = req.body || {};
    if (typeof name === "string" && name.trim()) {
      if (name.trim().length > 60) return res.status(400).json({ error: "Name too long" });
      fields.name = name.trim();
    }
    if (typeof topic === "string") fields.topic = topic.trim().slice(0, 160);
    const channel = await db.updateChannel(clamp(req.params.id, 1, 1e9, 0), fields);
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    hub.broadcastAll({ type: "servers:changed" });
    res.json(channel);
  });

  router.delete("/admin/channels/:id", requireAdmin, async (req, res) => {
    await db.deleteChannel(clamp(req.params.id, 1, 1e9, 0));
    hub.broadcastAll({ type: "servers:changed" });
    res.json({ ok: true });
  });

  // ── Admin: moderation & logs ──
  router.get("/admin/payments", requireAdmin, async (req, res) => {
    res.json(await db.listPayments(150));
  });

  router.get("/admin/visits", requireAdmin, async (req, res) => {
    res.json(await db.listVisits(300));
  });

  return router;
}
