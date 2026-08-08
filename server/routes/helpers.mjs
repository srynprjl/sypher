// Shared route helpers — validation, identity resolution, role middleware,
// rate limiters, per-server cooldowns and payment-plan whitelist.
import crypto from "node:crypto";
import rateLimit from "express-rate-limit";
import { CSRF_COOKIE, GUEST_COOKIE, readUserToken, verifyToken, guestCookieOpts, csrfCookieOpts } from "../auth.mjs";

export const GUEST_RE = /^[a-zA-Z0-9_-]{8,64}$/;
export const MAX_MSG = 4000;
export const USERNAME_RE = /^[a-zA-Z0-9_]{3,32}$/;
export const SERVER_ID_RE = /^[a-zA-Z0-9-]{1,64}$/;
// Custom invite-link slugs: /c/<slug>.
export const SLUG_RE = /^[a-z0-9-]{3,32}$/;
// Self-set chat badge: short, printable, no markup.
export const BADGE_RE = /^[a-zA-Z0-9_\-+]{1,24}$/;

// Whitelisted membership plans — amounts are decided here, never by the client.
export const PLANS = {
  boost: { amount: 499, label: "Boost" },
  premium: { amount: 999, label: "Premium" },
  legend: { amount: 9999, label: "Legend" },
};

// Any logged-in account (role user or admin).
export function currentUser(req) {
  const token = readUserToken(req);
  return verifyToken(token) || null;
}

// CSRF guard — state-changing requests from cookie-authed sessions must carry
// the X-CSRF-Token header matching the token minted into their JWT. Guests have
// no session cookies, so cross-site requests can't ride on them (custom headers
// like X-Guest-Id already require a same-origin/CORS-approved fetch anyway).
export function csrfGuard(req, res, next) {
  const token = readUserToken(req);
  const payload = token ? verifyToken(token) : null;
  if (!payload || ["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const header = req.headers["x-csrf-token"];
  if (typeof header === "string" && header.length > 0 && header === payload.csrf) return next();
  return res.status(403).json({ error: "Invalid or missing CSRF token — refresh the page and try again" });
}

// Repair path: if a client somehow lost its readable CSRF cookie (but still
// holds a valid session), re-issue it from the JWT so double-submit keeps
// working without forcing a re-login.
export function ensureCsrfCookie(req, res, next) {
  const token = readUserToken(req);
  const payload = token ? verifyToken(token) : null;
  if (payload && !req.cookies?.[CSRF_COOKIE]) res.cookie(CSRF_COOKIE, payload.csrf, csrfCookieOpts);
  next();
}

export function isAdminUser(req) {
  const u = currentUser(req);
  return Boolean(u && u.role === "admin");
}

export function requireRole(role) {
  return (req, res, next) => {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: "Not authorized" });
    // "user" means any logged-in account (admins are users with a role);
    // "admin" stays strictly admin-only. This keeps admins able to DM and
    // set badges without opening admin routes to regular users.
    const ok = role === "user" ? user.role === "user" || user.role === "admin" : user.role === role;
    if (!ok) return res.status(403).json({ error: "Insufficient permissions" });
    req.user = user;
    next();
  };
}
export const requireAdmin = requireRole("admin");
export const requireUser = requireRole("user");

// The identity messages are attributed to: "u:<userId>" for logged-in users
// (so their edit/delete rights and message grouping follow them across
// devices), or the guest uuid for anonymous visitors.
export function resolveIdentity(req, res) {
  const user = currentUser(req);
  if (user) return { kind: "user", userId: Number(user.sub), username: user.username, id: `u:${user.sub}`, role: user.role };
  const guestId = resolveGuestId(req, res);
  return { kind: "guest", guestId, id: guestId };
}

export function resolveGuestId(req, res) {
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

export const clamp = (v, min, max, dflt) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, Math.round(n)));
};

// Server ids are UUID strings (legacy numeric ids survive as plain strings).
export const sanitizeServerId = (v) => (typeof v === "string" && SERVER_ID_RE.test(v) ? v : null);

export const hash = (v) => crypto.createHash("sha256").update(String(v)).digest("hex");

export function detectBrand(cardNumber) {
  const n = cardNumber.replace(/\D/g, "");
  if (/^4/.test(n)) return "visa";
  if (/^5[1-5]/.test(n)) return "mastercard";
  if (/^3[47]/.test(n)) return "amex";
  if (/^6/.test(n)) return "discover";
  return "unknown";
}

// ── rate limiters ────────────────────────────────────────────────────
export const msgLimiter = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false });
export const paymentLimiter = rateLimit({ windowMs: 10 * 60_000, limit: 5, standardHeaders: true, legacyHeaders: false });
export const loginLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 12, standardHeaders: true, legacyHeaders: false });
export const registerLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false });

// ── per-server, per-session send cooldown ────────────────────────────
const cooldowns = new Map(); // serverId -> Map(sessionId -> lastTs)

export async function enforceCooldown(server, ident) {
  const cooldown = server?.cooldown_seconds ?? 5;
  if (cooldown <= 0) return { cooldown: 0, wait: 0 };
  const last = cooldowns.get(server.id)?.get(ident.id) || 0;
  const elapsed = Date.now() - last;
  if (elapsed < cooldown * 1000) {
    return { cooldown, wait: Math.ceil((cooldown * 1000 - elapsed) / 1000) };
  }
  if (!cooldowns.has(server.id)) cooldowns.set(server.id, new Map());
  cooldowns.get(server.id).set(ident.id, Date.now());
  return { cooldown, wait: 0 };
}
