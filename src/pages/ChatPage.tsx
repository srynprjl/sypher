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
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Radio,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Zap,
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
import { clampCooldown } from "../lib/format";
import ServerRail from "../components/ServerRail";
import ChannelSidebar from "../components/ChannelSidebar";
import MessageItem from "../components/MessageItem";
import MessageInput from "../components/MessageInput";
import TypingDots from "../components/TypingDots";
import Modal from "../components/Modal";

const JOINED_KEY = "nefonym_joined";
const ONBOARD_KEY = "nefonym_onboarded";

const VIS_OPTIONS: { id: ServerVisibility; icon: typeof Globe; label: string; hint: string; adminOnly?: boolean }[] = [
  { id: "link", icon: Link2, label: "Link only", hint: "Only people with the invite link can find it" },
  { id: "public", icon: Globe, label: "Public", hint: "Listed in the directory — anyone can join" },
  { id: "all", icon: Radio, label: "Broadcast", hint: "Shown in every visitor's sidebar (admins only)", adminOnly: true },
];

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

  // ── servers I joined (guests: localStorage · logged-in: synced DB list) ──
  const [publicServers, setPublicServers] = useState<ServerInfo[]>([]);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: "",
    description: "",
    welcome_text: "",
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
    welcome_text: "",
    visibility: "link" as ServerVisibility,
    cooldown: "5",
  });
  const [manageErr, setManageErr] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState<string | null>(null);

  // ── join info screen (shown before entering a server you haven't joined) ──
  const [joinInfo, setJoinInfo] = useState<ServerDetail | null>(null);

  // ── onboarding (first visit) ──
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [onboardStep, setOnboardStep] = useState(0);
  const [draftName, setDraftName] = useState("");
  const [onboardDone, setOnboardDone] = useState(false);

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
  const canManage =
    isAdmin || Boolean(activeServer && user && activeServer.owner_id === user.id);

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
    if (!done) {
      setOnboardOpen(true);
    }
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
      finishOnboarding();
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
    setCreateForm({ name: "", description: "", welcome_text: "", visibility: "link", cooldown: "5" });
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
        welcome_text: createForm.welcome_text.trim(),
        cooldown_seconds: clampCooldown(createForm.cooldown),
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
      welcome_text: activeServer.welcome_text || "",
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
        welcome_text: manageForm.welcome_text.trim(),
        cooldown_seconds: clampCooldown(manageForm.cooldown),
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
    <div className="relative flex h-full min-h-0 bg-aurora">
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
        <div className="fixed inset-0 z-40 bg-void/70 backdrop-blur-sm lg:hidden" onClick={() => setSidebarOpen(false)} />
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
            onLogout={() => void handleLogout()}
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
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="card animate-fadeUp max-w-lg p-10 text-center">
            <span className="mx-auto grid h-20 w-20 animate-float place-items-center rounded-3xl bg-gradient-to-br from-accent to-cyanx text-3xl font-black text-white shadow-glow">
              N
            </span>
            <h1 className="font-display mt-6 text-3xl font-bold tracking-tight text-ink">
              Your corner of the void
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-dim">
              No rooms in your sidebar yet. Browse the public directory, open an invite link someone shared, or
              create your own club.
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

      <main className="flex min-w-0 flex-1 flex-col">
        {/* mobile top bar — menu + channel/server name + presence */}
        {servers.length > 0 && (
          <div className="flex h-12 shrink-0 items-center gap-2 border-b border-edge/70 bg-void/40 px-3 backdrop-blur-sm lg:hidden">
            <button
              onClick={() => setSidebarOpen(true)}
              title="Channels"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-dim transition-colors hover:bg-panel2 hover:text-ink"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Hash className="h-5 w-5 shrink-0 text-faint" />
            <span className="truncate font-display text-[15px] font-semibold text-ink">
              {currentChannel?.name || activeServer?.name || "Nefonym"}
            </span>
            <span className="ml-auto flex items-center gap-1.5 text-sm text-dim">
              <span
                title={wsStatus === "open" ? "Connected" : backendActive ? "Connecting…" : "Backend inactive"}
                className={`h-2 w-2 rounded-full ${!backendActive ? "bg-danger" : wsStatus === "open" ? "bg-online" : "bg-gold"}`}
              />
              {presence.count}
            </span>
          </div>
        )}

        {/* channel header — desktop */}
        {servers.length > 0 && (
          <div className="hidden h-12 shrink-0 items-center gap-2 border-b border-edge/70 bg-void/30 px-4 backdrop-blur-sm lg:flex">
            <button
              onClick={toggleNav}
              title={navOpen ? "Hide sidebar" : "Show sidebar"}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-dim transition-colors hover:bg-panel2 hover:text-ink"
            >
              {navOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}
            </button>
            <Hash className="h-6 w-6 text-faint" />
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
                className={`h-2 w-2 rounded-full ${!backendActive ? "bg-danger" : wsStatus === "open" ? "bg-online" : "bg-gold"}`}
              />
              <Users className="h-5 w-5" />
              {presence.count}
            </span>
          </div>
        )}

        {/* backend inactive banner */}
        {!backendActive && (
          <div className="flex items-center gap-2 border-b border-edge/70 bg-danger/10 px-4 py-2 text-xs font-semibold text-ink">
            <AlertTriangle className="h-4 w-4 text-danger" />
            Backend inactive — you’re viewing an offline shell. Reconnecting automatically…
            <button onClick={() => void loadServers()} className="ml-auto inline-flex items-center gap-1 rounded-lg bg-danger px-2 py-1 text-white hover:bg-[#e11d48]">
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
      </main>

      {/* jump to bottom */}
      {!stickRef.current && messages.length > 0 && (
        <button
          onClick={jumpToBottom}
          className="absolute bottom-24 right-8 z-30 grid h-9 w-9 place-items-center rounded-2xl border border-edge bg-panel text-ink shadow-xl transition hover:bg-panel2"
          title="Jump to latest"
        >
          <ArrowDown className="h-5 w-5" />
        </button>
      )}

      {/* ── join info screen ── */}
      {joinInfo && (
        <div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-void/85 p-4 backdrop-blur-lg">
          <div className="card w-full max-w-md animate-fadeUp overflow-hidden">
            <div
              className="relative h-36 w-full"
              style={{ background: `linear-gradient(135deg, ${joinInfo.icon_color}, #22d3ee)` }}
            >
              <div className="absolute inset-0 bg-black/25" />
              <div className="absolute left-6 top-16 flex items-end gap-3">
                <span className="grid h-16 w-16 place-items-center rounded-2xl border border-white/20 bg-void/70 text-lg font-black text-white backdrop-blur">
                  {joinInfo.name.slice(0, 2).toUpperCase()}
                </span>
                <div className="pb-1">
                  <h1 className="font-display text-2xl font-bold text-white drop-shadow">{joinInfo.name}</h1>
                  <span className="chip border-white/20 bg-white/15 text-white">
                    {joinInfo.visibility === "public" ? (
                      <>
                        <Eye className="h-3 w-3" /> Public server
                      </>
                    ) : (
                      <>
                        <Lock className="h-3 w-3" /> Invite only
                      </>
                    )}
                  </span>
                </div>
              </div>
            </div>
            <div className="space-y-4 p-6">
              <div className="flex flex-wrap gap-2">
                <span className="pill">
                  <Users className="h-3 w-3 text-online" /> {joinInfo.member_count} member{joinInfo.member_count === 1 ? "" : "s"}
                </span>
                <span className="pill">
                  <Hash className="h-3 w-3 text-accent" /> {joinInfo.channel_count} channel{joinInfo.channel_count === 1 ? "" : "s"}
                </span>
                <span className="pill">
                  <Zap className="h-3 w-3 text-gold" /> {joinInfo.cooldown_seconds}s cooldown
                </span>
              </div>
              {(joinInfo.description || joinInfo.welcome_text) && (
                <div className="rounded-2xl border border-edge/70 bg-inputbg p-4">
                  {joinInfo.description && <p className="text-sm text-ink/90">{joinInfo.description}</p>}
                  {joinInfo.welcome_text && (
                    <p className={`text-sm leading-relaxed text-dim ${joinInfo.description ? "mt-2" : ""}`}>
                      {joinInfo.welcome_text}
                    </p>
                  )}
                </div>
              )}
              <p className="text-xs text-faint">
                Joining adds it to your sidebar — you can hop back in any time. Guests are anonymous by default.
              </p>
              <div className="flex gap-2">
                <button onClick={() => void acceptJoin(joinInfo)} className="btn-primary flex-1">
                  <UserPlus className="h-4 w-4" /> Join server
                </button>
                <button
                  onClick={() => {
                    setJoinInfo(null);
                    setActiveServerId(null);
                  }}
                  className="btn-ghost"
                >
                  Back
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── onboarding ── */}
      <Modal open={onboardOpen} onClose={finishOnboarding} title="">
        <div key={onboardStep} className="animate-fadeUp">
          {onboardStep === 0 && (
            <div className="text-center">
              <span className="mx-auto grid h-20 w-20 animate-float place-items-center rounded-3xl bg-gradient-to-br from-accent to-cyanx text-3xl font-black text-white shadow-glow">
                N
              </span>
              <h1 className="font-display mt-5 text-3xl font-bold tracking-tight text-ink">
                Your corner of the void
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-dim">
                Nefonym is real-time chat, anonymous by default. No email, no phone number — just a name (or none)
                and somewhere to talk.
              </p>
              <button onClick={() => setOnboardStep(1)} className="btn-primary mt-6 w-full">
                Get started
              </button>
              <button onClick={finishOnboarding} className="mt-2 text-xs text-faint hover:text-dim">
                Skip for now
              </button>
            </div>
          )}

          {onboardStep === 1 && (
            <div>
              <h2 className="font-display text-xl font-bold text-ink">What should we call you?</h2>
              <p className="mt-1 text-xs text-dim">
                This is your display name in chat. You can change it anytime — or stay anonymous forever.
              </p>
              <input
                autoFocus
                value={draftName}
                maxLength={32}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && setOnboardStep(2)}
                placeholder="Your display name (optional)"
                className="input mt-4"
              />
              <div className="mt-4 flex gap-2">
                <button
                  onClick={() => {
                    if (draftName.trim()) setName(draftName.trim().slice(0, 32));
                    setOnboardStep(2);
                  }}
                  className="btn-primary flex-1"
                >
                  Continue
                </button>
                <button
                  onClick={() => {
                    setName("");
                    setOnboardStep(2);
                  }}
                  className="btn-ghost"
                >
                  Stay Anon
                </button>
              </div>
            </div>
          )}

          {onboardStep === 2 && (
            <div>
              <h2 className="font-display text-xl font-bold text-ink">What Nefonym can do</h2>
              <div className="mt-4 space-y-2.5">
                <div className="flex items-start gap-3 rounded-2xl border border-edge/70 bg-inputbg p-3.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent">
                    <Plus className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink">Create rooms</p>
                    <p className="text-xs text-dim">Free accounts can create servers, share invite links and pick who can find them.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-2xl border border-edge/70 bg-inputbg p-3.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-cyanx/15 text-cyanx">
                    <Compass className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink">Find your people</p>
                    <p className="text-xs text-dim">Browse the public directory and jump into any open room — no account needed.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-2xl border border-edge/70 bg-inputbg p-3.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-online/15 text-online">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink">Syncs everywhere</p>
                    <p className="text-xs text-dim">Logged in? Your rooms follow you across every device.</p>
                  </div>
                </div>
              </div>
              <button onClick={() => setOnboardStep(3)} className="btn-primary mt-5 w-full">
                Almost there
              </button>
            </div>
          )}

          {onboardStep === 3 && (
            <div className="text-center">
              <span className="mx-auto grid h-16 w-16 place-items-center rounded-3xl bg-gradient-to-br from-online to-cyanx text-white shadow-glowSm">
                <Check className="h-8 w-8" />
              </span>
              <h2 className="font-display mt-4 text-xl font-bold text-ink">You're ready</h2>
              <p className="mt-1 text-sm text-dim">Jump in — the void is waiting.</p>
              <div className="mt-5 space-y-2">
                <button
                  onClick={() => {
                    finishOnboarding();
                    void openBrowse();
                  }}
                  className="btn-primary w-full"
                >
                  <Compass className="h-4 w-4" /> Browse public servers
                </button>
                <button
                  onClick={() => {
                    finishOnboarding();
                    openAuth("register");
                  }}
                  className="btn-ghost w-full"
                >
                  <LogIn className="h-4 w-4" /> Create an account
                </button>
                <button onClick={finishOnboarding} className="w-full text-xs text-faint hover:text-dim">
                  Enter without an account
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* ── public directory ── */}
      <Modal open={browseOpen} onClose={() => setBrowseOpen(false)} title="Public rooms" subtitle="Anyone can join these — no account needed.">
        <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
          {publicServers.length === 0 && (
            <p className="py-6 text-center text-sm text-faint">
              No public rooms yet. Be the first — create one and flip it to public!
            </p>
          )}
          {publicServers.map((s) => {
            const joined = servers.some((x) => x.id === s.id);
            return (
              <div key={s.id} className="flex items-center gap-3 rounded-2xl border border-edge/60 bg-inputbg p-3 transition-colors hover:border-accent/40">
                <span
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-bold text-white"
                  style={{ background: `linear-gradient(135deg, ${s.icon_color}, #22d3ee)` }}
                >
                  {s.name.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{s.name}</p>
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

      {/* ── account auth ── */}
      <Modal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        title={authMode === "register" ? "Create an account" : "Log in"}
        subtitle={
          authMode === "register"
            ? "Free forever. Create servers, make them public or invite-only, and sync your rooms everywhere."
            : "Welcome back — your rooms are waiting."
        }
      >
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
          {authErr && <p className="rounded-xl bg-danger/10 px-3 py-2 text-xs font-semibold text-red-300">{authErr}</p>}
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

      {/* ── create server ── */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create a server" subtitle="A #general channel is added automatically.">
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
          <textarea
            className="input resize-none"
            placeholder="Welcome message — shown to people joining (optional)"
            maxLength={400}
            rows={2}
            value={createForm.welcome_text}
            onChange={(e) => setCreateForm({ ...createForm, welcome_text: e.target.value })}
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
            <div className="flex flex-col gap-2">
              {VIS_OPTIONS.filter((o) => !o.adminOnly || isAdmin).map((o) => {
                const Icon = o.icon;
                const active = createForm.visibility === o.id;
                return (
                  <button
                    key={o.id}
                    onClick={() => setCreateForm({ ...createForm, visibility: o.id })}
                    className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                      active
                        ? "border-accent/70 bg-accent/15 text-ink shadow-glowSm"
                        : "border-edge text-dim hover:bg-panel2"
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? "text-accent" : "text-faint"}`} />
                    <span>
                      {o.label}
                      <span className="block font-normal text-faint">{o.hint}</span>
                    </span>
                    {active && <Check className="ml-auto h-4 w-4 text-accent" />}
                  </button>
                );
              })}
            </div>
          </div>
          {createErr && <p className="rounded-xl bg-danger/10 px-3 py-2 text-xs font-semibold text-red-300">{createErr}</p>}
          <button onClick={() => void submitCreate()} className="btn-primary w-full">
            Create server
          </button>
        </div>
      </Modal>

      {/* ── manage server (owner / admin) ── */}
      <Modal
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        title={activeServer ? `Manage ${activeServer.name}` : "Manage server"}
        subtitle="Settings apply to everyone in the room."
      >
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
          <textarea
            className="input resize-none"
            placeholder="Welcome message shown on the join screen"
            maxLength={400}
            rows={2}
            value={manageForm.welcome_text}
            onChange={(e) => setManageForm({ ...manageForm, welcome_text: e.target.value })}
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
            <div className="flex flex-col gap-2">
              {VIS_OPTIONS.filter((o) => !o.adminOnly || isAdmin).map((o) => {
                const Icon = o.icon;
                const active = manageForm.visibility === o.id;
                return (
                  <button
                    key={o.id}
                    onClick={() => setManageForm({ ...manageForm, visibility: o.id })}
                    className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                      active
                        ? "border-accent/70 bg-accent/15 text-ink shadow-glowSm"
                        : "border-edge text-dim hover:bg-panel2"
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? "text-accent" : "text-faint"}`} />
                    <span>
                      {o.label}
                      <span className="block font-normal text-faint">{o.hint}</span>
                    </span>
                    {active && <Check className="ml-auto h-4 w-4 text-accent" />}
                  </button>
                );
              })}
            </div>
          </div>
          {manageErr && <p className="rounded-xl bg-danger/10 px-3 py-2 text-xs font-semibold text-red-300">{manageErr}</p>}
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
