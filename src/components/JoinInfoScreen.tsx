// Join info overlay — shown before entering a server you haven't joined yet
// (invite link or directory). Banner, welcome message, stats, Join/Back.
import { Eye, Hash, Lock, UserPlus, Users, Zap } from "lucide-react";
import type { ServerDetail } from "../lib/types";

interface Props {
  server: ServerDetail;
  onJoin: () => void;
  onBack: () => void;
}

export default function JoinInfoScreen({ server, onJoin, onBack }: Props) {
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-void/85 p-4 backdrop-blur-lg">
      <div className="card w-full max-w-md animate-fadeUp overflow-hidden">
        <div
          className="relative h-36 w-full"
          style={{ background: `linear-gradient(135deg, ${server.icon_color}, #fb7185)` }}
        >
          <div className="absolute inset-0 bg-black/25" />
          <div className="absolute left-6 top-16 flex items-end gap-3">
            <span className="grid h-16 w-16 place-items-center rounded-2xl border border-white/20 bg-void/70 text-lg font-black text-white backdrop-blur">
              {server.name.slice(0, 2).toUpperCase()}
            </span>
            <div className="pb-1">
              <h1 className="font-display text-2xl font-bold text-white drop-shadow">{server.name}</h1>
              <span className="chip border-white/20 bg-white/15 text-white">
                {server.visibility === "public" ? (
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
              <Users className="h-3 w-3 text-online" /> {server.member_count} member{server.member_count === 1 ? "" : "s"}
            </span>
            <span className="pill">
              <Hash className="h-3 w-3 text-accent" /> {server.channel_count} channel{server.channel_count === 1 ? "" : "s"}
            </span>
            <span className="pill">
              <Zap className="h-3 w-3 text-gold" /> {server.cooldown_seconds}s cooldown
            </span>
          </div>
          {(server.description || server.welcome_text) && (
            <div className="rounded-2xl border border-edge/70 bg-inputbg p-4">
              {server.description && <p className="text-sm text-ink/90">{server.description}</p>}
              {server.welcome_text && (
                <p className={`text-sm leading-relaxed text-dim ${server.description ? "mt-2" : ""}`}>
                  {server.welcome_text}
                </p>
              )}
            </div>
          )}
          <p className="text-xs text-faint">
            Joining adds it to your sidebar — you can hop back in any time. Guests are anonymous by default.
          </p>
          <div className="flex gap-2">
            <button onClick={onJoin} className="btn-primary flex-1">
              <UserPlus className="h-4 w-4" /> Join server
            </button>
            <button onClick={onBack} className="btn-ghost">
              Back
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
