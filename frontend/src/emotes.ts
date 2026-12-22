import { BACKEND_URL } from "@/src/api";

export type Emote = { id: string; shortcode: string; pack_id: string; animated: boolean; locked: boolean; url: string | null; pack_name?: string };
export type EmotePack = {
  id: string; name: string; description: string; category: string; pricing_type: "one_time" | "free"; price_cents: number; currency: string;
  status: "draft" | "published" | "unlisted" | "removed"; available_until: string | null; on_sale: boolean; cover_url: string | null;
  emote_count: number; sales_count: number; owned: boolean; is_mine: boolean; created_at: string;
  creator: { id: string; username: string; avatar_color: string; avatar_path?: string | null; badge?: string | null };
  emotes?: Emote[]; cover_emote_id?: string | null;
};
export type LibraryPack = { id: string; name: string; category: string; creator_id: string; emotes: Emote[] };
export type EmoteUrls = Record<string, string> | undefined;

export const EMOTE_CATEGORIES = ["Hype", "Funny", "Love", "Sad", "Rage", "GG", "Memes", "Animals", "Other"];
export const emoteSrc = (url: string) => `${BACKEND_URL}${url}`;
export const packPrice = (p: { pricing_type: string; price_cents: number }) => (p.pricing_type === "free" || p.price_cents === 0 ? "Free" : `$${(p.price_cents / 100).toFixed(2)}`);

const RECENT_KEY = "randevu_recent_emotes";

export function recentEmoteIds(): string[] {
  try {
    return JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]");
  } catch {
    return [];
  }
}

export function pushRecentEmote(id: string) {
  try {
    const next = [id, ...recentEmoteIds().filter((x) => x !== id)].slice(0, 24);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {}
}
