# Krikbuzz Live — Backend Coverage Summary

A complete overview of every major system, security layer, API contract, AI pipeline, and test suite implemented in the **Krikbuzz Live** backend (`Node.js` + `Express` + `MongoDB/Mongoose` + `ws` + `Redis Pub/Sub`, pure **JavaScript CommonJS**).

---

## 1. Architecture & Layer Separation

Every folder follows a strict **`<folder><Name>.js` camelCase** naming convention and clean separation of concerns:

```text
HTTP Request
   │
   ▼
app.js (securityHeaders → CORS → JSON parser → CSRF guard → /api/v1 & /api alias)
   │
   ▼
routes/        Thin URL + HTTP method + middleware wiring only
   │
   ▼
middleware/    Auth (JWT/Cookie/RBAC), Joi validation, rate limit, security, error handler
   │
   ▼
controllers/   req/res handling & standardized apiResponse output only
   │
   ▼
services/      All business logic, DB queries/aggregations, AI pipelines, event publishing
   │
   ├── models/       Mongoose schemas & unique compound indexes
   ├── prompts/      Structured LLM prompt templates (Role/Context/Rules/Examples)
   ├── pubsub/       Redis Pub/Sub + in-memory EventBus fallback
   └── ws/           Native WebSocket hub (/ws) with REPLAYING → LIVE buffering
```

### System Communication Flow

```mermaid
flowchart LR
    C["Clients / Postman / WS"] --> API["Express REST (/api/v1 & /api)"]
    C --> WS["WebSocket Hub (/ws?matchId&since)"]
    SIM["Ball Simulator (<= 3s loop)"] --> ENG["serviceMatchEngine.js"]
    API --> DB[("MongoDB")]
    ENG --> DB
    ENG -->|"publish ball / leaderboard"| BUS["pubsubEventBus.js (Redis / Memory)"]
    ENG -.->|"fire-and-forget"| COM["serviceCommentary.js (M6a / G2)"]
    COM --> LLM["serviceLlm.js"]
    COM --> DB
    COM -->|"publish commentary / summary"| BUS
    BUS --> WS
    API -->|"Ask (M6b) / Moderation (M5)"| LLM
```

---

## 2. Major Parts Covered

### A. Bootstrap, Config & Database Reliability
- **Server bootstrap & graceful shutdown** (`src/server.js`): `validateConfig()` → `connectToMongo()` → `seedDatabase()` → `eventBus.connect()` → HTTP + WS server → `startSimulator("demo")`. Handles `SIGINT`/`SIGTERM`, `unhandledRejection`, and `uncaughtException`.
- **Centralized env config** (`src/config.js`, `.env`, `.env.example`): Validates required `MONGODB_URI`, `JWT_SECRET`, and `JWT_REFRESH_SECRET`; clamps `SIM_INTERVAL_MS` to `500–3000 ms`.
- **Resilient MongoDB connection** (`src/db/dbConnect.js`): Automatic SRV DNS fallback (`8.8.8.8`, `1.1.1.1`) for `querySrv ECONNREFUSED` on Atlas `mongodb+srv://` URIs, safe replica-set detection (works on both standalone local MongoDB and Atlas/replica sets), and runtime listeners.
- **Idempotent seeding** (`src/db/dbSeed.js`): Seeds the `admin` user and always-live `demo` match (`_id: "demo"`) using `$setOnInsert` so restarts never wipe live progress or reset `lastSeq`. Supports standalone run (`node src/db/dbSeed.js`).
- **Git hygiene** (root `.gitignore`): Ignores `node_modules/`, real `.env` files, keys/certs, build/log/coverage outputs, while keeping `.env.example` tracked.

### B. Authentication, Roles & Web Security (**M1**)
- **Public signup & login** (`src/routes/routeAuth.js`, `src/controllers/controllerAuth.js`, `src/services/serviceAuth.js`):
  - Passwords hashed with `bcrypt` (`10` salt rounds).
  - Defense-in-depth normalization for `email` (`trim().toLowerCase()`) and `name` (`trim()` + collapse spaces) in **both** `serviceAuth.js` and `modelUser.js`.
  - Only two roles enforced server-side: **`fan`** and **`admin`**. Public signup always forces `role: "fan"` (Joi `stripUnknown: true` strips any client-supplied `role: "admin"`).
- **Dual JWT system (Access + Refresh rotation)**:
  - Access token (`JWT_SECRET`, `15m`, `type: "access"`).
  - Refresh token (`JWT_REFRESH_SECRET`, `7d`, `type: "refresh"`, unique `jti`).
  - Only the **SHA-256 hash** (`refreshTokenHash`) is stored in MongoDB (never raw JWTs).
  - `POST /api/v1/auth/refresh` verifies with `crypto.timingSafeEqual`, rotates **both** tokens, and detects/blocks stolen token reuse.
  - Refresh tokens are explicitly rejected if passed as Bearer access tokens.
- **Logout & revocation**:
  - `POST /api/v1/auth/logout` accepts either a valid access token **or** a refresh token (body/cookie), so `refreshTokenHash` is cleared to `null` even if the `15m` access token has already expired.
  - Access token is added to the revocation store until its `exp` (`401 "Token has been revoked"`).
- **HttpOnly cookies + CSRF double-submit protection** (`src/utils/utilCookies.js`, `src/middleware/middlewareSecurity.js`):
  - Sets `HttpOnly` `token` (`15m`) and `refreshToken` (`7d`) cookies (XSS-safe).
  - Sets `csrfToken` cookie paired with `X-CSRF-Token` header verification on mutating cookie-authenticated requests (Bearer clients like Postman/contract tests remain unaffected).
  - Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `X-XSS-Protection: 0`, `Permissions-Policy`).
  - CORS configured with `credentials: true` and `allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token"]`.
- **Auth brute-force rate limiting** (`src/middleware/middlewareRateLimit.js`, `src/routes/routeAuth.js`):
  - `POST /auth/login`: `10` attempts / `15 min` per `ip:email` (`429` + `Retry-After` + `X-RateLimit-*` headers).
  - `POST /auth/signup`: `10` requests / `15 min` per IP (`429`).
  - `POST /auth/refresh`: `20` requests / `15 min` per IP (`429`).

### C. Validation, Error Handling & Standardized Responses
- **Joi validation** (`src/validators/validatorSchemas.js`, `src/middleware/middlewareValidate.js`):
  - Validates `body`, `query`, and `params` for every endpoint before controllers run (`abortEarly: false`, `stripUnknown: true`, `convert: true`).
  - Returns clean `400` responses with field-level `details`.
- **Centralized error handling** (`src/utils/utilAppError.js`, `src/middleware/middlewareErrorHandler.js`):
  - `AppError` static helpers (`badRequest`, `unauthorized`, `forbidden`, `notFound`, `conflict`, `unprocessable`, `tooManyRequests`).
  - `asyncHandler` removes repetitive `try/catch` blocks across controllers.
  - Maps invalid JSON (`400`), Mongoose `ValidationError`/`CastError` (`400`), duplicate key `11000` (`409`), JWT errors (`401`), moderation `422` (preserving `reason`), and unexpected `500` errors cleanly.
- **Uniform API responses** (`src/utils/utilApiResponse.js`):
  - `sendSuccess` → `{ success: true, ...payload }` (preserves top-level contract keys `status`, `token`, `user`, `balls`, `answer`, `leaderboard`).
  - `sendError` → `{ success: false, error, ...extra }`.
- **Structured JSON logging** (`src/utils/utilLogger.js`).

### D. API Versioning
- **`src/routes/routeV1.js`** mounted in `src/app.js` at:
  - **`/api/v1/...`** (canonical versioned API, with `X-API-Version: v1` response header).
  - **`/api/...`** (backward-compatible alias for evaluation contract tests).

### E. Live Match Data Model, Simulator & Scoreboard (**M2**)
- **MongoDB models** (`src/models/`):
  - `modelUser.js` — unique normalized `email`, `passwordHash`, `name`, `role` (`fan | admin`), `refreshTokenHash`.
  - `modelMatch.js` — String `_id` (supports `"demo"`), `loopCount`, atomic `lastSeq`, `currentInnings`, `currentOver`, `oversLimit`, `activeState`.
  - `modelBall.js` — unique compound index `(matchId, seq)`, `loopCount`, `innings`, `overNum`, `ballInOver`, `isLegal`, `runs`, `isWicket`, nullable `aiCommentary`, embedded `scoreboard`.
  - `modelPrediction.js` — unique compound index `(matchId, userId, loopCount, innings, overNum)`, `bucket`, `status` (`pending | locked | scored`), `actualRuns`, `pointsAwarded`.
  - `modelChatMessage.js` — approved fan messages indexed by `(matchId, createdAt)`.
  - `modelInningsSummary.js` — unique `(matchId, loopCount, innings)`, `summaryText`, 3 grounded `highlights`.
- **Atomic match engine** (`src/services/serviceMatchEngine.js`):
  - Atomically increments `matches.lastSeq` via `$inc` (strictly monotonic even when `demo` loops forever!).
  - Accurate scoreboard math from legal balls only (`overs = floor(L/6).(L%6)`, `runRate = runs / (L/6)` rounded to 2 decimals, safe when `L === 0`).
  - Handles manual admin simulation (`POST /api/v1/matches/:id/simulate`, `1–24` balls or custom event).
- **Always-live ball simulator** (`src/services/serviceSimulator.js`):
  - Self-scheduling `setTimeout` + `inFlight` guard (no overlapping ticks).
  - Interval clamped `<= 3000 ms` (default `2500 ms`); respects `ENABLE_SIMULATOR=false` on secondary cluster instances (**G1**).

### F. Realtime WebSocket Hub & Pub/Sub Scaling (**M3**, **G1**)
- **WebSocket hub** (`src/ws/wsHub.js`) at `/ws?matchId=<id>&since=<seq>`:
  - **`REPLAYING → LIVE` buffer state machine**: replays missed balls (`seq > since`) in ascending order, buffers concurrent live deliveries, deduplicates by `lastSentSeq`, and flushes before switching to `LIVE` — **zero missed balls, zero duplicates**.
  - **Pre-serialized JSON fan-out** (`perMessageDeflate: false`) so payloads are stringified once per ball across all connected sockets (`< 1s` for 50+ clients).
  - `25s` ping/pong heartbeat to terminate dead connections.
- **EventBus** (`src/pubsub/pubsubEventBus.js`):
  - Redis Pub/Sub for multi-instance fan-out (**G1**) with automatic in-memory fallback when `REDIS_URL` is blank.
  - Per-channel listener map, `connect()` / `close()` lifecycle support, and in-memory recent ball tail cache.

### G. Over Predictions & Live Leaderboard (**M4**)
- **Prediction lifecycle** (`src/routes/routePrediction.js`, `src/controllers/controllerPrediction.js`, `src/services/servicePrediction.js`):
  - Buckets: `0-5`, `6-10`, `11+`.
  - Unique compound index blocks double predictions (`E11000` → `409`).
  - Automatically locked when the first ball of the over arrives (`prediction_locked` WS event).
  - Automatically scored when the 6th legal ball finishes the over (`10` exact, `3` adjacent, `0` otherwise) and pushes live `leaderboard` WS update.

### H. Fan Chat, Rate Limiting & AI Moderation (**M5**)
- **Chat flow** (`src/routes/routeChat.js`, `src/controllers/controllerChat.js`, `src/services/serviceChat.js`):
  - Both `fan` and `admin` can post (`{ text }`).
  - **Sliding-window rate limiter** (`src/middleware/middlewareRateLimit.js`): max **5 messages per 10 seconds** → HTTP `429`.
  - **Two-stage moderation** (`src/services/serviceModeration.js`): normalized keyword/leetspeak pre-filter → LLM JSON check → blocks abuse with **HTTP `422`** (never stored or broadcast).
  - Approved messages persist to MongoDB and broadcast via `eventBus` (`type: "chat"`).

### I. AI Features, Prompt Engineering & Guardrails (**M6a**, **M6b**, **G2**)
- **Provider-agnostic LLM client** (`src/services/serviceLlm.js`):
  - Supports **Gemini**, **OpenAI-compatible** (Groq/OpenRouter), and **`mock`** mode (deterministic fallback when `LLM_API_KEY` is blank), with `AbortController` timeouts.
- **Structured prompt module** (`src/prompts/promptTemplates.js`):
  - Every prompt defines **ROLE**, **CONTEXT** (live match metadata), **RULES & guardrails**, **XML prompt-injection defense** (`<QUESTION>`, `<FACTS>`, `<BALL_DATA>`, `<CHAT_MESSAGE>`), strict **OUTPUT FORMAT**, and **few-shot examples**.
- **Async ball commentary (`M6a`) & innings summary (`G2`)** (`src/services/serviceCommentary.js`):
  - Fire-and-forget bounded worker queue (`MAX_CONCURRENCY = 2`, `MAX_QUEUE_SIZE = 200`) — **never blocks live ball delivery**.
  - Generates 1-line ball commentary from `BALL_DATA` only and emits separate `commentary` WS event; generates 3-highlight innings summary on innings end (`modelInningsSummary` + `innings_summary` WS event).
- **Grounded "Ask the Match" (`M6b`)** (`src/services/serviceAskMatch.js`):
  - **4-stage anti-hallucination pipeline:** `detectIntent()` allowlist → MongoDB aggregation `facts` → refusal gate (unanswerable questions refused **without calling LLM**) → constrained LLM (`temperature: 0`) + **`passesNumericVerification()`** (discards any reply containing invented numbers and falls back to a deterministic fact template).

### J. Pagination
| Endpoint | Strategy | Query Params | Response `pagination` Fields |
| :--- | :--- | :--- | :--- |
| `GET /matches/:id/balls` | Forward cursor (`limit + 1`) | `?since=<seq>&limit=<1..500>` | `{ limit, hasMore, nextCursor }` |
| `GET /matches/:id/chat` | Backward cursor (`limit + 1`, sorted `_id: -1`) | `?before=<id>&limit=<1..200>` | `{ limit, hasMore, nextCursor }` |
| `GET /matches/:id/leaderboard` | Page/offset (single MongoDB `$facet` agg) | `?page=<1..>&limit=<1..200>` | `{ page, limit, total, totalPages, hasMore, hasPrev }` |

### K. Testing & Manual Tooling
- **Unit tests** (`tests/unit/core.test.js`, `npm test`): scoreboard math, prediction scoring, keyword moderation, Ask intent & numeric verifier, normalization/revocation, commentary fallback.
- **Contract integration tests** (`tests/integration/contract.test.js`, `npm run test:integration`): verifies every required endpoint and status code (`200/201/400/401/403/409/422/429`).
- **50-client WebSocket load & reconnect replay script** (`tests/ws-load.js`, `npm run test:ws`): verifies `< 1000 ms` fan-out spread across 50 clients and gap-free, duplicate-free `?since=<lastSeq>` replay.
- **Importable Postman collection** (`backend/postman_collection.json`): 6 folders, 20 pre-configured requests with auto-saving token scripts.
- **Dev workflow**: `nodemon src/server.js` (`npm run dev`).

---

## 3. Complete REST & WebSocket Endpoint Reference

All REST routes are available at **both** `/api/v1/...` and `/api/...`.

| Method & Path | Auth | Purpose |
| :--- | :--- | :--- |
| `GET /health` | Public | DB readiness health check (`{ status: "ok" }`) |
| `POST /auth/signup` | Public | Register `fan`, issue tokens + cookies |
| `POST /auth/login` | Public | Login, rotate refresh hash, issue tokens + cookies |
| `POST /auth/refresh` | Refresh token (body/cookie) | Rotate access + refresh tokens with reuse detection |
| `POST /auth/logout` | Access or refresh token | Revoke access token, set `refreshTokenHash = null`, clear cookies |
| `GET /auth/me` | Access token | Current authenticated user profile |
| `GET /matches` | Public | List matches with live scoreboards |
| `GET /matches/:id` | Public | Match details, scoreboard, recent 20 balls, summaries |
| `GET /matches/:id/balls` | Public | Cursor-paginated ball replay (`since`, `limit`) |
| `POST /matches/:id/simulate` | **`admin` only** | Simulate 1–24 balls or custom delivery |
| `POST /matches/:id/predictions` | Authenticated | Submit over bucket (`0-5`, `6-10`, `11+`) |
| `GET /matches/:id/predictions/me` | Authenticated | Current user's picks & points |
| `GET /matches/:id/leaderboard` | Public | Page-paginated ranked leaderboard |
| `GET /matches/:id/chat` | Public | Backward cursor-paginated chat history (`before`, `limit`) |
| `POST /matches/:id/chat` | Authenticated | Rate-limited (`429`) + AI-moderated (`422`) realtime chat |
| `POST /matches/:id/ask` | Public / Optional Auth | Grounded Q&A with refusal gate & numeric verifier |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Live ball/commentary/chat/leaderboard/summary stream + replay |

---

## 4. Walkthrough Cheat Sheet (Likely Evaluation Questions)
1. **How does a reconnecting fan get missed balls without duplicates?**
   `wsHub.js` puts the socket in `REPLAYING` state, queries MongoDB for `seq > since` ascending, buffers any live events arriving mid-query, deduplicates via `_lastSentSeq`, drains the buffer in order, then switches to `LIVE`.
2. **How do you stop the AI from inventing stats?**
   `serviceAskMatch.js` never asks the LLM to recall cricket facts: it extracts exact MongoDB aggregation `facts`, refuses unsupported questions before calling the LLM, prompts with `temperature: 0` + XML-delimited `<FACTS>`, and verifies every output number exists in `facts` via `passesNumericVerification()`.
3. **Why doesn't slow AI commentary delay live scores?**
   `serviceCommentary.js` runs fire-and-forget on a bounded async queue *after* the live `ball` event is already committed and broadcast on WebSocket, sending a separate `commentary` update matched by `seq`.
4. **What breaks first at 100,000 fans?**
   (1) Repeated JSON serialization (mitigated by pre-serializing once per event in `wsHub.js`); (2) Single-node socket FD/memory limits (mitigated by horizontal WS pods via Redis Pub/Sub); (3) Reconnect thundering herd on MongoDB (serve tails from Redis, jittered client backoff); (4) LLM rate limits (commentary runs once per ball per match, never per user); (5) Leaderboard aggregation load (move incremental scores to Redis Sorted Sets).

---

## 5. Remaining Optional / Next Steps
- **Frontend (`frontend/`)** — React live match centre UI (paused until requested).
- **Docker Compose + Nginx (`G1`)** — Run MongoDB `rs0`, Redis, `api-1`, `api-2`, and Nginx round-robin WS proxy locally to test 2-instance scaling live.
- **Distributed revocation & rate limiting** — Move `revokedTokens` (`serviceAuth.js`) and `chatRateLimiter` (`middlewareRateLimit.js`) from in-memory `Map` to Redis when running multiple API instances in production.
