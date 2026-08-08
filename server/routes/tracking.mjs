// Tracking — every visit is logged (throttled) for the admin console, but the
// per-visitor footprint viewer is admin-only. An anonymous site doesn't show
// visitors their own footprint.
import { Router } from "express";
import * as dbVisits from "../db/visits.mjs";
import { clientIp, lookupLocation } from "../geo.mjs";
import { requireAdmin, resolveGuestId } from "./helpers.mjs";

const lastVisits = new Map(); // sessionId -> ts (visit-log throttle)

export function trackingRoutes() {
  const router = Router();

  router.post("/me/visit", async (req, res) => {
    const guestId = resolveGuestId(req, res);
    const now = Date.now();
    if ((lastVisits.get(guestId) || 0) > now - 60_000) return res.json({ ok: true, throttled: true });
    lastVisits.set(guestId, now);
    const pathStr = String(req.body?.path || "/").slice(0, 200);
    const loc = await lookupLocation(clientIp(req));
    const ua = String(req.headers["user-agent"] || "");
    await dbVisits.addVisit({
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
    const visits = await dbVisits.getVisits(guestId, 100);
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

  return router;
}
