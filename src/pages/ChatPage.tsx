import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowDown, Hash, Loader2, Menu, PanelLeftClose, PanelLeftOpen, Plus, RefreshCw, Users } from "lucide-react";
import type { Message, ServerDetail, ServerInfo } from "../lib/types";
import { getMessages, getServer, listServers, sendMessage, editMessage, deleteMessage, recordVisit } from "../lib/api";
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
  const { name, setName, backendActive, isAdmin } = useApp();
  const wsStatus = useSocketStatus();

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

  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const lastTypingSent = useRef(0);
  const joinedChannel = useRef<number | null>(null);
  const lastSentName = useRef<string | null>(null);

  const activeServer = servers.find((s) => s.id === activeServerId) || null;

  // first-visit welcome
  useEffect(() => {
    if (!name && !sessionStorage.getItem("nefonym_welcomed")) setWelcomeOpen(true);
  }, [name]);

  // load servers + react to admin changes
  const loadServers = useCallback(async () => {
    try {
      const data = await listServers();
      setServers(data);
      setBootError(null);
      setActiveServerId((cur) => cur ?? data[0]?.id ?? null);
    } catch {
      setBootError("Could not reach the backend.");
    } finally {
      setBooted(true);
    }
  }, []);

  useEffect(() => {
    void loadServers();
    void recordVisit("/");
  }, [loadServers]);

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
    },
    [activeChannelId, replyTo]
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
        <ServerRail servers={servers} activeServerId={activeServerId} onSelect={setActiveServerId} isAdmin={isAdmin} />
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
              The anonymous club is still being set up. No servers exist yet — an admin needs to create one
              (with channels and message settings) to get the party started.
            </p>
            {isAdmin && !bootError && (
              <Link
                to="/admin"
                className="btn-primary mt-5 inline-flex items-center justify-center gap-2"
              >
                <Plus className="h-4 w-4" /> Create the first server
              </Link>
            )}
            <p className="mt-4 text-xs text-faint">
              {bootError ? `⚠ ${bootError}` : isAdmin ? "Then come back here to open it." : "Check back soon — the party will start any minute."}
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
    </div>
  );
}
