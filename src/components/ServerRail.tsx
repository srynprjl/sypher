import { Link } from "react-router-dom";
import { Fingerprint, Plus, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import type { ServerInfo } from "../lib/types";
import { initials } from "../lib/format";

interface Props {
  servers: ServerInfo[];
  activeServerId: number | null;
  onSelect: (id: number) => void;
  isAdmin: boolean;
}

function RailButton({
  label,
  active,
  onClick,
  children,
  to,
}: {
  label: string;
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
  to?: string;
}) {
  const cls = `group relative flex h-12 w-12 items-center justify-center rounded-3xl text-sm font-bold transition-all duration-200 hover:rounded-2xl ${
    active ? "rounded-2xl bg-gradient-to-br from-accent to-acc2 text-base shadow-lg shadow-accent/30" : "bg-panel2 text-dim hover:text-ink hover:bg-edge"
  }`;
  const indicator = active ? (
    <span className="absolute -left-3 h-8 w-1 rounded-full bg-accent" />
  ) : (
    <span className="absolute -left-3 h-2 w-1 scale-y-0 rounded-full bg-accent transition-transform group-hover:scale-y-100" />
  );
  const inner = (
    <>
      {indicator}
      {children}
    </>
  );
  return (
    <div className="relative">
      {to ? (
        <Link to={to} className={cls}>
          {inner}
        </Link>
      ) : (
        <button onClick={onClick} className={cls} title={label}>
          {inner}
        </button>
      )}
      <span className="pointer-events-none absolute left-[120%] top-1/2 z-50 -translate-y-1/2 whitespace-nowrap rounded-lg bg-base px-2.5 py-1.5 text-xs font-semibold text-ink opacity-0 shadow-xl ring-1 ring-edge transition-opacity group-hover:opacity-100">
        {label}
      </span>
    </div>
  );
}

export default function ServerRail({ servers, activeServerId, onSelect, isAdmin }: Props) {
  return (
    <nav className="flex w-[76px] shrink-0 flex-col items-center gap-2 border-r border-edge/60 bg-base/70 py-3">
      <RailButton label="Nefonym home" to="/">
        <span className="text-lg font-black">N</span>
      </RailButton>

      <div className="my-1 h-px w-8 bg-edge" />

      <div className="flex flex-col items-center gap-2 overflow-y-auto px-2">
        {servers.map((s) => {
          const active = s.id === activeServerId;
          return (
            <RailButton key={s.id} label={s.name} active={active} onClick={() => onSelect(s.id)}>
              <span
                className="grid h-full w-full place-items-center overflow-hidden rounded-[inherit]"
                style={{ background: `linear-gradient(135deg, ${s.icon_color}, #2dd4bf)` }}
              >
                {initials(s.name).slice(0, 2)}
              </span>
            </RailButton>
          );
        })}
      </div>

      {isAdmin && (
        <RailButton label="Create a server (admin)" to="/admin">
          <Plus className="h-5 w-5" />
        </RailButton>
      )}

      <div className="mt-auto flex flex-col items-center gap-2">
        <RailButton label="Your footprint" to="/me">
          <Fingerprint className="h-5 w-5" />
        </RailButton>
        <RailButton label={isAdmin ? "Admin console" : "Admin login"} to="/admin">
          <ShieldCheck className="h-5 w-5" />
        </RailButton>
      </div>
    </nav>
  );
}
