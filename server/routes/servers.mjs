// Server routes — sidebar lists, public directory, create/join/manage/delete.
import { Router } from "express";
import * as dbServers from "../db/servers.mjs";
import * as dbChannels from "../db/channels.mjs";
import { clamp, currentUser, isAdminUser, requireUser, sanitizeServerId, SLUG_RE } from "./helpers.mjs";

export function serverRoutes(hub) {
  const router = Router();

  // Sidebar list: admins see everything; logged-in users see their own +
  // admin-broadcast ('all') servers; guests see the 'all' servers and add
  // their localStorage list client-side.
  router.get("/servers", async (req, res) => {
    const user = currentUser(req);
    const broadcast = await dbServers.listAllVisibleServers();
    if (!user) return res.json(broadcast);
    if (user.role === "admin") return res.json(await dbServers.listServers());
    const mine = await dbServers.listMyServers(Number(user.sub));
    const seen = new Set(mine.map((s) => s.id));
    return res.json([...mine, ...broadcast.filter((s) => !seen.has(s.id))]);
  });

  // Public directory — anyone (guest or logged-in) can browse & join these.
  router.get("/servers/public", async (req, res) => {
    res.json(await dbServers.listPublicServers());
  });

  // Logged-in users create servers. A "general" channel is auto-created so the
  // invite link works immediately, and the creator is added as a member.
  // Admins may additionally pick "all" (shown in every visitor's sidebar).
  router.post("/servers", requireUser, async (req, res) => {
    const { name, description, welcome_text, cooldown_seconds, visibility, slug } = req.body || {};
    const n = typeof name === "string" ? name.trim() : "";
    if (n.length < 1 || n.length > 60) return res.status(400).json({ error: "Server name must be 1–60 chars" });
    let slugValue = null;
    if (typeof slug === "string" && slug.trim()) {
      slugValue = slug.trim().toLowerCase();
      if (!SLUG_RE.test(slugValue)) return res.status(400).json({ error: "Custom link must be 3–32 chars: letters, numbers or -" });
      if (await dbServers.slugTaken(slugValue)) return res.status(409).json({ error: "That custom link is already taken" });
    }
    let vis = visibility === "public" ? "public" : "link";
    if (req.user.role === "admin" && visibility === "all") vis = "all";
    const server = await dbServers.createServer({
      name: n,
      description: typeof description === "string" ? description.trim().slice(0, 240) : "",
      welcome_text: typeof welcome_text === "string" ? welcome_text.trim().slice(0, 400) : "",
      cooldown_seconds: clamp(cooldown_seconds, 0, 120, 5),
      visibility: vis,
      owner_id: Number(req.user.sub),
      slug: slugValue,
    });
    await dbChannels.createChannel({ server_id: server.id, name: "general", topic: "" });
    await dbServers.joinServer(Number(req.user.sub), server.id);
    hub.broadcastAll({ type: "servers:changed" });
    res.status(201).json(server);
  });

  // Resolve a custom invite link (/c/<slug>). Registered BEFORE /servers/:id
  // so Express doesn't match "slug" as an id.
  router.get("/servers/slug/:slug", async (req, res) => {
    const slug = String(req.params.slug || "").toLowerCase();
    if (!SLUG_RE.test(slug)) return res.status(400).json({ error: "Invalid custom link" });
    const server = await dbServers.getServerBySlug(slug);
    if (!server) return res.status(404).json({ error: "Server not found" });
    const channels = await dbChannels.listChannels(server.id);
    const member_count = await dbServers.serverMemberCount(server.id);
    res.json({ ...server, channels, member_count });
  });

  router.get("/servers/:id", async (req, res) => {
    const id = sanitizeServerId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid server id" });
    const server = await dbServers.getServer(id);
    if (!server) return res.status(404).json({ error: "Server not found" });
    const channels = await dbChannels.listChannels(server.id);
    const member_count = await dbServers.serverMemberCount(server.id);
    res.json({ ...server, channels, member_count });
  });

  // Logged-in users: save this server to your synced sidebar list.
  router.post("/servers/:id/join", requireUser, async (req, res) => {
    const id = sanitizeServerId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid server id" });
    const server = await dbServers.getServer(id);
    if (!server) return res.status(404).json({ error: "Server not found" });
    await dbServers.joinServer(Number(req.user.sub), server.id);
    res.json({ ok: true });
  });

  // Rename / toggle visibility / cooldown / welcome text — owner or admin only.
  router.patch("/servers/:id", async (req, res) => {
    const id = sanitizeServerId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid server id" });
    const server = await dbServers.getServer(id);
    if (!server) return res.status(404).json({ error: "Server not found" });
    const user = currentUser(req);
    const isOwner = user && Number(server.owner_id) === Number(user.sub);
    if (!isAdminUser(req) && !isOwner) return res.status(403).json({ error: "Only the owner or an admin can change this server" });
    const fields = {};
    const { name, description, welcome_text, cooldown_seconds, visibility, slug } = req.body || {};
    if (typeof name === "string" && name.trim()) {
      if (name.trim().length > 60) return res.status(400).json({ error: "Name too long" });
      fields.name = name.trim();
    }
    if (typeof description === "string") fields.description = description.trim().slice(0, 240);
    if (typeof welcome_text === "string") fields.welcome_text = welcome_text.trim().slice(0, 400);
    if (cooldown_seconds !== undefined) fields.cooldown_seconds = clamp(cooldown_seconds, 0, 120, 5);
    if (slug !== undefined) {
      // Custom invite link: /c/<slug>. Empty string clears it back to the uuid link.
      const s = typeof slug === "string" ? slug.trim().toLowerCase() : "";
      if (s) {
        if (!SLUG_RE.test(s)) return res.status(400).json({ error: "Custom link must be 3–32 chars: letters, numbers or -" });
        if (await dbServers.slugTaken(s, server.id)) return res.status(409).json({ error: "That custom link is already taken" });
        fields.slug = s;
      } else {
        fields.slug = null;
      }
    }
    if (visibility !== undefined) {
      if (visibility === "all" && !isAdminUser(req)) return res.status(403).json({ error: "Only admins can broadcast a server to everyone" });
      fields.visibility = visibility === "public" ? "public" : visibility === "all" ? "all" : "link";
    }
    const updated = await dbServers.updateServer(server.id, fields);
    hub.broadcastAll({ type: "servers:changed" });
    res.json(updated);
  });

  router.delete("/servers/:id", async (req, res) => {
    const id = sanitizeServerId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid server id" });
    const server = await dbServers.getServer(id);
    if (!server) return res.status(404).json({ error: "Server not found" });
    const user = currentUser(req);
    const isOwner = user && Number(server.owner_id) === Number(user.sub);
    if (!isAdminUser(req) && !isOwner) return res.status(403).json({ error: "Only the owner or an admin can delete this server" });
    await dbServers.deleteServer(server.id);
    hub.broadcastAll({ type: "servers:changed" });
    res.json({ ok: true });
  });

  return router;
}
