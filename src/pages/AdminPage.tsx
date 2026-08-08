import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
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
import type { ChannelInfo, PaymentRecord, ServerInfo, Stats, VisitRecord } from "../lib/types";
import {
  adminCreateChannel,
  adminCreateServer,
  adminDeleteChannel,
  adminDeleteServer,
  adminLogin,
  adminLogout,
  adminMe,
  adminPayments,
  adminStats,
  adminUpdateChannel,
  adminUpdateServer,
  adminVisits,
  deleteMessage,
  getMessages,
  listServers,
} from "../lib/api";
import { useApp } from "../lib/store";
import { formatFull } from "../lib/format";

type Tab = "servers" | "channels" | "messages" | "payments" | "visits";

const TABS: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "servers", label: "Servers", icon: LayoutDashboard },
  { id: "channels", label: "Channels", icon: Hash },
  { id: "messages", label: "Messages", icon: MessageSquare },
  { id: "payments", label: "Payments", icon: CreditCard },
  { id: "visits", label: "Footprints", icon: Users },
];

export default function AdminPage() {
  const { isAdmin, refreshAdmin } = useApp();
  const [tab, setTab] = useState<Tab>("servers");
  const [me, setMe] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);

  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [channels, setChannels] = useState<ChannelInfo[]>([]);
  const [channelServerId, setChannelServerId] = useState<number | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [msgChannelId, setMsgChannelId] = useState<number | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [visits, setVisits] = useState<VisitRecord[]>([]);
  const [allChannels, setAllChannels] = useState<Map<number, ChannelInfo[]>>(new Map());

  // forms
  const [newServer, setNewServer] = useState({ name: "", description: "", cooldown: "5", visibility: "public" });
  const [newChannel, setNewChannel] = useState({ name: "", topic: "" });
  const [msg, setMsg] = useState("");

  useEffect(() => {
    adminMe()
      .then((m) => setMe(m.username))
      .catch(() => setMe(null));
  }, [isAdmin]);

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
    const det = await import("../lib/api").then((m) => m.getServer(channelServerId));
    setChannels(det.channels);
  }, [channelServerId]);

  useEffect(() => {
    if (!me) return;
    void loadAll();
  }, [me, loadAll]);

  useEffect(() => {
    if (!me || tab !== "channels") return;
    if (channelServerId === null && servers[0]) setChannelServerId(servers[0].id);
    else void loadChannelData();
  }, [me, tab, servers, channelServerId, loadChannelData]);

  useEffect(() => {
    if (!me || tab !== "messages") return;
    void Promise.all(servers.map((s) => import("../lib/api").then((m) => m.getServer(s.id)))).then((dets) => {
      const m = new Map<number, ChannelInfo[]>();
      for (const d of dets) m.set(d.id, d.channels);
      setAllChannels(m);
      setMsgChannelId((cur) => {
        const exists = dets.some((d) => d.channels.some((c) => c.id === cur));
        if (exists) return cur;
        const first = dets.flatMap((d) => d.channels)[0];
        return first?.id ?? null;
      });
    });
  }, [me, tab, servers]);

  useEffect(() => {
    if (!me || tab !== "messages" || msgChannelId === null) return;
    void getMessages(msgChannelId, undefined)
      .then((p) => setMessages(p.messages))
      .catch(() => setMsg("Failed to load messages."));
  }, [me, tab, msgChannelId]);

  useEffect(() => {
    if (!me || tab !== "payments") return;
    void adminPayments().then(setPayments).catch(() => setMsg("Failed to load payments."));
  }, [me, tab]);

  useEffect(() => {
    if (!me || tab !== "visits") return;
    void adminVisits().then(setVisits).catch(() => setMsg("Failed to load visits."));
  }, [me, tab]);

  async function handleLogin() {
    setLoginError(null);
    try {
      const m = await adminLogin(username, password);
      setMe(m.username);
      refreshAdmin();
    } catch (e) {
      setLoginError((e as Error).message || "Login failed");
    }
  }

  async function handleLogout() {
    await adminLogout();
    setMe(null);
    refreshAdmin();
  }

  if (!me) {
    return (
      <div className="grid min-h-full place-items-center p-6">
        <div className="card w-full max-w-sm p-8">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-accent text-white shadow-lg shadow-black/30">
            <ShieldCheck className="h-7 w-7" />
          </span>
          <h1 className="mt-4 text-center text-xl font-extrabold tracking-tight">Admin console</h1>
          <p className="mt-1 text-center text-xs text-dim">
            For the person who runs this place. Credentials come from <code className="rounded bg-white/10 px-1 font-mono text-[10px]">ADMIN_USERNAME</code> /{" "}
            <code className="rounded bg-white/10 px-1 font-mono text-[10px]">ADMIN_PASSWORD</code> env vars.
          </p>
          <div className="mt-5 space-y-3">
            <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" autoComplete="username" />
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete="current-password"
              onKeyDown={(e) => e.key === "Enter" && void handleLogin()}
            />
            {loginError && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300">{loginError}</p>}
            <button onClick={() => void handleLogin()} className="btn-primary w-full">
              Log in
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col px-4 py-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-xl font-extrabold tracking-tight">
          <ShieldCheck className="h-6 w-6 text-accent" /> Admin console
        </h1>
        {stats && (
          <span className="pill">
            <Activity className="h-3 w-3 text-accent" />
            {stats.servers} servers · {stats.channels} channels · {stats.messages} messages · {stats.payments} fake payments · {stats.users} users
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Link to="/" className="btn-ghost text-xs">← Back to chat</Link>
          <button onClick={() => void handleLogout()} className="btn-ghost text-xs">
            <LogOut className="h-3.5 w-3.5" /> Logout
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
              tab === id ? "bg-accent/15 text-accent" : "text-dim hover:bg-white/5 hover:text-ink"
            }`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {msg && <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300">{msg}</p>}

      {/* ── Servers tab ── */}
      {tab === "servers" && (
        <div className="mt-4 space-y-4">
          <div className="card p-5">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
              <Plus className="h-4 w-4 text-accent" /> New server
            </h2>
            <div className="grid gap-3 md:grid-cols-2">
              <input className="input" placeholder="Server name" maxLength={60} value={newServer.name} onChange={(e) => setNewServer({ ...newServer, name: e.target.value })} />
              <input className="input" placeholder="Description (optional)" maxLength={240} value={newServer.description} onChange={(e) => setNewServer({ ...newServer, description: e.target.value })} />
              <div className="flex flex-wrap items-center gap-2 md:col-span-2">
                <label className="text-xs font-semibold text-dim">Cooldown (s):</label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  className="input w-28"
                  value={newServer.cooldown}
                  onChange={(e) => setNewServer({ ...newServer, cooldown: e.target.value })}
                />
                <label className="text-xs font-semibold text-dim">Visibility:</label>
                <select
                  className="input w-auto"
                  value={newServer.visibility}
                  onChange={(e) => setNewServer({ ...newServer, visibility: e.target.value })}
                >
                  <option value="public">Public (directory)</option>
                  <option value="link">Link only</option>
                </select>
                <button
                  className="btn-primary"
                  onClick={async () => {
                    if (!newServer.name.trim()) return setMsg("Give the server a name.");
                    setMsg("");
                    await adminCreateServer({
                      name: newServer.name.trim(),
                      description: newServer.description.trim(),
                      cooldown_seconds: Math.max(0, Math.min(120, Number(newServer.cooldown) || 5)),
                      visibility: newServer.visibility === "link" ? "link" : "public",
                    });
                    setNewServer({ name: "", description: "", cooldown: "5", visibility: "public" });
                    await loadAll();
                  }}
                >
                  Create server
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {servers.map((s) => (
              <div key={s.id} className="card flex flex-wrap items-center gap-3 p-4">
                <span className="grid h-10 w-10 place-items-center rounded-xl font-bold text-base" style={{ background: `linear-gradient(135deg, ${s.icon_color}, #2dd4bf)` }}>
                  {s.name.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{s.name}</p>
                  <p className="truncate text-xs text-dim">{s.description || "no description"}</p>
                </div>
                <label className="flex items-center gap-2 text-xs text-dim">
                  Cooldown
                  <input
                    type="number"
                    min={0}
                    max={120}
                    className="input w-20 !py-1.5"
                    defaultValue={s.cooldown_seconds}
                    onBlur={(e) => {
                      const v = Math.max(0, Math.min(120, Number(e.target.value) || 5));
                      void adminUpdateServer(s.id, { cooldown_seconds: v }).then(loadAll);
                    }}
                  />
                  s
                </label>
                <button
                  className="btn-ghost !px-2.5"
                  title="Rename"
                  onClick={() => {
                    const n = window.prompt("Rename server", s.name);
                    if (n?.trim()) void adminUpdateServer(s.id, { name: n.trim() }).then(loadAll);
                  }}
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  className={`btn-ghost !px-2.5 ${s.visibility === "public" ? "text-online" : ""}`}
                  title={
                    s.visibility === "public"
                      ? "Public — anyone can find it in the directory"
                      : "Link only — reachable via the invite link"
                  }
                  onClick={() =>
                    void adminUpdateServer(s.id, {
                      visibility: s.visibility === "public" ? "link" : "public",
                    }).then(loadAll)
                  }
                >
                  {s.visibility === "public" ? <Globe className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                </button>
                <button
                  className="btn-danger"
                  onClick={() => {
                    if (window.confirm(`Delete "${s.name}" and all its channels/messages?`))
                      void adminDeleteServer(s.id).then(loadAll);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {servers.length === 0 && <p className="text-sm text-faint">No servers yet. Create the first one above.</p>}
          </div>
        </div>
      )}

      {/* ── Channels tab ── */}
      {tab === "channels" && (
        <div className="mt-4 space-y-4">
          <div className="card p-5">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
              <Plus className="h-4 w-4 text-accent" /> New channel
            </h2>
            <div className="flex flex-wrap items-end gap-3">
              <select className="input w-auto" value={channelServerId ?? ""} onChange={(e) => setChannelServerId(Number(e.target.value))}>
                {servers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <input className="input flex-1" placeholder="Channel name" maxLength={60} value={newChannel.name} onChange={(e) => setNewChannel({ ...newChannel, name: e.target.value })} />
              <input className="input flex-1" placeholder="Topic (optional)" maxLength={160} value={newChannel.topic} onChange={(e) => setNewChannel({ ...newChannel, topic: e.target.value })} />
              <button
                className="btn-primary"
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
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {channels.map((c) => (
              <div key={c.id} className="card flex items-center gap-3 p-3.5">
                <Hash className="h-4 w-4 shrink-0 text-faint" />
                <p className="min-w-0 flex-1 truncate text-sm font-semibold">
                  {c.name} <span className="font-normal text-faint">{c.topic ? `— ${c.topic}` : ""}</span>
                </p>
                <button
                  className="btn-ghost !px-2.5"
                  title="Rename"
                  onClick={() => {
                    const n = window.prompt("Rename channel", c.name);
                    if (n?.trim()) void adminUpdateChannel(c.id, { name: n.trim() }).then(loadChannelData);
                  }}
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  className="btn-danger"
                  onClick={() => {
                    if (window.confirm(`Delete #${c.name} and its messages?`))
                      void adminDeleteChannel(c.id).then(loadChannelData);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {channels.length === 0 && <p className="text-sm text-faint">No channels in this server yet.</p>}
          </div>
        </div>
      )}

      {/* ── Messages tab ── */}
      {tab === "messages" && (
        <div className="mt-4 space-y-3">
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
                <button
                  className="btn-danger"
                  onClick={() => {
                    if (window.confirm("Delete this message? (admin)"))
                      void deleteMessage(m.id).then(() => setMessages((prev) => prev.filter((x) => x.id !== m.id)));
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {messages.length === 0 && <p className="text-sm text-faint">No messages here.</p>}
          </div>
        </div>
      )}

      {/* ── Payments tab ── */}
      {tab === "payments" && (
        <div className="mt-4 overflow-x-auto">
          <div className="card min-w-[720px] overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-edge bg-white/[0.03] text-faint">
                <tr>
                  <th className="px-3 py-2.5">#</th>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">Email</th>
                  <th className="px-3 py-2.5">Card</th>
                  <th className="px-3 py-2.5">Expiry</th>
                  <th className="px-3 py-2.5">Amount</th>
                  <th className="px-3 py-2.5">IP</th>
                  <th className="px-3 py-2.5">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge/60">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-white/[0.03]">
                    <td className="px-3 py-2.5 font-mono text-faint">{p.id}</td>
                    <td className="px-3 py-2.5 font-semibold">{p.name}</td>
                    <td className="px-3 py-2.5 text-dim">{p.email || "—"}</td>
                    <td className="px-3 py-2.5 font-mono text-dim">
                      {p.card_brand} ···· {p.card_last4}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-dim">{p.expiry}</td>
                    <td className="px-3 py-2.5 font-bold text-gold">${p.amount}</td>
                    <td className="px-3 py-2.5 font-mono text-dim">{p.ip || "—"}</td>
                    <td className="px-3 py-2.5 text-dim">{formatFull(p.created_at)}</td>
                  </tr>
                ))}
                {payments.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-faint">
                      No (fake) payments yet. Send someone to the checkout!
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-faint">
            Card numbers and CVVs are stored only as SHA-256 hashes — never raw. (It’s a joke checkout, but
            the admin still gets a paper trail.)
          </p>
        </div>
      )}

      {/* ── Visits tab ── */}
      {tab === "visits" && (
        <div className="mt-4 overflow-x-auto">
          <div className="card min-w-[760px] overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-edge bg-white/[0.03] text-faint">
                <tr>
                  <th className="px-3 py-2.5">Session</th>
                  <th className="px-3 py-2.5">IP</th>
                  <th className="px-3 py-2.5">Location</th>
                  <th className="px-3 py-2.5">Device</th>
                  <th className="px-3 py-2.5">Path</th>
                  <th className="px-3 py-2.5">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge/60">
                {visits.map((v) => (
                  <tr key={v.id} className="hover:bg-white/[0.03]">
                    <td className="px-3 py-2.5 font-mono text-[10px] text-faint">{v.session_id.slice(0, 8)}…</td>
                    <td className="px-3 py-2.5 font-mono text-dim">{v.ip}</td>
                    <td className="px-3 py-2.5 text-dim">
                      {[v.city, v.region, v.country].filter(Boolean).join(", ") || "—"}
                    </td>
                    <td className="px-3 py-2.5 text-dim">{v.platform}</td>
                    <td className="px-3 py-2.5 font-mono text-dim">{v.path}</td>
                    <td className="px-3 py-2.5 text-dim">{formatFull(v.created_at)}</td>
                  </tr>
                ))}
                {visits.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-faint">
                      No visits recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-faint">
            IPs are logged for abuse prevention &amp; rate limiting. Guests can view their own footprint on
            the “Your footprint” page; admins see everything here.
          </p>
        </div>
      )}
    </div>
  );
}
