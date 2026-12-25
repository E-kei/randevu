export const BACKEND_URL = typeof window !== "undefined" && window.location ? window.location.origin : process.env.EXPO_PUBLIC_BACKEND_URL;
// Permanent share link for a post: shows a rich preview in chats/social apps, then opens the post.
export const postShareUrl = (id: string) => `${BACKEND_URL}/api/p/${id}`;
export const profileShareUrl = (id: string) => `${BACKEND_URL}/api/u/${id}`;
export const inviteShareUrl = (code: string) => `${BACKEND_URL}/api/i/${code}`;

let token: string | null = null;
export const setApiToken = (t: string | null) => {
  token = t;
};
export const getApiToken = () => token;

export type Author = { id: string; username: string; avatar_color: string; avatar_path?: string | null; badge?: string | null; role?: string; verified?: boolean };
export type Lfg = { platform: string; rank: string; slots: number; mic: boolean; joined_count: number; is_joined: boolean; invite_code?: string };
export type Category = "general" | "forum" | "highlight" | "esports" | "news" | "lfg" | "help";
export type Activity = {
  id: string;
  type: "like" | "comment" | "follow" | "join" | "message" | "badge" | "moderation" | "creator";
  read: boolean;
  created_at: string;
  text: string;
  post_id: string | null;
  post_title: string | null;
  post_category: Category | null;
  actor: Author;
};
export type Message = { id: string; post_id: string; author_id: string; body: string; created_at: string; author: Author; emote_urls?: Record<string, string>; like_count?: number; liked?: boolean };
export type SquadChat = { messages: Message[]; members: Author[]; leader_id: string; title: string; logo_path?: string | null };
export type DmMessage = { id: string; thread_id: string; author_id: string; body: string; created_at: string; emote_urls?: Record<string, string> };
export type DmThread = { id: string; other: Author; last_message: { body: string; author_id: string; created_at: string }; updated_at: string; unread: boolean };
export type DmChat = { id: string; other: Author; messages: DmMessage[]; can_send: boolean };
export type Post = {
  id: string;
  emote_urls?: Record<string, string>;
  category: Category;
  title: string;
  body: string;
  game: string;
  media_path: string | null;
  media_type: "image" | "video" | null;
  video_url: string | null;
  lfg: Lfg | null;
  like_count: number;
  liked: boolean;
  comment_count: number;
  created_at: string;
  help_type: "guide" | "stuck" | null;
  solved: boolean;
  latest_comment: { body: string; username: string; created_at: string } | null;
  author: Author;
  squad_logo_path?: string | null;
  last_message?: Message | null;
};
export type User = {
  id: string;
  username: string;
  bio: string;
  avatar_color: string;
  games: string[];
  platforms: string[];
  role: string;
  created_at: string;
  followers: number;
  following: number;
  posts: number;
  is_following: boolean;
  verified: boolean;
  is_blocked: boolean;
  avatar_path: string | null;
  badges: string[];
  featured_badge: string | null;
  next_username_change_at?: string | null;
  creator_status?: "pending" | "approved" | "rejected" | null;
  ad_free?: boolean;
  banner_path?: string | null;
  news_topics?: string[];
  has_password?: boolean;
};
export type Comment = { id: string; post_id: string; body: string; created_at: string; author: Author; emote_urls?: Record<string, string>; like_count?: number; liked?: boolean };
export type NewsItem = { id: string; title: string; summary: string; link: string; image: string | null; source: string; published_at: string; topic?: string };
export type StoreBadge = {
  id: string; label: string; icon: string; color: string; price: number; lookup_key: string; owned: boolean; permanent?: boolean; interval?: "month";
  subscription?: { status: string; renews_at: string | null; cancel_at_period_end: boolean } | null;
};

let onAuthRequired: (() => void) | null = null;
export const setAuthRequiredHandler = (fn: (() => void) | null) => {
  onAuthRequired = fn;
};

// Ask a signed-out visitor to sign in before they start an action (e.g. typing a reply).
export const requireLogin = (): boolean => {
  if (token) return true;
  onAuthRequired?.();
  return false;
};

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? "GET";
  // Signed-out website visitors: block write actions up front and prompt them to sign in.
  if (!token && method !== "GET" && !path.startsWith("/auth/")) {
    onAuthRequired?.();
    const err = new Error("Sign in to do that") as Error & { status?: number };
    err.status = 401;
    throw err;
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BACKEND_URL}/api${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = (data as any)?.detail;
    const err = new Error(typeof d === "string" ? d : Array.isArray(d) ? d[0]?.msg ?? "Request failed" : `Request failed (${res.status})`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

// Web: fetch a file with the session and save it to the device.
export async function downloadFile(path: string, filename: string): Promise<void> {
  const res = await fetch(`${BACKEND_URL}/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const d = (await res.json().catch(() => ({})))?.detail;
    throw new Error(typeof d === "string" ? d : "Download failed");
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const mediaUrl = (path: string) => `${BACKEND_URL}/api/files/${path}?token=${token ?? ""}`;
