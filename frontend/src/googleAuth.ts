import { Platform } from "react-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

// Emergent-managed Google sign-in. The one-time session_id is exchanged by our backend (POST /api/auth/session).
WebBrowser.maybeCompleteAuthSession();

const AUTH_HOST = "https://auth.emergentagent.com/";
const SID_RE = /[?#&]session_id=([^&#]+)/;

export const extractSessionId = (url?: string | null) => {
  const m = url ? url.match(SID_RE) : null;
  return m ? decodeURIComponent(m[1]) : null;
};

// Website: session_id comes back on the page URL after the redirect.
export function readWebSessionId(): string | null {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  return extractSessionId(window.location.hash) ?? extractSessionId(window.location.search);
}

export function cleanWebSessionId() {
  if (Platform.OS !== "web" || typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.delete("session_id");
  const hash = url.hash.replace(/^#/, "").split("&").filter((p) => p && !p.startsWith("session_id=")).join("&");
  url.hash = hash ? `#${hash}` : "";
  window.history.replaceState(window.history.state, "", url.toString());
}

// Opens Google sign-in. Web navigates away (returns null); phones return the session_id or null if cancelled.
export async function startGoogleSignIn(): Promise<string | null> {
  if (Platform.OS === "web") {
    const redirect = `${window.location.origin}/login`;
    window.location.href = `${AUTH_HOST}?redirect=${encodeURIComponent(redirect)}`;
    return null;
  }
  const redirect = Linking.createURL("");
  let captured: string | null = null;
  const sub = Linking.addEventListener("url", ({ url }) => {
    captured = extractSessionId(url) ?? captured;
  });
  try {
    const res = await WebBrowser.openAuthSessionAsync(`${AUTH_HOST}?redirect=${encodeURIComponent(redirect)}`, redirect);
    const fromResult = res.type === "success" ? extractSessionId(res.url) : null;
    if (fromResult) return fromResult;
    if (captured) return captured;
    return extractSessionId(await Linking.getInitialURL());
  } finally {
    sub.remove();
  }
}
