import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  CreditCard,
  Globe,
  Hash,
  LayoutDashboard,
  Lock,
  LogOut,
  MessageSquare,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import type { ChannelInfo, PaymentRecord, ServerInfo, ServerVisibility, Stats, VisitRecord } from "../lib/types";
import {
  adminCreateChannel,
  adminCreateServer,
  adminDeleteChannel,
  adminDeleteServer,
  adminPayments,
  adminStats,
  adminUpdateChannel,
  adminUpdateServer,
  adminVisits,
  deleteMessage,
  getMessages,
  getServer,
  listServers,
  userLogin,
  userLogout,
} from "../lib/api";
import { useApp } from "../lib/store";
import { clampCooldown, formatFull } from "../lib/format";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";

type Tab = "servers" | "channels" | "messages" | "payments" | "visits";

const TABS: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "servers", label: "Servers", icon: LayoutDashboard },
  { id: "channels", label: "Channels", icon: Hash },
  { id: "messages", label: "Messages", icon: MessageSquare },
  { id: "payments", label: "Payments", icon: CreditCard },
  { id: "visits", label: "Footprints", icon: Users },
];

export default function AdminPage() {
  const { user, isAdmin, refreshUser } = useApp();
  const [tab, setTab] = useState<Tab>("servers");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);

  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [channels, setChannels] = useState<ChannelInfo[]>([]);
  const [channelServerId, setChannelServerId] = useState<string | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [msgChannelId, setMsgChannelId] = useState<number | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [visits, setVisits] = useState<VisitRecord[]>([]);
  const [allChannels, setAllChannels] = useState<Map<string, ChannelInfo[]>>(new Map());

  // forms
  const [newServer, setNewServer] = useState({ name: "", description: "", welcome: "", cooldown: "5", visibility: "all" as ServerVisibility });
  const [newChannel, setNewChannel] = useState({ name: "", topic: "" });
  const [msg, setMsg] = useState("");

  const loadAll = useCallback(async () => {
    const [s, st] = await Promise.all([listServers(), adminStats()]);
    setServers(s);
    setStats(st);
  }, []);

  const loadChannelData = useCallback(async () => {
    if (!channelServerId) {
      setChannels([]);
      return;
    }
    const det = await getServer(channelServerId);
    setChannels(det.channels);
  }, [channelServerId]);

  useEffect(() => {
    if (!isAdmin) return;
    void loadAll();
  }, [isAdmin, loadAll]);

  useEffect(() => {
    if (!isAdmin || tab !== "channels") return;
    if (channelServerId === null && servers[0]) setChannelServerId(servers[0].id);
    else void loadChannelData();
  }, [isAdmin, tab, servers, channelServerId, loadChannelData]);

  useEffect(() => {
    if (!isAdmin || tab !== "messages") return;
    void Promise.all(servers.map((s) => getServer(s.id))).then((dets) => {
      const m = new Map<string, ChannelInfo[]>();
      for (const d of dets) m.set(d.id, d.channels);
      setAllChannels(m);
      setMsgChannelId((cur) => {
        const exists = dets.some((d) => d.channels.some((c) => c.id === cur));
        if (exists) return cur;
        const first = dets.flatMap((d) => d.channels)[0];
        return first?.id ?? null;
      });
    });
  }, [isAdmin, tab, servers]);

  useEffect(() => {
    if (!isAdmin || tab !== "messages" || msgChannelId === null) return;
    void getMessages(msgChannelId, undefined)
      .then((p) => setMessages(p.messages))
      .catch(() => setMsg("Failed to load messages."));
  }, [isAdmin, tab, msgChannelId]);

  useEffect(() => {
    if (!isAdmin || tab !== "payments") return;
    void adminPayments().then(setPayments).catch(() => setMsg("Failed to load payments."));
  }, [isAdmin, tab]);

  useEffect(() => {
    if (!isAdmin || tab !== "visits") return;
    void adminVisits().then(setVisits).catch(() => setMsg("Failed to load visits."));
  }, [isAdmin, tab]);

  async function handleLogin() {
    setLoginError(null);
    try {
      await userLogin(username, password);
      await refreshUser();
    } catch (e) {
      setLoginError((e as Error).message || "Login failed");
    }
  }

  async function handleLogout() {
    await userLogout();
    await refreshUser();
  }

  // ── not logged in: unified login (admins are users) ──
  if (!user) {
    return (
      <div className="grid min-h-full place-items-center p-6">
        <div className="card w-full max-w-sm animate-fadeUp p-8">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-accent text-white">
            <ShieldCheck className="h-7 w-7" />
          </span>
          <h1 className="font-display mt-4 text-center text-xl font-bold tracking-tight">Admin console</h1>
          <p className="mt-1 text-center text-xs text-dim">
            One login for everything — admins are accounts with the{" "}
            <code className="rounded bg-white/10 px-1 font-mono text-[10px]">admin</code> role.
          </p>
          <div className="mt-5 space-y-3">
            <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" autoComplete="username" />
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete="current-password"
              onKeyDown={(e) => e.key === "Enter" && void handleLogin()}
            />
            {loginError && <p className="rounded-xl bg-danger/10 px-3 py-2 text-xs font-semibold text-red-300">{loginError}</p>}
            <Button onClick={() => void handleLogin()} className="w-full">
              Log in
            </Button>
            <p className="text-center text-xs text-faint">
              Not an admin? <Link to="/" className="font-semibold text-accent hover:underline">Back to chat</Link>
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ── logged in but not an admin ──
  if (!isAdmin) {
    return (
      <div className="grid min-h-full place-items-center p-6">
        <div className="card w-full max-w-sm p-8 text-center">
          <Lock className="mx-auto h-8 w-8 text-gold" />
          <h1 className="font-display mt-3 text-xl font-bold">This room is off-limits</h1>
          <p className="mt-1 text-sm text-dim">
            You're logged in as <span className="font-semibold text-ink">@{user.username}</span>, but the admin
            console is for admins only.
          </p>
          <Link to="/" className="btn-primary mt-5 w-full">Back to chat</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* dashboard top bar — live stat chips + account */}
      <header className="panel-glass mx-2 mt-2 flex h-12 shrink-0 items-center gap-3 rounded-2xl px-3 sm:px-4">
        <h1 className="font-display flex shrink-0 items-center gap-2 text-base font-bold tracking-tight">
          <ShieldCheck className="h-5 w-5 text-accent" /> Admin console
        </h1>
        {stats && (
          <div className="hidden min-w-0 items-center gap-1.5 overflow-x-auto lg:flex">
            <StatChip icon={LayoutDashboard} label="servers" value={stats.servers} />
            <StatChip icon={Hash} label="channels" value={stats.channels} />
            <StatChip icon={MessageSquare} label="messages" value={stats.messages} />
            <StatChip icon={CreditCard} label="payments" value={stats.payments} />
            <StatChip icon={Users} label="users" value={stats.users} />
          </div>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <span className="hidden text-xs text-dim sm:block">Signed in as @{user.username}</span>
          <Link to="/" className="btn-ghost text-xs">← Back to chat</Link>
          <Button variant="ghost" size="sm" onClick={() => void handleLogout()}>
            <LogOut className="h-3.5 w-3.5" /> Logout
          </Button>
        </div>
      </header>

      {/* full-page layout: left rail + scrolling content */}
      <div className="flex min-h-0 flex-1 gap-2 p-2">
        <aside className="panel-glass flex w-44 shrink-0 flex-col overflow-hidden sm:w-52">
          <nav className="flex flex-col gap-1 p-2">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                  tab === id ? "bg-accent/15 font-semibold text-accent" : "text-dim hover:bg-panel2 hover:text-ink"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" /> {label}
              </button>
            ))}
          </nav>
          <div className="mt-auto border-t border-edge/60 p-3">
            <p className="flex items-center gap-1.5 text-[11px] text-faint">
              <Activity className="h-3.5 w-3.5 text-accent" />
              {stats ? `${stats.servers} servers · ${stats.messages} messages` : "loading stats…"}
            </p>
            <p className="mt-1 text-[11px] text-faint">Everything here is role-gated to admins.</p>
          </div>
        </aside>

        <div className="min-w-0 flex-1 overflow-y-auto pr-1">
          {msg && <p className="mb-2 rounded-xl bg-danger/10 px-3 py-2 text-xs font-semibold text-red-300">{msg}</p>}

        {/* ── Servers tab ── */}
        {tab === "servers" && (
        <div className="space-y-4">
          <div className="card p-5">
            <h2 className="font-display mb-3 flex items-center gap-2 text-sm font-bold">
              <Plus className="h-4 w-4 text-accent" /> New server
            </h2>
            <div className="grid gap-3 md:grid-cols-2">
              <Input placeholder="Server name" maxLength={60} value={newServer.name} onChange={(e) => setNewServer({ ...newServer, name: e.target.value })} />
              <Input placeholder="Description (optional)" maxLength={240} value={newServer.description} onChange={(e) => setNewServer({ ...newServer, description: e.target.value })} />
              <Input className="md:col-span-2" placeholder="Welcome message (optional)" maxLength={400} value={newServer.welcome} onChange={(e) => setNewServer({ ...newServer, welcome: e.target.value })} />
              <div className="flex flex-wrap items-center gap-2 md:col-span-2">
                <label className="text-xs font-semibold text-dim">Cooldown (s):</label>
                <Input
                  type="number"
                  min={0}
                  max={120}
                  className="w-28"
                  value={newServer.cooldown}
                  onChange={(e) => setNewServer({ ...newServer, cooldown: e.target.value })}
                />
                <label className="text-xs font-semibold text-dim">Visibility:</label>
                <select
                  className="input w-auto"
                  value={newServer.visibility}
                  onChange={(e) => setNewServer({ ...newServer, visibility: e.target.value as ServerVisibility })}
                >
                  <option value="all">Broadcast — shown to everyone</option>
                  <option value="public">Public — in the directory</option>
                  <option value="link">Link only</option>
                </select>
                <Button
                  onClick={async () => {
                    if (!newServer.name.trim()) return setMsg("Give the server a name.");
                    setMsg("");
                    await adminCreateServer({
                      name: newServer.name.trim(),
                      description: newServer.description.trim(),
                      welcome_text: newServer.welcome.trim(),
                      cooldown_seconds: clampCooldown(newServer.cooldown),
                      visibility: newServer.visibility,
                    });
                    setNewServer({ name: "", description: "", welcome: "", cooldown: "5", visibility: "all" });
                    await loadAll();
                  }}
                >
                  Create server
                </Button>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {servers.map((s) => (
              <div key={s.id} className="card flex flex-wrap items-center gap-3 p-4">
                <span className="grid h-10 w-10 place-items-center rounded-xl font-bold text-base" style={{ background: s.icon_color }}>
                  {s.name.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-ink">{s.name}</p>
                  <p className="truncate text-xs text-dim">{s.description || "no description"}</p>
                </div>
                <label className="flex items-center gap-2 text-xs text-dim">
                  Cooldown
                  <Input
                    type="number"
                    min={0}
                    max={120}
                    className="w-20 !py-1.5"
                    defaultValue={s.cooldown_seconds}
                    onBlur={(e) => {
                      const v = clampCooldown(e.target.value);
                      void adminUpdateServer(s.id, { cooldown_seconds: v }).then(loadAll);
                    }}
                  />
                  s
                </label>
                <select
                  className="input w-auto !py-1.5 text-xs"
                  value={s.visibility}
                  title="Visibility"
                  onChange={(e) =>
                    void adminUpdateServer(s.id, { visibility: e.target.value as ServerVisibility }).then(loadAll)
                  }
                >
                  <option value="all">Broadcast</option>
                  <option value="public">Public</option>
                  <option value="link">Link only</option>
                </select>
                <Button
                  variant="ghost"
                  size="icon"
                  title="Rename"
                  onClick={() => {
                    const n = window.prompt("Rename server", s.name);
                    if (n?.trim()) void adminUpdateServer(s.id, { name: n.trim() }).then(loadAll);
                  }}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  title="Edit welcome message"
                  onClick={() => {
                    const w = window.prompt("Welcome message", s.welcome_text || "");
                    if (w !== null) void adminUpdateServer(s.id, { welcome_text: w.trim() }).then(loadAll);
                  }}
                >
                  <MessageSquare className="h-4 w-4" />
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    if (window.confirm(`Delete "${s.name}" and all its channels/messages?`))
                      void adminDeleteServer(s.id).then(loadAll);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            {servers.length === 0 && <p className="text-sm text-faint">No servers yet. Create the first one above.</p>}
          </div>
        </div>
        )}

        {/* ── Channels tab ── */}
        {tab === "channels" && (
        <div className="space-y-4">
          <div className="card p-5">
            <h2 className="font-display mb-3 flex items-center gap-2 text-sm font-bold">
              <Plus className="h-4 w-4 text-accent" /> New channel
            </h2>
            <div className="flex flex-wrap items-end gap-3">
              <select className="input w-auto" value={channelServerId ?? ""} onChange={(e) => setChannelServerId(e.target.value)}>
                {servers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <Input className="flex-1" placeholder="Channel name" maxLength={60} value={newChannel.name} onChange={(e) => setNewChannel({ ...newChannel, name: e.target.value })} />
              <Input className="flex-1" placeholder="Topic (optional)" maxLength={160} value={newChannel.topic} onChange={(e) => setNewChannel({ ...newChannel, topic: e.target.value })} />
              <Button
                onClick={async () => {
                  if (!channelServerId) return setMsg("Pick a server first.");
                  if (!newChannel.name.trim()) return setMsg("Give the channel a name.");
                  setMsg("");
                  await adminCreateChannel(channelServerId, { name: newChannel.name.trim(), topic: newChannel.topic.trim() });
                  setNewChannel({ name: "", topic: "" });
                  await loadChannelData();
                }}
              >
                Create channel
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            {channels.map((c) => (
              <div key={c.id} className="card flex items-center gap-3 p-3.5">
                <Hash className="h-4 w-4 shrink-0 text-faint" />
                <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                  {c.name} <span className="font-normal text-faint">{c.topic ? `— ${c.topic}` : ""}</span>
                </p>
                <Button
                  variant="ghost"
                  size="icon"
                  title="Rename"
                  onClick={() => {
                    const n = window.prompt("Rename channel", c.name);
                    if (n?.trim()) void adminUpdateChannel(c.id, { name: n.trim() }).then(loadChannelData);
                  }}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    if (window.confirm(`Delete #${c.name} and its messages?`))
                      void adminDeleteChannel(c.id).then(loadChannelData);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            {channels.length === 0 && <p className="text-sm text-faint">No channels in this server yet.</p>}
          </div>
        </div>
        )}

        {/* ── Messages tab ── */}
        {tab === "messages" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="label">Moderate</span>
            <select className="input w-auto" value={msgChannelId ?? ""} onChange={(e) => setMsgChannelId(Number(e.target.value))}>
              {servers.map((s) => {
                const chans = allChannels.get(s.id) || [];
                return (
                  <optgroup key={s.id} label={s.name}>
                    {chans.length === 0 ? (
                      <option value="" disabled>
                        — no channels —
                      </option>
                    ) : (
                      chans.map((c) => (
                        <option key={c.id} value={c.id}>
                          #{c.name}
                        </option>
                      ))
                    )}
                  </optgroup>
                );
              })}
            </select>
          </div>

          <div className="space-y-2">
            {messages.map((m) => (
              <div key={m.id} className="card flex items-start gap-3 p-3.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className={`font-bold ${m.is_anon ? "italic text-dim" : ""}`}>{m.display_name}</span>{" "}
                    <span className="text-[10px] text-faint">{formatFull(m.created_at)}</span>
                  </p>
                  <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap break-words text-[13px] text-ink/85">{m.content}</p>
                </div>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    if (window.confirm("Delete this message?")) void deleteMessage(m.id).then(() => setMessages((prev) => prev.filter((x) => x.id !== m.id)));
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            {messages.length === 0 && <p className="text-sm text-faint">Pick a channel to moderate its messages.</p>}
          </div>
        </div>
        )}

        {/* ── Payments tab ── */}
        {tab === "payments" && (
        <div className="space-y-2">
          {payments.map((p) => (
            <div key={p.id} className="card flex flex-wrap items-center gap-3 p-3.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-gold text-white">
                <CreditCard className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">
                  {p.name} <span className="font-normal text-dim">· {p.email || "no email"}</span>
                </p>
                <p className="text-xs text-dim">
                  {p.plan} · ${(p.amount / 100).toFixed(2)} · {p.card_brand.toUpperCase()} •••• {p.card_last4} · {formatFull(p.created_at)}
                </p>
              </div>
              <span className="pill text-online">{p.status}</span>
            </div>
          ))}
          {payments.length === 0 && <p className="text-sm text-faint">No payments yet.</p>}
        </div>
        )}

        {/* ── Visits tab ── */}
        {tab === "visits" && (
        <div className="space-y-2">
          {visits.map((v) => (
            <div key={v.id} className="card flex flex-wrap items-center gap-3 p-3.5">
              <Globe className="h-4 w-4 shrink-0 text-faint" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-ink">
                  <span className="font-semibold">{v.country || "?"}</span>
                  {v.region ? ` · ${v.region}` : ""}
                  {v.city ? ` · ${v.city}` : ""}
                  <span className="text-faint"> — {v.path}</span>
                </p>
                <p className="truncate text-xs text-dim">
                  {v.platform} · {formatFull(v.created_at)} · {v.user_agent.slice(0, 80)}
                </p>
              </div>
            </div>
          ))}
          {visits.length === 0 && <p className="text-sm text-faint">No visits logged yet.</p>}
        </div>
        )}
        </div>
      </div>
    </div>
  );
}

// Small stat chip for the dashboard top bar.
function StatChip({ icon: Icon, label, value }: { icon: typeof LayoutDashboard; label: string; value: number }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-edge/60 bg-void/40 px-2.5 py-1 text-xs text-dim">
      <Icon className="h-3.5 w-3.5 text-accent" /> {value} {label}
    </span>
  );
}
