// Redis Pub/Sub adapter + ball tail cache with in-memory fallback
const { EventEmitter } = require("events");
const Redis = require("ioredis");
const Logger = require("../utils/utilLogger");

class EventBus {
  constructor() {
    this.localEmitter = new EventEmitter();
    this.localEmitter.setMaxListeners(200);
    this.channelHandlers = new Map(); // channel -> Set<callback>
    this.ballTailCache = new Map(); // matchId -> Array<Ball>
    this.MAX_TAIL = 100;
    this.pub = null;
    this.sub = null;
    this.useRedis = false;
    this.redisBound = false;

    const redisUrl = process.env.REDIS_URL;
    if (redisUrl) {
      try {
        this.pub = new Redis(redisUrl, {
          lazyConnect: true,
          maxRetriesPerRequest: 2,
          retryStrategy: (times) => (times > 5 ? null : Math.min(times * 100, 2000)),
        });
        this.sub = this.pub.duplicate();

        this.pub.on("connect", () => Logger.info("Redis publisher connected"));
        this.pub.on("error", (err) => Logger.error(`Redis pub error: ${err.message}`));
        this.sub.on("error", (err) => Logger.error(`Redis sub error: ${err.message}`));
        this.useRedis = true;
      } catch (err) {
        Logger.error(`Redis init failed, falling back to in-memory bus: ${err.message}`);
        this.useRedis = false;
      }
    }
  }

  async connect() {
    if (!this.useRedis) return false;
    try {
      if (this.pub.status === "wait") await this.pub.connect();
      if (this.sub.status === "wait") await this.sub.connect();
      this.bindRedisMessageHandler();
      Logger.info("Redis EventBus ready (pub/sub active)");
      return true;
    } catch (err) {
      Logger.error(`Redis connect failed, using in-memory fallback: ${err.message}`);
      this.useRedis = false;
      return false;
    }
  }

  bindRedisMessageHandler() {
    if (this.redisBound || !this.sub) return;
    this.redisBound = true;
    this.sub.on("message", (ch, msg) => {
      this.dispatch(ch, msg);
    });
  }

  dispatch(channel, raw) {
    const handlers = this.channelHandlers.get(channel);
    if (!handlers || handlers.size === 0) return;

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      Logger.error(`EventBus message parse error: ${err.message}`);
      return;
    }

    for (const cb of handlers) {
      try {
        cb(parsed, raw);
      } catch (err) {
        Logger.error(`EventBus listener error on ${channel}: ${err.message}`);
      }
    }
  }

  async publish(channel, event) {
    const payload = typeof event === "string" ? event : JSON.stringify(event);
    if (this.useRedis && this.pub && this.pub.status === "ready") {
      try {
        await this.pub.publish(channel, payload);
        return;
      } catch (err) {
        Logger.error(`Redis publish failed, emitting locally: ${err.message}`);
      }
    }
    this.dispatch(channel, payload);
  }

  async subscribe(channel, callback) {
    let handlers = this.channelHandlers.get(channel);
    const isFirstForChannel = !handlers;
    if (!handlers) {
      handlers = new Set();
      this.channelHandlers.set(channel, handlers);
    }
    handlers.add(callback);

    if (isFirstForChannel && this.useRedis && this.sub) {
      try {
        if (this.sub.status === "wait") {
          await this.sub.connect();
        }
        this.bindRedisMessageHandler();
        await this.sub.subscribe(channel);
      } catch (err) {
        Logger.error(`Redis subscribe failed for ${channel}, using local dispatch: ${err.message}`);
      }
    }
  }

  addToTailCache(ball) {
    const key = ball.matchId;
    const current = this.ballTailCache.get(key) || [];
    current.push(ball);
    if (current.length > this.MAX_TAIL) {
      current.shift();
    }
    this.ballTailCache.set(key, current);
  }

  getTailFromCache(matchId, sinceSeq = 0) {
    const tail = this.ballTailCache.get(matchId) || [];
    return tail.filter((b) => b.seq > sinceSeq);
  }

  async close() {
    this.channelHandlers.clear();
    if (this.sub) {
      await this.sub.quit().catch(() => {});
    }
    if (this.pub) {
      await this.pub.quit().catch(() => {});
    }
  }
}

module.exports = new EventBus();
