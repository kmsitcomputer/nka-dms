import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ApiError, cacheCurrentUser, clearCachedCurrentUser, getCachedCurrentUser, getCurrentUser, getToken, type UserContext } from "../api";

export type SessionRefreshResult = "authenticated" | "password-change-required" | "signed-out";

const SessionCtx = createContext<{ user: UserContext | null; loading: boolean; mustChangePassword: boolean; refresh: () => Promise<SessionRefreshResult> }>({
  user: null,
  loading: true,
  mustChangePassword: false,
  refresh: async () => "signed-out",
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [mustChangePassword, setMustChangePassword] = useState(false);

  async function refresh(): Promise<SessionRefreshResult> {
    const token = await getToken();
    if (!token) {
      setUser(null);
      setMustChangePassword(false);
      return "signed-out";
    }
    try {
      const current = await getCurrentUser();
      await cacheCurrentUser(current);
      setUser(current);
      setMustChangePassword(false);
      return "authenticated";
    } catch (error) {
      if (error instanceof ApiError && error.code === "PASSWORD_CHANGE_REQUIRED") {
        await clearCachedCurrentUser();
        setUser(null);
        setMustChangePassword(true);
        return "password-change-required";
      }
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        await clearCachedCurrentUser();
        setUser(null);
        setMustChangePassword(false);
        return "signed-out";
      }
      // Keep the last authenticated role available during an outage so offline
      // screens remain reachable; explicit logout or an expired token clears it.
      setUser(await getCachedCurrentUser());
      setMustChangePassword(false);
      return "authenticated";
    }
  }

  useEffect(() => {
    void refresh().finally(() => setLoading(false));
  }, []);

  return <SessionCtx.Provider value={{ user, loading, mustChangePassword, refresh }}>{children}</SessionCtx.Provider>;
}

export function useSession() {
  return useContext(SessionCtx);
}
