// Secure API client using HttpOnly cookies + CSRF double-submit header
// Never stores JWT tokens in localStorage or sessionStorage (XSS-safe).

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://localhost:4000").replace(/\/$/, "");
const API_PREFIX = `${API_BASE}/api/v1`;
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

let refreshPromise = null;
let sessionExpiredHandler = null;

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

async function refreshSessionOnce() {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_PREFIX}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": readCookie("csrfToken"),
      },
      body: JSON.stringify({}),
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function apiRequest(path, { method = "GET", body, retryOn401 = true } = {}) {
  const upperMethod = method.toUpperCase();
  const headers = {};

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  // Echo CSRF cookie in header on all state-changing browser requests
  if (MUTATING_METHODS.has(upperMethod)) {
    const csrfToken = readCookie("csrfToken");
    if (csrfToken) {
      headers["X-CSRF-Token"] = csrfToken;
    }
  }

  const res = await fetch(`${API_PREFIX}${path}`, {
    method: upperMethod,
    credentials: "include", // Automatically attaches HttpOnly token & refreshToken cookies
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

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
};
