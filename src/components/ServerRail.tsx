import { Link } from "react-router-dom";
import { Compass, LogIn, LogOut, Plus, ShieldCheck, UserRound } from "lucide-react";
import type { ServerInfo } from "../lib/types";
import { initials } from "../lib/format";

interface Props {
  servers: ServerInfo[];
  activeServerId: number | null;
  onSelect: (id: number) => void;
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
  green,
}: {
  label: string;
  active?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
  to?: string;
  green?: boolean;
}) {
  const pill = active ? (
    <span className="absolute -left-[15px] h-10 w-1 rounded-full bg-white" />
  ) : (
    <span className="absolute -left-[15px] h-2 w-1 scale-y-0 rounded-full bg-white transition-all group-hover:scale-y-100" />
  );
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
          className={`grid h-12 w-12 place-items-center rounded-full text-[15px] font-bold text-white transition-all duration-150 group-hover:rounded-[16px] ${
            active
              ? "bg-accent shadow-lg shadow-black/30"
              : green
                ? "bg-panel2 text-online hover:bg-online"
                : "bg-panel2 hover:bg-accent"
          }`}
        >
          {inner}
        </Link>
      ) : (
        <button
          onClick={onClick}
          title={label}
          className={`grid h-12 w-12 place-items-center rounded-full text-[15px] font-bold text-white transition-all duration-150 group-hover:rounded-[16px] ${
            active
              ? "bg-accent shadow-lg shadow-black/30"
              : green
                ? "bg-panel2 text-online hover:bg-online"
                : "bg-panel2 hover:bg-accent"
          }`}
        >
          {inner}
        </button>
      )}
      <span className="pointer-events-none absolute left-[130%] z-50 whitespace-nowrap rounded-[4px] bg-[#111214] px-3 py-1.5 text-sm font-semibold text-[#dbdee1] opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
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
    <nav className="hidden w-[72px] shrink-0 flex-col items-center gap-2 bg-rail py-3 lg:flex">
      <RailButton label="Nefonym" to="/" active={true}>
        <span className="text-lg font-bold">N</span>
      </RailButton>

      <div className="my-1 h-8 w-px bg-[#35373c]" />

      {/* browse the public directory */}
      <RailButton label="Browse public servers" onClick={onBrowsePublic} green>
        <Compass className="h-6 w-6" />
      </RailButton>

      {/* create your own server (needs an account) */}
      <RailButton
        label={loggedIn ? "Create a server" : "Create a server (needs account)"}
        onClick={() => (loggedIn ? onCreateServer?.() : onOpenAuth?.("register"))}
      >
        <Plus className="h-6 w-6" />
      </RailButton>

      <div className="my-1 h-8 w-px bg-[#35373c]" />

      <div className="flex flex-col items-center gap-2 overflow-y-auto px-2">
        {servers.map((s) => (
          <RailButton key={s.id} label={s.name} active={s.id === activeServerId} onClick={() => onSelect(s.id)}>
            <span className="grid h-full w-full place-items-center overflow-hidden rounded-[inherit]">
              {initials(s.name).slice(0, 2)}
            </span>
          </RailButton>
        ))}
      </div>

      {isAdmin && (
        <RailButton label="Create a server (admin)" to="/admin" green>
          <Plus className="h-6 w-6" />
        </RailButton>
      )}

      <div className="mt-auto flex flex-col items-center gap-2">
        <RailButton
          label={loggedIn ? `Log out (${username})` : "Log in / Sign up"}
          onClick={() => (loggedIn ? onLogout?.() : onOpenAuth?.("login"))}
        >
          {loggedIn ? (
            <span className="grid h-full w-full place-items-center rounded-[inherit] bg-accent">
              <UserRound className="h-5 w-5" />
            </span>
          ) : (
            <LogIn className="h-5 w-5" />
          )}
        </RailButton>
        <RailButton label={isAdmin ? "Admin console" : "Admin login"} to="/admin">
          <ShieldCheck className="h-5 w-5" />
        </RailButton>
      </div>
    </nav>
  );
}
