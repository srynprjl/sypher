import type { DmConversation, DmMessage } from "../types";
import { request } from "./client";

// ── direct messages (logged-in users only) ──
export const listDmConversations = () => request<DmConversation[]>("/dm/conversations");
export const startDm = (userId: number) =>
  request<DmConversation>("/dm/conversations", { method: "POST", body: JSON.stringify({ userId }) });
export const getDmMessages = (conversationId: number, before?: number) =>
  request<{ messages: DmMessage[]; hasMore: boolean }>(
    `/dm/conversations/${conversationId}/messages${before ? `?before=${before}` : ""}`
  );
export const sendDm = (conversationId: number, content: string) =>
  request<DmMessage>(`/dm/conversations/${conversationId}/messages`, {
    method: "POST",
    body: JSON.stringify({ content }),
  });

// ── user lookups + self profile ──
export const findUserByUsername = (username: string) =>
  request<{ id: number; username: string; role: "user" | "admin" } | null>(
    `/users/by-username/${encodeURIComponent(username)}`
  );
export const setCustomBadge = (badge: string) =>
  request<{ ok: boolean; badge: string | null }>("/me/badge", { method: "PATCH", body: JSON.stringify({ badge }) });
