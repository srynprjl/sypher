import type { Message, MessagePage, ServerDetail, ServerInfo, ServerVisibility } from "../types";
import { request } from "./client";

// ── public: browsing, channels, messages ──
export const listServers = () => request<ServerInfo[]>("/servers");
export const getServer = (id: string) => request<ServerDetail>(`/servers/${id}`);
export const getMessages = (channelId: number, before?: number) =>
  request<MessagePage>(`/channels/${channelId}/messages${before ? `?before=${before}` : ""}`);
export const sendMessage = (
  channelId: number,
  body: { content: string; display_name: string; reply_to?: number | null }
) => request<Message>(`/channels/${channelId}/messages`, { method: "POST", body: JSON.stringify(body) });
export const editMessage = (id: number, content: string) =>
  request<Message>(`/messages/${id}`, { method: "PATCH", body: JSON.stringify({ content }) });
export const deleteMessage = (id: number) => request<{ ok: boolean }>(`/messages/${id}`, { method: "DELETE" });

// ── servers: create / manage / public directory / join ──
export interface ServerFields {
  name?: string;
  description?: string;
  welcome_text?: string;
  cooldown_seconds?: number;
  visibility?: ServerVisibility;
  slug?: string | null; // custom invite link /c/<slug>; null clears it
}
export const createServer = (body: ServerFields) => request<ServerInfo>("/servers", { method: "POST", body: JSON.stringify(body) });
export const updateServer = (id: string, fields: ServerFields) =>
  request<ServerInfo>(`/servers/${id}`, { method: "PATCH", body: JSON.stringify(fields) });
export const deleteServer = (id: string) => request<{ ok: boolean }>(`/servers/${id}`, { method: "DELETE" });
export const joinServer = (id: string) => request<{ ok: boolean }>(`/servers/${id}/join`, { method: "POST" });
export const listPublicServers = () => request<ServerInfo[]>("/servers/public");
// Resolve a custom invite link (/c/<slug>) to its server.
export const getServerBySlug = (slug: string) => request<ServerDetail>(`/servers/slug/${encodeURIComponent(slug)}`);
