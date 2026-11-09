# LobbyLink — PRD

## Original problem statement
Build a mobile app: a gaming based app that focuses on community building. Social media feel where you can share content with friends/fans; people post content as they see fit. Base: Forum section, Video highlights section, Esports section, Gaming news section, Looking For Gamer section, Homepage feed of interests of user.

## User choices
- Email + password login
- Highlights: upload clips from phone AND paste YouTube/Twitch links
- News/Esports: community posts AND auto-pulled news (RSS: GameSpot, IGN, Dexerto, Esports Insider)
- Home feed: toggle Newest / For You
- Dark with neon accents; smooth animations everywhere; post text reveals word-by-word at average reading pace (~250 wpm)

## Architecture
- Expo Router (SDK 58) frontend: tabs Home / Forum / Clips / Arena (NativeTabs on iOS 26+, JS Tabs elsewhere); stack screens: login, lfg, compose (modal), post/[id], user/[id], edit-profile
- FastAPI + MongoDB backend (`/app/backend/server.py`), JWT (bcrypt), Emergent Object Storage for uploads (`/api/upload`, `/api/files/{path}?token=`), RSS fetch with 15-min cache (`/api/external-news`)
- Theme: `/app/frontend/src/theme.ts` (neon lime #D4FF00 on obsidian), fonts Rajdhani + IBM Plex Sans

## Implemented (2026-06)
- Auth (register w/ favourite games, login, me), seeded admin + demo user + sample posts
- Posts with categories general/forum/highlight/esports/news/lfg; likes, comments, share, delete (owner/admin)
- For You ranking: followed players + favourite games, scored by engagement & recency
- LFG squads: platform, rank, slots, mic; atomic join/leave
- Profiles: follow, stats, tabs (posts/clips/LFG), edit bio/games/platforms
- Animations: TypewriterText, springy press scale, staggered card entrances, sliding segmented control, like bounce, haptics, toasts

## Backlog
- P1: Direct messages between squad members; notifications inbox; comment deletion
- P1: Video thumbnails/auto-play for uploaded clips; image compression before upload
- P2: Report/moderation tools for admin; search users/posts; game pages; esports match schedules/brackets
