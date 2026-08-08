import type { PaymentRecord, ServerInfo, Stats, VisitRecord } from "../types";
import { request } from "./client";
import type { ServerFields } from "./servers";

// ── admin console (same session as users — the role gates these) ──
export const adminStats = () => request<Stats>("/admin/stats");

// ── admin: servers ──
export const adminCreateServer = (body: ServerFields) =>
  request<ServerInfo>("/admin/servers", { method: "POST", body: JSON.stringify(body) });
export const adminUpdateServer = (id: string, fields: ServerFields) =>
  request<ServerInfo>(`/admin/servers/${id}`, { method: "PATCH", body: JSON.stringify(fields) });
export const adminDeleteServer = (id: string) => request<{ ok: boolean }>(`/admin/servers/${id}`, { method: "DELETE" });

// ── admin: channels ──
export const adminCreateChannel = (serverId: string, body: { name: string; topic: string }) =>
  request<unknown>(`/admin/servers/${serverId}/channels`, { method: "POST", body: JSON.stringify(body) });
export const adminUpdateChannel = (id: number, fields: Partial<{ name: string; topic: string }>) =>
  request<unknown>(`/admin/channels/${id}`, { method: "PATCH", body: JSON.stringify(fields) });
export const adminDeleteChannel = (id: number) => request<{ ok: boolean }>(`/admin/channels/${id}`, { method: "DELETE" });

// ── admin: logs ──
export const adminPayments = () => request<PaymentRecord[]>("/admin/payments");
export const adminVisits = () => request<VisitRecord[]>("/admin/visits");
