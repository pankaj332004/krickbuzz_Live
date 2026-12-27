// Cookie parsing, HttpOnly auth cookies, and CSRF double-submit token cookie helpers
const crypto = require("crypto");

const ACCESS_COOKIE_MAX_AGE_MS = 15 * 60 * 1000; // 15 minutes
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function parseCookies(req) {
  const header = req?.headers?.cookie;
  if (!header || typeof header !== "string") return {};

  const cookies = {};
  for (const part of header.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawVal = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

function getBaseCookieOptions() {
  const isProd = process.env.NODE_ENV === "production";
  return {
    httpOnly: true, // Prevents JS access (XSS protection)
    secure: isProd, // HTTPS-only in production; works on http://localhost in dev
    sameSite: isProd ? "none" : "lax", // CSRF protection
    path: "/",
  };
}

function getCsrfCookieOptions() {
  const isProd = process.env.NODE_ENV === "production";
  return {
    httpOnly: false, // Must be readable by frontend JS to echo in X-CSRF-Token header
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/",
  };
}

function generateCsrfToken() {
  return crypto.randomBytes(24).toString("hex");
}

function setAuthCookies(res, { token, refreshToken }) {
  const base = getBaseCookieOptions();
  const csrfToken = generateCsrfToken();

  if (token) {
    res.cookie("token", token, { ...base, maxAge: ACCESS_COOKIE_MAX_AGE_MS });
  }
  if (refreshToken) {
    res.cookie("refreshToken", refreshToken, { ...base, maxAge: REFRESH_COOKIE_MAX_AGE_MS });
  }
  // Double-submit CSRF cookie paired with X-CSRF-Token request header
  res.cookie("csrfToken", csrfToken, {
    ...getCsrfCookieOptions(),
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  });
  res.setHeader("X-CSRF-Token", csrfToken);

  return csrfToken;
}

function clearAuthCookies(res) {
  const base = getBaseCookieOptions();
  const csrfBase = getCsrfCookieOptions();
  // Must pass matching path/sameSite/secure options so browsers delete the cookies
  res.clearCookie("token", base);
  res.clearCookie("refreshToken", base);
  res.clearCookie("csrfToken", csrfBase);
  res.setHeader("X-CSRF-Token", "");
}

module.exports = {
  parseCookies,
  getBaseCookieOptions,
  getCsrfCookieOptions,
  generateCsrfToken,
  setAuthCookies,
  clearAuthCookies,
};
