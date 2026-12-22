// Root React application component wired to AuthContext state
import { useState } from "react";
import { useAuth } from "./context/contextAuth";
import AuthModal from "./pages/AuthModal";

export default function App() {
  const { status, user, isAuthenticated, logout, submitting } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>Krikbuzz Live</h1>
        <div className="auth-bar">
          {status === "loading" && <span aria-live="polite">Checking session...</span>}
          {status !== "loading" && isAuthenticated && (
            <>
              <span>
                {user.name} ({user.role})
              </span>
              <button type="button" onClick={logout} disabled={submitting}>
                {submitting ? "Logging out..." : "Logout"}
              </button>
            </>
          )}
          {status !== "loading" && !isAuthenticated && (
            <button type="button" onClick={() => setAuthOpen(true)}>
              Log In / Sign Up
            </button>
          )}
        </div>
      </header>

      <main>
        <p>Live match centre ready.</p>
      </main>

      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}
