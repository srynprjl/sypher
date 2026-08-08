// Auth routes — open registration; admins are users with role='admin'.
import { Router } from "express";
import * as dbUsers from "../db/users.mjs";
import { CSRF_COOKIE, csrfCookieOpts, hashPassword, signUser, userCookieOpts, USER_COOKIE, verifyPassword, verifyToken } from "../auth.mjs";
import { currentUser, loginLimiter, registerLimiter, USERNAME_RE } from "./helpers.mjs";

export function authRoutes() {
  const router = Router();

  router.post("/auth/register", registerLimiter, async (req, res) => {
    const { username, password } = req.body || {};
    const name = typeof username === "string" ? username.trim() : "";
    if (!USERNAME_RE.test(name))
      return res.status(400).json({ error: "Username must be 3–32 characters: letters, numbers or _" });
    if (typeof password !== "string" || password.length < 6 || password.length > 100)
      return res.status(400).json({ error: "Password must be 6–100 characters" });
    const user = await dbUsers.createUser({ username: name, password_hash: await hashPassword(password) });
    if (!user) return res.status(409).json({ error: "Username already taken" });
    const token = signUser(user.id, user.username, user.role);
    res.cookie(USER_COOKIE, token, userCookieOpts);
    // Readable CSRF cookie mirrors the token inside the JWT (double-submit).
    res.cookie(CSRF_COOKIE, verifyToken(token).csrf, csrfCookieOpts);
    res.status(201).json({ id: user.id, username: user.username, role: user.role });
  });

  router.post("/auth/login", loginLimiter, async (req, res) => {
    const { username, password } = req.body || {};
    if (typeof username !== "string" || typeof password !== "string" || !username || !password)
      return res.status(400).json({ error: "Missing username or password" });
    const user = await dbUsers.findUser(username.trim());
    if (!user || !(await verifyPassword(password, user.password_hash)))
      return res.status(401).json({ error: "Invalid username or password" });
    const token = signUser(user.id, user.username, user.role);
    res.cookie(USER_COOKIE, token, userCookieOpts);
    res.cookie(CSRF_COOKIE, verifyToken(token).csrf, csrfCookieOpts);
    res.json({ id: user.id, username: user.username, role: user.role });
  });

  router.post("/auth/logout", (req, res) => {
    res.clearCookie(USER_COOKIE, { path: "/" });
    res.json({ ok: true });
  });

  // Returns { id, username, role, custom_badge } or null (HTTP 200) so the
  // frontend's "am I logged in?" check doesn't spam 401s. The badge (and any
  // future mutable profile field) is read from the DB — the JWT only carries
  // identity, not profile state.
  router.get("/auth/me", async (req, res) => {
    const user = currentUser(req);
    if (!user) return res.json(null);
    const full = await dbUsers.getUserById(Number(user.sub));
    res.json({
      id: Number(user.sub),
      username: user.username,
      role: user.role,
      custom_badge: full?.custom_badge ?? null,
    });
  });

  return router;
}
