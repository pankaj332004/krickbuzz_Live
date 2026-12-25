// Accessible signup and login modal wired to useAuth() state management
import { useEffect, useState } from "react";
import { useAuth } from "../context/contextAuth";

export default function AuthModal({ isOpen, onClose, initialMode = "login" }) {
  const { login, signup, submitting, error, clearError } = useAuth();
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isSignup = mode === "signup";

  function switchMode(nextMode) {
    setMode(nextMode);
    clearError();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const res = isSignup
      ? await signup({ email, password, name })
      : await login({ email, password });

    if (res.ok) {
      setPassword("");
      onClose?.();
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="auth-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="auth-card">
        <div className="auth-header">
          <h2 id="auth-modal-title">{isSignup ? "Create Fan Account" : "Sign In"}</h2>
          <button type="button" onClick={onClose} aria-label="Close authentication modal">
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          {isSignup && (
            <label htmlFor="auth-name">
              Name
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
              />
            </label>
          )}

          <label htmlFor="auth-email">
            Email
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@example.com"
            />
          </label>

          <label htmlFor="auth-password">
            Password
            <div className="password-field">
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                autoComplete={isSignup ? "new-password" : "current-password"}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </label>

          {error && (
            <p role="alert" className="auth-error">
              {error}
            </p>
          )}

          <button type="submit" disabled={submitting}>
            {submitting ? "Please wait..." : isSignup ? "Sign Up" : "Log In"}
          </button>
        </form>

        <p className="auth-switch">
          {isSignup ? "Already have an account?" : "New to Krikbuzz Live?"}{" "}
          <button type="button" onClick={() => switchMode(isSignup ? "login" : "signup")}>
            {isSignup ? "Log in" : "Create account"}
          </button>
        </p>
      </div>
    </div>
  );
}
