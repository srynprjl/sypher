// Route factory — mounts the health check plus every domain router under /api.
// Each domain lives in its own module: auth, servers, messages, payments,
// tracking, admin. Shared middleware/validators are in helpers.mjs.
import { Router } from "express";
import { getDbError, getMode } from "../db/index.mjs";
import { authRoutes } from "./auth.mjs";
import { serverRoutes } from "./servers.mjs";
import { messageRoutes } from "./messages.mjs";
import { paymentRoutes } from "./payments.mjs";
import { trackingRoutes } from "./tracking.mjs";
import { adminRoutes } from "./admin.mjs";

export function createRoutes(hub) {
  const router = Router();

  // Health — used by the frontend to detect "backend inactive".
  router.get("/health", (req, res) => {
    res.json({
      ok: true,
      db: getMode(), // "mysql" = connected & tables ensured | "memory" = demo mode
      dbError: getDbError(), // why the DB connection failed (null if fine)
      name: "nefonym",
      time: Date.now(),
    });
  });

  router.use(authRoutes());
  router.use(serverRoutes(hub));
  router.use(messageRoutes(hub));
  router.use(paymentRoutes());
  router.use(trackingRoutes());
  router.use(adminRoutes(hub));

  return router;
}
