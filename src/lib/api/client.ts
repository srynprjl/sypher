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

// Double-submit CSRF: the server mirrors the session's CSRF token in a readable
// cookie; state-changing requests must echo it back in this header. Cross-site
// requests can send cookies but can't read this cookie or set the header.
function csrfToken(): string {
  try {
    const m = document.cookie.match(/(?:^|;\s*)sypher_csrf=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : "";
  } catch {
    return "";
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let data: Record<string, unknown> = {};
  let message = res.statusText || "Request failed";
  try {
    data = (await res.json()) as Record<string, unknown>;
    if (typeof data.error === "string") message = data.error;
  } catch {
    /* no body */
  }
  return new ApiError(message, res.status, data);
}

async function request<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Guest-Id": getGuestId(),
  };
  const csrf = csrfToken();
  if (csrf && opts.method && opts.method !== "GET") headers["X-CSRF-Token"] = csrf;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, { ...opts, headers, credentials: "include" });
  } catch {
    throw new ApiError("Backend inactive", 0);
  }
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

// Multipart upload helper (file fields) — the browser sets Content-Type with
// the boundary, so we must NOT set it manually.
async function requestForm<T>(path: string, formData: FormData): Promise<T> {
  const headers: Record<string, string> = { "X-Guest-Id": getGuestId() };
  const csrf = csrfToken();
  if (csrf) headers["X-CSRF-Token"] = csrf;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, { method: "POST", headers, body: formData, credentials: "include" });
  } catch {
    throw new ApiError("Backend inactive", 0);
  }
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as T;
}

export { request, requestForm };
