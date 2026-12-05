export const GAMES = [
  "Valorant",
  "League of Legends",
  "Apex Legends",
  "Fortnite",
  "Call of Duty",
  "Counter-Strike 2",
  "Overwatch 2",
  "Rocket League",
  "Marvel Rivals",
  "Dota 2",
  "Rainbow Six Siege",
  "EA FC",
  "Minecraft",
  "GTA Online",
];

export const PLATFORMS = ["PC", "PlayStation", "Xbox", "Switch", "Mobile"];

export const CATEGORY_META: Record<string, { label: string; icon: string }> = {
  general: { label: "POST", icon: "chatbubble-ellipses" },
  forum: { label: "FORUM", icon: "chatbubbles" },
  highlight: { label: "CLIP", icon: "play" },
  esports: { label: "ESPORTS", icon: "trophy" },
  news: { label: "NEWS", icon: "newspaper" },
  lfg: { label: "LFG", icon: "people" },
  help: { label: "HELP", icon: "help-buoy" },
};
