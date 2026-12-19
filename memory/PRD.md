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

## Iteration 2 (2026-11)
- Squad chat (/squad/[id], members only, 3s polling), My Squads list
- Activity inbox (likes, replies, follows, joins, squad messages) + unread bell badge
- Clip Reels (full-screen vertical paging, autoplay uploaded video, YouTube embed on native)
- Game Hubs (/game/[name]) and Help Hub (/help: guides vs stuck, mark solved)
- Typewriter now letter-by-letter (250 wpm) and starts when the post scrolls into view
- Fixes: no retries on 4xx (instant squad-chat lock screen), video byte-range streaming, notification cleanup on post delete

## Pending (awaiting user answers)
- Reading speed 315 wpm; password reset (email); 2FA gate for posting links/videos; typewriter colour setting (standard, blue, red, white, orange, pink, purple); comments on each post (quick reply from feed?)

## Iteration 3 (2026-12)
- Password reset + one-time email verification (Emergent managed Resend); unverified users can't post links/videos
- Account deletion, report posts/users, block/unblock, admin moderation queue
- Typewriter 315 wpm, 1 letter/step, glow colour picker (standard/blue/red/white/orange/pink/purple) in Settings
- Quick reply from feed + latest comment preview; squad invite links (/invite/[code])

## Iteration 4 (website)
- Renamed to Randevu (app name, logo, share text, emails, seed accounts admin@randevu.gg / demo@randevu.gg)
- Website: desktop layout (>=1024px) with left sidebar nav, content column, right column (search, sign-up CTA, open squads, trending news); phone-size browsers (m.randevu.com) keep the app layout
- Web visitors can browse signed-out; write actions show a sign-in prompt; auth-only screens redirect to login (mobile app stays sign-in first)
- Search (/search): players, posts, games; icon on Home header, sidebar item, desktop search box
- Custom domain: connect randevu.com after publishing (user must own the domain)
- Display size (phone app only): global scale (src/scale.ts) default 100% (reverted from 50%), options 50/75/100% in Settings; makeStyles, spacing/radius tokens, Ionicons wrapper (src/components/Icon.tsx), Avatar and Logo all scale. Website stays 100%.

## Iteration 5
- Profile pictures (upload/crop square, replace letter avatar everywhere); squad logos (leader sets from squad chat header; shown in squad chat, My Squads, LFG cards)
- Admin badges: catalog of 8; admin awards/removes from profile "Manage badges"; user picks one featured badge in Edit profile, shown beside name on posts, comments, reels, chat, search, profile
- Publishing prep: AI-designed neon "R" app icon, adaptive icon, splash, favicon; app.json description, permission texts, encryption flag
- Google sign-in (Emergent managed) alongside email/password; same email = same account
- Push notifications (Emergent relay) for likes, replies, follows, squad joins, squad messages, badges; tap opens the screen. Works only on published iOS/Android builds
