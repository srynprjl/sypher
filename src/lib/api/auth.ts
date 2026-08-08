import type { UserMe } from "../types";
import { request } from "./client";

// ── accounts (one login for users and admins) ──
export const userRegister = (username: string, password: string) =>
  request<UserMe>("/auth/register", { method: "POST", body: JSON.stringify({ username, password }) });
export const userLogin = (username: string, password: string) =>
  request<UserMe>("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
export const userLogout = () => request<{ ok: boolean }>("/auth/logout", { method: "POST" });
export const userMe = () => request<UserMe | null>("/auth/me");
