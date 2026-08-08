// Admin console routes — gated server-side by role='admin' (admins are users
// with one login; the /auth/login flow signs everyone in).
import { Router } from "express";
import * as dbServers from "../db/servers.mjs";
import * as dbChannels from "../db/channels.mjs";
import * as dbPayments from "../db/payments.mjs";
import * as dbVisits from "../db/visits.mjs";
import * as dbStats from "../db/stats.mjs";
import { clamp, requireAdmin, sanitizeServerId } from "./helpers.mjs";

export function adminRoutes(hub) {
  const router = Router();

  router.get("/admin/stats", requireAdmin, async (req, res) => {
    res.json(await dbStats.countStats());
  });

  // Admins may create servers with any visibility — including "all"
  // (broadcast, shown in every visitor's sidebar). Default: public.
  router.post("/admin/servers", requireAdmin, async (req, res) => {
    const { name, description, welcome_text, cooldown_seconds, visibility } = req.body || {};
    const n = typeof name === "string" ? name.trim() : "";
    if (n.length < 1 || n.length > 60) return res.status(400).json({ error: "Server name must be 1–60 chars" });
    const vis = visibility === "all" ? "all" : visibility === "link" ? "link" : "public";
    const server = await dbServers.createServer({
      name: n,
      description: typeof description === "string" ? description.trim().slice(0, 240) : "",
      welcome_text: typeof welcome_text === "string" ? welcome_text.trim().slice(0, 400) : "",
      cooldown_seconds: clamp(cooldown_seconds, 0, 120, 5),
      visibility: vis,
    });
    await dbChannels.createChannel({ server_id: server.id, name: "general", topic: "" });
    hub.broadcastAll({ type: "servers:changed" });
    res.status(201).json(server);
  });

  router.patch("/admin/servers/:id", requireAdmin, async (req, res) => {
    const id = sanitizeServerId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid server id" });
    const fields = {};
    const { name, description, welcome_text, cooldown_seconds, visibility } = req.body || {};
    if (typeof name === "string" && name.trim()) {
      if (name.trim().length > 60) return res.status(400).json({ error: "Name too long" });
      fields.name = name.trim();
    }
    if (typeof description === "string") fields.description = description.trim().slice(0, 240);
    if (typeof welcome_text === "string") fields.welcome_text = welcome_text.trim().slice(0, 400);
    if (cooldown_seconds !== undefined) fields.cooldown_seconds = clamp(cooldown_seconds, 0, 120, 5);
    if (visibility !== undefined) fields.visibility = visibility === "all" ? "all" : visibility === "public" ? "public" : "link";
    const server = await dbServers.updateServer(id, fields);
    if (!server) return res.status(404).json({ error: "Server not found" });
    hub.broadcastAll({ type: "servers:changed" });
    res.json(server);
  });

  router.delete("/admin/servers/:id", requireAdmin, async (req, res) => {
    const id = sanitizeServerId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid server id" });
    await dbServers.deleteServer(id);
    hub.broadcastAll({ type: "servers:changed" });
    res.json({ ok: true });
  });

  router.post("/admin/servers/:id/channels", requireAdmin, async (req, res) => {
    const id = sanitizeServerId(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid server id" });
    const server = await dbServers.getServer(id);
    if (!server) return res.status(404).json({ error: "Server not found" });
    const { name, topic } = req.body || {};
    const n = typeof name === "string" ? name.trim() : "";
    if (n.length < 1 || n.length > 60) return res.status(400).json({ error: "Channel name must be 1–60 chars" });
    const channel = await dbChannels.createChannel({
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
    const channel = await dbChannels.updateChannel(clamp(req.params.id, 1, 1e9, 0), fields);
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    hub.broadcastAll({ type: "servers:changed" });
    res.json(channel);
  });

  router.delete("/admin/channels/:id", requireAdmin, async (req, res) => {
    await dbChannels.deleteChannel(clamp(req.params.id, 1, 1e9, 0));
    hub.broadcastAll({ type: "servers:changed" });
    res.json({ ok: true });
  });

  // ── Admin: moderation & logs ──
  router.get("/admin/payments", requireAdmin, async (req, res) => {
    res.json(await dbPayments.listPayments(150));
  });

  router.get("/admin/visits", requireAdmin, async (req, res) => {
    res.json(await dbVisits.listVisits(300));
  });

  return router;
}
