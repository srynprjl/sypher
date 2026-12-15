// ChatPage — orchestration only, on the TanStack data layer.
//
// Data flows through TanStack Query: servers/messages/server-detail are queries,
// every write is a mutation, and WebSocket events write straight into the query
// cache (appendMessageToCache etc.) so the message list is realtime without any
// useState duplication. The extracted modals/onboarding/join-info/top-bar/channel
// panel/voice panel are separate components; this file wires them together.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  Compass,
  Hash,
  Headphones,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Users,
} from "lucide-react";
import type { Attachment, DmConversation, DmMessage, Message, ServerDetail, ServerInfo } from "../lib/types";
import type { ServerFields } from "../lib/api";
import { getMessages, getServer, getServerBySlug, recordVisit } from "../lib/api";
import {
  appendDmToCache,
  appendMessageToCache,
  patchMessageInCache,
  prependMessagesToCache,
  readJoinedIds,
  removeMessageFromCache,
  writeJoinedIds,
  useCreateServerMutation,
  useDeleteMessageMutation,
  useDeleteServerMutation,
  useEditMessageMutation,
  useJoinServerMutation,
  useLoginMutation,
  useLogoutMutation,
  useMessagesQuery,
  usePublicServersQuery,
  useRegisterMutation,
  useSendMessageMutation,
  useServerDetailQuery,
  useServersQuery,
  useUpdateServerMutation,
} from "../lib/hooks";
import { chatSocket, useSocketStatus } from "../lib/socket";
import { useApp } from "../lib/store";
import TopBar from "../components/TopBar";
import ChannelSidebar from "../components/ChannelSidebar";
import MessageItem from "../components/MessageItem";
import MessageInput from "../components/MessageInput";
import TypingDots from "../components/TypingDots";
import Onboarding from "../components/Onboarding";
import JoinInfoScreen from "../components/JoinInfoScreen";
import VoicePanel from "../components/VoicePanel";
import DmThread from "../components/DmThread";
import DmPanel from "../components/DmPanel";
import AuthModal from "../components/modals/AuthModal";
import CreateServerModal from "../components/modals/CreateServerModal";
import ManageServerModal from "../components/modals/ManageServerModal";
import BrowseServersModal from "../components/modals/BrowseServersModal";

const ONBOARD_KEY = "sypher_onboarded";

export default function ChatPage() {
  const { name, setName, backendActive, isAdmin, user, isLoggedIn, guestId } = useApp();
  const wsStatus = useSocketStatus();
  const queryClient = useQueryClient();
  const params = useParams({ strict: false }) as { id?: string; slug?: string };
  const inviteServerId = params.id ?? null;
  const inviteSlug = params.slug ?? null; // /c/<slug> custom invite links

  // ── TanStack Query data ────────────────────────────────────────────
  const serversQuery = useServersQuery(isLoggedIn);
  const servers = serversQuery.data ?? [];
  const booted = serversQuery.isFetched || serversQuery.isError;
  const bootError = serversQuery.isError ? "Could not reach the backend." : null;

  const [activeServerId, setActiveServerId] = useState<string | null>(null);
  const [activeChannelId, setActiveChannelId] = useState<number | null>(null);
  const serverDetailQuery = useServerDetailQuery(activeServerId);
  const serverDetail = serverDetailQuery.data ?? null;

  const messagesQuery = useMessagesQuery(activeChannelId);
  const messages = messagesQuery.data?.messages ?? [];
  const hasMore = messagesQuery.data?.hasMore ?? false;
  const [loadingOlder, setLoadingOlder] = useState(false);

  const activeServer = servers.find((s) => s.id === activeServerId) || null;

  // ── local ui state (transient / overlay) ───────────────────────────
  const [replyTo, setReplyTo] = useState<{ id: number; display_name: string; content: string } | null>(null);
  const [editing, setEditing] = useState<{ id: number; content: string } | null>(null);
  const [unread, setUnread] = useState<Map<number, number>>(new Map());
  const [typingCount, setTypingCount] = useState(0);
  const [presence, setPresence] = useState<{ names: string[]; count: number }>({ names: [], count: 0 });
  const [sidebarOpen, setSidebarOpen] = useState(false); // mobile channel drawer
  const [voiceOpen, setVoiceOpen] = useState(false);
  // ── direct messages ──
  const [dmPanelOpen, setDmPanelOpen] = useState(false);
  const [activeDm, setActiveDm] = useState<DmConversation | null>(null);
  const [dmUnread, setDmUnread] = useState(0);

  const [browseOpen, setBrowseOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [manageOpen, setManageOpen] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState<string | null>(null);
  const [joinInfo, setJoinInfo] = useState<ServerDetail | null>(null);

  // Boot behavior: when the server list loads and nothing is selected (and
  // we're not mid-invite-flow), drop the visitor straight into the first
  // server + its first channel instead of a dead "No channel" screen.
  // The guard keeps a still-valid manual selection (e.g. right after the
  // active server was deleted, before the refetch lands).
  useEffect(() => {
    if (!booted || inviteServerId || inviteSlug || joinInfo) return;
    if (!servers.length) return;
    setActiveServerId((cur) => {
      if (cur && servers.some((s) => s.id === cur)) return cur;
      return servers[0].id;
    });
  }, [booted, servers, inviteServerId, inviteSlug, joinInfo]);
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [onboardDone, setOnboardDone] = useState(false);

  const [navOpen, setNavOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem("sypher_nav_open") !== "0";
    } catch {
      return true;
    }
  });
  const toggleNav = () =>
    setNavOpen((v) => {
      const next = !v;
      try {
        localStorage.setItem("sypher_nav_open", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });

  const publicServersQuery = usePublicServersQuery();
  const publicServers = publicServersQuery.data ?? [];

  // Owner (or admin) can manage this server: rename, visibility, welcome, delete.
  const canManage = isAdmin || Boolean(activeServer && user && activeServer.owner_id === user.id);

  const copyInvite = useCallback(async (id: string) => {
    // Prefer the custom /c/<slug> link when the server has one.
    const server = servers.find((s) => s.id === id);
    const url = `${window.location.origin}${server?.slug ? `/c/${server.slug}` : `/s/${id}`}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      /* clipboard unavailable */
    }
    setCopiedInvite(id);
    window.setTimeout(() => setCopiedInvite((cur) => (cur === id ? null : cur)), 1600);
  }, [servers]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const lastTypingSent = useRef(0);
  const joinedChannel = useRef<number | null>(null);
  const lastSentName = useRef<string | null>(null);

  // light visit tracking for the admin stats
  useEffect(() => {
    void recordVisit("/");
  }, []);

  // first-visit onboarding (once per device)
  useEffect(() => {
    if (onboardDone || !backendActive || !booted) return;
    let done = false;
    try {
      done = localStorage.getItem(ONBOARD_KEY) === "1";
    } catch {
      done = false;
    }
    if (!done) setOnboardOpen(true);
  }, [backendActive, booted, onboardDone]);

  const finishOnboarding = useCallback(() => {
    setOnboardOpen(false);
    setOnboardDone(true);
    try {
      localStorage.setItem(ONBOARD_KEY, "1");
    } catch {
      /* ignore */
    }
  }, []);

  // Add a server to your sidebar (guests: localStorage · users: DB join).
  const joinMutation = useJoinServerMutation();
  const joinLocal = useCallback(
    async (server: ServerInfo) => {
      if (isLoggedIn) await joinMutation.mutateAsync(server.id).catch(() => {});
      else {
        const ids = readJoinedIds();
        if (!ids.includes(server.id)) writeJoinedIds([...ids, server.id]);
      }
      void queryClient.invalidateQueries({ queryKey: ["servers"] });
    },
    [isLoggedIn, joinMutation, queryClient]
  );

  // Refetch the sidebar whenever the auth state flips (the query fn resolves
  // "logged-in vs guest" differently, so it must re-run with the new closure).
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: ["servers"] });
  }, [isLoggedIn, queryClient]);

  // Opening an invite link (/s/:id or /c/:slug): show the info screen unless
  // you're already in, then join on accept. Broadcast ('all') servers open
  // directly.
  useEffect(() => {
    if (!inviteServerId && !inviteSlug) return;
    let cancelled = false;
    void (async () => {
      try {
        const det = inviteServerId ? await getServer(inviteServerId) : await getServerBySlug(inviteSlug as string);
        if (cancelled) return;
        const known = servers.some((s) => s.id === det.id);
        if (!known && det.visibility !== "all") {
          setJoinInfo(det);
          setActiveServerId(det.id);
          return;
        }
        setActiveServerId(det.id);
        await joinLocal(det);
        if (det.channels[0]) setActiveChannelId(det.channels[0].id);
        setSidebarOpen(false);
      } catch {
        /* server gone or unreachable — ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inviteServerId, inviteSlug]);

  // Auto-select the default channel when a server detail arrives and the
  // current channel is missing/stale.
  useEffect(() => {
    if (!serverDetail) return;
    setActiveChannelId((cur) => {
      const still = serverDetail.channels.some((c) => c.id === cur);
      return still ? cur : serverDetail.channels[0]?.id ?? null;
    });
  }, [serverDetail]);

  // Channel switch: reset transient chat state.
  useEffect(() => {
    stickRef.current = true;
    setTypingCount(0);
    joinedChannel.current = null;
  }, [activeChannelId]);

  // ws join — rejoin whenever the socket (re)opens or the channel changes.
  const wsOpen = wsStatus === "open";
  useEffect(() => {
    if (!activeChannelId || !wsOpen) return;
    if (joinedChannel.current === activeChannelId) return;
    joinedChannel.current = activeChannelId;
    chatSocket.send("join", { channelId: activeChannelId, name: name || "Anon" });
    setUnread((u) => {
      if (!u.has(activeChannelId)) return u;
      const next = new Map(u);
      next.delete(activeChannelId);
      return next;
    });
  }, [activeChannelId, wsOpen, name]);

  // socket dropped → forget join + name so the next "open" rejoins cleanly
  useEffect(() => {
    if (wsStatus === "open") return;
    joinedChannel.current = null;
    lastSentName.current = null;
  }, [wsStatus]);

  // push display-name changes to the server (updates presence) — only on real changes
  useEffect(() => {
    const n = name || "Anon";
    if (lastSentName.current === n) return;
    lastSentName.current = n;
    if (activeChannelId && wsOpen) chatSocket.send("name", { name: n });
  }, [name, activeChannelId, wsOpen]);

  // ── ws events → query cache + transient state ──────────────────────
  useEffect(() => {
    if (wsStatus !== "open") return;
    const offs = [
      chatSocket.on("message:new", (d: { message: Message }) => {
        const m = d.message;
        appendMessageToCache(m.channel_id, m);
        if (m.channel_id !== activeChannelId) {
          setUnread((u) => new Map(u).set(m.channel_id, (u.get(m.channel_id) || 0) + 1));
        }
      }),
      chatSocket.on("message:update", (d: { message: Message }) => {
        patchMessageInCache(d.message.channel_id, d.message);
      }),
      chatSocket.on("message:delete", (d: { id: number; channelId: number }) => {
        removeMessageFromCache(d.channelId, d.id);
      }),
      // The WS hub stringifies channelId; activeChannelId is a number — compare
      // normalized or these never match (typing + presence stay dead).
      chatSocket.on("typing", (d: { channelId: number; count: number }) => {
        if (String(d.channelId) === String(activeChannelId)) setTypingCount(d.count);
      }),
      chatSocket.on("presence", (d: { channelId: number; names: string[]; count: number }) => {
        if (String(d.channelId) === String(activeChannelId)) setPresence({ names: d.names, count: d.count });
      }),
      chatSocket.on("servers:changed", () => {
        void queryClient.invalidateQueries({ queryKey: ["servers"] });
      }),
      chatSocket.on("dm:new", (d: { message: DmMessage }) => {
        appendDmToCache(d.message.conversation_id, d.message);
        // Only bump the badge when this DM isn't the one on screen.
        if (!activeDm || activeDm.id !== d.message.conversation_id) {
          setDmUnread((n) => n + 1);
        }
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [wsStatus, activeChannelId, activeDm, queryClient]);

  // auto scroll
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages, typingCount]);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
  }

  async function loadOlder() {
    if (!activeChannelId || !messages.length || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await getMessages(activeChannelId, messages[0].id);
      prependMessagesToCache(activeChannelId, page);
    } finally {
      setLoadingOlder(false);
    }
  }

  const sendMutation = useSendMessageMutation();
  const handleSend = useCallback(
    async (content: string, displayName: string, attachment?: Attachment | null) => {
      if (!activeChannelId) throw new Error("no channel");
      const msg = await sendMutation.mutateAsync({
        channelId: activeChannelId,
        content,
        display_name: displayName,
        reply_to: replyTo?.id ?? null,
        attachment: attachment ?? null,
      });
      appendMessageToCache(activeChannelId, msg); // ws echo may beat us — helper dedupes by id
      setReplyTo(null);
      // Messaging in a server adds it to your sidebar (any visitor).
      if (serverDetail && !servers.some((s) => s.id === serverDetail.id)) void joinLocal(serverDetail);
    },
    [activeChannelId, replyTo, serverDetail, servers, joinLocal, sendMutation]
  );

  const handleTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingSent.current < 1600) return;
    lastTypingSent.current = now;
    chatSocket.send("typing", { name: name || "Anon" });
  }, [name]);

  const editMutation = useEditMessageMutation();
  const handleEditSave = useCallback(async () => {
    if (!editing) return;
    const content = editing.content.trim();
    if (!content) return;
    try {
      await editMutation.mutateAsync({ id: editing.id, content });
    } finally {
      setEditing(null);
    }
  }, [editing, editMutation]);

  const deleteMsgMutation = useDeleteMessageMutation();
  const handleDelete = useCallback(
    (m: Message) => {
      if (!window.confirm(m.mine ? "Delete this message?" : "Delete this message? (admin power)")) return;
      void deleteMsgMutation.mutateAsync({ id: m.id, channelId: m.channel_id });
    },
    [deleteMsgMutation]
  );

  const jumpToBottom = () => {
    stickRef.current = true;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  // ── account + server actions ───────────────────────────────────────
  const openAuth = useCallback((mode: "login" | "register") => {
    setAuthMode(mode);
    setAuthOpen(true);
  }, []);

  // ── direct messages ───────────────────────────────────────────────
  const openDmPanel = useCallback(() => {
    setDmPanelOpen((v) => !v);
    void queryClient.invalidateQueries({ queryKey: ["dm-conversations"] });
  }, [queryClient]);

  const openDm = useCallback((conv: DmConversation) => {
    setActiveDm(conv);
    setDmPanelOpen(false);
    setDmUnread(0);
  }, []);

  const loginMutation = useLoginMutation();
  const registerMutation = useRegisterMutation();
  const logoutMutation = useLogoutMutation();

  const submitAuth = async (username: string, password: string) => {
    if (authMode === "register") await registerMutation.mutateAsync({ username, password });
    else await loginMutation.mutateAsync({ username, password });
    setName(username);
    // Guests: migrate servers saved in localStorage into the account so they
    // sync to every device.
    const ids = readJoinedIds();
    if (ids.length > 0) {
      for (const id of ids) await joinMutation.mutateAsync(id).catch(() => {});
      writeJoinedIds([]);
    }
    finishOnboarding();
  };

  const handleLogout = async () => {
    await logoutMutation.mutateAsync().catch(() => {});
    writeJoinedIds(servers.map((s) => s.id)); // keep them as guest-joined
    setName("");
  };

  const openBrowse = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["public-servers"] });
    setBrowseOpen(true);
  }, [queryClient]);

  const openFromDirectory = useCallback(
    async (s: ServerInfo) => {
      setActiveServerId(s.id);
      const known = servers.some((x) => x.id === s.id);
      if (!known && s.visibility !== "all") {
        try {
          const det = await getServer(s.id);
          setJoinInfo(det);
        } catch {
          await joinLocal(s);
        }
      } else {
        await joinLocal(s);
      }
      setBrowseOpen(false);
      setSidebarOpen(false);
    },
    [servers, joinLocal]
  );

  const openCreate = useCallback(() => {
    if (!isLoggedIn) return openAuth("register");
    setCreateOpen(true);
  }, [isLoggedIn, openAuth]);

  const createMutation = useCreateServerMutation();
  const submitCreate = async (fields: ServerFields) => {
    const s = await createMutation.mutateAsync(fields);
    setActiveServerId(s.id);
    setSidebarOpen(false);
    void copyInvite(s.id);
  };

  const openManage = useCallback(() => {
    if (activeServer) setManageOpen(true);
  }, [activeServer]);

  const updateMutation = useUpdateServerMutation();
  const submitManage = async (fields: ServerFields) => {
    if (!activeServer) return;
    await updateMutation.mutateAsync({ id: activeServer.id, fields });
  };

  const deleteServerMutation = useDeleteServerMutation();
  const handleDeleteServer = async () => {
    if (!activeServer) return;
    if (!window.confirm(`Delete "${activeServer.name}" and all its channels and messages? This cannot be undone.`))
      return;
    await deleteServerMutation.mutateAsync(activeServer.id);
    setActiveServerId(null);
  };

  const acceptJoin = useCallback(
    async (det: ServerDetail) => {
      setJoinInfo(null);
      await joinLocal(det);
      setActiveServerId(det.id);
      if (det.channels[0]) setActiveChannelId(det.channels[0].id);
      setSidebarOpen(false);
    },
    [joinLocal]
  );

  const currentChannel = serverDetail?.channels.find((c) => c.id === activeChannelId) || null;

  // Spinner only while the initial server list is still in flight.
  if (!booted && !bootError) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-accent" />
      </div>
    );
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col gap-2 bg-base p-1.5 sm:p-2.5">
      {/* floating top bar — brand, breadcrumb, presence, account menu */}
      <TopBar
        serverName={activeServer?.name}
        channelName={currentChannel?.name}
        presence={presence.count}
        connected={wsStatus === "open"}
        backendActive={backendActive}
        onOpenChannels={() => setSidebarOpen(true)}
        onBrowsePublic={openBrowse}
        onCreateServer={openCreate}
        onOpenAuth={openAuth}
        onLogout={() => void handleLogout()}
        onOpenDms={() => {
          if (!isLoggedIn) return openAuth("login");
          openDmPanel();
        }}
        dmUnread={dmUnread}
      />

      <div className="relative flex min-h-0 flex-1 gap-3">
        {/* mobile drawer backdrop */}
        {sidebarOpen && (
          <div className="fixed inset-0 z-40 bg-void/70 backdrop-blur-sm lg:hidden" onClick={() => setSidebarOpen(false)} />
        )}

        {/* channel panel: static column on desktop (collapsible), slide-over drawer on mobile */}
        {servers.length > 0 && (
          <div
            className={`h-full ${sidebarOpen ? "fixed inset-y-0 left-0 z-50 flex" : "hidden"} lg:static lg:z-auto ${
              navOpen ? "lg:flex" : "lg:hidden"
            }`}
          >
            <ChannelSidebar
              serverName={activeServer?.name || ""}
              description={activeServer?.description || ""}
              cooldown={activeServer?.cooldown_seconds ?? 5}
              channels={serverDetail?.channels || []}
              activeChannelId={activeChannelId}
              unread={unread}
              presence={presence.count}
              onSelect={(id) => {
                setActiveChannelId(id);
                setSidebarOpen(false);
              }}
              isAdmin={isAdmin}
              canManage={canManage}
              onManage={openManage}
              onInvite={() => activeServer && void copyInvite(activeServer.id)}
              inviteCopied={Boolean(activeServer && copiedInvite === activeServer.id)}
              onAuth={openAuth}
              onLogout={() => void handleLogout()}
              onCreateServer={openCreate}
              servers={servers}
              activeServerId={activeServerId}
              onSelectServer={(id) => {
                setActiveServerId(id);
                setSidebarOpen(false);
              }}
            />
          </div>
        )}

        {/* empty state when there are no servers */}
        {servers.length === 0 && (
          <div className="flex flex-1 items-center justify-center p-4">
            <div className="card animate-fadeUp max-w-lg p-10 text-center">
              <span className="mx-auto grid h-20 w-20 animate-float place-items-center rounded-3xl bg-accent text-3xl font-black text-white">
                S
              </span>
              <h1 className="font-display mt-6 text-3xl font-bold tracking-tight text-ink">Your corner of the void</h1>
              <p className="mt-2 text-sm leading-relaxed text-dim">
                No rooms in your sidebar yet. Browse the public directory, open an invite link someone shared, or create
                your own club.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <button onClick={() => void openBrowse()} className="btn-primary inline-flex items-center justify-center gap-2">
                  <Compass className="h-4 w-4" /> Browse public servers
                </button>
                <button onClick={openCreate} className="btn-ghost inline-flex items-center justify-center gap-2">
                  <Plus className="h-4 w-4" /> Create a server
                </button>
              </div>
              {isAdmin && !bootError && (
                <Link to="/admin" className="mt-4 inline-block text-xs font-semibold text-accent hover:underline">
                  Or manage everything from the admin console →
                </Link>
              )}
              <p className="mt-4 text-xs text-faint">
                {bootError ? `⚠ ${bootError}` : "Creating servers needs an account — anyone can register for free."}
              </p>
            </div>
          </div>
        )}

        {/* floating chat panel — swaps to the DM thread when one is open */}
        <main className="panel-glass relative flex min-w-0 flex-1 flex-col overflow-hidden">
          {activeDm ? (
            <DmThread conversation={activeDm} onBack={() => setActiveDm(null)} />
          ) : (
            <>
          {/* channel header */}
          {servers.length > 0 && (
            <div className="flex h-10 shrink-0 items-center gap-2 border-b border-edge/60 bg-void/30 px-3">
              <button
                onClick={toggleNav}
                title={navOpen ? "Hide sidebar" : "Show sidebar"}
                className="hidden h-8 w-8 shrink-0 place-items-center rounded-xl text-dim transition-colors hover:bg-panel2 hover:text-ink lg:grid"
              >
                {navOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}
              </button>
              <Hash className="h-5 w-5 text-faint" />
              <span className="font-display text-sm font-semibold text-ink">{currentChannel?.name || "No channel"}</span>
              {currentChannel?.topic && (
                <>
                  <span className="text-faint">|</span>
                  <span className="hidden truncate text-[14px] text-dim md:block">{currentChannel.topic}</span>
                </>
              )}
              <span className="ml-auto flex items-center gap-1.5 text-sm text-dim">
                <button
                  onClick={() => setVoiceOpen((v) => !v)}
                  title={voiceOpen ? "Close voice & video room" : "Open anonymous voice & video room"}
                  className={`grid h-8 w-8 place-items-center rounded-xl transition-colors ${
                    voiceOpen ? "bg-accent/15 text-accent" : "text-dim hover:bg-panel2 hover:text-ink"
                  }`}
                >
                  <Headphones className="h-5 w-5" />
                </button>
                <span
                  title={wsStatus === "open" ? "Connected" : backendActive ? "Connecting…" : "Backend inactive"}
                  className={`h-2 w-2 rounded-full ${
                    !backendActive ? "bg-danger" : wsStatus === "open" ? "bg-online" : "bg-gold"
                  }`}
                />
                <Users className="h-5 w-5" />
                {presence.count}
              </span>
            </div>
          )}

          {/* backend inactive banner */}
          {!backendActive && (
            <div className="flex items-center gap-2 border-b border-edge/60 bg-danger/10 px-4 py-2 text-xs font-semibold text-ink">
              <AlertTriangle className="h-4 w-4 text-danger" />
              Backend inactive — you’re viewing an offline shell. Reconnecting automatically…
              <button
                onClick={() => void queryClient.invalidateQueries({ queryKey: ["servers"] })}
                className="ml-auto inline-flex items-center gap-1 rounded-lg bg-danger px-2 py-1 text-white hover:bg-[#e11d48]"
              >
                <RefreshCw className="h-3 w-3" /> Retry
              </button>
            </div>
          )}

          {/* messages */}
          <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto py-1">
            {bootError && !servers.length ? (
              <div className="grid h-full place-items-center p-8">
                <div className="card max-w-sm p-8 text-center">
                  <AlertTriangle className="mx-auto h-8 w-8 text-gold" />
                  <p className="mt-3 text-sm font-semibold">{bootError}</p>
                  <button
                    onClick={() => void queryClient.invalidateQueries({ queryKey: ["servers"] })}
                    className="btn-primary mt-4"
                  >
                    <RefreshCw className="h-4 w-4" /> Try again
                  </button>
                </div>
              </div>
            ) : null}

            {hasMore && (
              <div className="flex justify-center py-1">
                <button
                  onClick={() => void loadOlder()}
                  disabled={loadingOlder}
                  className="rounded-xl px-3 py-1 text-sm text-dim transition-colors hover:text-ink"
                >
                  {loadingOlder ? "Loading…" : "Load earlier messages"}
                </button>
              </div>
            )}

            {messages.map((m, i) => {
              const prev = messages[i - 1];
              // Break the group when the sender changes, when the display name
              // changes (renames start a fresh block with the new name), or after
              // a long gap — like a chat app.
              const isGroupStart =
                !prev ||
                prev.sender_id !== m.sender_id ||
                prev.display_name !== m.display_name ||
                new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() > 5 * 60_000;
              return (
                <MessageItem
                  key={m.id}
                  message={m}
                  isGroupStart={isGroupStart}
                  isAdmin={isAdmin}
                  editing={editing?.id === m.id}
                  editText={editing?.id === m.id ? editing.content : ""}
                  onEditText={(v) => setEditing((e) => (e ? { ...e, content: v } : e))}
                  onSaveEdit={() => void handleEditSave()}
                  onCancelEdit={() => setEditing(null)}
                  onReply={(msg) => setReplyTo({ id: msg.id, display_name: msg.display_name, content: msg.content })}
                  onEdit={(msg) => setEditing({ id: msg.id, content: msg.content })}
                  onDelete={handleDelete}
                />
              );
            })}

            {!messages.length && currentChannel && (
              <div className="px-4 py-6 text-sm text-faint">
                <p className="font-display text-lg font-semibold text-ink"># {currentChannel.name}</p>
                <p className="mt-1">Nothing here yet — say the first word. 🔇</p>
              </div>
            )}
          </div>

          {/* typing + input */}
          <div className="shrink-0">
            {typingCount > 0 && <TypingDots count={typingCount} />}
            <MessageInput
              channelName={currentChannel?.name || ""}
              channelId={activeChannelId ?? 0}
              cooldown={activeServer?.cooldown_seconds ?? 5}
              replyTo={replyTo}
              onClearReply={() => setReplyTo(null)}
              onSend={handleSend}
              onTyping={handleTyping}
              disabled={!currentChannel || !backendActive}
            />
          </div>

          {/* jump to bottom */}
          {!stickRef.current && messages.length > 0 && (
            <button
              onClick={jumpToBottom}
              className="absolute bottom-24 right-6 z-30 grid h-9 w-9 place-items-center rounded-2xl border border-edge bg-panel text-ink shadow-xl transition hover:bg-panel2"
              title="Jump to latest"
            >
              <ArrowDown className="h-5 w-5" />
            </button>
          )}

          {/* voice room panel */}
          {voiceOpen && currentChannel && (
            <VoicePanel
              channelId={currentChannel.id}
              channelName={currentChannel.name}
              selfName={user?.username || name || "Anon"}
              selfId={user ? `u:${user.id}` : guestId}
              onClose={() => setVoiceOpen(false)}
            />
          )}
            </>
          )}
        </main>
      </div>

      {/* DM conversations panel (floating, like the voice panel) */}
      {dmPanelOpen && isLoggedIn && <DmPanel onClose={() => setDmPanelOpen(false)} onOpen={openDm} />}

      {/* ── overlays (all extracted components) ── */}
      {joinInfo && (
        <JoinInfoScreen
          server={joinInfo}
          onJoin={() => void acceptJoin(joinInfo)}
          onBack={() => {
            setJoinInfo(null);
            setActiveServerId(null);
          }}
        />
      )}

      <Onboarding
        open={onboardOpen}
        onFinish={finishOnboarding}
        onApplyName={setName}
        onBrowse={openBrowse}
        onAuth={() => openAuth("register")}
      />

      <BrowseServersModal
        open={browseOpen}
        onClose={() => setBrowseOpen(false)}
        servers={publicServers}
        isJoined={(id) => servers.some((s) => s.id === id)}
        onOpen={(s) => void openFromDirectory(s)}
      />

      <AuthModal
        open={authOpen}
        mode={authMode}
        onClose={() => setAuthOpen(false)}
        onSwitchMode={() => setAuthMode((m) => (m === "register" ? "login" : "register"))}
        onSubmit={submitAuth}
      />

      <CreateServerModal open={createOpen} onClose={() => setCreateOpen(false)} isAdmin={isAdmin} onSubmit={submitCreate} />

      <ManageServerModal
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        isAdmin={isAdmin}
        server={activeServer}
        onSubmit={submitManage}
        onDelete={handleDeleteServer}
        onCopyInvite={() => activeServer && void copyInvite(activeServer.id)}
        inviteCopied={Boolean(activeServer && copiedInvite === activeServer.id)}
      />
    </div>
  );
}
