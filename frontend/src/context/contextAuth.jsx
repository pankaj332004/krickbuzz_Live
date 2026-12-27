// Auth state management (useReducer + HttpOnly cookie session + cross-tab sync)
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from "react";
import { authApi, profileApi, setSessionExpiredHandler } from "../api/client";

const AuthContext = createContext(null);
const AUTH_CHANNEL_NAME = "krikbuzz-auth";

const initialState = {
  status: "loading", // "loading" | "authenticated" | "unauthenticated"
  user: null,        // { id, email, name, role } — never stores JWT tokens in React state
  error: null,
  submitting: false,
};

function authReducer(state, action) {
  switch (action.type) {
    case "HYDRATE_START":
      return {
        ...state,
        status: state.user ? "authenticated" : "loading",
        error: null,
      };
    case "REQUEST_START":
      return { ...state, submitting: true, error: null };
    case "AUTH_SUCCESS":
      return {
        status: "authenticated",
        user: action.user,
        error: null,
        submitting: false,
      };
    case "AUTH_LOGOUT":
      return {
        status: "unauthenticated",
        user: null,
        error: null,
        submitting: false,
      };
    case "AUTH_ERROR":
      return {
        ...state,
        status: state.user ? "authenticated" : "unauthenticated",
        error: action.error,
        submitting: false,
      };
    case "CLEAR_ERROR":
      return { ...state, error: null };
    default:
      return state;
  }
}

function broadcastAuthEvent(type, user = null) {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    channel.postMessage({ type, user });
    channel.close();
  } catch {
    // Ignore environments without BroadcastChannel support
  }
}

export function AuthProvider({ children }) {
  const [state, dispatch] = useReducer(authReducer, initialState);

  // Hydrate authenticated user from server session cookie (never from localStorage)
  const refreshUser = useCallback(async () => {
    dispatch({ type: "HYDRATE_START" });
    try {
      const data = await profileApi.get();
      if (data?.user) {
        dispatch({ type: "AUTH_SUCCESS", user: data.user });
      } else {
        dispatch({ type: "AUTH_LOGOUT" });
      }
    } catch {
      dispatch({ type: "AUTH_LOGOUT" });
    }
  }, []);

  useEffect(() => {
    // Automatically clear auth state if silent token refresh fails
    setSessionExpiredHandler(() => {
      dispatch({ type: "AUTH_LOGOUT" });
      broadcastAuthEvent("LOGOUT");
    });

    refreshUser();

    // Sync login/logout instantaneously across all open browser tabs
    let channel = null;
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
      channel.onmessage = (event) => {
        if (event.data?.type === "LOGOUT") {
          dispatch({ type: "AUTH_LOGOUT" });
        } else if (event.data?.type === "LOGIN" && event.data?.user) {
          dispatch({ type: "AUTH_SUCCESS", user: event.data.user });
        }
      };
    }

    return () => {
      setSessionExpiredHandler(null);
      if (channel) channel.close();
    };
  }, [refreshUser]);

  const signup = useCallback(async ({ email, password, name }) => {
    dispatch({ type: "REQUEST_START" });
    try {
      const data = await authApi.signup({ email, password, name });
      dispatch({ type: "AUTH_SUCCESS", user: data.user });
      broadcastAuthEvent("LOGIN", data.user);
      return { ok: true, user: data.user };
    } catch (err) {
      dispatch({ type: "AUTH_ERROR", error: err.message });
      return { ok: false, error: err.message };
    }
  }, []);

  const login = useCallback(async ({ email, password }) => {
    dispatch({ type: "REQUEST_START" });
    try {
      const data = await authApi.login({ email, password });
      dispatch({ type: "AUTH_SUCCESS", user: data.user });
      broadcastAuthEvent("LOGIN", data.user);
      return { ok: true, user: data.user };
    } catch (err) {
      dispatch({ type: "AUTH_ERROR", error: err.message });
      return { ok: false, error: err.message };
    }
  }, []);

  const logout = useCallback(async () => {
    dispatch({ type: "REQUEST_START" });
    try {
      await authApi.logout();
    } catch {
      // Always clear local UI state even if the network request fails
    } finally {
      dispatch({ type: "AUTH_LOGOUT" });
      broadcastAuthEvent("LOGOUT");
    }
  }, []);

  const clearError = useCallback(() => {
    dispatch({ type: "CLEAR_ERROR" });
  }, []);

  const value = useMemo(
    () => ({
      ...state,
      isAuthenticated: state.status === "authenticated" && Boolean(state.user),
      isAdmin: state.user?.role === "admin",
      isFan: state.user?.role === "fan",
      signup,
      login,
      logout,
      refreshUser,
      clearError,
    }),
    [state, signup, login, logout, refreshUser, clearError]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an <AuthProvider>");
  }
  return ctx;
}
