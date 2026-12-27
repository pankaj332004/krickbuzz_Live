// Accessible logged-in user profile modal: avatar upload (Multer/Cloudinary), edit name, reset password & logout
import { useEffect, useState } from "react";
import { authApi, profileApi, resolveMediaUrl } from "../api/client";
import { useAuth } from "../context/contextAuth";

export default function ProfileModal({ isOpen, onClose }) {
  const { user, isAuthenticated, logout, refreshUser, submitting } = useAuth();
  const [nameInput, setNameInput] = useState("");
  const [uploading, setUploading] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Password change & reset state
  const [pwdMode, setPwdMode] = useState("none"); // "none" | "change" | "reset"
  const [currentPassword, setCurrentPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetBusy, setResetBusy] = useState(false);

  const [statusMsg, setStatusMsg] = useState(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    setStatusMsg(null);
    setPwdMode("none");
    setCurrentPassword("");
    setResetToken("");
    setNewPassword("");
    if (user?.name) setNameInput(user.name);

    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose, user?.name]);

  if (!isOpen || !isAuthenticated || !user) return null;

  const avatarSrc = resolveMediaUrl(user.avatarUrl);
  const initials = (user.name || user.email || "F").slice(0, 2).toUpperCase();

  async function handleAvatarChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setStatusMsg(null);
    try {
      await profileApi.uploadAvatar(file);
      await refreshUser();
      setStatusMsg({ type: "success", text: "Profile image updated!" });
    } catch (err) {
      setStatusMsg({ type: "error", text: err.message });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleSaveName(e) {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    setSavingName(true);
    setStatusMsg(null);
    try {
      await profileApi.update({ name: trimmed });
      await refreshUser();
      setStatusMsg({ type: "success", text: "Name updated!" });
    } catch (err) {
      setStatusMsg({ type: "error", text: err.message });
    } finally {
      setSavingName(false);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setResetBusy(true);
    setStatusMsg(null);
    try {
      const res = await profileApi.changePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setPwdMode("none");
      setStatusMsg({ type: "success", text: res.message || "Password updated!" });
    } catch (err) {
      setStatusMsg({ type: "error", text: err.message });
    } finally {
      setResetBusy(false);
    }
  }

  async function handleSendResetToken() {
    setResetBusy(true);
    setStatusMsg(null);
    try {
      const res = await authApi.forgotPassword(user.email);
      setPwdMode("reset");
      if (res.devResetToken) {
        setResetToken(res.devResetToken);
        setStatusMsg({
          type: "success",
          text: "Reset token generated (auto-filled for local dev). Enter your new password below.",
        });
      } else {
        setStatusMsg({ type: "success", text: res.message });
      }
    } catch (err) {
      setStatusMsg({ type: "error", text: err.message });
    } finally {
      setResetBusy(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    setResetBusy(true);
    setStatusMsg(null);
    try {
      const res = await authApi.resetPassword({ token: resetToken, newPassword });
      setStatusMsg({ type: "success", text: res.message });
      await logout();
      onClose?.();
    } catch (err) {
      setStatusMsg({ type: "error", text: err.message });
    } finally {
      setResetBusy(false);
    }
  }

  async function handleRotateSession() {
    setRefreshing(true);
    setStatusMsg(null);
    try {
      await authApi.refresh();
      await refreshUser();
      setStatusMsg({ type: "success", text: "Session cookies rotated successfully." });
    } catch (err) {
      setStatusMsg({ type: "error", text: err.message });
    } finally {
      setRefreshing(false);
    }
  }

  async function handleLogout() {
    await logout();
    onClose?.();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      className="auth-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="auth-card profile-card">
        <div className="auth-header">
          <h2 id="profile-modal-title">My Profile</h2>
          <button type="button" onClick={onClose} aria-label="Close profile modal">
            ×
          </button>
        </div>

        {/* Avatar preview + Multer/Cloudinary file picker */}
        <div className="profile-avatar-row">
          {avatarSrc ? (
            <img src={avatarSrc} alt={`${user.name}'s avatar`} className="profile-avatar-img" />
          ) : (
            <div className="profile-avatar-fallback" aria-hidden="true">
              {initials}
            </div>
          )}
          <div className="profile-avatar-meta">
            <strong>{user.name}</strong>
            <span className="role-tag">{user.role}</span>
            <label className="secondary-btn upload-label">
              {uploading ? "Uploading..." : "Upload Photo"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleAvatarChange}
                disabled={uploading}
                hidden
              />
            </label>
          </div>
        </div>

        <div className="profile-details">
          <div className="profile-row">
            <span className="profile-label">Email</span>
            <span>{user.email}</span>
          </div>
          <div className="profile-row">
            <span className="profile-label">User ID</span>
            <code className="profile-id">{user.id}</code>
          </div>
        </div>

        {/* Edit Name */}
        <form className="chat-form" onSubmit={handleSaveName}>
          <label htmlFor="profile-name-input" className="sr-only">
            Display name
          </label>
          <input
            id="profile-name-input"
            type="text"
            maxLength={80}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Update display name"
            disabled={savingName}
          />
          <button type="submit" className="secondary-btn" disabled={savingName || !nameInput.trim()}>
            {savingName ? "Saving..." : "Save Name"}
          </button>
        </form>

        {/* Password Update / Reset Section */}
        <div className="profile-reset-box">
          <div className="profile-reset-header">
            <span className="profile-label">Password</span>
            <div className="admin-header-actions">
              <button
                type="button"
                className="chip-btn"
                onClick={() => setPwdMode((m) => (m === "change" ? "none" : "change"))}
                disabled={resetBusy}
              >
                Change
              </button>
              <button
                type="button"
                className="chip-btn"
                onClick={handleSendResetToken}
                disabled={resetBusy}
              >
                {resetBusy ? "Sending..." : "Reset via Email"}
              </button>
            </div>
          </div>

          {pwdMode === "change" && (
            <form className="reset-form" onSubmit={handleChangePassword}>
              <input
                type="password"
                required
                placeholder="Current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="New password (min 6 chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <button type="submit" className="primary-btn" disabled={resetBusy}>
                {resetBusy ? "Updating..." : "Save New Password"}
              </button>
            </form>
          )}

          {pwdMode === "reset" && (
            <form className="reset-form" onSubmit={handleResetPassword}>
              <input
                type="text"
                required
                placeholder="Paste reset token"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="New password (min 6 chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <button type="submit" className="primary-btn" disabled={resetBusy}>
                {resetBusy ? "Updating..." : "Update Password & Re-login"}
              </button>
            </form>
          )}
        </div>

        {statusMsg && (
          <p
            role={statusMsg.type === "error" ? "alert" : "status"}
            className={`inline-feedback inline-feedback--${statusMsg.type}`}
          >
            {statusMsg.text}
          </p>
        )}

        <div className="profile-actions">
          <button
            type="button"
            className="secondary-btn"
            onClick={handleRotateSession}
            disabled={refreshing || submitting}
          >
            {refreshing ? "Refreshing..." : "Refresh Session"}
          </button>
          <button
            type="button"
            className="primary-btn"
            onClick={handleLogout}
            disabled={submitting}
          >
            {submitting ? "Logging out..." : "Logout"}
          </button>
        </div>
      </div>
    </div>
  );
}
