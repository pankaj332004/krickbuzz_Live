# Krikbuzz Live (MERN - JavaScript)

Real-time cricket match centre with AI commentary, grounded Q&A, predictions, live leaderboard, fan chat moderation, and WebSocket replay.

## Tech Stack
- **MongoDB** (Mongoose) — persistent storage, unique indexes, atomic `seq` counter, aggregations
- **Express.js** — REST API, auth/role middleware, rate limiting
- **React** (Vite, JavaScript/JSX) — mobile-first live match centre UI
- **Node.js** (JavaScript ESM) + **ws** — HTTP server & native WebSocket hub (`/ws?matchId=<id>&since=<seq>`)
- **Redis** — pub/sub fan-out across instances (G1), sliding-window chat rate limit, recent ball cache

## Project Structure
- `backend/` — Express + Mongoose + WebSocket server (`.js`), ball simulator, AI services, tests
- `frontend/` — React (Vite, `.jsx`) mobile-first client
- `nginx/` — Reverse proxy config for 2-instance HTTP + WebSocket scaling (G1)
- `docker-compose.yml` — Local multi-service setup (MongoDB replica set, Redis, API cluster, Nginx)
