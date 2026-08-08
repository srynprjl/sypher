// TanStack Query hooks — the single data layer for the whole app.
//
// Queries read server state reactively (health, me, servers, server detail,
// messages, public directory). Mutations write it and then invalidate/update
// the cache so every component sees the new state without manual state
// juggling. Realtime WebSocket events write straight into the cache via the
// helpers at the bottom (appendMessageToCache etc.), which is what keeps the
// message list in sync with the socket without any useState duplication.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Attachment, DmConversation, DmMessage, Message, MessagePage, ServerDetail, ServerInfo } from "./types";
import * as api from "./api";
import { queryClient } from "./query";

// ── queries ──────────────────────────────────────────────────────────

// Backend liveness — polled so the "backend inactive" banner reacts quickly.
export const useHealthQuery = () =>
  useQuery({ queryKey: ["health"], queryFn: api.getHealth, refetchInterval: 8000, retry: false });

// Who am I? Null when logged out. Invalidated on login/logout.
export const useMeQuery = () =>
  useQuery({ queryKey: ["me"], queryFn: api.userMe, retry: false, staleTime: 60_000 });

export const usePublicServersQuery = () =>
  useQuery({ queryKey: ["public-servers"], queryFn: api.listPublicServers, staleTime: 30_000 });

export const useServerDetailQuery = (id: string | null) =>
  useQuery({
    queryKey: ["server", id],
    queryFn: () => api.getServer(id as string),
    enabled: Boolean(id),
  });

// Messages for one channel. keyed ["messages", channelId]. The ws layer appends
// into this cache, so the list is live.
export const useMessagesQuery = (channelId: number | null) =>
  useQuery({
    queryKey: ["messages", channelId],
    queryFn: () => api.getMessages(channelId as number),
    enabled: channelId != null,
  });

// ── sidebar server list (guests: localStorage + broadcast · users: synced) ──
const JOINED_KEY = "sypher_joined";

export function readJoinedIds(): string[] {
  try {
    const raw = localStorage.getItem(JOINED_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.map((x) => String(x)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function writeJoinedIds(ids: string[]) {
  try {
    localStorage.setItem(JOINED_KEY, JSON.stringify(ids));
  } catch {
    /* storage blocked */
  }
}

export const useServersQuery = (isLoggedIn: boolean) =>
  useQuery({
    queryKey: ["servers"],
    queryFn: async (): Promise<ServerInfo[]> => {
      if (isLoggedIn) return api.listServers();
      // Guests: locally joined servers (localStorage) + admin broadcast servers.
      const ids = readJoinedIds();
      const details = await Promise.all(ids.map((id) => api.getServer(id).catch(() => null)));
      const local = details.filter((d): d is ServerDetail => Boolean(d));
      const broadcast = await api.listServers().catch(() => []);
      const seen = new Set(local.map((s) => s.id));
      return [...local, ...broadcast.filter((s) => !seen.has(s.id))];
    },
  });

// ── mutations ────────────────────────────────────────────────────────

export const useLoginMutation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ username, password }: { username: string; password: string }) =>
      api.userLogin(username, password),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
};

export const useRegisterMutation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ username, password }: { username: string; password: string }) =>
      api.userRegister(username, password),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
};

export const useLogoutMutation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.userLogout(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
};

export const useJoinServerMutation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.joinServer(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["servers"] }),
  });
};

export const useCreateServerMutation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fields: api.ServerFields) => api.createServer(fields),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["servers"] }),
  });
};

export const useUpdateServerMutation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, fields }: { id: string; fields: api.ServerFields }) => api.updateServer(id, fields),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["servers"] });
      qc.invalidateQueries({ queryKey: ["server"] });
    },
  });
};

export const useDeleteServerMutation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteServer(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["servers"] });
      qc.invalidateQueries({ queryKey: ["server"] });
    },
  });
};

export const useSendMessageMutation = () =>
  useMutation({
    mutationFn: (vars: {
      channelId: number;
      content: string;
      display_name: string;
      reply_to?: number | null;
      attachment?: Attachment | null;
    }) => api.sendMessage(vars.channelId, vars),
  });

export const useEditMessageMutation = () =>
  useMutation({
    mutationFn: ({ id, content }: { id: number; content: string }) => api.editMessage(id, content),
    onSuccess: (msg) => patchMessageInCache(msg.channel_id, msg),
  });

export const useDeleteMessageMutation = () =>
  useMutation({
    mutationFn: (vars: { id: number; channelId: number }) => api.deleteMessage(vars.id),
    onSuccess: (_ok, vars) => removeMessageFromCache(vars.channelId, vars.id),
  });

export const useUploadMutation = () =>
  useMutation({
    mutationFn: ({ file, channelId }: { file: File; channelId: number }) => api.uploadFile(file, channelId),
  });

// ── direct messages ─────────────────────────────────────────────────

export const useDmConversationsQuery = () =>
  useQuery({ queryKey: ["dm-conversations"], queryFn: api.listDmConversations, enabled: true });

export const useDmMessagesQuery = (conversationId: number | null) =>
  useQuery({
    queryKey: ["dm-messages", conversationId],
    queryFn: () => api.getDmMessages(conversationId as number),
    enabled: conversationId != null,
  });

export const useStartDmMutation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: number) => api.startDm(userId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["dm-conversations"] }),
  });
};

export const useSendDmMutation = () =>
  useMutation({
    mutationFn: ({ conversationId, content }: { conversationId: number; content: string }) =>
      api.sendDm(conversationId, content),
  });

export const useSetBadgeMutation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (badge: string) => api.setCustomBadge(badge),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
};

// Realtime DM cache helpers — the ws `dm:new` handler appends here.
export function appendDmToCache(conversationId: number, msg: DmMessage) {
  queryClient.setQueryData<{ messages: DmMessage[]; hasMore: boolean }>(["dm-messages", conversationId], (old) => {
    if (!old) return old; // thread never opened — the fetch will include it
    if (old.messages.some((m) => m.id === msg.id)) return old; // dedupe (own echo)
    return { ...old, messages: [...old.messages, msg] };
  });
  // Keep the sidebar conversation list fresh: update last_message in place.
  queryClient.setQueryData<DmConversation[]>(["dm-conversations"], (old) => {
    if (!old) return old;
    return old.map((c) => (c.id === conversationId ? { ...c, last_message: msg } : c));
  });
}

// ── realtime cache helpers (used by ChatPage's ws wiring) ────────────

export function appendMessageToCache(channelId: number, msg: Message) {
  queryClient.setQueryData<MessagePage>(["messages", channelId], (old) => {
    if (!old) return old; // channel never opened — the fetch will include it
    if (old.messages.some((m) => m.id === msg.id)) return old; // dedupe (own echo)
    return { ...old, messages: [...old.messages, msg] };
  });
}

export function patchMessageInCache(channelId: number, msg: Message) {
  queryClient.setQueryData<MessagePage>(["messages", channelId], (old) =>
    old ? { ...old, messages: old.messages.map((m) => (m.id === msg.id ? msg : m)) } : old
  );
}

export function removeMessageFromCache(channelId: number, id: number) {
  queryClient.setQueryData<MessagePage>(["messages", channelId], (old) =>
    old ? { ...old, messages: old.messages.filter((m) => m.id !== id) } : old
  );
}

export function prependMessagesToCache(channelId: number, page: MessagePage) {
  queryClient.setQueryData<MessagePage>(["messages", channelId], (old) =>
    old ? { messages: [...page.messages, ...old.messages], hasMore: page.hasMore } : page
  );
}
