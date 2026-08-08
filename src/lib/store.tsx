import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AdminMe, HealthInfo, UserMe } from "./types";
import { adminMe, getGuestId, getHealth, userMe } from "./api";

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
  user: UserMe | null;
  isLoggedIn: boolean;
  refreshUser: () => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [admin, setAdmin] = useState<AdminMe | null>(null);
  const [user, setUser] = useState<UserMe | null>(null);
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
        const h = await getHealth();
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

  const refreshUser = useCallback(() => {
    userMe()
      .then((me) => setUser(me && me.username ? me : null))
      .catch(() => setUser(null));
  }, []);

  useEffect(() => {
    refreshAdmin();
    refreshUser();
  }, [refreshAdmin, refreshUser]);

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
      user,
      isLoggedIn: Boolean(user),
      refreshUser,
    }),
    [health, backendActive, name, setName, admin, refreshAdmin, user, refreshUser]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used within AppProvider");
  return v;
}
