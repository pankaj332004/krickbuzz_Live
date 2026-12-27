# Krikbuzz Live

A real-time, mobile-first **cricket match centre** built with the **MERN stack (pure JavaScript)**, **native WebSockets**, and **grounded AI**.  
Watch an always-live simulated cricket match (`demo`), get sub-second ball-by-ball updates with gap-free reconnect replay, predict over outcomes, chat with fans under AI moderation, and ask the AI match analyst questions backed strictly by stored match data.

### Key Highlights
- **Sub-Second Live Feed & Replay:** Native WebSocket hub (`/ws`) with monotonic `seq` ordering and zero-gap reconnect replay (`?since=<seq>`).
- **Non-Blocking AI Commentary & Innings Highlights:** Async AI commentary per delivery plus 3-highlight innings summaries that never slow down live scores.
- **Grounded "Ask the Match" AI:** 4-stage anti-hallucination pipeline that answers match questions from MongoDB aggregations only and refuses unsupported questions.
- **Over Predictions & Live Leaderboard:** Pick `0-5`, `6-10`, or `11+` runs before each over; automatic lock and scoring (`10` exact, `3` adjacent) with live rankings.
- **Moderated Fan Chat:** Realtime chat with a strict `5 messages / 10s` rate limit (`429`) and AI abuse filter (`422`).
- **Production Auth & Profiles:** `HttpOnly` JWT + refresh-token rotation, CSRF protection, Google OAuth 2.0, SMTP password reset, and Cloudinary/Multer avatar uploads.
- **Extras:** Live Win-Probability bar, Manhattan chart, full Batting/Bowling/FoW scorecard, PWA offline scorecard, wicket browser alerts, Voice Ask AI, and optional Redis Pub/Sub 2-instance scaling.

> Jump to **[Quick Start & Testing](#7-quick-start--testing)** or **[Live Deployment](#8-live-deployment)** at the bottom to try it out.

---

## 1. Problem Statement

When a live cricket match is on, millions of fans open the same screen at the same second. A match centre must stay fast, accurate, and interactive under unpredictable mobile networks:

- **Sub-second live delivery:** Every ball must reach every connected fan within **1 second**.
- **Seamless reconnect replay:** A fan who loses network must reconnect and receive **every missed ball in order, with zero gaps and zero duplicates**, before receiving live deliveries.
- **Always-live simulation:** An internal ball simulator drives an always-live match with ID `demo` at **>= 1 ball every 3 seconds**, looping forever.
- **Correct cricket scoring:** Scoreboard must track runs, wickets, overs (**legal balls only**), and run rate accurately to the ball.
- **Predictions & leaderboard:** Before each over, fans predict the run bucket (`0-5`, `6-10`, or `11+`). Picks lock when the over begins, allow one prediction per fan per over, and score after the over (`10` exact, `3` adjacent, `0` otherwise).
- **Moderated fan chat:** Realtime match chat with a strict **5 messages / 10 seconds** rate limit (`HTTP 429`) and **AI moderation** blocking abuse (`HTTP 422`).
- **Grounded, non-blocking AI:**
  - **Commentary (M6a):** One line per delivery generated from ball data only, **never blocking** the live feed.
  - **Ask the Match (M6b):** Answers questions from stored match data only, **never inventing stats**, and refusing questions the data cannot answer.
  - **Innings Summary (G2):** Generates 3 grounded highlights when an innings ends.
- **Security & roles:** Authentication with server-side **`fan`** and **`admin`** role enforcement (`POST /api/matches/:id/simulate` is admin-only).
- **Scale readiness (G1):** WebSocket hub supports scaling across multiple instances using Redis Pub/Sub.

---

## 2. Our Approach

### Hot Path vs. AI Path Isolation
The core principle is **never letting an external LLM delay live scores**:
1. **Hot Path (target < 50 ms):** Ball simulator commits the delivery with an atomic monotonic `seq` counter (`$inc: { lastSeq: 1 }`), calculates the exact scoreboard, locks/scores predictions, and broadcasts a **pre-serialized JSON frame** to all subscribed WebSocket clients.
2. **Async AI Path (non-blocking):** Immediately *after* broadcasting the ball, `serviceCommentary.js` enqueues a fire-and-forget job onto a bounded worker queue (`concurrency = 2`, `maxQueue = 200`). It updates MongoDB and pushes a separate `commentary` WebSocket event matched by `seq`. On innings end, it triggers a 3-highlight `innings_summary` event.
3. **Sync AI Paths (request-scoped):**
   - **Chat moderation:** Runs rate limit (`429`) → normalized keyword/leetspeak pre-filter → LLM JSON classifier (`422` if abusive). Rejected messages are never saved or broadcast.
   - **Ask the Match (4-stage anti-hallucination pipeline):** `detectIntent()` allowlist → MongoDB aggregation `facts` → refusal gate (unsupported questions are refused **without calling the LLM**) → `temperature: 0` LLM + `passesNumericVerification()` (discards any reply containing a number absent from `facts` and returns a deterministic fact template).

### Gap-Free Reconnect Replay
- When `demo` completes both innings and loops back, `loopCount` increments and innings resets to `1`, while **`lastSeq` keeps strictly increasing forever** (never resets to `1`).
- Reconnecting sockets pass `?matchId=demo&since=<lastSeq>`. The hub puts them in `REPLAYING` state, queries `seq > since` in ascending order, buffers concurrent live events in a bounded per-socket queue, deduplicates via `_lastSentSeq`, drains the buffer in order, and transitions atomically to `LIVE`.

### Defense-in-Depth Auth & Web Security
- **Dual JWT + rotation:** Short-lived access token (`JWT_SECRET`, `15m`) + long-lived refresh token (`JWT_REFRESH_SECRET`, `7d`). Only the **SHA-256 hash** (`refreshTokenHash`) is stored in MongoDB, rotated on every refresh with `crypto.timingSafeEqual` reuse detection.
- **Browser + API support:** Sets **`HttpOnly` cookies** (`token`, `refreshToken`) + **`csrfToken` double-submit cookie** (`X-CSRF-Token` header verified on mutating cookie-authenticated requests) while remaining 100% compatible with `Authorization: Bearer <token>` clients (Postman / contract tests).
- **Zero `localStorage` tokens:** Frontend keeps no JWTs in JS storage and syncs login/logout across browser tabs via `BroadcastChannel`.
- **Additional hardening:** `bcrypt` hashing, email/name normalization in both service and schema, Joi validation (`stripUnknown: true`), sliding-window brute-force rate limiters on `/login`, `/signup`, and `/refresh`, centralized `AppError` / `middlewareErrorHandler`, and security response headers (`nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`).

### Pagination, API Versioning, Auth & Standalone Features
- **API versioning:** Canonical `/api/v1/...` routes (`X-API-Version: v1` header) aliased at `/api/...` for evaluation contract compatibility, plus interactive Swagger UI at `/api/docs`.
- **Google OAuth 2.0 & Password Flows:** CSRF-protected Google OAuth (`/auth/google` & `/google/callback`), direct password update (`PATCH /profile/password`), and Nodemailer SMTP password reset email (`?resetToken=` auto-open).
- **Profile & Media Uploads:** Dedicated `/profile` page with Multer (`memoryStorage`) + Cloudinary cloud upload (with automatic local disk fallback).
- **Right pagination per data shape:**
  - `GET /matches/:id/balls` — **forward cursor** (`?since=<seq>&limit=<n>`, `limit + 1` fetch trick)
  - `GET /matches/:id/chat` — **backward cursor** (`?before=<messageId>&limit=<n>`, no duplicate/skipped rows during live chat)
  - `GET /matches/:id/leaderboard` — **page/offset** (`?page=<p>&limit=<n>`, single MongoDB `$facet` query)
- **Standalone & Bonus features:**
  - **Live Win-Probability Bar & Manhattan Chart:** Real-time Innings 2 chase win probability, over-by-over run chart, and full Batting/Bowling/Fall-of-Wickets scorecard (`GET /matches/:id/scorecard`).
  - **Multi-Match & Live Reactions:** Admin **Create Match** (`POST /matches`), ephemeral stadium emoji reactions over WebSocket, and Web Audio sound effects (`Sound: On/Off`).
  - **PWA, Wicket Alerts & Voice AI:** Offline scorecard service worker (`sw.js`), opt-in browser wicket notifications (`Alerts: On/Off`), and Voice "Ask the Match" (`SpeechRecognition`).

---

## 3. Architecture Diagrams

### 3.1 System Architecture (Supports G1 Multi-Instance Scaling)

```mermaid
flowchart TB
    subgraph Clients["Clients (Mobile-First Web & Test Harness)"]
        WEB["React (Vite) App"]
        PM["Postman / Contract Tests"]
        WS50["50x WebSocket Load Test"]
    end

    subgraph Ingress["Reverse Proxy (Optional G1)"]
        NGX["Nginx (HTTP + WS Upgrade)"]
    end

    subgraph Cluster["Node.js + Express + ws Cluster"]
        subgraph Node1["API + WS Instance 1 (Leader: Simulator)"]
            API1["Express REST (/api/v1 & /api)"]
            HUB1["wsHub (/ws)"]
            SIM["serviceSimulator (demo, <= 3s)"]
            AIW["serviceCommentary (Async Queue)"]
        end
        subgraph Node2["API + WS Instance 2"]
            API2["Express REST (/api/v1 & /api)"]
            HUB2["wsHub (/ws)"]
        end
    end

    subgraph Data["State & Messaging"]
        MDB[("MongoDB (Mongoose)")]
        RD[("Redis Pub/Sub (or In-Memory Fallback)")]
    end

    subgraph AI["External LLM Provider"]
        LLM["Gemini / Groq / OpenRouter (via serviceLlm)"]
    end

    WEB & PM & WS50 -->|"REST + WS"| NGX
    NGX --> API1 & HUB1
    NGX --> API2 & HUB2

    SIM -->|"Atomic $inc seq + Save + Lock/Score"| MDB
    SIM -->|"Publish ball / leaderboard"| RD
    SIM -.->|"Enqueue (non-blocking)"| AIW

    API1 & API2 -->|"Queries & Aggregations"| MDB
    API1 & API2 -->|"Publish chat"| RD
    API1 & API2 -->|"Ask (M6b) & Moderation (M5)"| LLM

    AIW -->|"Aggregate Innings Facts"| MDB
    AIW -->|"Commentary / 3 Highlights"| LLM
    AIW -->|"Update aiCommentary / Summary"| MDB
    AIW -->|"Publish commentary / innings_summary"| RD

    RD -->|"Subscribe match:*:events"| HUB1
    RD -->|"Subscribe match:*:events"| HUB2
    HUB1 & HUB2 -->|"Pre-serialized JSON (< 1s)"| NGX
```

### 3.2 Reconnect Replay Flow (Zero Missed Balls, Zero Duplicates)

```mermaid
sequenceDiagram
    participant Client as Fan Client (last seq = 40)
    participant Hub as wsHub.js
    participant DB as MongoDB
    participant Bus as pubsubEventBus.js

    Client->>Hub: Connect /ws?matchId=demo&since=40
    Note over Hub: State = REPLAYING (liveBuffer active)
    Hub->>DB: Find balls WHERE matchId='demo' AND seq > 40 SORT seq ASC
    par Live ball arrives mid-replay
        Bus-->>Hub: ball seq=43
        Hub->>Hub: Push seq=43 to client _liveBuffer
    and DB returns missed balls
        DB-->>Hub: [seq=41, seq=42]
    end
    Hub-->>Client: Send seq=41, then seq=42
    Note over Hub: Drain _liveBuffer where seq > _lastSentSeq (42)
    Hub-->>Client: Send seq=43
    Note over Hub: State = LIVE (direct broadcast)
    Bus-->>Hub: ball seq=44
    Hub-->>Client: Send seq=44
```

---

## 4. Strategy & Tech Stack

### Tech Stack (Pure JavaScript MERN)

| Layer | Technology | Why It Was Chosen |
| :--- | :--- | :--- |
| **Database (`M`)** | MongoDB + Mongoose | Atomic `$inc` counters for monotonic `seq`, unique compound indexes (`E11000 -> 409`), fast aggregation pipelines for Ask-the-Match & `$facet` leaderboards. |
| **Backend (`E` / `N`)** | Node.js + Express 4 (CommonJS) | Clean `routes -> middleware -> controllers -> services -> models` layering; fast, lightweight REST surface. |
| **Realtime** | Native `ws` + Redis (`ioredis`) | Matches `/ws?matchId=<id>&since=<seq>` directly with zero Socket.IO framing overhead; `ioredis` powers multi-instance Pub/Sub (**G1**) with automatic in-memory fallback. |
| **Frontend (`R`)** | React 18 + Vite (JSX) | Mobile-first tabbed UI on phones, 2-column dashboard on desktop, accessible ARIA landmarks, zero `localStorage` tokens. |
| **Validation & Auth** | Joi + `bcrypt` + `jsonwebtoken` + `crypto` | Schema-driven validation (`stripUnknown: true`), SHA-256 refresh token hashing, `HttpOnly` cookies + CSRF double-submit + Bearer compatibility. |
| **AI / LLM** | Provider-agnostic `serviceLlm.js` | Supports Gemini, OpenAI-compatible APIs (Groq, OpenRouter), and deterministic `mock` fallbacks with `AbortController` timeouts. |
| **Prompts** | `promptTemplates.js` | Explicit **ROLE**, **CONTEXT**, **RULES**, XML prompt-injection delimiters, strict **OUTPUT FORMAT**, and **few-shot examples**. |
| **Testing** | Node built-in `node:test` + `ws` | Zero heavy test dependencies; unit tests, full REST contract suite, and 50-client WS fan-out/replay load test. |

### Scaling Strategy (What Breaks First at 100,000 Fans?)

| Bottleneck | Failure Mode | Mitigation |
| :--- | :--- | :--- |
| **1. JSON serialization CPU** | Calling `JSON.stringify` 100k times per ball blocks the event loop. | Already pre-serialized **once** per event in `wsHub.js` (`perMessageDeflate: false`). |
| **2. Single-node socket limits** | OS file descriptors & heap saturate around ~20k–50k idle sockets. | Run multiple stateless WS pods subscribed to Redis Pub/Sub (or NATS/Kafka) behind an L7 load balancer. |
| **3. Reconnect thundering herd** | Mass reconnects flood MongoDB with `seq > X` queries. | Serve recent replay tails from a Redis Sorted Set, plus jittered exponential backoff on clients (already in `useMatchSocket.js`). |
| **4. LLM rate limits & cost** | Generating commentary per user triggers 429s immediately. | Commentary runs **once per ball per match**; cache common `/ask` intents; keyword pre-filter runs before moderation LLM. |
| **5. Leaderboard & chat contention** | Repeated aggregations / burst writes hit primary DB. | Move incremental leaderboard scores to Redis Sorted Sets (`ZINCRBY`) and distributed rate limits/revocations to Redis. |

---

## 5. Project Structure

Every backend subfolder follows a **`<folder><Name>.js` camelCase** naming convention:

```text
krickbuzz_live/
├── README.md                          # Project overview, architecture & setup guide
├── .gitignore                         # Ignores node_modules, *.env files, keys, build outputs
├── docker-compose.yml                 # MongoDB rs0, Redis, api-1, api-2, Nginx (G1)
├── nginx/
│   └── nginx.conf                     # Round-robin HTTP + WS Upgrade proxy across api-1 & api-2
├── backend/
│   ├── Dockerfile                     # Production Node 20 Alpine container
│   ├── package.json
│   ├── nodemon.json                   # Auto-restarts on src/ and .env changes
│   ├── .env.example                   # Documented environment variable template
│   ├── BACKEND_OVERVIEW.md            # Detailed backend coverage & walkthrough cheat sheet
│   ├── docs/
│   │   ├── swagger.json               # OpenAPI 3.0.3 spec (served at /api/docs)
│   │   └── postman_collection.json    # Importable Postman v2.1 collection (6 folders, 20 requests)
│   ├── src/
│   │   ├── server.js                  # HTTP + WS bootstrap, seed, simulator, graceful shutdown
│   │   ├── app.js                     # Security headers, CORS, CSRF guard, /api/v1 & /api alias
│   │   ├── config.js                  # Env loading & startup validation
│   │   ├── db/
│   │   │   ├── dbConnect.js           # Mongoose connect + SRV DNS fallback + replica-set check
│   │   │   └── dbSeed.js              # Idempotent admin user & `demo` match seeder
│   │   ├── models/
│   │   │   ├── modelUser.js
│   │   │   ├── modelMatch.js
│   │   │   ├── modelBall.js
│   │   │   ├── modelPrediction.js
│   │   │   ├── modelChatMessage.js
│   │   │   └── modelInningsSummary.js
│   │   ├── validators/
│   │   │   └── validatorSchemas.js    # Centralized Joi schemas for all endpoints
│   │   ├── middleware/
│   │   │   ├── middlewareAuth.js      # Bearer + HttpOnly cookie JWT verification & RBAC
│   │   │   ├── middlewareSecurity.js  # Security headers & CSRF double-submit verification
│   │   │   ├── middlewareValidate.js  # Reusable Joi validation middleware
│   │   │   ├── middlewareUpload.js    # Multer memoryStorage (2MB, strict image MIME)
│   │   │   ├── middlewareRateLimit.js # Chat (5/10s) & auth brute-force rate limiters
│   │   │   └── middlewareErrorHandler.js
│   │   ├── routes/
│   │   │   ├── routeV1.js             # Aggregates all v1 routes (X-API-Version: v1)
│   │   │   ├── routeHealth.js
│   │   │   ├── routeDocs.js           # Interactive Swagger UI (/api/docs) & JSON (/api/docs.json)
│   │   │   ├── routeAuth.js
│   │   │   ├── routeProfile.js        # /profile, /profile/password, /profile/avatar
│   │   │   ├── routeMatch.js
│   │   │   ├── routePrediction.js
│   │   │   ├── routeChat.js
│   │   │   └── routeAsk.js
│   │   ├── controllers/
│   │   │   ├── controllerHealth.js
│   │   │   ├── controllerAuth.js
│   │   │   ├── controllerProfile.js
│   │   │   ├── controllerMatch.js
│   │   │   ├── controllerPrediction.js
│   │   │   ├── controllerChat.js
│   │   │   └── controllerAsk.js
│   │   ├── services/
│   │   │   ├── serviceAuth.js         # bcrypt, dual JWT, Google OAuth, reset tokens, logout
│   │   │   ├── serviceProfile.js      # Profile CRUD, password change, Cloudinary/disk upload
│   │   │   ├── serviceEmail.js        # Nodemailer SMTP password reset emails
│   │   │   ├── serviceMatch.js        # Match creation, full scorecard, win prob & ball replay
│   │   │   ├── serviceMatchEngine.js  # Atomic seq, scoreboard math, lock/score predictions
│   │   │   ├── serviceSimulator.js    # Always-live `demo` loop (<= 3s, no overlapping ticks)
│   │   │   ├── servicePrediction.js   # Prediction rules, scoring (10/3/0), $facet leaderboard
│   │   │   ├── serviceChat.js         # Rate limit, moderation, persist & WS fan-out
│   │   │   ├── serviceModeration.js   # Keyword/leetspeak filter + LLM JSON moderation
│   │   │   ├── serviceAskMatch.js     # Intent router -> agg facts -> refusal -> numeric verifier
│   │   │   ├── serviceCommentary.js   # Async ball commentary (M6a) & innings summary (G2)
│   │   │   └── serviceLlm.js          # Gemini / OpenAI-compatible / mock gateway
│   │   ├── prompts/
│   │   │   └── promptTemplates.js     # Structured ROLE/CONTEXT/RULES/few-shot prompts
│   │   ├── pubsub/
│   │   │   └── pubsubEventBus.js      # Redis Pub/Sub + in-memory fallback + tail cache
│   │   ├── ws/
│   │   │   └── wsHub.js               # /ws hub with REPLAYING->LIVE buffer & heartbeat
│   │   └── utils/
│   │       ├── utilApiResponse.js     # Standardized sendSuccess / sendError helpers
│   │       ├── utilAppError.js        # AppError operational error class
│   │       ├── utilCookies.js         # HttpOnly auth & CSRF cookie helpers
│   │       └── utilLogger.js          # Structured JSON logger
│   └── tests/
│       ├── unit/core.test.js          # Scoreboard, scoring, moderation, verifier, auth tests
│       ├── integration/contract.test.js # Full REST contract test suite
│       └── ws-load.js                 # 50-client latency (< 1s) + reconnect replay test
└── frontend/
    ├── package.json
    ├── vite.config.js
    ├── index.html                     # PWA manifest & theme metadata
    ├── .env.example
    ├── public/
    │   ├── icon.svg
    │   ├── manifest.webmanifest       # PWA installability manifest
    │   └── sw.js                      # Offline scorecard & app shell service worker
    └── src/
        ├── main.jsx                   # Wraps <App /> with <AuthProvider> + registers sw.js
        ├── App.jsx                    # Sticky header, LIVE pill, sound/alerts, /profile route
        ├── index.css                  # Mobile-first dark-emerald responsive design system
        ├── api/client.js              # Cookie + CSRF + FormData + 401 refresh API client
        ├── context/contextAuth.jsx    # useReducer auth state + cross-tab BroadcastChannel sync
        ├── hooks/useMatchSocket.js    # Reconnecting WS hook with ?since=<lastSeq> & reactions
        ├── utils/soundEffects.js      # Web Audio API chimes for 4s, 6s, and wickets
        ├── components/
        │   ├── Scoreboard.jsx         # Score, CRR, Win Probability bar, floating reactions
        │   ├── ScorecardTab.jsx       # Full batting/bowling/FOW tables + Manhattan chart
        │   ├── BallFeed.jsx           # Live ball timeline with async AI commentary
        │   ├── Predictions.jsx        # Next-over bucket picks & scored points tracker
        │   ├── Leaderboard.jsx        # Live rankings with page pagination
        │   ├── Chat.jsx               # Realtime chat with cursor pagination, 422/429 UI
        │   └── AskMatch.jsx           # Grounded Q&A with voice Mic & refusal badge
        └── pages/
            ├── MatchCentre.jsx        # Mobile tabbed layout / desktop 2-column dashboard
            ├── ProfilePage.jsx        # Dedicated /profile page (avatar, name, password reset)
            ├── AuthModal.jsx          # Login, signup, Google OAuth & ?resetToken= dialog
            └── AdminControls.jsx      # Admin-only simulation & Create Match controls
```

### Screenshots

#### Desktop Match Centre
![Krikbuzz Live Desktop Match Centre](docs/screenshots/desktop-match-centre.png)

#### Sign In & Google OAuth
![Krikbuzz Live Sign In Modal](docs/screenshots/login-page.png)

#### Create Account (Sign Up)
![Krikbuzz Live Sign Up Modal](docs/screenshots/signup-page.png)

#### User Profile & Account Security
![Krikbuzz Live User Profile Page](docs/screenshots/profile-page.jpg)

---

## 6. API Contract & WebSocket Protocol

All REST routes are mounted at **both** `/api/v1/...` (versioned) and `/api/...` (contract alias).

| Method & Path | Auth | Purpose |
| :--- | :--- | :--- |
| `GET /api/v1/health` | Public | Returns `{ success: true, status: "ok" }` (`503` if DB down) |
| `GET /api/docs` | Public | Interactive Swagger UI |
| `GET /api/docs.json` | Public | Raw OpenAPI 3.0 JSON specification |
| `POST /api/v1/auth/signup` | Public (`rate limited`) | Register `fan`, set cookies, return `{ token, refreshToken, user }` |
| `POST /api/v1/auth/login` | Public (`rate limited`) | Login, rotate refresh hash, set cookies, return `{ token, refreshToken, user }` |
| `POST /api/v1/auth/refresh` | Refresh token (body/cookie) | Rotate access + refresh tokens with reuse detection |
| `POST /api/v1/auth/logout` | Access or refresh token | Revoke access token, set `refreshTokenHash = null`, clear cookies |
| `POST /api/v1/auth/forgot-password` | Public (`rate limited`) | Send password reset email link (15m SHA-256 token) |
| `POST /api/v1/auth/reset-password` | Public | Confirm new password using email reset token |
| `GET /api/v1/auth/google` | Public | Initiate Google OAuth 2.0 sign-in with CSRF `state` cookie |
| `GET /api/v1/auth/google/callback` | Public | Google OAuth 2.0 callback, sets auth cookies & redirects to frontend |
| `GET /api/v1/auth/me` | Bearer / cookie | Current authenticated user profile |
| `GET /api/v1/profile` | Bearer / cookie | Fetch authenticated user's full profile |
| `PATCH /api/v1/profile` | Bearer / cookie | Update authenticated user's display name |
| `PATCH /api/v1/profile/password` | Bearer / cookie | Direct password change (`currentPassword`, `newPassword`) |
| `POST /api/v1/profile/avatar` | Bearer / cookie | Upload profile photo via Multer + Cloudinary/local disk |
| `GET /api/v1/matches` | Public | List all matches |
| `POST /api/v1/matches` | **`admin` only** | Create a new live match |
| `GET /api/v1/matches/:id` | Public | Match details, scoreboard, win probability, recent balls, summaries |
| `GET /api/v1/matches/:id/scorecard` | Public | Batting, bowling, Fall of Wickets & Manhattan over chart |
| `GET /api/v1/matches/:id/balls?since=<seq>&limit=<n>` | Public | Forward cursor-paginated ball replay |
| `POST /api/v1/matches/:id/simulate` | **`admin` only** | Simulate 1–24 balls or custom delivery |
| `POST /api/v1/matches/:id/predictions` | Bearer / cookie | Predict next over (`0-5`, `6-10`, `11+`); `409` duplicate/locked |
| `GET /api/v1/matches/:id/predictions/me` | Bearer / cookie | Current user's picks and earned points |
| `GET /api/v1/matches/:id/leaderboard?page=<p>&limit=<n>` | Public | Page-paginated ranked leaderboard |
| `GET /api/v1/matches/:id/chat?before=<id>&limit=<n>` | Public | Backward cursor-paginated chat history |
| `POST /api/v1/matches/:id/chat` | Bearer / cookie | Rate-limited (`429`) + AI-moderated (`422`) realtime chat |
| `POST /api/v1/matches/:id/ask` | Public / Optional Auth | Grounded Q&A with refusal gate & numeric verifier |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Events: `ball`, `commentary`, `prediction_locked`, `leaderboard`, `chat`, `innings_summary` |

---

## 7. Quick Start & Testing

### Prerequisites
- Node.js 20+ (LTS)
- MongoDB (local or MongoDB Atlas URI)
- Optional: Redis (for **G1** multi-instance Pub/Sub; falls back to in-memory automatically)
- Optional: Gemini, Groq, or OpenRouter API key (falls back to deterministic templates when blank)

### 1. Run Backend (`http://localhost:4000`)
```powershell
cd backend
copy .env.example .env   # Fill in MONGODB_URI, JWT_SECRET, JWT_REFRESH_SECRET, ADMIN_PASSWORD
npm install
npm run dev              # Runs nodemon src/server.js (auto-seeds admin + `demo` match)
```

### 2. Run Frontend (`http://localhost:5173`)
```powershell
cd frontend
npm install
npm run dev
```

### 3. Run 2-Instance G1 Cluster with Docker
```powershell
docker compose up --build
```
Starts MongoDB (`rs0`), Redis, `api-1` (simulator), `api-2`, and Nginx load balancer on `http://localhost:4000` (with WebSocket `/ws` fan-out via Redis Pub/Sub).

### 4. Run Automated Tests
From `backend/`:
```powershell
# Unit tests (no running server required)
npm test

# Start the server in Terminal 1 (`npm run dev`), then in Terminal 2:
npm run test:integration   # Full REST contract tests
npm run test:ws            # 50 concurrent WS clients (< 1s) + reconnect replay check
```

For manual API testing, open Swagger UI at **`http://localhost:4000/api/docs`** or import [backend/docs/postman_collection.json](backend/docs/postman_collection.json) into Postman (6 folders, 20 pre-configured requests). For a deeper backend walkthrough reference, see [backend/BACKEND_OVERVIEW.md](backend/BACKEND_OVERVIEW.md).

---

## 8. Live Deployment

- **Frontend (Vercel):** https://live-match-pulse.vercel.app
- **Backend API (Render):** https://krickbuzz-live-mtlh.onrender.com
- **Interactive API Docs (Swagger):** https://krickbuzz-live-mtlh.onrender.com/api/docs
- **Health Check:** https://krickbuzz-live-mtlh.onrender.com/api/health
