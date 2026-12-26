# Randevu Web — PRD

## Original problem
"Make a web app exactly like the randevu app (https://github.com/E-kei/randevu) but as a web app so I can customize the domain."

## Architecture
- Original repo ported as-is: FastAPI + MongoDB backend (/app/backend/server.py, email_service.py, push.py) and Expo Router (react-native-web) frontend in /app/frontend.
- Frontend runs `expo start --web --port 3000`; `yarn build` = `expo export --platform web --output-dir build`.
- API base = window.location.origin, so it works on any custom domain.
- Own JWT email/password auth + Emergent Google; Emergent managed email (codes); Emergent object storage (via EMERGENT_LLM_KEY).
- Admin: ADMIN_EMAIL=bluesclues720hp@gmail.com (set password via Forgot password).
- Old CRA template backed up in /app/_old_cra.

## Implemented (Dec 2026)
- Full port: feed, forum, clips, arena news, LFG squads + chat, help hub, search, profiles, follows, likes, comments, uploads, reports/moderation, invites.
- Fixes: edit profile no longer wipes data on reload; admin email always promoted.

## Dec 2026 — iteration 18
- Mobile slide-in menu (MobileDrawer.tsx): swipe from left screen edge or tap ☰ RANDEVU title on Home; reuses Sidebar (all nav items incl. Creator Hub, sign in/out); closes on navigate/backdrop/swipe left

## Dec 2026 — iteration 17
- Creator Hub (creator_hub.py): creator profiles (layout/accent/headline/about/links/projects/featured/contributions), per-creator shop (/shop/{id}, /listing/{id}), dashboard /creator-hub (listings, profile, sales), listing editor; digital/service/merch; Stripe (85/15) or external link per listing; access = "creator" badge
- Open test findings (iteration_14): checkout double-charge/stock reservation, buyers losing downloads when listing removed/hidden, no purchases page, refunds not reflected, listing earnings not in creator_earnings payout flow, mobile-native checkout/download, deleted-account cleanup

## Dec 2026 — iteration 16
- Profile share links /api/u/{id} + generated 1200x630 card /api/og/user/{id}.jpg (banner, avatar, badge, stats); share button on profiles
- Squad invite links /api/i/{code} + card /api/og/squad/{code}.jpg (game, slot dots, open slots, JOIN button); guests can view invites, sign in to join
- og_images.py (PIL, fonts in backend/fonts); share_page() helper shared with post permalinks
- Web pull-to-refresh on Home feeds (touch pull + desktop wheel overscroll; usePullToRefresh + PullIndicator); refresh re-reads news (fresh=1, ≤1/min) and shows a toast on failure

## Dec 2026 — iteration 15
- Global OG/Twitter meta in public/index.html (+html.tsx mirror): title Randevu, brand description, og:image https://www.randevu.host/og-image.jpg (1200x630, public/og-image.jpg), summary_large_image
- Post permalinks /api/p/{id} keep dynamic per-post OG; fallback image now the branded og-image.jpg

## Dec 2026 — iteration 14
- /api/news-feed now mainly gaming + esports news (2 of every 3 headlines); picked topics fill every 3rd slot; no picks = gaming/esports only
- HOT tags + trending inserts now on both Newest and For You

## Dec 2026 — iteration 13
- AdSense in-feed unit wired: EXPO_PUBLIC_ADSENSE_SLOT_FEED=1419410216, fluid + layout key (EXPO_PUBLIC_ADSENSE_LAYOUT_KEY_FEED). Clips slot still unset (no clips ads)

## Dec 2026 — iteration 12
- Guest browsing: signed-out visitors land on the feed (no login wall); browse feed/forum/clips/arena/search/squads/help/store/posts/profiles/games. Any action (like, comment, follow, post, subscribe) sends them to /login?next=… ; login has "Not now, keep browsing"; phone headers show SIGN IN for guests
- Backend optional_user = read-only guest; other players' profiles hide owner-only settings

## Dec 2026 — iteration 11
- Badges are now Stripe monthly subscriptions (badge_subscriptions collection, users.sub_badges); cancel/resume at period end; removed + ad-free off when sub ends; legacy one-time buyers keep badges + ad_free (one-time migration app_meta)
- Account deletion cancels live badge subscriptions + expires open checkouts; ended subs ignore stale events; off-sale subscribed badges stay listed for cancel
- Emote owners can download pack ZIP (GET /api/emotes/packs/{id}/download) or single files (GET /api/emotes/{id}/download)
- Creator price edits apply to new buyers immediately (checkout reuse keyed by price)

## Dec 2026 — iteration 10
- News topics (tech, entertainment, science, gaming, art, money) saved in users.news_topics; chips on home feed + Edit profile; GET /api/news-feed?topics=
- Newest feed: trending posts (top engagement) get shining HOT tag (HotTag.tsx); unseen trending posts inserted every 7 posts
- Badge "og" renamed to "Sosen"

## Dec 2026 — iteration 9
- General news (BBC, NYT, Sky News, Al Jazeera; topic=general) mixed into home feed (Newest + For You) via NewsCard every 6 posts
- Comment likes (comment_likes collection, POST /api/comments/{id}/like)
- Profile banners (banner_path, 3:1 upload in Edit profile, shown on profile header)
- Admin badge manager /admin-badges: badge_defs collection (seeded from code), edit label/icon/color/for sale/price/hidden; badge checkout uses live price (POST /api/store/badges/{id}/checkout); purchases set users.ad_free; open checkout reused

## Dec 2026 — iteration 8
- Google Ads tracking: gtag AW-18650383789 in public/index.html; SIGNUP (email register + Google new account) and PURCHASE (payment success, once per session) via src/googleAds.ts
- Creator Emote Marketplace (backend/emotes.py): admin-approved creators, packs with shortcodes, price/free/limited-until, publish/unpublish/soft remove, storefront tagline; HMAC-signed emote image URLs; write-time shortcode resolution saved on posts/comments/squad msgs/DMs; picker (search/recent/packs) + inline rendering; Stripe checkout reuse; 85/15 split in creator_earnings; Stripe Connect (Accounts v2) payouts — Connect NOT enabled on the Stripe account yet, so earnings stay pending
- Fixes: retired emotes stay usable for buyers; open checkout reused (no double pay); deleting a creator's account removes their packs from sale

## Dec 2026 — iteration 7
- Direct messages: /messages inbox, /dm/[id] chat (3s polling), Message button on profiles, unread badges (sidebar + mobile home header). Collections dm_threads (key unique, members, last_message, last_in, read_at) and dm_messages. Block either way prevents messaging; hate filter applies; account deletion removes the user's conversations.

## Dec 2026 — iteration 6
- Gamertag change once every 14 days (PUT /api/users/me/username, Edit profile GAMERTAG section)
- Google AdSense (ca-pub-1482898462758466): ads.txt + verification meta; AdSlot after every 5th post on home feed and full-screen page after every 4 clips; hidden for store-badge owners; empty/blocked ads hide (clips show "Go ad-free" promo). Needs ad unit IDs in frontend/.env EXPO_PUBLIC_ADSENSE_SLOT_FEED / EXPO_PUBLIC_ADSENSE_SLOT_CLIPS (currently empty -> no ads)

## Dec 2026 — iteration 5
- Welcome "Rookie" badge auto-granted + featured for new sign-ups (email + Google)
- Login attempt limits: 5 failures/email, 20/IP per 15 min -> 429 (collection login_attempts, TTL index)
- Return after login: /login?next=… (GuestGate, sign-in toast, Google via sessionStorage)
- Avatar color picker on sign-up and Edit profile
- Shareable posts: /api/p/{id} permalink with Open Graph/Twitter tags -> redirects to /post/{id}; share + copy-link buttons share the URL only; /post/{id} viewable signed-out (read-only), post media/avatars public

## Dec 2026 — iteration 4
- Sign-in required for everything (web + API): optional_user now requires auth, /api/files requires a token, GuestGate redirects all non-public paths (/login, /forgot-password public) to /login, "browse without an account" removed; screens mount only after saved login is restored (AuthReady)

## Dec 2026 — iteration 3
- Fixed first-visit stuck loading screen: font gate continues on font error or after 3s; startup login restore has try/finally + 8s cap and only applies to the still-active login
- Upload safety: real file-type sniffing (SVG/HTML rejected), served with nosniff/CSP; AI nudity check (Gemini) on images and 6 video frames (imageio-ffmpeg); blocked -> user in-app alert, admin in-app + email (moderation.py)
- Hate-word filter on posts (create/edit), comments, squad chat, bio, usernames; admin alert
- Edit own posts (PUT /api/posts/{id}); delete comments (author, post owner, admin); report comments
- Pro Badge Store (/store): Legend $4.99, Clutch King $2.99, Neon Crown $1.99 via Stripe sandbox (payments.py, STORE_BADGES in server.py)

## Backlog
- P1: Stripe payments (user chose Stripe; original app had none, needs product decision)
- P1: Server-side token revocation on logout/password reset; block enforcement on actions/chats
- P2: Upload content-type sniffing, media tokens out of URLs, comment delete/report, post edit, password change in settings
