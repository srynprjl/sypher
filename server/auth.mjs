// Auth helpers — bcrypt password hashing + JWT admin sessions (httpOnly cookie).
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const SECRET = process.env.JWT_SECRET || "dev-insecure-secret-change-me";
export const ADMIN_COOKIE = "nefonym_admin";
export const GUEST_COOKIE = "nefonym_guest";

export const hashPassword = (plain) => bcrypt.hash(plain, 10);
export const verifyPassword = (plain, hash) => bcrypt.compare(plain, hash);

export function signAdmin(id, username) {
  return jwt.sign({ sub: String(id), username, role: "admin" }, SECRET, { expiresIn: "12h" });
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, SECRET);
  } catch {
    return null;
  }
}

export const adminCookieOpts = {
  httpOnly: true,
  sameSite: "lax",
  secure: false, // cPanel is often behind http — keep compatible; use HTTPS and it still works for same-site
  maxAge: 12 * 60 * 60 * 1000,
  path: "/",
};

export function readAdminToken(req) {
  return req.cookies?.[ADMIN_COOKIE] || null;
}
