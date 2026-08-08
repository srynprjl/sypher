import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDown,
  Check,
  Compass,
  Copy,
  Eye,
  Globe,
  Hash,
  Link2,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  Users,
} from "lucide-react";
import type { Message, ServerDetail, ServerInfo, ServerVisibility } from "../lib/types";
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
import ServerRail from "../components/ServerRail";
import ChannelSidebar from "../components/ChannelSidebar";
import MessageItem from "../components/MessageItem";
import MessageInput from "../components/MessageInput";
import MemberList from "../components/MemberList";
import TypingDots from "../components/TypingDots";
import Modal from "../components/Modal";

export default function ChatPage() {
  const { name, setName, backendActive, isAdmin, user, isLoggedIn, refreshUser } = useApp();
  const wsStatus = useSocketStatus();
  const { id: inviteParam } = useParams();
  const inviteServerId = inviteParam ? Number(inviteParam) : null;

  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [serverDetail, setServerDetail] = useState<ServerDetail | null>(null);
  const [activeServerId, setActiveServerId] = useState<number | null>(null);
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
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false); // mobile channel drawer

  // ── servers I joined (guests: localStorage · logged-in: synced DB list) ──
  const [publicServers, setPublicServers] = useState<ServerInfo[]>([]);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: "",
    description: "",
    visibility: "link" as ServerVisibility,
    cooldown: "5",
  });
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [authForm, setAuthForm] = useState({ username: "", password: "" });
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [manageForm, setManageForm] = useState({
    name: "",
    description: "",
    visibility: "link" as ServerVisibility,
    cooldown: "5",
  });
  const [manageErr, setManageErr] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState<number | null>(null);

  // desktop: left columns (server rail + channel panel) collapsed?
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

  // Servers a guest has messaged in / added — localStorage only; logged-in
  // users sync the same list through the backend instead.
  const JOINED_KEY = "nefonym_joined";
  const readJoinedIds = (): number[] => {
    try {
      const raw = localStorage.getItem(JOINED_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter((x) => typeof x === "number") : [];
    } catch {
      return [];
    }
  };
  const writeJoinedIds = (ids: number[]) => {
    try {
      localStorage.setItem(JOINED_KEY, JSON.stringify(ids));
    } catch {
      /* ignore */
    }
  };

  const activeServer = servers.find((s) => s.id === activeServerId) || null;

  // Owner (or admin) can manage this server: rename, visibility, delete.
  const canManage =
    isAdmin || Boolean(activeServer && user && activeServer.owner_id === user.id);

  const copyInvite = useCallback(async (id: number) => {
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

  // first-visit welcome
  useEffect(() => {
    if (!name && !sessionStorage.getItem("nefonym_welcomed")) setWelcomeOpen(true);
  }, [name]);

  // load the sidebar list: logged-in users get their synced servers from the
  // backend; guests resolve their localStorage server ids.
  const loadServers = useCallback(async () => {
    try {
      let list: ServerInfo[];
      if (isLoggedIn) {
        list = await listServers();
      } else {
        const ids = readJoinedIds();
        const details = await Promise.all(ids.map((id) => getServer(id).catch(() => null)));
        list = details.filter((d): d is ServerDetail => Boolean(d));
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

  // Opening an invite link (/s/:id) opens that server and adds it to the sidebar.
  useEffect(() => {
    if (!inviteServerId) return;
    let cancelled = false;
    void (async () => {
      try {
        const det = await getServer(inviteServerId);
        if (cancelled) return;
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
  }, [inviteServerId, joinLocal]);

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
  // No cleanup fn: the joinedChannel guard only resets when the socket drops,
  // so StrictMode's double-effect and display-name changes don't re-join (which
  // used to spam join + presence broadcasts and could look like a reconnect loop).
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

  const handleDelete = useCallback(
    (m: Message) => {
      if (!window.confirm(m.mine ? "Delete this message?" : "Delete this message? (admin power)")) return;
      void deleteMessage(m.id).then(() => {
        setMessages((prev) => prev.filter((x) => x.id !== m.id));
      });
    },
    []
  );

  const jumpToBottom = () => {
    stickRef.current = true;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  // ── account + server actions ─────────────────────────────────────────
  const openAuth = useCallback((mode: "login" | "register") => {
    setAuthMode(mode);
    setAuthForm({ username: "", password: "" });
    setAuthErr(null);
    setAuthOpen(true);
  }, []);

  const submitAuth = async () => {
    const username = authForm.username.trim();
    if (!username || !authForm.password) return setAuthErr("Enter a username and password.");
    try {
      if (authMode === "register") await userRegister(username, authForm.password);
      else await userLogin(username, authForm.password);
      setName(username);
      refreshUser();
      // Guests: migrate servers saved in localStorage into the account so they
      // sync to every device.
      const ids = readJoinedIds();
      if (ids.length > 0) {
        for (const id of ids) await joinServer(id).catch(() => {});
        writeJoinedIds([]);
      }
      setAuthOpen(false);
      await loadServers();
    } catch (e) {
      setAuthErr((e as Error).message);
    }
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
      await joinLocal(s);
      setBrowseOpen(false);
      setSidebarOpen(false);
    },
    [joinLocal]
  );

  const openCreate = useCallback(() => {
    if (!isLoggedIn) return openAuth("register");
    setCreateForm({ name: "", description: "", visibility: "link", cooldown: "5" });
    setCreateErr(null);
    setCreateOpen(true);
  }, [isLoggedIn, openAuth]);

  const submitCreate = async () => {
    const name = createForm.name.trim();
    if (!name) return setCreateErr("Give your server a name.");
    try {
      const s = await createServer({
        name,
        description: createForm.description.trim(),
        cooldown_seconds: Math.max(0, Math.min(120, Number(createForm.cooldown) || 5)),
        visibility: createForm.visibility,
      });
      setCreateOpen(false);
      await loadServers();
      setActiveServerId(s.id);
      setSidebarOpen(false);
      void copyInvite(s.id);
    } catch (e) {
      setCreateErr((e as Error).message);
    }
  };

  const openManage = useCallback(() => {
    if (!activeServer) return;
    setManageForm({
      name: activeServer.name,
      description: activeServer.description,
      visibility: activeServer.visibility,
      cooldown: String(activeServer.cooldown_seconds),
    });
    setManageErr(null);
    setManageOpen(true);
  }, [activeServer]);

  const submitManage = async () => {
    if (!activeServer) return;
    const name = manageForm.name.trim();
    if (!name) return setManageErr("Server name can't be empty");
    try {
      await updateServer(activeServer.id, {
        name,
        description: manageForm.description.trim(),
        cooldown_seconds: Math.max(0, Math.min(120, Number(manageForm.cooldown) || 5)),
        visibility: manageForm.visibility,
      });
      setManageOpen(false);
      await loadServers();
    } catch (e) {
      setManageErr((e as Error).message);
    }
  };

  const handleDeleteServer = async () => {
    if (!activeServer) return;
    if (!window.confirm(`Delete "${activeServer.name}" and all its channels and messages? This cannot be undone.`))
      return;
    try {
      await deleteServer(activeServer.id);
      setActiveServerId(null);
      setManageOpen(false);
      await loadServers();
    } catch (e) {
      setManageErr((e as Error).message);
    }
  };

  const currentChannel = serverDetail?.channels.find((c) => c.id === activeChannelId) || null;

  // Spinner only while the initial server list is still in flight. A successful
  // empty response (fresh install: no servers yet) must NOT keep spinning — it
  // falls through to the "Welcome" empty state below.
  if (!booted && !bootError) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-accent" />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0">
      {navOpen && (
        <ServerRail
          servers={servers}
          activeServerId={activeServerId}
          onSelect={setActiveServerId}
          isAdmin={isAdmin}
          loggedIn={isLoggedIn}
          username={user?.username}
          onBrowsePublic={() => void openBrowse()}
          onCreateServer={openCreate}
          onOpenAuth={openAuth}
          onLogout={() => void handleLogout()}
        />
      )}

      {/* mobile drawer backdrop */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}
      {/* channel sidebar: static column on desktop (collapsible), slide-over drawer on mobile */}
      {servers.length > 0 && (
        <div
          className={`${sidebarOpen ? "fixed inset-y-0 left-0 z-50 flex" : "hidden"} lg:static lg:z-auto ${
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
            servers={servers}
            activeServerId={activeServerId}
            onSelectServer={(id) => {
              setActiveServerId(id);
              setSidebarOpen(false);
            }}
          />
        </div>
      )}

      {servers.length === 0 && (
        <div className="flex flex-1 items-center justify-center p-8">
          <div className="card max-w-lg p-10 text-center">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-accent text-2xl font-bold text-white shadow-lg shadow-black/30">
              N
            </span>
            <h1 className="mt-5 text-2xl font-bold tracking-tight text-[#f2f3f5]">
              Welcome to Nefonym
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-dim">
              No servers in your sidebar yet. Browse the public directory, open an invite link someone
              shared, or create your own club.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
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
              {bootError
                ? `⚠ ${bootError}`
                : "Creating servers needs an account — anyone can register for free."}
            </p>
          </div>
        </div>
      )}

      <main className="flex min-w-0 flex-1 flex-col">
        {/* mobile top bar — menu + channel/server name + presence */}
        {servers.length > 0 && (
          <div className="flex h-12 shrink-0 items-center gap-2 border-b border-[#26282c] px-3 shadow-[0_1px_0_rgba(0,0,0,0.2)] lg:hidden">
            <button
              onClick={() => setSidebarOpen(true)}
              title="Channels"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-[4px] text-[#b5bac1] transition-colors hover:bg-panel2 hover:text-[#dbdee1]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Hash className="h-5 w-5 shrink-0 text-[#80848e]" />
            <span className="truncate text-[15px] font-semibold text-[#f2f3f5]">
              {currentChannel?.name || activeServer?.name || "Nefonym"}
            </span>
            <span className="ml-auto flex items-center gap-1.5 text-sm text-[#b5bac1]">
              <span
                title={wsStatus === "open" ? "Connected" : backendActive ? "Connecting…" : "Backend inactive"}
                className={`h-2 w-2 rounded-full ${!backendActive ? "bg-danger" : wsStatus === "open" ? "bg-online" : "bg-gold"}`}
              />
              {presence.count}
            </span>
          </div>
        )}

        {/* channel header — Discord style (desktop) */}
        {servers.length > 0 && (
          <div className="hidden h-12 shrink-0 items-center gap-2 border-b border-[#26282c] px-4 shadow-[0_1px_0_rgba(0,0,0,0.2)] lg:flex">
            <button
              onClick={toggleNav}
              title={navOpen ? "Hide sidebar" : "Show sidebar"}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-[4px] text-[#b5bac1] transition-colors hover:bg-panel2 hover:text-[#dbdee1]"
            >
              {navOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}
            </button>
            <Hash className="h-6 w-6 text-[#80848e]" />
            <span className="text-[15px] font-semibold text-[#f2f3f5]">{currentChannel?.name || "No channel"}</span>
            {currentChannel?.topic && (
              <>
                <span className="text-[#4e5058]">|</span>
                <span className="hidden truncate text-[14px] text-dim md:block">{currentChannel.topic}</span>
              </>
            )}
            <span className="ml-auto flex items-center gap-1.5 text-sm text-[#b5bac1]">
              <span
                title={wsStatus === "open" ? "Connected" : backendActive ? "Connecting…" : "Backend inactive"}
                className={`h-2 w-2 rounded-full ${!backendActive ? "bg-danger" : wsStatus === "open" ? "bg-online" : "bg-gold"}`}
              />
              <Users className="h-5 w-5" />
              {presence.count}
            </span>
          </div>
        )}

        {/* backend inactive banner */}
        {!backendActive && (
          <div className="flex items-center gap-2 border-b border-[#26282c] bg-danger/15 px-4 py-2 text-xs font-semibold text-[#f2f3f5]">
            <AlertTriangle className="h-4 w-4 text-danger" />
            Backend inactive — you’re viewing an offline shell. Reconnecting automatically…
            <button onClick={() => void loadServers()} className="ml-auto inline-flex items-center gap-1 rounded-[4px] bg-danger px-2 py-1 text-white hover:bg-[#a12829]">
              <RefreshCw className="h-3 w-3" /> Retry
            </button>
          </div>
        )}

        {/* messages */}
        <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto py-2">
          {bootError && !servers.length ? (
            <div className="grid h-full place-items-center p-8">
              <div className="card max-w-sm p-8 text-center">
                <AlertTriangle className="mx-auto h-8 w-8 text-amber-400" />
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
                className="rounded-[4px] px-3 py-1 text-sm text-dim transition-colors hover:text-[#dbdee1]"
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
              <p className="text-lg font-semibold text-[#f2f3f5]"># {currentChannel.name}</p>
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
      </main>

      <MemberList names={presence.names} count={presence.count} />

      {/* jump to bottom */}
      {!stickRef.current && messages.length > 0 && (
        <button
          onClick={jumpToBottom}
          className="absolute bottom-24 right-8 z-30 grid h-9 w-9 place-items-center rounded-full border border-[#26282c] bg-panel text-[#dbdee1] shadow-xl transition hover:bg-panel2"
          title="Jump to latest"
        >
          <ArrowDown className="h-5 w-5" />
        </button>
      )}

      {/* welcome modal */}
      <Modal open={welcomeOpen} onClose={() => setWelcomeOpen(false)} title="Welcome to the club">
        <p className="mb-4 text-sm text-dim">
          Nefonym is an anonymous hangout. Pick a display name people see — or stay{" "}
          <span className="font-semibold italic text-dim">Anon</span>. No account, no email, no strings.
        </p>
        <input
          autoFocus
          value={draftName}
          maxLength={32}
          onChange={(e) => setDraftName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              if (draftName.trim()) setName(draftName.trim().slice(0, 32));
              setWelcomeOpen(false);
              sessionStorage.setItem("nefonym_welcomed", "1");
            }
          }}
          placeholder="Your display name (optional)"
          className="input"
        />
        <div className="mt-4 flex gap-2">
          <button
            onClick={() => {
              if (draftName.trim()) setName(draftName.trim().slice(0, 32));
              setWelcomeOpen(false);
              sessionStorage.setItem("nefonym_welcomed", "1");
            }}
            className="btn-primary flex-1"
          >
            Enter the club
          </button>
          <button
            onClick={() => {
              setName("");
              setWelcomeOpen(false);
              sessionStorage.setItem("nefonym_welcomed", "1");
            }}
            className="btn-ghost"
          >
            Stay Anon
          </button>
        </div>
      </Modal>

      {/* public directory */}
      <Modal open={browseOpen} onClose={() => setBrowseOpen(false)} title="Public servers">
        <p className="mb-3 text-sm text-dim">
          Anyone can join these — no account needed. Open one or add it to your sidebar.
        </p>
        <div className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
          {publicServers.length === 0 && (
            <p className="py-6 text-center text-sm text-faint">
              No public servers yet. Be the first — create one and flip it to public!
            </p>
          )}
          {publicServers.map((s) => {
            const joined = servers.some((x) => x.id === s.id);
            return (
              <div key={s.id} className="flex items-center gap-3 rounded-lg bg-panel2/60 p-3">
                <span
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-sm font-bold text-white"
                  style={{ background: `linear-gradient(135deg, ${s.icon_color}, #2dd4bf)` }}
                >
                  {s.name.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{s.name}</p>
                  <p className="truncate text-xs text-dim">
                    {s.description || `${s.channel_count} channel${s.channel_count === 1 ? "" : "s"}`}
                  </p>
                </div>
                <button
                  className={joined ? "btn-ghost text-xs" : "btn-primary text-xs"}
                  onClick={() => void openFromDirectory(s)}
                >
                  {joined ? "Open" : "Join"}
                </button>
              </div>
            );
          })}
        </div>
      </Modal>

      {/* account auth */}
      <Modal open={authOpen} onClose={() => setAuthOpen(false)} title={authMode === "register" ? "Create an account" : "Log in"}>
        <p className="mb-4 text-sm text-dim">
          {authMode === "register"
            ? "Accounts are free. Logged-in users can create servers, make them public or link-only, and their server list syncs across every device."
            : "Welcome back — your servers are waiting."}
        </p>
        <div className="space-y-3">
          <input
            className="input"
            placeholder="Username (letters, numbers, _)"
            maxLength={32}
            autoCapitalize="none"
            autoComplete="username"
            value={authForm.username}
            onChange={(e) => setAuthForm({ ...authForm, username: e.target.value })}
          />
          <input
            className="input"
            type="password"
            placeholder={authMode === "register" ? "Password (min 6 characters)" : "Password"}
            autoComplete={authMode === "register" ? "new-password" : "current-password"}
            value={authForm.password}
            onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && void submitAuth()}
          />
          {authErr && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300">{authErr}</p>}
          <button onClick={() => void submitAuth()} className="btn-primary w-full">
            {authMode === "register" ? "Sign up" : "Log in"}
          </button>
          <p className="text-center text-xs text-dim">
            {authMode === "register" ? "Already have an account?" : "New here?"}{" "}
            <button
              className="font-semibold text-accent hover:underline"
              onClick={() => setAuthMode(authMode === "register" ? "login" : "register")}
            >
              {authMode === "register" ? "Log in" : "Create an account"}
            </button>
          </p>
        </div>
      </Modal>

      {/* create server */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create a server">
        <div className="space-y-3">
          <input
            className="input"
            placeholder="Server name"
            maxLength={60}
            autoFocus
            value={createForm.name}
            onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
          />
          <input
            className="input"
            placeholder="Description (optional)"
            maxLength={240}
            value={createForm.description}
            onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
          />
          <div className="flex items-center gap-2">
            <span className="label">Cooldown (s):</span>
            <input
              type="number"
              min={0}
              max={120}
              className="input w-24"
              value={createForm.cooldown}
              onChange={(e) => setCreateForm({ ...createForm, cooldown: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <span className="label">Who can find it?</span>
            <div className="flex gap-2">
              <button
                onClick={() => setCreateForm({ ...createForm, visibility: "link" })}
                className={`flex flex-1 items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition ${
                  createForm.visibility === "link"
                    ? "border-accent bg-accent/15 text-[#f2f3f5]"
                    : "border-edge text-dim hover:bg-panel2"
                }`}
              >
                <Link2 className="h-4 w-4 shrink-0" /> Link only — people with the invite link can join
              </button>
              <button
                onClick={() => setCreateForm({ ...createForm, visibility: "public" })}
                className={`flex flex-1 items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition ${
                  createForm.visibility === "public"
                    ? "border-accent bg-accent/15 text-[#f2f3f5]"
                    : "border-edge text-dim hover:bg-panel2"
                }`}
              >
                <Globe className="h-4 w-4 shrink-0" /> Public — listed in the directory for everyone
              </button>
            </div>
          </div>
          {createErr && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300">{createErr}</p>}
          <button onClick={() => void submitCreate()} className="btn-primary w-full">
            Create server
          </button>
          <p className="text-xs text-faint">
            A “general” channel is created automatically so your invite link works right away.
          </p>
        </div>
      </Modal>

      {/* manage server (owner / admin) */}
      <Modal open={manageOpen} onClose={() => setManageOpen(false)} title={activeServer ? `Manage ${activeServer.name}` : "Manage server"}>
        <div className="space-y-3">
          <input
            className="input"
            placeholder="Server name"
            maxLength={60}
            value={manageForm.name}
            onChange={(e) => setManageForm({ ...manageForm, name: e.target.value })}
          />
          <input
            className="input"
            placeholder="Description"
            maxLength={240}
            value={manageForm.description}
            onChange={(e) => setManageForm({ ...manageForm, description: e.target.value })}
          />
          <div className="flex items-center gap-2">
            <span className="label">Cooldown (s):</span>
            <input
              type="number"
              min={0}
              max={120}
              className="input w-24"
              value={manageForm.cooldown}
              onChange={(e) => setManageForm({ ...manageForm, cooldown: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <span className="label">Visibility</span>
            <div className="flex gap-2">
              <button
                onClick={() => setManageForm({ ...manageForm, visibility: "link" })}
                className={`flex flex-1 items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition ${
                  manageForm.visibility === "link"
                    ? "border-accent bg-accent/15 text-[#f2f3f5]"
                    : "border-edge text-dim hover:bg-panel2"
                }`}
              >
                <Lock className="h-4 w-4 shrink-0" /> Link only
              </button>
              <button
                onClick={() => setManageForm({ ...manageForm, visibility: "public" })}
                className={`flex flex-1 items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition ${
                  manageForm.visibility === "public"
                    ? "border-accent bg-accent/15 text-[#f2f3f5]"
                    : "border-edge text-dim hover:bg-panel2"
                }`}
              >
                <Eye className="h-4 w-4 shrink-0" /> Public
              </button>
            </div>
          </div>
          {manageErr && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300">{manageErr}</p>}
          <button onClick={() => void submitManage()} className="btn-primary w-full">
            Save changes
          </button>
          <div className="flex items-center gap-2">
            <button onClick={() => activeServer && void copyInvite(activeServer.id)} className="btn-ghost flex-1">
              <Copy className="h-4 w-4" /> {copiedInvite === activeServer?.id ? "Copied!" : "Copy invite link"}
            </button>
            {canManage && (
              <button onClick={() => void handleDeleteServer()} className="btn-danger flex-1">
                <Trash2 className="h-4 w-4" /> Delete server
              </button>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
