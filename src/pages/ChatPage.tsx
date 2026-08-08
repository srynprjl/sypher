// ChatPage — orchestration only. State + data loading + ws wiring live here;
// the modals (auth/create/manage/browse), onboarding, join-info screen, top bar
// and channel panel are extracted components.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDown,
  Compass,
  Hash,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Users,
} from "lucide-react";
import type { Message, ServerDetail, ServerInfo } from "../lib/types";
import type { ServerFields } from "../lib/api";
import {
  createServer,
  deleteMessage,
  deleteServer,
  editMessage,
  getMessages,
  getServer,
  joinServer,
  listPublicServers,
  listServers,
  recordVisit,
  sendMessage,
  updateServer,
  userLogin,
  userLogout,
  userRegister,
} from "../lib/api";
import { chatSocket, useSocketStatus } from "../lib/socket";
import { useApp } from "../lib/store";
import TopBar from "../components/TopBar";
import ChannelSidebar from "../components/ChannelSidebar";
import MessageItem from "../components/MessageItem";
import MessageInput from "../components/MessageInput";
import TypingDots from "../components/TypingDots";
import Onboarding from "../components/Onboarding";
import JoinInfoScreen from "../components/JoinInfoScreen";
import AuthModal from "../components/modals/AuthModal";
import CreateServerModal from "../components/modals/CreateServerModal";
import ManageServerModal from "../components/modals/ManageServerModal";
import BrowseServersModal from "../components/modals/BrowseServersModal";

const JOINED_KEY = "nefonym_joined";
const ONBOARD_KEY = "nefonym_onboarded";

export default function ChatPage() {
  const { name, setName, backendActive, isAdmin, user, isLoggedIn, refreshUser } = useApp();
  const wsStatus = useSocketStatus();
  const { id: inviteParam } = useParams();
  const inviteServerId = inviteParam ? inviteParam : null;

  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [serverDetail, setServerDetail] = useState<ServerDetail | null>(null);
  const [activeServerId, setActiveServerId] = useState<string | null>(null);
  const [activeChannelId, setActiveChannelId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [booted, setBooted] = useState(false); // initial server list settled (loaded or failed)
  const [bootError, setBootError] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<{ id: number; display_name: string; content: string } | null>(null);
  const [editing, setEditing] = useState<{ id: number; content: string } | null>(null);
  const [unread, setUnread] = useState<Map<number, number>>(new Map());
  const [typingCount, setTypingCount] = useState(0);
  const [presence, setPresence] = useState<{ names: string[]; count: number }>({ names: [], count: 0 });
  const [sidebarOpen, setSidebarOpen] = useState(false); // mobile channel drawer

  // ── overlays ──
  const [publicServers, setPublicServers] = useState<ServerInfo[]>([]);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [manageOpen, setManageOpen] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState<string | null>(null);
  const [joinInfo, setJoinInfo] = useState<ServerDetail | null>(null);
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [onboardDone, setOnboardDone] = useState(false);

  // desktop: channel panel collapsed?
  const [navOpen, setNavOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem("nefonym_nav_open") !== "0";
    } catch {
      return true;
    }
  });
  const toggleNav = () =>
    setNavOpen((v) => {
      const next = !v;
      try {
        localStorage.setItem("nefonym_nav_open", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });

  const readJoinedIds = (): string[] => {
    try {
      const raw = localStorage.getItem(JOINED_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.map((x) => String(x)).filter(Boolean) : [];
    } catch {
      return [];
    }
  };
  const writeJoinedIds = (ids: string[]) => {
    try {
      localStorage.setItem(JOINED_KEY, JSON.stringify(ids));
    } catch {
      /* ignore */
    }
  };

  const activeServer = servers.find((s) => s.id === activeServerId) || null;

  // Owner (or admin) can manage this server: rename, visibility, welcome, delete.
  const canManage = isAdmin || Boolean(activeServer && user && activeServer.owner_id === user.id);

  const copyInvite = useCallback(async (id: string) => {
    const url = `${window.location.origin}/s/${id}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      /* clipboard unavailable */
    }
    setCopiedInvite(id);
    window.setTimeout(() => setCopiedInvite((cur) => (cur === id ? null : cur)), 1600);
  }, []);

  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const lastTypingSent = useRef(0);
  const joinedChannel = useRef<number | null>(null);
  const lastSentName = useRef<string | null>(null);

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

  // load the sidebar list: logged-in users get their synced servers from the
  // backend; guests get broadcast servers + their localStorage list.
  const loadServers = useCallback(async () => {
    try {
      let list: ServerInfo[];
      if (isLoggedIn) {
        list = await listServers();
      } else {
        const ids = readJoinedIds();
        const details = await Promise.all(ids.map((id) => getServer(id).catch(() => null)));
        const local = details.filter((d): d is ServerDetail => Boolean(d));
        const broadcast = await listServers().catch(() => []);
        const seen = new Set(local.map((s) => s.id));
        list = [...local, ...broadcast.filter((s) => !seen.has(s.id))];
      }
      setServers(list);
      setBootError(null);
      setActiveServerId((cur) => (cur && list.some((s) => s.id === cur) ? cur : list[0]?.id ?? null));
    } catch {
      setBootError("Could not reach the backend.");
    } finally {
      setBooted(true);
    }
  }, [isLoggedIn]);

  useEffect(() => {
    void loadServers();
    void recordVisit("/");
  }, [loadServers]);

  // Add a server to your sidebar (guests: localStorage · users: DB join).
  const joinLocal = useCallback(
    async (server: ServerInfo) => {
      if (isLoggedIn) {
        await joinServer(server.id).catch(() => {});
      } else {
        const ids = readJoinedIds();
        if (!ids.includes(server.id)) writeJoinedIds([...ids, server.id]);
      }
      setServers((prev) => (prev.some((s) => s.id === server.id) ? prev : [...prev, server]));
    },
    [isLoggedIn]
  );

  // Opening an invite link (/s/:id): show the info screen unless you're
  // already in, then join on accept. Broadcast ('all') servers open directly.
  useEffect(() => {
    if (!inviteServerId) return;
    let cancelled = false;
    void (async () => {
      try {
        const det = await getServer(inviteServerId);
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
  }, [inviteServerId]);

  // server detail + default channel
  useEffect(() => {
    if (!activeServerId) {
      setServerDetail(null);
      setActiveChannelId(null);
      setMessages([]);
      return;
    }
    let cancelled = false;
    void getServer(activeServerId)
      .then((d) => {
        if (cancelled) return;
        setServerDetail(d);
        setActiveChannelId((cur) => {
          const still = d.channels.some((c) => c.id === cur);
          return still ? cur : d.channels[0]?.id ?? null;
        });
      })
      .catch(() => setBootError("Could not load server."));
    return () => {
      cancelled = true;
    };
  }, [activeServerId]);

  // fetch messages when channel changes
  useEffect(() => {
    if (!activeChannelId) {
      setMessages([]);
      setHasMore(false);
      return;
    }
    let cancelled = false;
    setMessages([]);
    setTypingCount(0);
    void getMessages(activeChannelId)
      .then((page) => {
        if (cancelled) return;
        setMessages(page.messages);
        setHasMore(page.hasMore);
        stickRef.current = true;
      })
      .catch(() => setBootError("Could not load messages."));
    return () => {
      cancelled = true;
    };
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

  // ws events
  useEffect(() => {
    if (wsStatus !== "open") return;
    const offs = [
      chatSocket.on("message:new", (d: { message: Message }) => {
        const m = d.message;
        setMessages((prev) => {
          if (prev.some((x) => x.id === m.id)) return prev;
          if (m.channel_id === activeChannelId) {
            stickRef.current = true;
            return [...prev, m];
          }
          return prev;
        });
        if (m.channel_id !== activeChannelId) {
          setUnread((u) => new Map(u).set(m.channel_id, (u.get(m.channel_id) || 0) + 1));
        }
      }),
      chatSocket.on("message:update", (d: { message: Message }) => {
        setMessages((prev) => prev.map((m) => (m.id === d.message.id ? d.message : m)));
      }),
      chatSocket.on("message:delete", (d: { id: number }) => {
        setMessages((prev) => prev.filter((m) => m.id !== d.id));
      }),
      chatSocket.on("typing", (d: { channelId: number; count: number }) => {
        if (d.channelId === activeChannelId) setTypingCount(d.count);
      }),
      chatSocket.on("presence", (d: { channelId: number; names: string[]; count: number }) => {
        if (d.channelId === activeChannelId) setPresence({ names: d.names, count: d.count });
      }),
      chatSocket.on("servers:changed", () => {
        void loadServers();
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [wsStatus, activeChannelId, loadServers]);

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
      setMessages((prev) => [...page.messages, ...prev]);
      setHasMore(page.hasMore);
    } finally {
      setLoadingOlder(false);
    }
  }

  const handleSend = useCallback(
    async (content: string, displayName: string) => {
      if (!activeChannelId) throw new Error("no channel");
      await sendMessage(activeChannelId, {
        content,
        display_name: displayName,
        reply_to: replyTo?.id ?? null,
      });
      setReplyTo(null);
      // Messaging in a server adds it to your sidebar (any visitor).
      if (serverDetail && !servers.some((s) => s.id === serverDetail.id)) void joinLocal(serverDetail);
    },
    [activeChannelId, replyTo, serverDetail, servers, joinLocal]
  );

  const handleTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingSent.current < 1600) return;
    lastTypingSent.current = now;
    chatSocket.send("typing", { name: name || "Anon" });
  }, [name]);

  const handleEditSave = useCallback(async () => {
    if (!editing) return;
    const content = editing.content.trim();
    if (!content) return;
    try {
      const updated = await editMessage(editing.id, content);
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    } finally {
      setEditing(null);
    }
  }, [editing]);

  const handleDelete = useCallback((m: Message) => {
    if (!window.confirm(m.mine ? "Delete this message?" : "Delete this message? (admin power)")) return;
    void deleteMessage(m.id).then(() => {
      setMessages((prev) => prev.filter((x) => x.id !== m.id));
    });
  }, []);

  const jumpToBottom = () => {
    stickRef.current = true;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  // ── account + server actions ─────────────────────────────────────────
  const openAuth = useCallback((mode: "login" | "register") => {
    setAuthMode(mode);
    setAuthOpen(true);
  }, []);

  const submitAuth = async (username: string, password: string) => {
    if (authMode === "register") await userRegister(username, password);
    else await userLogin(username, password);
    setName(username);
    refreshUser();
    // Guests: migrate servers saved in localStorage into the account so they
    // sync to every device.
    const ids = readJoinedIds();
    if (ids.length > 0) {
      for (const id of ids) await joinServer(id).catch(() => {});
      writeJoinedIds([]);
    }
    finishOnboarding();
    await loadServers();
  };

  const handleLogout = async () => {
    await userLogout().catch(() => {});
    writeJoinedIds(servers.map((s) => s.id)); // keep them as guest-joined
    setName("");
    refreshUser();
    await loadServers();
  };

  const openBrowse = useCallback(async () => {
    setBrowseOpen(true);
    try {
      setPublicServers(await listPublicServers());
    } catch {
      setPublicServers([]);
    }
  }, []);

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

  const submitCreate = async (fields: ServerFields) => {
    const s = await createServer(fields);
    await loadServers();
    setActiveServerId(s.id);
    setSidebarOpen(false);
    void copyInvite(s.id);
  };

  const openManage = useCallback(() => {
    if (activeServer) setManageOpen(true);
  }, [activeServer]);

  const submitManage = async (fields: ServerFields) => {
    if (!activeServer) return;
    await updateServer(activeServer.id, fields);
    await loadServers();
  };

  const handleDeleteServer = async () => {
    if (!activeServer) return;
    if (!window.confirm(`Delete "${activeServer.name}" and all its channels and messages? This cannot be undone.`))
      return;
    await deleteServer(activeServer.id);
    setActiveServerId(null);
    await loadServers();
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
    <div className="relative flex h-full min-h-0 flex-col gap-3 bg-emberglow p-2 sm:p-3">
      {/* floating top bar — brand, breadcrumb, presence, account menu */}
      <TopBar
        serverName={activeServer?.name}
        channelName={currentChannel?.name}
        presence={presence.count}
        connected={wsStatus === "open"}
        backendActive={backendActive}
        onOpenChannels={() => setSidebarOpen(true)}
        onBrowsePublic={() => void openBrowse()}
        onCreateServer={openCreate}
        onOpenAuth={openAuth}
        onLogout={() => void handleLogout()}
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
              <span className="mx-auto grid h-20 w-20 animate-float place-items-center rounded-3xl bg-gradient-to-br from-accent to-rosex text-3xl font-black text-white shadow-glow">
                N
              </span>
              <h1 className="font-display mt-6 text-3xl font-bold tracking-tight text-ink">Your corner of the void</h1>
              <p className="mt-2 text-sm leading-relaxed text-dim">
                No rooms in your sidebar yet. Browse the public directory, open an invite link someone shared, or create
                your own club.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <button
                  onClick={() => void openBrowse()}
                  className="btn-primary inline-flex items-center justify-center gap-2"
                >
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

        {/* floating chat panel */}
        <main className="panel-glass relative flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* channel header */}
          {servers.length > 0 && (
            <div className="flex h-12 shrink-0 items-center gap-2 border-b border-edge/60 bg-void/30 px-4">
              <button
                onClick={toggleNav}
                title={navOpen ? "Hide sidebar" : "Show sidebar"}
                className="hidden h-8 w-8 shrink-0 place-items-center rounded-xl text-dim transition-colors hover:bg-panel2 hover:text-ink lg:grid"
              >
                {navOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}
              </button>
              <Hash className="h-5 w-5 text-faint" />
              <span className="font-display text-[15px] font-semibold text-ink">{currentChannel?.name || "No channel"}</span>
              {currentChannel?.topic && (
                <>
                  <span className="text-faint">|</span>
                  <span className="hidden truncate text-[14px] text-dim md:block">{currentChannel.topic}</span>
                </>
              )}
              <span className="ml-auto flex items-center gap-1.5 text-sm text-dim">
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
                onClick={() => void loadServers()}
                className="ml-auto inline-flex items-center gap-1 rounded-lg bg-danger px-2 py-1 text-white hover:bg-[#e11d48]"
              >
                <RefreshCw className="h-3 w-3" /> Retry
              </button>
            </div>
          )}

          {/* messages */}
          <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto py-2">
            {bootError && !servers.length ? (
              <div className="grid h-full place-items-center p-8">
                <div className="card max-w-sm p-8 text-center">
                  <AlertTriangle className="mx-auto h-8 w-8 text-gold" />
                  <p className="mt-3 text-sm font-semibold">{bootError}</p>
                  <button onClick={() => void loadServers()} className="btn-primary mt-4">
                    <RefreshCw className="h-4 w-4" /> Try again
                  </button>
                </div>
              </div>
            ) : null}

            {hasMore && (
              <div className="flex justify-center py-2">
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
              <div className="px-6 py-10 text-sm text-faint">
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
        </main>
      </div>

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
        onBrowse={() => void openBrowse()}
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
