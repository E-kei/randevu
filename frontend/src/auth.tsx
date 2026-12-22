import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Platform } from "react-native";
import * as Linking from "expo-linking";

import { api, getApiToken, setApiToken, User } from "@/src/api";
import { reportConversion } from "@/src/googleAds";
import { storage } from "@/src/utils/storage";
import { queryClient } from "@/src/query-client";
import { cleanWebSessionId, extractSessionId, readWebSessionId, startGoogleSignIn } from "@/src/googleAuth";

// session_ids already sent to the backend (a deep link can surface the same one twice)
const sentSessionIds = new Set<string>();

const TOKEN_KEY = "auth_token";

type AuthCtx = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string, games: string[], avatarColor?: string | null) => Promise<void>;
  logout: () => Promise<void>;
  googleSignIn: () => Promise<void>;
  setUser: (u: User) => void;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const exchange = useCallback(async (sid: string) => {
    if (sentSessionIds.has(sid)) return false;
    sentSessionIds.add(sid);
    const res = await api<{ token: string; user: User; created?: boolean }>("/auth/session", { method: "POST", body: { session_id: sid } });
    if (res.created) reportConversion("SIGNUP");
    setApiToken(res.token);
    await storage.secureSet(TOKEN_KEY, res.token);
    queryClient.clear();
    setUser(res.user);
    return true;
  }, []);

  useEffect(() => {
    (async () => {
      try {
        // Returning from Google sign-in: handle the session_id before any stored token.
        const sid = readWebSessionId() ?? (Platform.OS !== "web" ? extractSessionId(await Linking.getInitialURL()) : null);
        if (sid) {
          try {
            if (await exchange(sid)) {
              cleanWebSessionId();
              return;
            }
          } catch {
            cleanWebSessionId();
          }
        }
        const t = await storage.secureGet(TOKEN_KEY, null as string | null);
        if (t) {
          setApiToken(t);
          // Applies the result only if this is still the active login (user may have signed in/out meanwhile).
          const restore = api<User>("/auth/me")
            .then((me) => {
              if (getApiToken() === t) setUser(me);
            })
            .catch(async (e: any) => {
              if (getApiToken() === t && (e?.status === 401 || e?.status === 404)) {
                setApiToken(null);
                await storage.secureRemove(TOKEN_KEY);
              }
            });
          // A slow server must not hold the app on the spinner: stop waiting after 8s, the restore still finishes.
          await Promise.race([restore, new Promise((r) => setTimeout(r, 8000))]);
        }
      } catch {
        // never leave the app stuck on the loading screen
      } finally {
        setLoading(false);
      }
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
    async (username: string, email: string, password: string, games: string[], avatarColor?: string | null) => {
      await finish(await api("/auth/register", { method: "POST", body: { username: username.trim(), email: email.trim(), password, games, avatar_color: avatarColor ?? undefined } }));
      reportConversion("SIGNUP");
    },
    [finish],
  );

  // Phones: a deep link carrying session_id may arrive while the app is open.
  useEffect(() => {
    if (Platform.OS === "web") return;
    const sub = Linking.addEventListener("url", ({ url }) => {
      const sid = extractSessionId(url);
      if (sid) exchange(sid).catch(() => {});
    });
    return () => sub.remove();
  }, [exchange]);

  const googleSignIn = useCallback(async () => {
    const sid = await startGoogleSignIn();
    if (sid) await exchange(sid);
  }, [exchange]);

  const logout = useCallback(async () => {
    setApiToken(null);
    await storage.secureRemove(TOKEN_KEY);
    queryClient.clear();
    setUser(null);
  }, []);

  return <Ctx.Provider value={{ user, loading, login, register, logout, setUser, googleSignIn }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}
