import { request } from "./client";

// ── tracking (logged only; the footprint view is admin-only now) ──
export const recordVisit = (path: string) =>
  request<{ ok: boolean }>("/me/visit", { method: "POST", body: JSON.stringify({ path }) });
