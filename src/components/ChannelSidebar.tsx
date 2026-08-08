// Channel panel — one combined panel instead of Discord's two columns.
// The server switcher is a horizontal row of rounded tiles at the top (not a
// vertical icon rail), with the channel list below it. Rendered as a static
// column on desktop and a slide-over drawer on mobile.
import { Link } from "@tanstack/react-router";
import { Check, Eye, Hash, Link2, Lock, LogIn, LogOut, Plus, Radio, Settings, ShieldCheck, Timer, Users } from "lucide-react";
import type { ChannelInfo, ServerInfo } from "../lib/types";
import { hashGradient, initials } from "../lib/format";
import { useApp } from "../lib/store";
import { Badge } from "./ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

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
  onCreateServer?: () => void;
  // mobile drawer extras (the old rail is gone; the panel holds the switcher)
  servers?: ServerInfo[];
  activeServerId?: string | null;
  onSelectServer?: (id: string) => void;
}

const VIS_META: Record<string, { icon: typeof Eye; title: string; cls: string }> = {
  public: { icon: Eye, title: "Public — in the directory", cls: "text-online" },
  all: { icon: Radio, title: "Broadcast — shown to everyone", cls: "text-rosex" },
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
  onCreateServer,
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
    <aside className="panel-glass flex w-72 shrink-0 flex-col overflow-hidden">
      {/* ── server switcher: horizontal tiles (replaces the icon rail) ── */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-edge/60 px-3 py-3">
        {servers.map((s) => {
          const active = s.id === activeServerId;
          return (
            <Tooltip key={s.id}>
              <TooltipTrigger asChild>
                <button
                  onClick={() => onSelectServer?.(s.id)}
                  className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-[11px] font-bold text-white transition-all duration-200 ${
                    active
                      ? "shadow-glow ring-2 ring-accent ring-offset-2 ring-offset-panel"
                      : "opacity-75 hover:scale-105 hover:opacity-100"
                  }`}
                  style={{ background: `linear-gradient(135deg, ${s.icon_color}, #fb7185)` }}
                >
                  {initials(s.name).slice(0, 2)}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{s.name}</TooltipContent>
            </Tooltip>
          );
        })}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={onCreateServer}
              title="Create a server"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-dashed border-edge bg-panel2/50 text-dim transition-colors hover:border-accent/60 hover:text-accent"
            >
              <Plus className="h-5 w-5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Create a server</TooltipContent>
        </Tooltip>
      </div>

      {/* ── server header ── */}
      <div className="flex h-12 shrink-0 items-center gap-1.5 border-b border-edge/60 bg-void/30 px-4">
        <span className="min-w-0 truncate font-display text-[15px] font-semibold text-ink" title={description || serverName}>
          {serverName || "…"}
        </span>
        <span title={vis.title}>
          <VisIcon className={`h-3.5 w-3.5 shrink-0 ${vis.cls}`} />
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={onInvite}
                title={inviteCopied ? "Invite link copied!" : "Copy invite link"}
                className="rounded-lg p-1.5 text-dim transition-colors hover:bg-panel2 hover:text-ink"
              >
                {inviteCopied ? <Check className="h-4 w-4 text-online" /> : <Link2 className="h-4 w-4" />}
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{inviteCopied ? "Copied!" : "Copy invite link"}</TooltipContent>
          </Tooltip>
          {canManage && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={onManage}
                  title="Server settings"
                  className="rounded-lg p-1.5 text-dim transition-colors hover:bg-panel2 hover:text-ink"
                >
                  <Settings className="h-4 w-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Server settings</TooltipContent>
            </Tooltip>
          )}
        </span>
      </div>

      {/* server meta */}
      <div className="flex flex-wrap items-center gap-1.5 px-4 pt-2.5">
        <Badge variant="gold" className="gap-1">
          <Timer className="h-3 w-3" />
          {cooldown}s
        </Badge>
        <Badge variant="success" className="gap-1">
          <Users className="h-3 w-3" />
          {presence}
        </Badge>
        <Badge className={`gap-1 ${vis.cls}`}>
          <VisIcon className="h-3 w-3" />
          {visibility === "all" ? "Broadcast" : visibility === "public" ? "Public" : "Link-only"}
        </Badge>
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
              className={`group relative flex h-8 w-full items-center gap-1.5 rounded-xl px-2 text-left text-[14px] transition-colors ${
                active
                  ? "bg-activec text-ink shadow-[inset_0_0_0_1px_rgba(249,115,22,0.35)]"
                  : isUnread
                    ? "bg-transparent font-semibold text-ink hover:bg-panel2"
                    : "bg-transparent text-dim hover:bg-panel2 hover:text-ink"
              }`}
            >
              {isUnread && <span className="absolute -left-2 h-2 w-2 rounded-full bg-rosex shadow-glowSm" />}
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
      <div className="flex shrink-0 items-center gap-2.5 border-t border-edge/60 bg-void/30 px-3 py-2.5">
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
