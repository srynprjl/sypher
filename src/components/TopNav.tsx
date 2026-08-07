import { Link } from "react-router-dom";
import { Fingerprint, ShieldCheck, Wifi, WifiOff } from "lucide-react";
import { useApp } from "../lib/store";
import { useSocketStatus } from "../lib/socket";

export default function TopNav() {
  const { backendActive, health, isAdmin, admin } = useApp();
  const wsStatus = useSocketStatus();

  const wsOk = wsStatus === "open";
  const statusColor = !backendActive
    ? "bg-red-500/10 text-red-400 border-red-500/30"
    : wsOk
      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
      : "bg-amber-500/10 text-amber-400 border-amber-500/30";
  const statusLabel = !backendActive
    ? "Backend inactive"
    : wsOk
      ? "Online"
      : "Connecting…";

  return (
    <header className="z-30 flex h-14 shrink-0 items-center gap-3 border-b border-edge/60 bg-panel/70 px-4 backdrop-blur">
      <Link to="/" className="group flex items-center gap-2.5">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-accent to-acc2 font-extrabold text-base shadow-lg shadow-accent/20 transition-transform group-hover:scale-105">
          N
        </span>
        <span className="leading-tight">
          <span className="block text-[15px] font-extrabold tracking-tight">
            Nefonym<span className="grad-text">.</span>
          </span>
          <span className="block text-[11px] font-medium text-faint">the anonymous club</span>
        </span>
      </Link>

      <div className="mx-2 hidden h-6 w-px bg-edge sm:block" />

      <div className="hidden items-center gap-2 text-xs text-dim md:flex">
        <span className="pill">
          {health?.db === "memory" ? "demo store" : "postgres"}
        </span>
        <span className="hidden lg:inline">no account needed · say it anonymously</span>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <span className={`pill hidden sm:inline-flex ${statusColor}`}>
          {backendActive && wsOk ? (
            <Wifi className="h-3 w-3" />
          ) : (
            <WifiOff className="h-3 w-3" />
          )}
          {statusLabel}
        </span>
        <Link to="/me" className="btn-ghost">
          <Fingerprint className="h-4 w-4" />
          <span className="hidden sm:inline">Your footprint</span>
        </Link>
        <Link to="/admin" className="btn-ghost">
          <ShieldCheck className={`h-4 w-4 ${isAdmin ? "text-accent" : ""}`} />
          <span className="hidden sm:inline">{admin ? `Admin · ${admin.username}` : "Admin"}</span>
        </Link>
      </div>
    </header>
  );
}
