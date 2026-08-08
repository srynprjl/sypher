// Global app state, now backed by TanStack Query:
//   - health  → useHealthQuery (polled by the query's refetchInterval)
//   - user    → useMeQuery (invalidated on login/logout)
// The context exposes the same shape as before so components didn't have to
// change; the data simply flows through the shared query cache now.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { HealthInfo, UserMe } from "./types";
import { getGuestId } from "./api";
import { queryClient } from "./query";
import { useHealthQuery, useMeQuery } from "./hooks";

const NAME_KEY = "sypher_name";

interface AppState {
  health: HealthInfo | null;
  backendActive: boolean;
  guestId: string;
  name: string;
  setName: (n: string) => void;
  user: UserMe | null;
  isLoggedIn: boolean;
  isAdmin: boolean;
  refreshUser: () => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const healthQuery = useHealthQuery();
  const meQuery = useMeQuery();
  const [name, setNameState] = useState<string>(() => {
    try {
      return localStorage.getItem(NAME_KEY) || "";
    } catch {
      return "";
    }
  });

  const health = healthQuery.data ?? null;
  const backendActive = Boolean(health?.ok);
  const user = meQuery.data ?? null;
  const isLoggedIn = Boolean(user && user.username);
  const isAdmin = user?.role === "admin";

  // "Am I logged in?" re-check on demand (after auth mutations).
  const refreshUser = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["me"] });
  }, []);

  const setName = useCallback((n: string) => {
    setNameState(n);
    try {
      localStorage.setItem(NAME_KEY, n);
    } catch {
      /* ignore */
    }
  }, []);

  // If a stored name exists but the me query hasn't loaded yet, keep name as-is.
  useEffect(() => {
    if (!meQuery.isFetched) return;
    // Logged-in users always present as their account username.
    if (meQuery.data?.username) setNameState(meQuery.data.username);
  }, [meQuery.isFetched, meQuery.data]);

  const value = useMemo<AppState>(
    () => ({
      health,
      backendActive,
      guestId: getGuestId(),
      name,
      setName,
      user,
      isLoggedIn,
      isAdmin,
      refreshUser,
    }),
    [health, backendActive, name, setName, user, isLoggedIn, isAdmin, refreshUser]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used within AppProvider");
  return v;
}
