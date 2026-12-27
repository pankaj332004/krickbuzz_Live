// Sliding-window rate limiters for fan chat (M5) and auth brute-force protection
const Logger = require("../utils/utilLogger");
const { AppError } = require("../utils/utilAppError");

class SlidingWindowRateLimiter {
  constructor(limit = 5, windowMs = 10000, name = "default") {
    this.limit = limit;
    this.windowMs = windowMs;
    this.name = name;
    this.requests = new Map(); // key -> Array<number> (timestamps in ms)
  }

  prune(now = Date.now()) {
    const windowStart = now - this.windowMs;
    for (const [key, timestamps] of this.requests.entries()) {
      const recent = timestamps.filter((ts) => ts >= windowStart);
      if (recent.length === 0) {
        this.requests.delete(key);
      } else {
        this.requests.set(key, recent);
      }
    }
  }

  async isAllowed(key) {
    const now = Date.now();
    const windowStart = now - this.windowMs;

    if (this.requests.size > 1000) {
      this.prune(now);
    }

    const existing = this.requests.get(key) || [];
    const recent = existing.filter((ts) => ts >= windowStart);

    if (recent.length >= this.limit) {
      const oldest = recent[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      Logger.error(`Rate limit (${this.name}) exceeded for key: ${key}`);
      return {
        allowed: false,
        remaining: 0,
        limit: this.limit,
        retryAfterSec,
      };
    }

    recent.push(now);
    this.requests.set(key, recent);

    return {
      allowed: true,
      remaining: Math.max(0, this.limit - recent.length),
      limit: this.limit,
      retryAfterSec: 0,
    };
  }
}

function createRateLimitMiddleware({ limiter, keyFn, message }) {
  return async (req, res, next) => {
    try {
      const key = keyFn ? keyFn(req) : req.ip || "unknown";
      const result = await limiter.isAllowed(key);

      res.setHeader("X-RateLimit-Limit", String(result.limit));
      res.setHeader("X-RateLimit-Remaining", String(result.remaining));

      if (!result.allowed) {
        res.setHeader("Retry-After", String(result.retryAfterSec));
        return next(
          AppError.tooManyRequests(message || "Too many requests. Please try again later.", {
            retryAfterSec: result.retryAfterSec,
          })
        );
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

// Existing chat limiter (M5): 5 messages / 10 seconds
const chatRateLimiter = new SlidingWindowRateLimiter(5, 10000, "chat");

// Auth brute-force protection limiters
const loginRateLimiter = createRateLimitMiddleware({
  limiter: new SlidingWindowRateLimiter(10, 15 * 60 * 1000, "auth-login"),
  keyFn: (req) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    return `${req.ip || "unknown"}:${email}`;
  },
  message: "Too many login attempts. Please try again later.",
});

const signupRateLimiter = createRateLimitMiddleware({
  limiter: new SlidingWindowRateLimiter(10, 15 * 60 * 1000, "auth-signup"),
  keyFn: (req) => req.ip || "unknown",
  message: "Too many signup attempts. Please try again later.",
});

const refreshRateLimiter = createRateLimitMiddleware({
  limiter: new SlidingWindowRateLimiter(20, 15 * 60 * 1000, "auth-refresh"),
  keyFn: (req) => req.ip || "unknown",
  message: "Too many token refresh attempts. Please try again later.",
});

const forgotPasswordRateLimiter = createRateLimitMiddleware({
  limiter: new SlidingWindowRateLimiter(5, 15 * 60 * 1000, "auth-forgot-password"),
  keyFn: (req) => req.ip || "unknown",
  message: "Too many password reset requests. Please try again later.",
});

// Keep default export backward-compatible for serviceChat.js (`require(...).isAllowed(...)`)
chatRateLimiter.SlidingWindowRateLimiter = SlidingWindowRateLimiter;
chatRateLimiter.createRateLimitMiddleware = createRateLimitMiddleware;
chatRateLimiter.chatRateLimiter = chatRateLimiter;
chatRateLimiter.loginRateLimiter = loginRateLimiter;
chatRateLimiter.signupRateLimiter = signupRateLimiter;
chatRateLimiter.refreshRateLimiter = refreshRateLimiter;
chatRateLimiter.forgotPasswordRateLimiter = forgotPasswordRateLimiter;

module.exports = chatRateLimiter;
