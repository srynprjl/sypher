// Route factory — mounts the health check plus every domain router under /api.
// Each domain lives in its own module: auth, servers, messages, payments,
// tracking, admin. Shared middleware/validators are in helpers.mjs.
import { Router } from "express";
import { getDbError, getMode } from "../db/index.mjs";
import { csrfGuard, ensureCsrfCookie } from "./helpers.mjs";
import { authRoutes } from "./auth.mjs";
import { serverRoutes } from "./servers.mjs";
import { messageRoutes } from "./messages.mjs";
import { paymentRoutes } from "./payments.mjs";
import { trackingRoutes } from "./tracking.mjs";
import { adminRoutes } from "./admin.mjs";
import { dmRoutes } from "./dms.mjs";
import { uploadRoutes, uploadsStatic } from "./upload.mjs";

export function createRoutes(hub) {
  const router = Router();

  // Health — used by the frontend to detect "backend inactive".
  router.get("/health", (req, res) => {
    res.json({
      ok: true,
      db: getMode(), // "mysql" = connected & tables ensured | "memory" = demo mode
      dbError: getDbError(), // why the DB connection failed (null if fine)
      name: "sypher",
      time: Date.now(),
    });
  });

  // Auth endpoints are CSRF-exempt (they're rate-limited and set the session
  // themselves). We do still repair the readable CSRF cookie on GETs (e.g.
  // /auth/me) so a session that lost it recovers without a re-login.
  router.use((req, res, next) => {
    if (req.method === "GET") return ensureCsrfCookie(req, res, next);
    return next();
  });
  router.use(authRoutes());

  // CSRF: re-issue the readable cookie for authed sessions, then guard all
  // state-changing requests (GET/HEAD/OPTIONS pass through untouched).
  router.use(ensureCsrfCookie);
  router.use(csrfGuard);

  router.use(serverRoutes(hub));
  router.use(messageRoutes(hub));
  router.use(dmRoutes(hub));
  router.use(paymentRoutes());
  router.use(trackingRoutes());
  router.use(adminRoutes(hub));
  router.use(uploadRoutes());
  router.use("/uploads", uploadsStatic);

  return router;
}
