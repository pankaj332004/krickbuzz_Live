// Web security headers & CSRF double-submit verification for cookie-based auth
const crypto = require("crypto");
const { parseCookies } = require("../utils/utilCookies");
const { sendError } = require("../utils/utilApiResponse");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function securityHeaders(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-XSS-Protection", "0"); // Modern CSP-first guidance
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

  // Expose CSRF cookie token via CORS-protected header so cross-origin SPAs (Vercel -> Render) can read it
  const cookies = parseCookies(req);
  if (cookies.csrfToken) {
    res.setHeader("X-CSRF-Token", cookies.csrfToken);
  }
  next();
}

function tokensEqual(a, b) {
  if (!a || !b || typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Enforce CSRF double-submit check ONLY when authenticating via cookies
// (Bearer API clients like Postman/mobile apps and login/signup are unaffected)
function verifyCsrfForCookies(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  const path = req.path || "";
  if (/^\/(v1\/)?auth\/(login|signup)$/.test(path)) {
    return next();
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return next();
  }

  const cookies = parseCookies(req);
  const hasAuthCookie = Boolean(cookies.token || cookies.refreshToken);
  if (!hasAuthCookie) {
    return next();
  }

  const headerToken = req.headers["x-csrf-token"];
  if (!tokensEqual(cookies.csrfToken, headerToken)) {
    return sendError(res, 403, "Invalid or missing CSRF token");
  }

  return next();
}

module.exports = { securityHeaders, verifyCsrfForCookies };
