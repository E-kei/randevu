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

// Screens a signed-out visitor may browse; everything else (inbox, settings, posting, buying) requires sign-in.
export const PUBLIC_PATHS = ["/", "/forum", "/clips", "/arena", "/search", "/squads", "/lfg", "/help", "/store", "/login", "/forgot-password"];
const PUBLIC_PREFIXES = ["/post/", "/user/", "/game/", "/invite/", "/shop/", "/listing/"];
export const isAuthOnlyPath = (p: string) => !PUBLIC_PATHS.includes(p) && !PUBLIC_PREFIXES.some((x) => p.startsWith(x));

// Screens that render full-bleed (no sidebar) on desktop.
export const BARE_PATHS = ["/login", "/forgot-password"];
