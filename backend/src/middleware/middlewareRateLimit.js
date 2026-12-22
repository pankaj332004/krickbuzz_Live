// Sliding-window chat rate limiter (5 msgs / 10s -> HTTP 429)
const Logger = require("../utils/utilLogger");

class SlidingWindowRateLimiter {
  constructor(limit = 5, windowMs = 10000) {
    this.limit = limit;
    this.windowMs = windowMs;
    // { userId: [{ timestamp: 123 }, ...] }
    this.requests = new Map();
  }

  async isAllowed(userId) {
    const now = Date.now();
    const windowStart = now - this.windowMs;

    const userReqs = this.requests.get(userId) || [];

    // Filter out expired requests
    const recentReqs = userReqs.filter(req => req.timestamp >= windowStart);

    if (recentReqs.length >= this.limit) {
      Logger.error(`Rate limit exceeded for user: ${userId}`);
      return { allowed: false };
    }

    recentReqs.push({ timestamp: now });
    this.requests.set(userId, recentReqs);

    return { allowed: true };
  }
}

// Shared rate limiter instance for the app
const chatRateLimiter = new SlidingWindowRateLimiter(5, 10000); // 5 msgs / 10s

module.exports = chatRateLimiter;