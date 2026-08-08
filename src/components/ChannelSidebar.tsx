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
  activeServerId?: number | null;
  onSelectServer?: (id: number) => void;
}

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
  const { name, admin, user, isLoggedIn } = useApp();
  const [g1, g2] = hashGradient(user?.username || name || "Anon");
  const displayName = user?.username || name || "Anon";
  const visibility = servers.find((s) => s.id === activeServerId)?.visibility;

  return (
    <aside className="flex w-60 shrink-0 flex-col bg-panel">
      {/* server header */}
      <div className="flex h-12 w-full shrink-0 items-center gap-1 border-b border-[#1f2124] px-3 transition-colors hover:bg-panel2">
        <span className="min-w-0 truncate text-[15px] font-semibold text-[#f2f3f5]" title={description || serverName}>
          {serverName || "…"}
        </span>
        {visibility === "public" && (
          <span title="Public server">
            <Eye className="h-3.5 w-3.5 shrink-0 text-online" />
          </span>
        )}
        {visibility === "link" && (
          <span title="Link-only server">
            <Lock className="h-3.5 w-3.5 shrink-0 text-faint" />
          </span>
        )}
        <ChevronDown className="h-4 w-4 shrink-0 text-[#b5bac1]" />
        <span className="ml-auto flex shrink-0 items-center gap-0.5">
          <button
            onClick={onInvite}
            title={inviteCopied ? "Invite link copied!" : "Copy invite link"}
            className="rounded-[4px] p-1 text-[#b5bac1] transition-colors hover:bg-panel2 hover:text-[#dbdee1]"
          >
            {inviteCopied ? <Check className="h-4 w-4 text-online" /> : <Link2 className="h-4 w-4" />}
          </button>
          {canManage && (
            <button
              onClick={onManage}
              title="Server settings"
              className="rounded-[4px] p-1 text-[#b5bac1] transition-colors hover:bg-panel2 hover:text-[#dbdee1]"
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
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white transition-colors ${
                s.id === activeServerId ? "bg-accent" : "bg-panel2 hover:bg-accent/70"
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
      </div>

      {/* section header */}
      <div className="mt-3 flex items-center justify-between px-4">
        <span className="label text-[11px]">Text Channels</span>
        {isAdmin && (
          <Link
            to="/admin"
            title="Manage channels (admin)"
            className="rounded-[4px] p-0.5 text-dim transition-colors hover:bg-panel2 hover:text-[#dbdee1]"
          >
            <Plus className="h-4 w-4" />
          </Link>
        )}
      </div>

      <div className="mt-1 flex-1 overflow-y-auto px-2 pb-2">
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
              className={`group relative flex h-8 w-full items-center gap-1.5 rounded-[4px] px-2 text-left text-[15px] transition-colors ${
                active
                  ? "bg-activec text-[#f2f3f5]"
                  : isUnread
                    ? "bg-transparent font-semibold text-[#f2f3f5] hover:bg-panel2"
                    : "bg-transparent text-dim hover:bg-panel2 hover:text-[#dbdee1]"
              }`}
            >
              {isUnread && <span className="absolute -left-2 h-2 w-2 rounded-full bg-white" />}
              <Hash className={`h-5 w-5 shrink-0 ${active ? "text-[#f2f3f5]" : "text-faint group-hover:text-[#b5bac1]"}`} />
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
      <div className="flex shrink-0 items-center gap-2 bg-[#232428] px-2 py-2">
        <span
          className="grid h-8 w-8 shrink-0 select-none place-items-center rounded-full text-[10px] font-bold text-white"
          style={{ background: `linear-gradient(135deg, ${g1}, ${g2})` }}
        >
          {initials(displayName)}
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[13px] font-semibold text-[#f2f3f5]">{displayName}</p>
          <p className="truncate text-[10px] text-[#b5bac1]">
            {user
              ? `@${user.username}`
              : admin
                ? `admin · ${admin.username}`
                : "guest"}
          </p>
        </div>
        <button
          onClick={() => (isLoggedIn ? onLogout?.() : onAuth?.("login"))}
          title={isLoggedIn ? "Log out" : "Log in / Sign up"}
          className="grid h-8 w-8 place-items-center rounded-[4px] text-[#b5bac1] transition-colors hover:bg-panel2 hover:text-[#dbdee1]"
        >
          {isLoggedIn ? <LogOut className="h-5 w-5" /> : <LogIn className="h-5 w-5" />}
        </button>
        <Link
          to="/admin"
          title="Admin"
          className="grid h-8 w-8 place-items-center rounded-[4px] text-[#b5bac1] transition-colors hover:bg-panel2 hover:text-[#dbdee1]"
        >
          <ShieldCheck className={`h-5 w-5 ${isAdmin ? "text-accent" : ""}`} />
        </Link>
      </div>
    </aside>
  );
}
