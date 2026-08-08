import { Link } from "react-router-dom";
import {
  Check,
  ChevronDown,
  Eye,
  Hash,
  Link2,
  Lock,
  LogIn,
  LogOut,
  Plus,
  Radio,
  Settings,
  ShieldCheck,
  Timer,
  Users,
} from "lucide-react";
import type { ChannelInfo, ServerInfo } from "../lib/types";
import { hashGradient, initials } from "../lib/format";
import { useApp } from "../lib/store";

interface Props {
  serverName: string;
  description: string;
  cooldown: number;
  channels: ChannelInfo[];
  activeChannelId: number | null;
  unread: Map<number, number>;
  presence: number;
  onSelect: (id: number) => void;
  isAdmin: boolean;
  canManage?: boolean;
  onManage?: () => void;
  onInvite?: () => void;
  inviteCopied?: boolean;
  onAuth?: (mode: "login" | "register") => void;
  onLogout?: () => void;
  // mobile drawer extras (the server rail is hidden below lg)
  servers?: ServerInfo[];
  activeServerId?: string | null;
  onSelectServer?: (id: string) => void;
}

const VIS_META: Record<string, { icon: typeof Eye; title: string; cls: string }> = {
  public: { icon: Eye, title: "Public — in the directory", cls: "text-online" },
  all: { icon: Radio, title: "Broadcast — shown to everyone", cls: "text-cyanx" },
  link: { icon: Lock, title: "Link only — invite required", cls: "text-faint" },
};

export default function ChannelSidebar({
  serverName,
  description,
  cooldown,
  channels,
  activeChannelId,
  unread,
  presence,
  onSelect,
  isAdmin,
  canManage = false,
  onManage,
  onInvite,
  inviteCopied = false,
  onAuth,
  onLogout,
  servers = [],
  activeServerId = null,
  onSelectServer,
}: Props) {
  const { name, user, isLoggedIn } = useApp();
  const [g1, g2] = hashGradient(user?.username || name || "Anon");
  const displayName = user?.username || name || "Anon";
  const visibility = servers.find((s) => s.id === activeServerId)?.visibility || "link";
  const vis = VIS_META[visibility] || VIS_META.link;
  const VisIcon = vis.icon;

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-edge/60 bg-panel/80 backdrop-blur-sm">
      {/* server header */}
      <div className="flex h-12 shrink-0 items-center gap-1.5 border-b border-edge/70 bg-void/40 px-3 py-2">
        <span
          className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-[11px] font-bold text-white"
          style={{ background: `linear-gradient(135deg, ${g1}, ${g2})` }}
        >
          {initials(serverName || "N").slice(0, 2)}
        </span>
        <span className="min-w-0 truncate font-display text-[15px] font-semibold text-ink" title={description || serverName}>
          {serverName || "…"}
        </span>
        <span title={vis.title}>
          <VisIcon className={`h-3.5 w-3.5 shrink-0 ${vis.cls}`} />
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-0.5">
          <button
            onClick={onInvite}
            title={inviteCopied ? "Invite link copied!" : "Copy invite link"}
            className="rounded-lg p-1.5 text-dim transition-colors hover:bg-panel2 hover:text-ink"
          >
            {inviteCopied ? <Check className="h-4 w-4 text-online" /> : <Link2 className="h-4 w-4" />}
          </button>
          {canManage && (
            <button
              onClick={onManage}
              title="Server settings"
              className="rounded-lg p-1.5 text-dim transition-colors hover:bg-panel2 hover:text-ink"
            >
              <Settings className="h-4 w-4" />
            </button>
          )}
        </span>
      </div>

      {/* server switcher — mobile only (the rail is hidden below lg) */}
      {servers.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto px-4 py-2 lg:hidden">
          {servers.map((s) => (
            <button
              key={s.id}
              onClick={() => onSelectServer?.(s.id)}
              title={s.name}
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[11px] font-bold text-white transition-all ${
                s.id === activeServerId ? "bg-gradient-to-br from-accent to-cyanx shadow-glowSm" : "bg-panel2 hover:bg-accent/70"
              }`}
            >
              {initials(s.name).slice(0, 2)}
            </button>
          ))}
        </div>
      )}

      {/* server meta */}
      <div className="flex flex-wrap items-center gap-1.5 px-4 pt-2.5">
        <span className="pill">
          <Timer className="h-3 w-3 text-gold" />
          {cooldown}s
        </span>
        <span className="pill">
          <Users className="h-3 w-3 text-online" />
          {presence}
        </span>
        <span className={`pill ${vis.cls}`}>
          <VisIcon className="h-3 w-3" />
          {visibility === "all" ? "Broadcast" : visibility === "public" ? "Public" : "Link-only"}
        </span>
      </div>

      {/* section header */}
      <div className="mt-4 flex items-center justify-between px-4">
        <span className="label text-[10px]">Text channels</span>
        {isAdmin && (
          <Link
            to="/admin"
            title="Manage channels (admin)"
            className="rounded-lg p-0.5 text-dim transition-colors hover:bg-panel2 hover:text-ink"
          >
            <Plus className="h-4 w-4" />
          </Link>
        )}
      </div>

      <div className="mt-1.5 flex-1 overflow-y-auto px-2 pb-2">
        {channels.length === 0 && (
          <p className="px-2 py-3 text-xs text-faint">
            No channels yet. {isAdmin ? "Head to the admin console to create one." : "Check back soon."}
          </p>
        )}
        {channels.map((c) => {
          const active = c.id === activeChannelId;
          const unreadCount = unread.get(c.id) || 0;
          const isUnread = unreadCount > 0 && !active;
          return (
            <button
              key={c.id}
              onClick={() => onSelect(c.id)}
              className={`group relative flex h-8 w-full items-center gap-1.5 rounded-lg px-2 text-left text-[14px] transition-colors ${
                active
                  ? "bg-activec text-ink shadow-[inset_0_0_0_1px_rgba(139,92,246,0.35)]"
                  : isUnread
                    ? "bg-transparent font-semibold text-ink hover:bg-panel2"
                    : "bg-transparent text-dim hover:bg-panel2 hover:text-ink"
              }`}
            >
              {isUnread && <span className="absolute -left-2 h-2 w-2 rounded-full bg-cyanx shadow-glowSm" />}
              <Hash className={`h-5 w-5 shrink-0 ${active ? "text-accent" : "text-faint group-hover:text-dim"}`} />
              <span className="truncate">{c.name}</span>
              {unreadCount > 0 && active && (
                <span className="ml-auto rounded-full bg-danger px-1.5 text-[10px] font-bold leading-4 text-white">
                  {unreadCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* user panel footer */}
      <div className="flex shrink-0 items-center gap-2.5 border-t border-edge/70 bg-void/40 px-3 py-2.5">
        <span
          className="grid h-9 w-9 shrink-0 select-none place-items-center rounded-xl text-[11px] font-bold text-white"
          style={{ background: `linear-gradient(135deg, ${g1}, ${g2})` }}
        >
          {initials(displayName)}
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[13px] font-semibold text-ink">{displayName}</p>
          <p className="truncate text-[10px] text-dim">
            {user ? (user.role === "admin" ? `@${user.username} · admin` : `@${user.username}`) : "guest"}
          </p>
        </div>
        <button
          onClick={() => (isLoggedIn ? onLogout?.() : onAuth?.("login"))}
          title={isLoggedIn ? "Log out" : "Log in / Sign up"}
          className="grid h-8 w-8 place-items-center rounded-lg text-dim transition-colors hover:bg-panel2 hover:text-ink"
        >
          {isLoggedIn ? <LogOut className="h-5 w-5" /> : <LogIn className="h-5 w-5" />}
        </button>
        <Link
          to="/admin"
          title={isAdmin ? "Admin console" : "Admin"}
          className="grid h-8 w-8 place-items-center rounded-lg text-dim transition-colors hover:bg-panel2 hover:text-ink"
        >
          <ShieldCheck className={`h-5 w-5 ${isAdmin ? "text-accent" : ""}`} />
        </Link>
      </div>
    </aside>
  );
}
