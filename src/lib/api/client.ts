// API client core — base URL resolution, guest id, fetch wrapper.
// Internal to the api/ modules; the barrel (index.ts) exposes the public
// domain functions. Never put secrets here — it ships in the browser bundle.

// Base URL for the backend API.
// - Unset (default): same origin as the frontend. Works in dev (Vite proxy)
//   and in the single-process production build.
// - Set when hosting the frontend and backend separately, e.g.:
//     VITE_API_URL=https://api.yourdomain.com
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

export { request };
