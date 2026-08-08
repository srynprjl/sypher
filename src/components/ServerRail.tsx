import { Link } from "react-router-dom";
import { Compass, LogIn, LogOut, Plus, ShieldCheck, UserRound } from "lucide-react";
import type { ServerInfo } from "../lib/types";
import { initials } from "../lib/format";

interface Props {
  servers: ServerInfo[];
  activeServerId: string | null;
  onSelect: (id: string) => void;
  isAdmin: boolean;
  loggedIn?: boolean;
  username?: string;
  onBrowsePublic?: () => void;
  onCreateServer?: () => void;
  onOpenAuth?: (mode: "login" | "register") => void;
  onLogout?: () => void;
}

function RailButton({
  label,
  active,
  onClick,
  children,
  to,
  aura,
}: {
  label: string;
  active?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
  to?: string;
  aura?: boolean;
}) {
  // Aurora pill: gradient ring + soft glow, distinctive squircle (rounded-2xl)
  const pill = active ? (
    <span className="absolute -left-3 top-1/2 h-9 w-1.5 -translate-y-1/2 rounded-full bg-gradient-to-b from-accent to-cyanx shadow-glowSm" />
  ) : (
    <span className="absolute -left-3 top-1/2 h-2 w-1.5 -translate-y-1/2 scale-y-0 rounded-full bg-gradient-to-b from-accent to-cyanx transition-all duration-200 group-hover:scale-y-100" />
  );
  const base =
    "grid h-12 w-12 place-items-center rounded-2xl text-[15px] font-bold text-white transition-all duration-200 group-hover:rounded-2xl group-hover:shadow-glowSm";
  const inner = (
    <>
      {pill}
      {children}
    </>
  );
  return (
    <div className="group relative flex items-center justify-center">
      {to ? (
        <Link
          to={to}
          title={label}
          className={`${base} ${
            active
              ? "bg-gradient-to-br from-accent to-cyanx shadow-glow"
              : aura
                ? "border border-accent/40 bg-panel2 text-accent hover:border-accent hover:bg-accent hover:text-white"
                : "bg-panel2 hover:bg-accent"
          }`}
        >
          {inner}
        </Link>
      ) : (
        <button
          onClick={onClick}
          title={label}
          className={`${base} ${
            active
              ? "bg-gradient-to-br from-accent to-cyanx shadow-glow"
              : aura
                ? "border border-accent/40 bg-panel2 text-accent hover:border-accent hover:bg-accent hover:text-white"
                : "bg-panel2 hover:bg-accent"
          }`}
        >
          {inner}
        </button>
      )}
      <span className="pointer-events-none absolute left-[120%] z-50 whitespace-nowrap rounded-xl border border-edge bg-void px-3 py-1.5 text-sm font-semibold text-ink opacity-0 shadow-xl transition-opacity duration-150 group-hover:opacity-100">
        {label}
      </span>
    </div>
  );
}

export default function ServerRail({
  servers,
  activeServerId,
  onSelect,
  isAdmin,
  loggedIn = false,
  username,
  onBrowsePublic,
  onCreateServer,
  onOpenAuth,
  onLogout,
}: Props) {
  return (
    <nav className="hidden w-[76px] shrink-0 flex-col items-center gap-2 bg-rail py-3 lg:flex">
      {/* brand — animated aurora orb */}
      <RailButton label="Nefonym" to="/" active={true}>
        <span className="grid h-full w-full place-items-center rounded-[inherit] bg-gradient-to-br from-accent to-cyanx">
          <span className="animate-spinSlow text-lg font-black">N</span>
        </span>
      </RailButton>

      <div className="my-1 h-8 w-px bg-edge" />

      <RailButton label="Browse public servers" onClick={onBrowsePublic} aura>
        <Compass className="h-6 w-6" />
      </RailButton>

      <RailButton
        label={loggedIn ? "Create a server" : "Create a server (needs account)"}
        onClick={() => (loggedIn ? onCreateServer?.() : onOpenAuth?.("register"))}
      >
        <Plus className="h-6 w-6" />
      </RailButton>

      <div className="my-1 h-8 w-px bg-edge" />

      <div className="flex flex-col items-center gap-2 overflow-y-auto px-2">
        {servers.map((s) => (
          <RailButton key={s.id} label={s.name} active={s.id === activeServerId} onClick={() => onSelect(s.id)}>
            <span
              className="grid h-full w-full place-items-center rounded-[inherit] font-bold"
              style={{ background: `linear-gradient(135deg, ${s.icon_color}, #22d3ee)` }}
            >
              {initials(s.name).slice(0, 2)}
            </span>
          </RailButton>
        ))}
      </div>

      {isAdmin && (
        <RailButton label="Admin console" to="/admin" aura>
          <ShieldCheck className="h-6 w-6" />
        </RailButton>
      )}

      <div className="mt-auto flex flex-col items-center gap-2">
        <RailButton
          label={loggedIn ? `Log out (${username})` : "Log in / Sign up"}
          onClick={() => (loggedIn ? onLogout?.() : onOpenAuth?.("login"))}
        >
          {loggedIn ? (
            <span className="grid h-full w-full place-items-center rounded-[inherit] bg-gradient-to-br from-accent to-cyanx">
              <UserRound className="h-5 w-5" />
            </span>
          ) : (
            <LogIn className="h-5 w-5" />
          )}
        </RailButton>
      </div>
    </nav>
  );
}
