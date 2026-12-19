#====================================================================================================
# START - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================

# THIS SECTION CONTAINS CRITICAL TESTING INSTRUCTIONS FOR BOTH AGENTS
# BOTH MAIN_AGENT AND TESTING_AGENT MUST PRESERVE THIS ENTIRE BLOCK

# Communication Protocol:
# If the `testing_agent` is available, main agent should delegate all testing tasks to it.
#
# You have access to a file called `test_result.md`. This file contains the complete testing state
# and history, and is the primary means of communication between main and the testing agent.
#
# Main and testing agents must follow this exact format to maintain testing data. 
# The testing data must be entered in yaml format Below is the data structure:
# 
## user_problem_statement: {problem_statement}
## backend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.py"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## frontend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.js"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## metadata:
##   created_by: "main_agent"
##   version: "1.0"
##   test_sequence: 0
##   run_ui: false
##
## test_plan:
##   current_focus:
##     - "Task name 1"
##     - "Task name 2"
##   stuck_tasks:
##     - "Task name with persistent issues"
##   test_all: false
##   test_priority: "high_first"  # or "sequential" or "stuck_first"
##
## agent_communication:
##     -agent: "main"  # or "testing" or "user"
##     -message: "Communication message between agents"

# Protocol Guidelines for Main agent
#
# 1. Update Test Result File Before Testing:
#    - Main agent must always update the `test_result.md` file before calling the testing agent
#    - Add implementation details to the status_history
#    - Set `needs_retesting` to true for tasks that need testing
#    - Update the `test_plan` section to guide testing priorities
#    - Add a message to `agent_communication` explaining what you've done
#
# 2. Incorporate User Feedback:
#    - When a user provides feedback that something is or isn't working, add this information to the relevant task's status_history
#    - Update the working status based on user feedback
#    - If a user reports an issue with a task that was marked as working, increment the stuck_count
#    - Whenever user reports issue in the app, if we have testing agent and task_result.md file so find the appropriate task for that and append in status_history of that task to contain the user concern and problem as well 
#
# 3. Track Stuck Tasks:
#    - Monitor which tasks have high stuck_count values or where you are fixing same issue again and again, analyze that when you read task_result.md
#    - For persistent issues, use websearch tool to find solutions
#    - Pay special attention to tasks in the stuck_tasks list
#    - When you fix an issue with a stuck task, don't reset the stuck_count until the testing agent confirms it's working
#
# 4. Provide Context to Testing Agent:
#    - When calling the testing agent, provide clear instructions about:
#      - Which tasks need testing (reference the test_plan)
#      - Any authentication details or configuration needed
#      - Specific test scenarios to focus on
#      - Any known issues or edge cases to verify
#
# 5. Call the testing agent with specific instructions referring to test_result.md
#
# IMPORTANT: Main agent must ALWAYS update test_result.md BEFORE calling the testing agent, as it relies on this file to understand what to test next.

#====================================================================================================
# END - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================



#====================================================================================================
# Testing Data - Main Agent and testing sub agent both should log testing data below this section
#====================================================================================================
backend:
  - task: "Guest read access (optional_user) + guarded writes + /files guest rule"
    implemented: true
    working: true
    file: "backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        -working: true
        -agent: "testing"
        -comment: "67/67 checks passed via /app/backend_test.py. Guest GETs 200 (posts new/foryou/top/category, post, comments, user, external-news; liked=false, is_following=false). Guest writes (posts, like, comments, follow, join, activity, squads/mine, auth/me, upload) all 401. Garbage bearer on GET /posts -> 200; /auth/me -> 401. /files: unattached->401, attached to post->200 (+206 range), unknown->404. Token regression OK: login, liked flag, comment, foryou, follow, block filtering (posts/author_id/comments) and unblock. TEST_ data cleaned (posts deleted, test user deleted); one uploaded file record remains (no delete endpoint)."

agent_communication:
    -agent: "testing"
    -message: "Guest read access backend tests all passed (67/67). No issues found."

user_problem_statement: "Randevu (formerly LobbyLink) gaming community app. Iteration 4: website version (www/m.randevu.com) — rename to Randevu, full desktop layout, signed-out visitors can browse on web."

backend:
  - task: "Guest (signed-out) read access for website"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        -working: "NA"
        -agent: "main"
        -comment: "Added optional_user dependency. Without token: GET /api/posts (all sorts incl. foryou), GET /api/posts/{id}, GET /api/posts/{id}/comments, GET /api/users/{id}, GET /api/external-news work as guest. GET /api/files/{path} without token allowed only if file is attached to a post (media_path), else 401. All write endpoints and /activity, /squads/mine etc still require auth (401). With a valid token behaviour unchanged (liked flags, blocked filtering, foryou). Seed accounts renamed: admin@randevu.gg/Admin@12345, demo@randevu.gg/Demo@12345. EMAIL_FROM_NAME=Randevu."

agent_communication:
    -agent: "main"
    -message: "Please test guest read access + that auth-required endpoints still return 401 without token, and regression of login/register/posts/likes/comments with token. Credentials in /app/memory/test_credentials.md."

backend_search_update:
  - task: "GET /api/search"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        -working: true
        -agent: "testing"
        -comment: "All checks passed (/app/search_test.py, search_test2.py): q ''/1 char -> empty; 'neon' guest -> NeonViper; 'valorant' case-insens match; regex chars -> 200; 81 chars -> 422, 80 -> 200; guest works; liked flags reflect demo token like/unlike; blocking RandevuAdmin by demo excludes it from users and posts, guest still sees; unblocked afterwards. Note: demo user IS NeonViper (self-block returns 400, expected)."

  - task: "Search endpoint GET /api/search?q="
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        -working: "NA"
        -agent: "main"
        -comment: "Returns {users, posts}. q<2 chars -> empty lists. Case-insensitive, regex-escaped match on username / post title, body, game. Max 10 users, 30 posts newest first. Guest allowed (optional_user). Signed-in: blocked users excluded from both lists, liked/is_following flags set."

backend_badges_avatars_logos:
  - task: "Profile pictures, squad logos, admin badges"
    implemented: true
    working: true
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        -working: true
        -agent: "testing"
        -comment: "57/57 checks passed (/app/avatar_badge_test.py). GET /badges (8). Admin award -> badges+auto featured+'badge' notification in /activity; non-admin 403, no token 401, unknown badge 400, unknown user 404; revoke featured clears featured_badge. PUT /users/me featured_badge owned OK / not owned 400 / '' clears. Upload png; avatar_path own OK, other user's file 400, '' clears; author cards (posts, /posts/{id}, comments list, squad messages+members, send_message) include avatar_path+badge. Guest /files: avatar & squad logo 200, unattached 401. Squad logo: leader 200, post.squad_logo_path, messages.logo_path, squads/mine; non-leader 403, non-lfg 404, other's file 400, '' clears. Regression login/posts(new/foryou/top)/search OK. Minor: POST /posts/{id}/comments response author lacks avatar_path/badge (only id/username/avatar_color); GET comments is correct. TEST_ users/posts cleaned; uploaded file records remain (no delete endpoint)."

agent_communication:
    -agent: "testing"
    -message: "Badges/avatars/squad logos backend all passed (57/57). Only minor: add_comment response author card is not the full author_card."

  - task: "Profile pictures, squad logos, admin badges"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        -working: "NA"
        -agent: "main"
        -comment: "GET /api/badges catalog (8 ids: pro, streamer, creator, moderator, champion, coach, og, helper). User: avatar_path, badges[], featured_badge. Author cards (posts, comments, squad messages/members, activity actor) include avatar_path + badge. PUT /api/users/me accepts avatar_path (must be image file uploaded by same user via /api/upload; \"\" clears) and featured_badge (must be in user's badges; \"\" clears). POST /api/admin/users/{id}/badges {badge, award} admin only (403 otherwise); first awarded badge auto-featured; revoking featured clears it; award creates notification type 'badge' with text=label. PUT /api/squads/{post_id}/logo {path} leader only (403 for others, 404 non-lfg); \"\" clears; Post.squad_logo_path and squad messages logo_path. GET /api/files without token now also allowed for avatar_path and squad_logo_path files. Seed: admin has [moderator, og], demo has [pro, streamer]."

backend_google_push_testing:
  - task: "Google sign-in + push notifications (backend)"
    implemented: true
    working: true
    file: "/app/backend/server.py, /app/backend/push.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: false
    status_history:
        -working: true
        -agent: "testing"
        -comment: "21/21 checks passed (/app/google_push_test.py). POST /auth/session bogus -> 401. Mongo-seeded Google-only user (password_hash None): /auth/login any/empty password -> 401 (not 500); seeded user removed. DELETE /users/me wrong pw -> 401; correct pw -> 200 (TEST_ user, token then 401). /register-push no token 401; demo ios -> 500 'Push is not set up yet (publish and deploy the app)' (expected placeholder); invalid platform 422. like/comment/follow/squad join/squad message/admin badge award all 200 in ~0.12s; notifications created; backend log has only 'Push failed (non-blocking)' WARNINGs after these calls, no new tracebacks (3 old tracebacks are from earlier startup/reload, before test). /auth/me demo has_password true. Real Google OAuth exchange NOT tested (needs real session_id). TEST_ data cleaned."

agent_communication:
    -agent: "testing"
    -message: "Google sign-in + push backend checks all passed (21/21). Push failures are non-blocking as designed."

  - task: "Google sign-in (Emergent managed) + push notifications relay"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py, /app/backend/push.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        -working: "NA"
        -agent: "main"
        -comment: "POST /api/auth/session {session_id}: calls Emergent session-data; non-200 -> 401. Upserts user by email (existing email -> same account, verified=True); new user gets unique sanitized username, password_hash None, verified True. Returns {token (app JWT), user, is_new}. Email/password login for Google-only user returns 401 (no crash). User has has_password. DELETE /api/users/me: password users need password; Google-only users send password 'DELETE'. POST /api/register-push {platform: android|ios, device_token} requires auth (401 without), user_id from token; relay returns 401 with placeholder key -> 500 'Push is not set up yet' (expected in preview). notify() now also fires background push via relay (failures only logged, never break like/comment/follow/join/message/badge requests)."
