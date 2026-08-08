// Sypher auth helpers — bcrypt password hashing + JWT sessions (httpOnly
// cookies) with double-submit CSRF protection.
//
// One account system: admins are users with role="admin", so everyone logs in
// through the same /auth/login. The JWT carries the role so middleware can gate
// routes without a second database lookup.
//
// CSRF: every session mints a fresh token that lives BOTH inside the signed
// JWT and in a readable (non-httpOnly) cookie. For state-changing requests the
// browser JS reads the cookie and echoes it in the X-CSRF-Token header;
// csrfGuard (routes/helpers.mjs) requires header === jwt.csrf. A cross-site
// attacker can make the browser send cookies, but cannot read the cookie or set
// the header — so the request fails the guard.
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";

const SECRET = process.env.JWT_SECRET || "dev-insecure-secret-change-me";
export const USER_COOKIE = "nefonym_user"; // httpOnly session cookie
export const GUEST_COOKIE = "nefonym_guest"; // anonymous visitor id
export const CSRF_COOKIE = "sypher_csrf"; // readable CSRF token cookie

// bcrypt cost 12 — slower to hash, proportionally harder to brute-force.
export const hashPassword = (plain) => bcrypt.hash(plain, 12);
export const verifyPassword = (plain, hash) => bcrypt.compare(plain, hash);

export function signUser(id, username, role = "user") {
  return jwt.sign(
    { sub: String(id), username, role, csrf: crypto.randomBytes(24).toString("hex") },
    SECRET,
    { expiresIn: "30d" }
  );
}

export function verifyToken(token) {
  try {
    const payload = jwt.verify(token, SECRET);
    // Reject tokens minted before this role format (defense in depth).
    if (payload.role !== "user" && payload.role !== "admin") return null;
    return payload;
  } catch {
    return null;
  }
}

// Same-site cookies by default (single-process hosting: frontend served by the
// backend). When the frontend and backend are hosted on different origins
// (CORS_ORIGIN set), browsers require SameSite=None + Secure for cookies to be
// sent cross-site — so the backend URL must be served over HTTPS. Set
// COOKIE_SECURE=false only if you knowingly run the backend over plain http.
const separateFrontend = Boolean(process.env.CORS_ORIGIN);
const forceInsecure = process.env.COOKIE_SECURE === "false";
const baseCookieOpts = {
  httpOnly: true,
  sameSite: separateFrontend ? "none" : "lax",
  secure: separateFrontend && !forceInsecure,
  path: "/",
};

export const userCookieOpts = { ...baseCookieOpts, maxAge: 30 * 24 * 60 * 60 * 1000 };
export const guestCookieOpts = { ...baseCookieOpts, maxAge: 365 * 24 * 3600 * 1000 };
// The CSRF cookie must be readable by client JS (that's the point of
// double-submit) — everything else stays the same.
export const csrfCookieOpts = { ...baseCookieOpts, httpOnly: false, maxAge: 30 * 24 * 60 * 60 * 1000 };

export function readUserToken(req) {
  return req.cookies?.[USER_COOKIE] || null;
}
