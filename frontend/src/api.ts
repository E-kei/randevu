export const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

let token: string | null = null;
export const setApiToken = (t: string | null) => {
  token = t;
};
export const getApiToken = () => token;

export type Author = { id: string; username: string; avatar_color: string; role?: string };
export type Lfg = { platform: string; rank: string; slots: number; mic: boolean; joined_count: number; is_joined: boolean };
export type Category = "general" | "forum" | "highlight" | "esports" | "news" | "lfg";
export type Post = {
  id: string;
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
  author: Author;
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
};
export type Comment = { id: string; post_id: string; body: string; created_at: string; author: Author };
export type NewsItem = { id: string; title: string; summary: string; link: string; image: string | null; source: string; published_at: string };

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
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
    throw new Error(typeof d === "string" ? d : Array.isArray(d) ? d[0]?.msg ?? "Request failed" : `Request failed (${res.status})`);
  }
  return data as T;
}

export const mediaUrl = (path: string) => `${BACKEND_URL}/api/files/${path}?token=${token ?? ""}`;
