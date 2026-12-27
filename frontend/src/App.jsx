// Root React application shell: sticky header, match switcher, sound & wicket alerts, MatchCentre, AuthModal
import { useCallback, useEffect, useState } from "react";
import { matchApi, resolveMediaUrl } from "./api/client";
import { useAuth } from "./context/contextAuth";
import MatchCentre from "./pages/MatchCentre";
import AuthModal from "./pages/AuthModal";
import ProfilePage from "./pages/ProfilePage";

const STATUS_LABELS = {
  live: "LIVE",
  connecting: "Connecting",
  reconnecting: "Reconnecting",
  offline: "Offline",
};

export default function App() {
  const { status, user, isAuthenticated, logout, refreshUser, submitting } = useAuth();
  const [authOpen, setAuthOpen] = useState(() =>
    new URLSearchParams(window.location.search).has("resetToken")
  );
  const [oauthNotice, setOauthNotice] = useState(() =>
    new URLSearchParams(window.location.search).get("oauthError") || ""
  );
  const [urlResetToken, setUrlResetToken] = useState(
    () => new URLSearchParams(window.location.search).get("resetToken") || ""
  );
  const [currentPath, setCurrentPath] = useState(() => window.location.pathname || "/");
  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState("demo");
  const [socketMeta, setSocketMeta] = useState({ connectionState: "connecting", lastSeq: 0 });
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [wicketAlerts, setWicketAlerts] = useState(
    () =>
      typeof Notification !== "undefined" &&
      Notification.permission === "granted" &&
      localStorage.getItem("krikbuzz_wicket_alerts") === "on"
  );

  const loadMatches = useCallback(() => {
    matchApi
      .list()
      .then((data) => {
        const list = data.matches || [];
        setMatches(list);
        if (list.length > 0 && !list.some((m) => m.id === selectedMatchId)) {
          setSelectedMatchId(list[0].id);
        }
      })
      .catch(() => {});
  }, [selectedMatchId]);

  useEffect(() => {
    loadMatches();
  }, [loadMatches]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("oauth") === "success") {
      refreshUser();
      window.history.replaceState({}, "", window.location.pathname);
    } else if (params.has("oauthError")) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [refreshUser]);

  useEffect(() => {
    const onPopState = () => setCurrentPath(window.location.pathname || "/");
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback((nextPath) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, "", nextPath);
    }
    setCurrentPath(nextPath);
  }, []);

  const isProfilePage = currentPath === "/profile";

  const handleSocketStatusChange = useCallback((meta) => {
    setSocketMeta(meta);
  }, []);

  async function toggleWicketAlerts() {
    if (typeof Notification === "undefined") return;
    if (wicketAlerts) {
      localStorage.setItem("krikbuzz_wicket_alerts", "off");
      setWicketAlerts(false);
      return;
    }
    const perm =
      Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
    const enabled = perm === "granted";
    localStorage.setItem("krikbuzz_wicket_alerts", enabled ? "on" : "off");
    setWicketAlerts(enabled);
  }

  function handleMatchCreated(newMatch) {
    loadMatches();
    if (newMatch?.id) {
      setSelectedMatchId(newMatch.id);
    }
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <button
          type="button"
          className="brand-group brand-btn"
          onClick={() => navigate("/")}
          aria-label="Go to live match centre"
        >
          <div className="brand-logo" aria-hidden="true">
            KL
          </div>
          <div>
            <h1 className="brand-name">Krikbuzz Live</h1>
            <div className="conn-row">
              <span className={`conn-pill conn-pill--${socketMeta.connectionState}`}>
                <span className="conn-dot" />
                {STATUS_LABELS[socketMeta.connectionState] || "Offline"}
              </span>
              {socketMeta.lastSeq > 0 && (
                <span className="seq-tag">seq #{socketMeta.lastSeq}</span>
              )}
            </div>
          </div>
        </button>

        <div className="header-right">
          <button
            type="button"
            className="secondary-btn"
            onClick={() => setSoundEnabled((prev) => !prev)}
            aria-pressed={soundEnabled}
            title="Sound effects on boundaries and wickets"
          >
            {soundEnabled ? "Sound: On" : "Sound: Off"}
          </button>

          {typeof Notification !== "undefined" && (
            <button
              type="button"
              className="secondary-btn"
              onClick={toggleWicketAlerts}
              aria-pressed={wicketAlerts}
              title="Browser notifications for wickets"
            >
              {wicketAlerts ? "Alerts: On" : "Alerts: Off"}
            </button>
          )}

          {matches.length > 0 && (
            <>
              <label className="sr-only" htmlFor="match-select">
                Select match
              </label>
              <select
                id="match-select"
                className="match-select"
                value={selectedMatchId}
                onChange={(e) => setSelectedMatchId(e.target.value)}
              >
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.teamA} vs {m.teamB} ({m.id})
                  </option>
                ))}
              </select>
            </>
          )}

          {status === "loading" ? (
            <span className="muted-text" aria-live="polite">
              Checking...
            </span>
          ) : isAuthenticated ? (
            <div className="user-bar">
              <button
                type="button"
                className="secondary-btn profile-trigger"
                onClick={() => navigate("/profile")}
                aria-label="Open profile page"
              >
                {user.avatarUrl && (
                  <img
                    src={resolveMediaUrl(user.avatarUrl)}
                    alt=""
                    className="header-avatar-mini"
                  />
                )}
                <span className="profile-name-short">{user.name}</span>
                <span className="role-tag">{user.role}</span>
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={logout}
                disabled={submitting}
              >
                {submitting ? "..." : "Logout"}
              </button>
            </div>
          ) : (
            <button type="button" className="primary-btn" onClick={() => setAuthOpen(true)}>
              Log In
            </button>
          )}
        </div>
      </header>

      <main className="app-main">
        {oauthNotice && (
          <div className="inline-feedback inline-feedback--error" role="alert">
            Google sign-in failed: {oauthNotice}
          </div>
        )}
        {isProfilePage ? (
          <ProfilePage
            onBack={() => navigate("/")}
            onRequireAuth={() => setAuthOpen(true)}
          />
        ) : (
          <MatchCentre
            matchId={selectedMatchId}
            wicketAlertsEnabled={wicketAlerts}
            soundEnabled={soundEnabled}
            onMatchCreated={handleMatchCreated}
            onRequireAuth={() => setAuthOpen(true)}
            onSocketStatusChange={handleSocketStatusChange}
          />
        )}
      </main>

      <AuthModal
        isOpen={authOpen}
        initialResetToken={urlResetToken}
        onClose={() => {
          setAuthOpen(false);
          if (urlResetToken) {
            setUrlResetToken("");
            window.history.replaceState({}, "", window.location.pathname);
          }
        }}
      />
    </div>
  );
}
