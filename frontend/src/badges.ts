// Mirrors GET /api/badges. Badges are awarded by admins; each user shows one beside their name.
export type BadgeDef = { id: string; label: string; icon: string; color: string };

export const BADGES: BadgeDef[] = [
  { id: "pro", label: "Pro Player", icon: "trophy", color: "#FFC233" },
  { id: "streamer", label: "Streamer", icon: "videocam", color: "#B388FF" },
  { id: "creator", label: "Content Creator", icon: "sparkles", color: "#FF4FD8" },
  { id: "moderator", label: "Moderator", icon: "shield-checkmark", color: "#18FFFF" },
  { id: "champion", label: "Tournament Champ", icon: "medal", color: "#FF9100" },
  { id: "coach", label: "Coach", icon: "school", color: "#69F0AE" },
  { id: "og", label: "OG Member", icon: "flame", color: "#FF5252" },
  { id: "helper", label: "Top Helper", icon: "help-buoy", color: "#40C4FF" },
  { id: "legend", label: "Legend", icon: "diamond", color: "#00E5FF" },
  { id: "clutch_king", label: "Clutch King", icon: "flash", color: "#FFEA00" },
  { id: "neon_crown", label: "Neon Crown", icon: "star", color: "#FF4081" },
  { id: "rookie", label: "Rookie", icon: "rocket", color: "#69F0AE" },
];
// Bought in the Pro Badge Store; owners browse ad-free.
export const STORE_BADGE_IDS = ["legend", "clutch_king", "neon_crown"];

export const getBadge = (id?: string | null) => (id ? BADGES.find((b) => b.id === id) : undefined);

// Admins can edit badges: replace the built-in list with the server's (mutated in place so imports stay valid).
export function setBadges(list: BadgeDef[]) {
  if (list?.length) BADGES.splice(0, BADGES.length, ...list);
}
