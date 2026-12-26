import { BACKEND_URL, getApiToken, Post, User, Author } from "@/src/api";

export type HubLink = { label: string; url: string };
export type HubProject = { title: string; description: string; image_path: string | null; url: string };
export type HubProfile = {
  layout: "showcase" | "shop" | "classic";
  headline: string;
  about: string;
  category: string;
  accent_color: string;
  links: HubLink[];
  projects: HubProject[];
  featured_post_ids: string[];
  contributions: string;
};
export type ListingKind = "digital" | "service" | "physical";
export type Listing = {
  id: string;
  creator_id: string;
  kind: ListingKind;
  title: string;
  description: string;
  images: string[];
  price_cents: number;
  checkout: "randevu" | "external";
  external_url: string;
  availability: "available" | "sold_out" | "hidden";
  stock: number | null;
  sold_out: boolean;
  has_file: boolean;
  delivery_note?: string;
  created_at: string;
  creator?: Author;
  purchased?: boolean;
  // dashboard only
  views?: number;
  sales?: number;
  revenue_cents?: number;
  file_id?: string | null;
  file?: { id: string; filename: string; size: number } | null;
};
export type Hub = { is_creator: boolean; profile?: HubProfile; listings?: Listing[]; featured_posts?: Post[] };
export type Order = { id: string; listing_id: string; title: string; kind: ListingKind; amount_cents: number; created_at: string; has_file: boolean; creator: Author; shipping?: any };
export type Sales = {
  totals: { orders: number; gross_cents: number; earned_cents: number; pending_cents: number; paid_cents: number; orders_30d: number; earned_30d_cents: number; views: number };
  daily: { day: string; earned_cents: number }[];
  orders: (Omit<Order, "has_file" | "creator"> & { creator_cents: number; buyer: Author; shipping: { name?: string; address?: Record<string, string> } | null })[];
};

export const isCreator = (u?: Pick<User, "badges"> | null) => !!u?.badges?.includes("creator");
export const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
export const money = (c: number) => (c === 0 ? "Free" : usd(c));
export const KIND_META: Record<ListingKind, { label: string; icon: string }> = {
  digital: { label: "Digital download", icon: "cloud-download" },
  service: { label: "Service", icon: "construct" },
  physical: { label: "Merch", icon: "cube" },
};
export const LAYOUTS = [
  { key: "showcase", label: "Showcase", hint: "Your projects and featured posts lead" },
  { key: "shop", label: "Shop first", hint: "Your listings lead" },
  { key: "classic", label: "Classic", hint: "A compact creator card above your posts" },
];
export const ACCENTS = ["#FF4FD8", "#D4FF00", "#00E5FF", "#FF5A1F", "#FFC53D", "#00E676", "#A78BFA"];

// Web file picker + upload for digital downloads (kept private on the server).
export async function pickAndUploadCreatorFile(): Promise<{ id: string; filename: string; size: number } | null> {
  const file: File | null = await new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
  if (!file) return null;
  const fd = new FormData();
  fd.append("file", file, file.name);
  const r = await fetch(`${BACKEND_URL}/api/creator-hub/files`, { method: "POST", headers: { Authorization: `Bearer ${getApiToken()}` }, body: fd });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Upload failed");
  return data;
}
