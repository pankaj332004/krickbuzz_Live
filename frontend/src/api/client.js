// Secure API client using HttpOnly cookies + CSRF double-submit header
// Never stores JWT tokens in localStorage or sessionStorage (XSS-safe).

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://localhost:4000").replace(/\/$/, "");
const API_PREFIX = `${API_BASE}/api/v1`;
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function resolveMediaUrl(url) {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  return `${API_BASE}${url.startsWith("/") ? "" : "/"}${url}`;
}

let refreshPromise = null;
let sessionExpiredHandler = null;
let csrfTokenMemory = "";

export function setSessionExpiredHandler(handler) {
  sessionExpiredHandler = typeof handler === "function" ? handler : null;
}

function readCookie(name) {
  if (typeof document === "undefined") return "";
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return "";
}

function getCsrfToken() {
  return csrfTokenMemory || readCookie("csrfToken");
}

function captureCsrfToken(res) {
  const headerToken = res.headers.get("x-csrf-token");
  if (headerToken !== null) {
    csrfTokenMemory = headerToken;
  }
}

function buildQuery(params = {}) {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      qs.set(key, String(value));
    }
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : "";
}

async function refreshSessionOnce() {
  if (!refreshPromise) {
    const headers = { "Content-Type": "application/json" };
    const csrfToken = getCsrfToken();
    if (csrfToken) {
      headers["X-CSRF-Token"] = csrfToken;
    }

    refreshPromise = fetch(`${API_PREFIX}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({}),
    })
      .then((res) => {
        captureCsrfToken(res);
        return res.ok;
      })
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function apiRequest(path, { method = "GET", body, retryOn401 = true } = {}) {
  const upperMethod = method.toUpperCase();
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const headers = {};

  if (body !== undefined && !isFormData) {
    headers["Content-Type"] = "application/json";
  }

  // Echo CSRF token in header on all state-changing browser requests
  if (MUTATING_METHODS.has(upperMethod)) {
    const csrfToken = getCsrfToken();
    if (csrfToken) {
      headers["X-CSRF-Token"] = csrfToken;
    }
  }

  const res = await fetch(`${API_PREFIX}${path}`, {
    method: upperMethod,
    credentials: "include",
    headers,
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  });
  captureCsrfToken(res);

  // Automatically rotate cookies once on 401 for non-auth endpoints
  const isAuthEndpoint = /^\/auth\/(login|signup|refresh|logout)$/.test(path);
  if (res.status === 401 && retryOn401 && !isAuthEndpoint) {
    const refreshed = await refreshSessionOnce();
    if (refreshed) {
      return apiRequest(path, { method: upperMethod, body, retryOn401: false });
    }
    if (sessionExpiredHandler) {
      sessionExpiredHandler();
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.reason = data.reason;
    err.details = data.details;
    err.retryAfterSec = data.retryAfterSec;
    throw err;
  }

  return data;
}

export const authApi = {
  me: () => apiRequest("/auth/me", { retryOn401: true }),
  signup: (payload) => apiRequest("/auth/signup", { method: "POST", body: payload, retryOn401: false }),
  login: (payload) => apiRequest("/auth/login", { method: "POST", body: payload, retryOn401: false }),
  refresh: () => apiRequest("/auth/refresh", { method: "POST", body: {}, retryOn401: false }),
  logout: () => apiRequest("/auth/logout", { method: "POST", body: {}, retryOn401: false }),
  forgotPassword: (email) =>
    apiRequest("/auth/forgot-password", { method: "POST", body: { email }, retryOn401: false }),
  resetPassword: ({ token, newPassword }) =>
    apiRequest("/auth/reset-password", {
      method: "POST",
      body: { token, newPassword },
      retryOn401: false,
    }),
};

export const profileApi = {
  get: () => apiRequest("/profile"),
  update: ({ name }) => apiRequest("/profile", { method: "PATCH", body: { name } }),
  changePassword: ({ currentPassword, newPassword }) =>
    apiRequest("/profile/password", {
      method: "PATCH",
      body: { currentPassword, newPassword },
    }),
  uploadAvatar: (file) => {
    const form = new FormData();
    form.append("avatar", file);
    return apiRequest("/profile/avatar", { method: "POST", body: form });
  },
};

export const matchApi = {
  list: () => apiRequest("/matches"),
  create: (payload) => apiRequest("/matches", { method: "POST", body: payload }),
  getDetails: (matchId) => apiRequest(`/matches/${encodeURIComponent(matchId)}`),
  getScorecard: (matchId) => apiRequest(`/matches/${encodeURIComponent(matchId)}/scorecard`),
  getBalls: (matchId, { since = 0, limit = 200 } = {}) =>
    apiRequest(`/matches/${encodeURIComponent(matchId)}/balls${buildQuery({ since, limit })}`),
  simulate: (matchId, payload = { count: 1 }) =>
    apiRequest(`/matches/${encodeURIComponent(matchId)}/simulate`, { method: "POST", body: payload }),
};

export const predictionApi = {
  submit: (matchId, payload) =>
    apiRequest(`/matches/${encodeURIComponent(matchId)}/predictions`, { method: "POST", body: payload }),
  getMine: (matchId) => apiRequest(`/matches/${encodeURIComponent(matchId)}/predictions/me`),
  getLeaderboard: (matchId, { page = 1, limit = 20 } = {}) =>
    apiRequest(`/matches/${encodeURIComponent(matchId)}/leaderboard${buildQuery({ page, limit })}`),
};

export const chatApi = {
  getMessages: (matchId, { before, limit = 50 } = {}) =>
    apiRequest(`/matches/${encodeURIComponent(matchId)}/chat${buildQuery({ before, limit })}`),
  sendMessage: (matchId, text) =>
    apiRequest(`/matches/${encodeURIComponent(matchId)}/chat`, { method: "POST", body: { text } }),
};

export const askApi = {
  ask: (matchId, question) =>
    apiRequest(`/matches/${encodeURIComponent(matchId)}/ask`, { method: "POST", body: { question } }),
};
