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
