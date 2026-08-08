// Auth helpers — bcrypt password hashing + JWT sessions (httpOnly cookies).
// Two independent session kinds:
//   nefonym_admin — the site admin (short-lived, role "admin")
//   nefonym_user  — registered user accounts (long-lived, role "user")
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const SECRET = process.env.JWT_SECRET || "dev-insecure-secret-change-me";
export const ADMIN_COOKIE = "nefonym_admin";
export const USER_COOKIE = "nefonym_user";
export const GUEST_COOKIE = "nefonym_guest";

export const hashPassword = (plain) => bcrypt.hash(plain, 10);
export const verifyPassword = (plain, hash) => bcrypt.compare(plain, hash);

export function signAdmin(id, username) {
  return jwt.sign({ sub: String(id), username, role: "admin" }, SECRET, { expiresIn: "12h" });
}

export function signUser(id, username) {
  return jwt.sign({ sub: String(id), username, role: "user" }, SECRET, { expiresIn: "30d" });
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, SECRET);
  } catch {
    return null;
  }
}

export function readToken(cookieName, req) {
  return req.cookies?.[cookieName] || null;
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

export const adminCookieOpts = { ...baseCookieOpts, maxAge: 12 * 60 * 60 * 1000 };
export const userCookieOpts = { ...baseCookieOpts, maxAge: 30 * 24 * 60 * 60 * 1000 };
export const guestCookieOpts = { ...baseCookieOpts, maxAge: 365 * 24 * 3600 * 1000 };

export function readAdminToken(req) {
  return req.cookies?.[ADMIN_COOKIE] || null;
}

export function readUserToken(req) {
  return req.cookies?.[USER_COOKIE] || null;
}
