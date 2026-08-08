// TopBar — the app's floating glass header. Brand, server/channel breadcrumb,
// presence and the account menu (shadcn DropdownMenu). Replaces the old
// vertical icon rail: navigation now lives up top, not in a Discord-style rail.
import { Link } from "@tanstack/react-router";
import { BookOpen, ChevronRight, Compass, LogIn, LogOut, Menu, MessageSquare, Plus, Settings, ShieldCheck, UserRound } from "lucide-react";
import { useApp } from "../lib/store";
import { initials } from "../lib/format";
import { Avatar, AvatarFallback } from "./ui/avatar";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { Separator } from "./ui/separator";

interface Props {
  serverName?: string;
  channelName?: string;
  presence: number;
  connected: boolean;
  backendActive: boolean;
  onOpenChannels?: () => void;
  onBrowsePublic?: () => void;
  onCreateServer?: () => void;
  onOpenAuth?: (mode: "login" | "register") => void;
  onLogout?: () => void;
  onOpenDms?: () => void;
  dmUnread?: number;
}

export default function TopBar({
  serverName,
  channelName,
  presence,
  connected,
  backendActive,
  onOpenChannels,
  onBrowsePublic,
  onCreateServer,
  onOpenAuth,
  onLogout,
  onOpenDms,
  dmUnread = 0,
}: Props) {
  const { user, isLoggedIn, isAdmin, name } = useApp();
  const displayName = user?.username || name || "Anon";
  const statusDot = !backendActive ? "bg-danger" : connected ? "bg-online" : "bg-gold";

  return (
    <header className="panel-glass flex h-12 shrink-0 items-center gap-2 px-3 sm:px-4">
      {/* mobile: open the channel drawer */}
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        onClick={onOpenChannels}
        aria-label="Channels"
      >
        <Menu className="h-5 w-5" />
      </Button>

      {/* brand */}
      <Link to="/" className="flex shrink-0 items-center gap-2.5" title="Sypher home">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-accent text-sm font-black text-white">S</span>
        <span className="font-display hidden text-base font-bold tracking-tight text-ink sm:block">
          Sypher<span className="font-brand italic text-accent">+</span>
        </span>
      </Link>

      <Separator orientation="vertical" className="hidden h-6 md:block" />

      {/* breadcrumb */}
      <div className="flex min-w-0 items-center gap-1.5 text-sm">
        <span className="max-w-[34vw] truncate font-semibold text-ink sm:max-w-[26vw]">{serverName || "Sypher"}</span>
        {channelName && (
          <>
            <ChevronRight className="h-4 w-4 shrink-0 text-faint" />
            <span className="truncate text-dim"># {channelName}</span>
          </>
        )}
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-2">
        {/* presence */}
        <span className="pill hidden items-center gap-1.5 sm:inline-flex" title="People in this channel">
          <span className={`h-2 w-2 rounded-full ${statusDot}`} />
          {presence}
        </span>

        {/* browse the public directory */}
        <Button variant="ghost" size="icon" onClick={onBrowsePublic} title="Browse public servers" aria-label="Browse public servers">
          <Compass className="h-5 w-5" />
        </Button>

        {/* direct messages (logged-in users) */}
        <Button variant="ghost" size="icon" onClick={onOpenDms} title="Direct messages" aria-label="Direct messages" className="relative">
          <MessageSquare className="h-5 w-5" />
          {dmUnread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[9px] font-bold text-white">
              {dmUnread > 9 ? "9+" : dmUnread}
            </span>
          )}
        </Button>

        {/* direct login — one tap, no menu (guests) */}
        {!isLoggedIn && (
          <Button onClick={() => onOpenAuth?.("login")} size="sm">
            <LogIn className="h-4 w-4" /> Log in
          </Button>
        )}

        {/* account menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-edge/70 bg-panel2/70 transition hover:border-accent/50"
              aria-label="Account menu"
            >
              <Avatar className="h-7 w-7">
                <AvatarFallback className="text-[10px]">{initials(displayName)}</AvatarFallback>
              </Avatar>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {isLoggedIn ? (
              <>
                <DropdownMenuLabel className="flex flex-col gap-0.5">
                  <span className="truncate text-sm font-semibold text-ink">@{user!.username}</span>
                  <span className="text-[10px] font-normal normal-case tracking-normal text-faint">
                    {user!.role === "admin" ? "admin" : "member"} · signed in
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {isAdmin && (
                  <DropdownMenuItem asChild>
                    <Link to="/admin">
                      <ShieldCheck className="text-accent" /> Admin console
                    </Link>
                  </DropdownMenuItem>
                )}
              </>
            ) : (
              <DropdownMenuLabel>You're a guest</DropdownMenuLabel>
            )}

            {/* onSelect (not onClick) — Radix fires it reliably on touch devices */}
            <DropdownMenuItem onSelect={onBrowsePublic}>
              <Compass className="text-accent" /> Browse public servers
            </DropdownMenuItem>

            {!isLoggedIn && (
              <DropdownMenuItem onSelect={() => onOpenAuth?.("register")}>
                <UserRound className="text-accent" /> Log in / Sign up
              </DropdownMenuItem>
            )}

            {isLoggedIn && (
              <DropdownMenuItem onSelect={onLogout} className="text-danger focus:text-danger">
                <LogOut /> Log out
              </DropdownMenuItem>
            )}

            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/settings">
                <Settings className="text-faint" /> Settings (theme & fonts)
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link to="/docs">
                <BookOpen className="text-faint" /> Developer docs
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onCreateServer}>
              <Plus className="text-faint" /> Create a server
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
