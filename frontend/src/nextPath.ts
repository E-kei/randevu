// Where to send a player after they sign in (kept across the Google redirect).
const KEY = "randevu_next";

export function safeNext(v: unknown): string | null {
  const s = Array.isArray(v) ? v[0] : v;
  if (typeof s !== "string" || !s.startsWith("/") || s.startsWith("//") || s.startsWith("/login")) return null;
  return s;
}

export function saveNext(v: string | null) {
  try {
    if (v) window.sessionStorage.setItem(KEY, v);
  } catch {}
}

export function takeNext(): string | null {
  try {
    const v = safeNext(window.sessionStorage.getItem(KEY));
    window.sessionStorage.removeItem(KEY);
    return v;
  } catch {
    return null;
  }
}

export function currentPath(): string {
  try {
    return `${window.location.pathname}${window.location.search}`;
  } catch {
    return "/";
  }
}
