/** Session gate: no valid token → login page; otherwise load `/auth/me` and provide it. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, unwrap } from "@/api/client";
import { qk } from "@/api/queries";
import type { Me } from "@/api/types";
import { Loading } from "@/components/ui";
import { LoginPage } from "@/pages/LoginPage";
import { permissionsFor, type Permissions } from "./permissions";
import { onSessionChange, readSession, writeSession } from "./token";

interface Auth {
  me: Me;
  can: Permissions;
  logout(): void;
}

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [hasSession, setHasSession] = useState(() => readSession() !== null);
  const queryClient = useQueryClient();

  useEffect(
    () =>
      onSessionChange((session) => {
        setHasSession(session !== null);
        if (!session) queryClient.clear();
      }),
    [queryClient],
  );

  // Log out shortly before the token expires instead of failing requests.
  useEffect(() => {
    const session = readSession();
    if (!session) return;
    const timer = setTimeout(() => writeSession(null), Math.max(0, session.expiresAt - Date.now() - 5_000));
    return () => clearTimeout(timer);
  }, [hasSession]);

  const me = useQuery({
    queryKey: qk.me,
    queryFn: () => unwrap(api.GET("/admin/v1/auth/me")),
    enabled: hasSession,
    staleTime: Infinity,
  });

  const value = useMemo<Auth | null>(
    () => (me.data ? { me: me.data, can: permissionsFor(me.data), logout: () => writeSession(null) } : null),
    [me.data],
  );

  if (!hasSession) return <LoginPage />;
  if (!value) return <Loading label="Signing in…" />;
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside AuthProvider");
  return ctx;
}
