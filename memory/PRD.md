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

## Backlog
- P1: Stripe payments (user chose Stripe; original app had none, needs product decision)
- P1: Server-side token revocation on logout/password reset; block enforcement on actions/chats
- P2: Upload content-type sniffing, media tokens out of URLs, comment delete/report, post edit, password change in settings
