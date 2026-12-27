// Dedicated Profile page (/profile): avatar upload, display name, password update/reset, and session controls
import { useEffect, useState } from "react";
import { authApi, profileApi, resolveMediaUrl } from "../api/client";
import { useAuth } from "../context/contextAuth";

export default function ProfilePage({ onBack, onRequireAuth }) {
  const { status, user, isAuthenticated, logout, refreshUser, submitting } = useAuth();
  const [nameInput, setNameInput] = useState("");
  const [uploading, setUploading] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [pwdMode, setPwdMode] = useState("none"); // "none" | "change" | "reset"
  const [currentPassword, setCurrentPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetBusy, setResetBusy] = useState(false);

  const [statusMsg, setStatusMsg] = useState(null);

  useEffect(() => {
    if (user?.name) setNameInput(user.name);
  }, [user?.name]);

  if (status === "loading") {
    return (
      <section className="profile-page" aria-label="Profile page">
        <div className="panel">
          <div className="state-box">Loading your profile...</div>
        </div>
      </section>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <section className="profile-page" aria-label="Profile page">
        <div className="panel">
          <div className="panel-header">
            <h2>My Profile</h2>
            <button type="button" className="secondary-btn" onClick={onBack}>
              ← Back to Match
            </button>
          </div>
          <div className="state-box">
            <p>Please sign in to view and manage your profile.</p>
            <button type="button" className="primary-btn" onClick={onRequireAuth}>
              Log In / Sign Up
            </button>
          </div>
        </div>
      </section>
    );
  }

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
      setPwdMode("none");
      setStatusMsg({
        type: "success",
        text: res.message || "Check your email inbox and click the Reset Password link!",
      });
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
      onBack?.();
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
    onBack?.();
  }

  return (
    <section className="profile-page" aria-label="Profile page">
      <div className="panel profile-page-card">
        <div className="panel-header">
          <h2>My Profile</h2>
          <button type="button" className="secondary-btn" onClick={onBack}>
            ← Back to Live Match
          </button>
        </div>

        {/* Avatar + Upload */}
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

        {/* Account Details */}
        <div className="profile-details">
          <div className="profile-row">
            <span className="profile-label">Email</span>
            <span>{user.email}</span>
          </div>
          <div className="profile-row">
            <span className="profile-label">Role</span>
            <span className="role-tag">{user.role}</span>
          </div>
          <div className="profile-row">
            <span className="profile-label">User ID</span>
            <code className="profile-id">{user.id}</code>
          </div>
        </div>

        {/* Edit Display Name */}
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

        {/* Password Update / Reset */}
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
                Change Password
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
    </section>
  );
}
