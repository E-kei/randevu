import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

import { api, setApiToken, User } from "@/src/api";
import { storage } from "@/src/utils/storage";
import { queryClient } from "@/src/query-client";

const TOKEN_KEY = "auth_token";

type AuthCtx = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string, games: string[]) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const t = await storage.secureGet(TOKEN_KEY, null as string | null);
      if (t) {
        setApiToken(t);
        try {
          setUser(await api<User>("/auth/me"));
        } catch {
          setApiToken(null);
          await storage.secureRemove(TOKEN_KEY);
        }
      }
      setLoading(false);
    })();
  }, []);

  const finish = useCallback(async (res: { token: string; user: User }) => {
    setApiToken(res.token);
    await storage.secureSet(TOKEN_KEY, res.token);
    queryClient.clear();
    setUser(res.user);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      await finish(await api("/auth/login", { method: "POST", body: { email: email.trim(), password } }));
    },
    [finish],
  );

  const register = useCallback(
    async (username: string, email: string, password: string, games: string[]) => {
      await finish(await api("/auth/register", { method: "POST", body: { username: username.trim(), email: email.trim(), password, games } }));
    },
    [finish],
  );

  const logout = useCallback(async () => {
    setApiToken(null);
    await storage.secureRemove(TOKEN_KEY);
    queryClient.clear();
    setUser(null);
  }, []);

  return <Ctx.Provider value={{ user, loading, login, register, logout, setUser }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}
