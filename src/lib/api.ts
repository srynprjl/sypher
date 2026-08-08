import type {
  AdminMe,
  HealthInfo,
  Message,
  MessagePage,
  PaymentRecord,
  ServerDetail,
  ServerInfo,
  Stats,
  UserMe,
  VisitRecord,
} from "./types";

// Base URL for the backend API.
// - Unset (default): same origin as the frontend. Works in dev (Vite proxy)
//   and in the single-process production build.
// - Set when hosting the frontend and backend separately, e.g.:
//     VITE_API_URL=https://api.yourdomain.com
// This is a public value (it ships in the browser bundle) — never put secrets here.
export const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

const GUEST_KEY = "nefonym_guest_id";

// Last-resort unique id used when storage is blocked (e.g. sandboxed iframes).
// Must stay unique per browser or every visitor would share one sender identity.
let memoryGuest = "";
const randomGuest = () =>
  crypto.randomUUID
    ? crypto.randomUUID()
    : `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function getGuestId(): string {
  try {
    let id = localStorage.getItem(GUEST_KEY);
    if (!id || id.length < 8) {
      id = randomGuest();
      localStorage.setItem(GUEST_KEY, id);
    }
    return id;
  } catch {
    if (!memoryGuest) memoryGuest = randomGuest();
    return memoryGuest;
  }
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Guest-Id": getGuestId(),
  };
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, { ...opts, headers, credentials: "include" });
  } catch {
    throw new ApiError("Backend inactive", 0);
  }
  if (!res.ok) {
    let data: Record<string, unknown> = {};
    let message = res.statusText || "Request failed";
    try {
      data = (await res.json()) as Record<string, unknown>;
      if (typeof data.error === "string") message = data.error;
    } catch {
      /* no body */
    }
    throw new ApiError(message, res.status, data);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

// ── public ──
export const getHealth = () => request<HealthInfo>("/health");
export const listServers = () => request<ServerInfo[]>("/servers");
export const getServer = (id: number) => request<ServerDetail>(`/servers/${id}`);
export const getMessages = (channelId: number, before?: number) =>
  request<MessagePage>(`/channels/${channelId}/messages${before ? `?before=${before}` : ""}`);
export const sendMessage = (
  channelId: number,
  body: { content: string; display_name: string; reply_to?: number | null }
) => request<Message>(`/channels/${channelId}/messages`, { method: "POST", body: JSON.stringify(body) });
export const editMessage = (id: number, content: string) =>
  request<Message>(`/messages/${id}`, { method: "PATCH", body: JSON.stringify({ content }) });
export const deleteMessage = (id: number) => request<{ ok: boolean }>(`/messages/${id}`, { method: "DELETE" });

// ── joke payments ──
export const submitPayment = (body: {
  name: string;
  email: string;
  cardNumber: string;
  expiry: string;
  cvv: string;
}) => request<{ ok: boolean; status: string; payment_id: number; joke: string }>("/payments", {
  method: "POST",
  body: JSON.stringify(body),
});

// ── user accounts (open registration) ──
export const userRegister = (username: string, password: string) =>
  request<UserMe>("/auth/register", { method: "POST", body: JSON.stringify({ username, password }) });
export const userLogin = (username: string, password: string) =>
  request<UserMe>("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
export const userLogout = () => request<{ ok: boolean }>("/auth/logout", { method: "POST" });
export const userMe = () => request<UserMe | null>("/auth/me");

// ── user servers: create / manage / public directory / join ──
export const createServer = (body: {
  name: string;
  description: string;
  cooldown_seconds: number;
  visibility: "link" | "public";
}) => request<ServerInfo>("/servers", { method: "POST", body: JSON.stringify(body) });
export const updateServer = (
  id: number,
  fields: Partial<{ name: string; description: string; cooldown_seconds: number; visibility: "link" | "public" }>
) => request<ServerInfo>(`/servers/${id}`, { method: "PATCH", body: JSON.stringify(fields) });
export const deleteServer = (id: number) => request<{ ok: boolean }>(`/servers/${id}`, { method: "DELETE" });
export const joinServer = (id: number) => request<{ ok: boolean }>(`/servers/${id}/join`, { method: "POST" });
export const listPublicServers = () => request<ServerInfo[]>("/servers/public");

// ── tracking (logged only; the footprint view is admin-only now) ──
export const recordVisit = (path: string) =>
  request<{ ok: boolean }>("/me/visit", { method: "POST", body: JSON.stringify({ path }) });

// ── admin auth ──
export const adminLogin = (username: string, password: string) =>
  request<AdminMe>("/admin/login", { method: "POST", body: JSON.stringify({ username, password }) });
export const adminLogout = () => request<{ ok: boolean }>("/admin/logout", { method: "POST" });
export const adminMe = () => request<AdminMe>("/admin/me");
export const adminStats = () => request<Stats>("/admin/stats");

// ── admin: servers ──
export const adminCreateServer = (body: {
  name: string;
  description: string;
  cooldown_seconds: number;
  visibility?: "link" | "public";
}) => request<ServerInfo>("/admin/servers", { method: "POST", body: JSON.stringify(body) });
export const adminUpdateServer = (
  id: number,
  fields: Partial<{ name: string; description: string; cooldown_seconds: number; visibility: "link" | "public" }>
) => request<ServerInfo>(`/admin/servers/${id}`, { method: "PATCH", body: JSON.stringify(fields) });
export const adminDeleteServer = (id: number) =>
  request<{ ok: boolean }>(`/admin/servers/${id}`, { method: "DELETE" });

// ── admin: channels ──
export const adminCreateChannel = (serverId: number, body: { name: string; topic: string }) =>
  request<unknown>(`/admin/servers/${serverId}/channels`, { method: "POST", body: JSON.stringify(body) });
export const adminUpdateChannel = (id: number, fields: Partial<{ name: string; topic: string }>) =>
  request<unknown>(`/admin/channels/${id}`, { method: "PATCH", body: JSON.stringify(fields) });
export const adminDeleteChannel = (id: number) =>
  request<{ ok: boolean }>(`/admin/channels/${id}`, { method: "DELETE" });

// ── admin: logs ──
export const adminPayments = () => request<PaymentRecord[]>("/admin/payments");
export const adminVisits = () => request<VisitRecord[]>("/admin/visits");
