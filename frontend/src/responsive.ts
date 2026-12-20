import { Platform, useWindowDimensions } from "react-native";

export const isWeb = Platform.OS === "web";

// Breakpoints for the website (www.randevu.com). Phones and m.randevu.com keep the app layout.
export const DESKTOP_MIN = 1024;
export const WIDE_MIN = 1280;

export function useLayout() {
  const { width } = useWindowDimensions();
  const desktop = isWeb && width >= DESKTOP_MIN;
  return { desktop, wide: desktop && width >= WIDE_MIN, width };
}

// Screens a visitor must be signed in to open on the website.
export const AUTH_ONLY = ["/compose", "/activity", "/squads", "/settings", "/edit-profile", "/squad/", "/reports", "/verify", "/invite/"];
export const isAuthOnlyPath = (p: string) => AUTH_ONLY.some((a) => (a.endsWith("/") ? p.startsWith(a) : p === a));

// Screens that render full-bleed (no sidebar) on desktop.
export const BARE_PATHS = ["/login", "/forgot-password"];
