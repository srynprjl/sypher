import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AdminMe, HealthInfo } from "./types";
import { adminMe, getGuestId } from "./api";

const NAME_KEY = "nefonym_name";

interface AppState {
  health: HealthInfo | null;
  backendActive: boolean;
  guestId: string;
  name: string;
  setName: (n: string) => void;
  admin: AdminMe | null;
  isAdmin: boolean;
  refreshAdmin: () => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [admin, setAdmin] = useState<AdminMe | null>(null);
  const [name, setNameState] = useState<string>(() => {
    try {
      return localStorage.getItem(NAME_KEY) || "";
    } catch {
      return "";
    }
  });

  const backendActive = Boolean(health?.ok);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const h = await fetch("/api/health").then((r) => r.json());
        if (!cancelled) setHealth(h);
      } catch {
        if (!cancelled) setHealth(null);
      }
    };
    poll();
    const t = setInterval(poll, 8000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  const refreshAdmin = useCallback(() => {
    adminMe()
      .then((me) => setAdmin(me && me.username ? me : null))
      .catch(() => setAdmin(null));
  }, []);

  useEffect(() => {
    refreshAdmin();
  }, [refreshAdmin]);

  const setName = useCallback((n: string) => {
    setNameState(n);
    try {
      localStorage.setItem(NAME_KEY, n);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo<AppState>(
    () => ({
      health,
      backendActive,
      guestId: getGuestId(),
      name,
      setName,
      admin,
      isAdmin: Boolean(admin),
      refreshAdmin,
    }),
    [health, backendActive, name, setName, admin, refreshAdmin]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used within AppProvider");
  return v;
}
