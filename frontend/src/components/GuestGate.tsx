import React, { useEffect } from "react";
import { usePathname, useRouter } from "expo-router";

import { setAuthRequiredHandler } from "@/src/api";
import { useAuth } from "@/src/auth";
import { isAuthOnlyPath, isWeb } from "@/src/responsive";
import { useToast } from "@/src/toast";
import { currentPath, safeNext } from "@/src/nextPath";

// Website visitors can browse while signed out. Any action that needs an account
// (like, reply, follow, join, post) sends them to sign in instead of failing silently.
export function GuestGate() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading } = useAuth();
  const toast = useToast();

  useEffect(() => {
    setAuthRequiredHandler(() => {
      toast("Sign in to join the conversation", {
        type: "info",
        action: { label: "Sign in", onPress: () => router.push({ pathname: "/login", params: { next: currentPath() } }) },
      });
    });
    return () => setAuthRequiredHandler(null);
  }, [router, toast]);

  useEffect(() => {
    if (isWeb && !loading && !user && isAuthOnlyPath(pathname)) {
      const next = safeNext(currentPath());
      router.replace(next && next !== "/" ? { pathname: "/login", params: { next } } : "/login");
    }
  }, [loading, user, pathname, router]);

  return null;
}
