import { Link } from "react-router-dom";
import { Hash, Plus, Timer, Users } from "lucide-react";
import type { ChannelInfo } from "../lib/types";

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
}: Props) {
  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-edge/60 bg-panel/70">
      <div className="border-b border-edge/60 p-4">
        <h2 className="truncate text-[15px] font-extrabold tracking-tight">{serverName || "…"}</h2>
        {description && <p className="mt-0.5 line-clamp-2 text-xs text-dim">{description}</p>}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="pill">
            <Timer className="h-3 w-3 text-gold" />
            {cooldown}s cooldown
          </span>
          <span className="pill">
            <Users className="h-3 w-3 text-accent" />
            {presence} online
          </span>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between px-4">
        <span className="label">Channels</span>
        {isAdmin && (
          <Link
            to="/admin"
            title="Manage channels (admin)"
            className="rounded-md p-1 text-faint transition hover:bg-white/5 hover:text-accent"
          >
            <Plus className="h-4 w-4" />
          </Link>
        )}
      </div>

      <div className="mt-1 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
        {channels.length === 0 && (
          <p className="px-2 py-3 text-xs text-faint">
            No channels yet. {isAdmin ? "Head to the admin console to create one." : "Check back soon."}
          </p>
        )}
        {channels.map((c) => {
          const active = c.id === activeChannelId;
          const un = unread.get(c.id) || 0;
          return (
            <button
              key={c.id}
              onClick={() => onSelect(c.id)}
              className={`group flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition ${
                active
                  ? "border-l-2 border-accent bg-accent/10 text-ink"
                  : "border-l-2 border-transparent text-dim hover:bg-white/5 hover:text-ink"
              }`}
            >
              <Hash className={`h-4 w-4 shrink-0 ${active ? "text-accent" : "text-faint"}`} />
              <span className="truncate">{c.name}</span>
              {c.topic && (
                <span className="hidden truncate text-[10px] text-faint group-hover:block">— {c.topic}</span>
              )}
              {un > 0 && (
                <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[10px] font-bold text-base">
                  {un}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </aside>
  );
}
