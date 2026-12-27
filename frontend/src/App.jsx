// Root React application shell: sticky header, live WS indicator, MatchCentre, AuthModal
import { useCallback, useEffect, useState } from "react";
import { matchApi } from "./api/client";
import { useAuth } from "./context/contextAuth";
import MatchCentre from "./pages/MatchCentre";
import AuthModal from "./pages/AuthModal";

const STATUS_LABELS = {
  live: "LIVE",
  connecting: "Connecting",
  reconnecting: "Reconnecting",
  offline: "Offline",
};

export default function App() {
  const { status, user, isAuthenticated, logout, submitting } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState("demo");
  const [socketMeta, setSocketMeta] = useState({ connectionState: "connecting", lastSeq: 0 });
  const [wicketAlerts, setWicketAlerts] = useState(
    () => typeof Notification !== "undefined" && Notification.permission === "granted"
  );

  useEffect(() => {
    matchApi
      .list()
      .then((data) => {
        const list = data.matches || [];
        setMatches(list);
        if (list.length > 0 && !list.some((m) => m.id === "demo")) {
          setSelectedMatchId(list[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const handleSocketStatusChange = useCallback((meta) => {
    setSocketMeta(meta);
  }, []);

  async function toggleWicketAlerts() {
    if (typeof Notification === "undefined") return;
    if (wicketAlerts) {
      setWicketAlerts(false);
      return;
    }
    const perm =
      Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
    setWicketAlerts(perm === "granted");
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-group">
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
        </div>

        <div className="header-right">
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
          {matches.length > 1 && (
            <label className="sr-only" htmlFor="match-select">
              Select match
            </label>
          )}
          {matches.length > 1 && (
            <select
              id="match-select"
              className="match-select"
              value={selectedMatchId}
              onChange={(e) => setSelectedMatchId(e.target.value)}
            >
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.teamA} vs {m.teamB}
                </option>
              ))}
            </select>
          )}

          {status === "loading" ? (
            <span className="muted-text" aria-live="polite">
              Checking...
            </span>
          ) : isAuthenticated ? (
            <div className="user-bar">
              <span className="user-pill">
                {user.name} <span className="role-tag">{user.role}</span>
              </span>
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
        <MatchCentre
          matchId={selectedMatchId}
          wicketAlertsEnabled={wicketAlerts}
          onRequireAuth={() => setAuthOpen(true)}
          onSocketStatusChange={handleSocketStatusChange}
        />
      </main>

      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}
