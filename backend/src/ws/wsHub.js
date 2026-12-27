// Native WebSocket hub (/ws?matchId=<id>&since=<seq>)
// Supports REPLAYING -> LIVE buffering (no missed balls, no duplicates),
// pre-serialized JSON fan-out for sub-second delivery, heartbeat, and Redis Pub/Sub (G1).
const { WebSocketServer, WebSocket } = require("ws");
const Match = require("../models/modelMatch");
const Ball = require("../models/modelBall");
const { formatBall } = require("../services/serviceMatch");
const eventBus = require("../pubsub/pubsubEventBus");
const Logger = require("../utils/utilLogger");

const HEARTBEAT_INTERVAL_MS = 25000;
const MAX_REPLAY_BALLS = 500;
const MAX_LIVE_BUFFER = 200;

const ALLOWED_REACTION_EMOJIS = new Set(["🔥", "🏏", "💥", "😱", "👏", "🎉"]);
const REACTION_COOLDOWN_MS = 350;

class WsHub {
  constructor() {
    this.wss = null;
    this.rooms = new Map(); // matchId -> Set<WebSocket>
    this.subscribedChannels = new Set();
    this.heartbeatTimer = null;
  }

  attach(server) {
    if (this.wss) return this.wss;

    this.wss = new WebSocketServer({
      server,
      path: "/ws",
      perMessageDeflate: false, // Faster CPU fan-out for small live JSON frames
    });

    this.wss.on("connection", (ws, req) => {
      this.handleConnection(ws, req).catch((err) => {
        Logger.error(`WS connection error: ${err.message}`);
        this.safeSend(ws, JSON.stringify({ type: "error", message: "Connection failed" }));
        ws.close(1011, "Internal error");
      });
    });

    this.heartbeatTimer = setInterval(() => this.runHeartbeat(), HEARTBEAT_INTERVAL_MS);
    if (typeof this.heartbeatTimer.unref === "function") {
      this.heartbeatTimer.unref();
    }

    Logger.info("WebSocket hub attached at /ws");
    return this.wss;
  }

  getSubscriberCount(matchId) {
    return this.rooms.get(String(matchId))?.size || 0;
  }

  safeSend(ws, rawPayload) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(rawPayload);
    }
  }

  async ensureRoomSubscribed(matchId) {
    const channel = `match:${matchId}:events`;
    if (this.subscribedChannels.has(channel)) return;

    this.subscribedChannels.add(channel);
    await eventBus.subscribe(channel, (event, rawPayload) => {
      this.broadcast(matchId, event, rawPayload);
    });
  }

  broadcast(matchId, event, rawPayload) {
    const clients = this.rooms.get(matchId);
    if (!clients || clients.size === 0) return;

    // Pre-serialize once per event for all connected sockets
    const raw = rawPayload || JSON.stringify(event);
    const isBall = event && event.type === "ball" && Number.isInteger(event.seq);

    for (const ws of clients) {
      if (ws.readyState !== WebSocket.OPEN) continue;

      if (ws._state === "REPLAYING") {
        if (ws._liveBuffer.length >= MAX_LIVE_BUFFER) {
          ws.close(4008, "Slow consumer");
          continue;
        }
        ws._liveBuffer.push({ event, raw });
        continue;
      }

      if (isBall) {
        if (event.seq <= ws._lastSentSeq) continue; // Deduplicate
        ws._lastSentSeq = event.seq;
      }
      ws.send(raw);
    }
  }

  async handleConnection(ws, req) {
    const url = new URL(req.url || "/ws", "http://localhost");
    const matchId = (url.searchParams.get("matchId") || "").trim();
    const rawSince = url.searchParams.get("since");

    if (!matchId) {
      this.safeSend(ws, JSON.stringify({ type: "error", message: "Query parameter 'matchId' is required" }));
      ws.close(1008, "Missing matchId");
      return;
    }

    const matchExists = await Match.exists({ _id: matchId });
    if (!matchExists) {
      this.safeSend(ws, JSON.stringify({ type: "error", message: "Match not found" }));
      ws.close(1008, "Match not found");
      return;
    }

    const parsedSince = rawSince !== null && rawSince !== "" ? Number(rawSince) : null;
    const shouldReplay = parsedSince !== null && Number.isInteger(parsedSince) && parsedSince >= 0;

    ws.isAlive = true;
    ws._matchId = matchId;
    ws._lastSentSeq = shouldReplay ? parsedSince : 0;
    ws._state = shouldReplay ? "REPLAYING" : "LIVE";
    ws._liveBuffer = [];
    ws._lastReactionAt = 0;

    ws.on("pong", () => {
      ws.isAlive = true;
    });

    // Ephemeral stadium reactions (zero DB writes; fan-out across rooms/Redis)
    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.type === "reaction" && ALLOWED_REACTION_EMOJIS.has(msg.emoji)) {
          const now = Date.now();
          if (now - ws._lastReactionAt < REACTION_COOLDOWN_MS) return;
          ws._lastReactionAt = now;
          eventBus.publish(`match:${matchId}:events`, {
            type: "reaction",
            matchId,
            emoji: msg.emoji,
            id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
          });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on("close", () => {
      this.removeClient(matchId, ws);
    });

    ws.on("error", (err) => {
      Logger.error(`WS client error (${matchId}): ${err.message}`);
      this.removeClient(matchId, ws);
    });

    // Subscribe room BEFORE adding client & querying DB so no balls slip between query & live
    await this.ensureRoomSubscribed(matchId);

    let room = this.rooms.get(matchId);
    if (!room) {
      room = new Set();
      this.rooms.set(matchId, room);
    }
    room.add(ws);

    if (shouldReplay) {
      await this.replayAndFlush(ws, matchId, parsedSince);
    }
  }

  async replayAndFlush(ws, matchId, sinceSeq) {
    try {
      const missed = await Ball.find({ matchId, seq: { $gt: sinceSeq } })
        .sort({ seq: 1 })
        .limit(MAX_REPLAY_BALLS)
        .lean();

      if (ws.readyState !== WebSocket.OPEN) return;

      for (const ballDoc of missed) {
        if (ballDoc.seq <= ws._lastSentSeq) continue;
        ws._lastSentSeq = ballDoc.seq;
        ws.send(JSON.stringify(formatBall(ballDoc)));
      }

      // Drain live events buffered during async DB replay, strictly ordered and deduplicated
      const buffered = ws._liveBuffer.splice(0);
      for (const item of buffered) {
        if (item.event?.type === "ball" && Number.isInteger(item.event.seq)) {
          if (item.event.seq <= ws._lastSentSeq) continue;
          ws._lastSentSeq = item.event.seq;
        }
        this.safeSend(ws, item.raw);
      }

      ws._state = "LIVE";
    } catch (err) {
      Logger.error(`WS replay failed (${matchId}, since=${sinceSeq}): ${err.message}`);
      this.safeSend(ws, JSON.stringify({ type: "error", message: "Replay failed" }));
      ws.close(1011, "Replay error");
    }
  }

  removeClient(matchId, ws) {
    const room = this.rooms.get(matchId);
    if (!room) return;
    room.delete(ws);
    if (room.size === 0) {
      this.rooms.delete(matchId);
    }
  }

  runHeartbeat() {
    if (!this.wss) return;
    for (const ws of this.wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }

  async close() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (!this.wss) return;

    for (const ws of this.wss.clients) {
      ws.close(1001, "Server shutting down");
    }
    await new Promise((resolve) => this.wss.close(resolve));
    this.wss = null;
    this.rooms.clear();
  }
}

module.exports = new WsHub();
