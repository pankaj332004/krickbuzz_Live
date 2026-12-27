// Accessible signup, login, and forgot/reset password modal wired to useAuth()
import { useEffect, useState } from "react";
import { API_BASE, authApi } from "../api/client";
import { useAuth } from "../context/contextAuth";

export default function AuthModal({ isOpen, onClose, initialMode = "login", initialResetToken = "" }) {
  const { login, signup, submitting, error, clearError } = useAuth();
  const [mode, setMode] = useState(initialResetToken ? "forgot" : initialMode); // "login" | "signup" | "forgot"
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Forgot/Reset password state
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [newPassword, setNewPassword] = useState("");
  const [resetStep, setResetStep] = useState(initialResetToken ? "confirm" : "request"); // "request" | "confirm"
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMsg, setResetMsg] = useState(null);

  useEffect(() => {
    if (initialResetToken) {
      setMode("forgot");
      setResetStep("confirm");
      setResetToken(initialResetToken);
    }
  }, [initialResetToken]);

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
  const isForgot = mode === "forgot";

  function switchMode(nextMode) {
    setMode(nextMode);
    setResetStep("request");
    setResetMsg(null);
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

  async function handleForgotSubmit(e) {
    e.preventDefault();
    setResetBusy(true);
    setResetMsg(null);
    try {
      const res = await authApi.forgotPassword(email);
      setResetMsg({
        type: "success",
        text: res.message || "Check your email inbox and click the Reset Password link!",
      });
    } catch (err) {
      setResetMsg({ type: "error", text: err.message });
    } finally {
      setResetBusy(false);
    }
  }

  async function handleResetConfirm(e) {
    e.preventDefault();
    setResetBusy(true);
    setResetMsg(null);
    try {
      const res = await authApi.resetPassword({ token: resetToken, newPassword });
      setMode("login");
      setResetStep("request");
      setResetToken("");
      setNewPassword("");
      setResetMsg({ type: "success", text: res.message });
    } catch (err) {
      setResetMsg({ type: "error", text: err.message });
    } finally {
      setResetBusy(false);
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
          <h2 id="auth-modal-title">
            {isForgot ? "Reset Password" : isSignup ? "Create Fan Account" : "Sign In"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close authentication modal">
            ×
          </button>
        </div>

        {isForgot ? (
          resetStep === "request" ? (
            <form onSubmit={handleForgotSubmit} noValidate>
              <label htmlFor="forgot-email">
                Account Email
                <input
                  id="forgot-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="fan@example.com"
                />
              </label>

              {resetMsg && (
                <p
                  role={resetMsg.type === "error" ? "alert" : "status"}
                  className={`inline-feedback inline-feedback--${resetMsg.type}`}
                >
                  {resetMsg.text}
                </p>
              )}

              <button type="submit" disabled={resetBusy}>
                {resetBusy ? "Sending..." : "Send Reset Link to Email"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetConfirm} noValidate>
              {/* Token comes automatically from the email link (?resetToken=...) */}
              <label htmlFor="reset-new-password">
                New Password
                <input
                  id="reset-new-password"
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 6 characters"
                />
              </label>

              {resetMsg && (
                <p
                  role={resetMsg.type === "error" ? "alert" : "status"}
                  className={`inline-feedback inline-feedback--${resetMsg.type}`}
                >
                  {resetMsg.text}
                </p>
              )}

              <button type="submit" disabled={resetBusy}>
                {resetBusy ? "Updating..." : "Reset Password"}
              </button>
            </form>
          )
        ) : (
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

            {resetMsg && (
              <p role="status" className={`inline-feedback inline-feedback--${resetMsg.type}`}>
                {resetMsg.text}
              </p>
            )}

            <button type="submit" disabled={submitting}>
              {submitting ? "Please wait..." : isSignup ? "Sign Up" : "Log In"}
            </button>
          </form>
        )}

        {!isForgot && (
          <div className="oauth-divider">
            <span>or</span>
          </div>
        )}

        {!isForgot && (
          <button
            type="button"
            className="google-btn"
            onClick={() => {
              window.location.href = `${API_BASE}/api/v1/auth/google`;
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
            Continue with Google
          </button>
        )}

        <div className="auth-switch-group">
          {!isForgot && !isSignup && (
            <p className="auth-switch">
              <button type="button" onClick={() => switchMode("forgot")}>
                Forgot password?
              </button>
            </p>
          )}
          <p className="auth-switch">
            {isForgot
              ? "Remembered your password?"
              : isSignup
              ? "Already have an account?"
              : "New to Krikbuzz Live?"}{" "}
            <button
              type="button"
              onClick={() => switchMode(isForgot ? "login" : isSignup ? "login" : "signup")}
            >
              {isForgot ? "Back to Log in" : isSignup ? "Log in" : "Create account"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
