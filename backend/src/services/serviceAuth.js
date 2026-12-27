// Auth business logic: signup, login, access + refresh token rotation, logout revocation
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const User = require("../models/modelUser");
const { AppError } = require("../utils/utilAppError");
const Logger = require("../utils/utilLogger");
const { sendPasswordResetEmail } = require("./serviceEmail");

const SALT_ROUNDS = 10;

// In-memory access-token revocation store (token -> expiresAtMs).
// For multi-instance G1 production deployments, move to Redis SETEX.
const revokedTokens = new Map();

function pruneExpiredTokens(now = Date.now()) {
  for (const [token, expiresAtMs] of revokedTokens.entries()) {
    if (expiresAtMs <= now) {
      revokedTokens.delete(token);
    }
  }
}

function revokeToken(token, expSeconds) {
  if (!token) return;
  pruneExpiredTokens();
  const fallbackExpMs = Date.now() + 24 * 60 * 60 * 1000;
  const expiresAtMs = Number.isFinite(expSeconds) ? expSeconds * 1000 : fallbackExpMs;
  if (expiresAtMs > Date.now()) {
    revokedTokens.set(token, expiresAtMs);
  }
}

function isTokenRevoked(token) {
  const expiresAtMs = revokedTokens.get(token);
  if (!expiresAtMs) return false;
  if (expiresAtMs <= Date.now()) {
    revokedTokens.delete(token);
    return false;
  }
  return true;
}

function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function normalizeName(name) {
  return typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function hashesMatch(hashA, hashB) {
  if (!hashA || !hashB || hashA.length !== hashB.length) return false;
  return crypto.timingSafeEqual(Buffer.from(hashA, "hex"), Buffer.from(hashB, "hex"));
}

function signAccessToken(user) {
  return jwt.sign(
    {
      type: "access",
      userId: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "15m" }
  );
}

function signRefreshToken(user) {
  const refreshSecret = process.env.JWT_REFRESH_SECRET;
  if (!refreshSecret) {
    throw new Error("JWT_REFRESH_SECRET environment variable is not configured");
  }
  return jwt.sign(
    {
      type: "refresh",
      userId: user._id.toString(),
      jti: crypto.randomUUID(),
    },
    refreshSecret,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d" }
  );
}

function serializeUser(user) {
  return {
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role,
    avatarUrl: user.avatarUrl || null,
  };
}

async function issueAuthTokens(user) {
  const token = signAccessToken(user);
  const refreshToken = signRefreshToken(user);

  await User.updateOne(
    { _id: user._id },
    { $set: { refreshTokenHash: hashToken(refreshToken) } }
  );

  return {
    token,
    refreshToken,
    user: serializeUser(user),
  };
}

async function signup({ email, password, name }) {
  const normalizedEmail = normalizeEmail(email);
  const normalizedName = normalizeName(name);

  const existing = await User.findOne({ email: normalizedEmail }).lean();
  if (existing) {
    throw AppError.conflict("Email is already registered");
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  try {
    // Always enforce role='fan' on public signup
    const user = await User.create({
      email: normalizedEmail,
      passwordHash,
      name: normalizedName,
      role: "fan",
    });

    return await issueAuthTokens(user);
  } catch (error) {
    if (error.code === 11000) {
      throw AppError.conflict("Email is already registered");
    }
    throw error;
  }
}

async function login({ email, password }) {
  const normalizedEmail = normalizeEmail(email);

  const user = await User.findOne({ email: normalizedEmail });
  if (!user) {
    throw AppError.unauthorized("Invalid credentials");
  }
  if (!user.passwordHash) {
    throw AppError.unauthorized("This account uses Google Sign-In. Please continue with Google.");
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw AppError.unauthorized("Invalid credentials");
  }

  return await issueAuthTokens(user);
}

async function refreshSession({ refreshToken }) {
  const refreshSecret = process.env.JWT_REFRESH_SECRET;
  if (!refreshSecret) {
    throw new Error("JWT_REFRESH_SECRET environment variable is not configured");
  }

  let payload;
  try {
    payload = jwt.verify(refreshToken, refreshSecret);
  } catch {
    throw AppError.unauthorized("Invalid or expired refresh token");
  }

  if (payload?.type !== "refresh" || !payload?.userId) {
    throw AppError.unauthorized("Invalid refresh token type");
  }

  const user = await User.findById(payload.userId);
  if (!user || !user.refreshTokenHash) {
    throw AppError.unauthorized("Refresh token has been revoked");
  }

  const incomingHash = hashToken(refreshToken);
  if (!hashesMatch(user.refreshTokenHash, incomingHash)) {
    // Possible reuse of an already-rotated refresh token — revoke stored session
    await User.updateOne({ _id: user._id }, { $set: { refreshTokenHash: null } });
    throw AppError.unauthorized("Refresh token reuse detected; please log in again");
  }

  // Rotate both access and refresh tokens
  return await issueAuthTokens(user);
}

async function logout({ userId, token, exp, refreshToken }) {
  let resolvedUserId = userId || null;
  let tokenExp = exp || null;

  // Resolve & revoke access token if provided and valid
  if (token) {
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET);
      if (payload?.type !== "refresh") {
        resolvedUserId = resolvedUserId || payload.userId;
        tokenExp = tokenExp || payload.exp;
        revokeToken(token, tokenExp);
      }
    } catch {
      // Access token may be expired — fall through and still check refreshToken
    }
  }

  // Fallback: resolve userId from refreshToken so DB hash is cleared even if access token expired
  if (!resolvedUserId && refreshToken && process.env.JWT_REFRESH_SECRET) {
    try {
      const payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
      if (payload?.type === "refresh" && payload?.userId) {
        resolvedUserId = payload.userId;
      }
    } catch {
      // Invalid/expired refresh token — cookies will still be cleared
    }
  }

  if (resolvedUserId) {
    const result = await User.updateOne(
      { _id: resolvedUserId },
      { $set: { refreshTokenHash: null } }
    );
    if (result.matchedCount === 0) {
      Logger.error(`Logout: no user found for userId=${resolvedUserId}`);
    } else {
      Logger.info(
        `Logout: refreshTokenHash set to null for userId=${resolvedUserId} (modified=${result.modifiedCount})`
      );
    }
  } else {
    Logger.info("Logout: no valid access or refresh token provided; cleared cookies only");
  }

  return { message: "Logged out successfully" };
}

const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes

async function requestPasswordReset({ email }) {
  const normalizedEmail = normalizeEmail(email);
  const user = await User.findOne({ email: normalizedEmail });

  // Always return the same generic message to prevent email enumeration
  const genericResponse = {
    message: "If an account exists for that email, a password reset token has been generated.",
  };

  if (!user) {
    return genericResponse;
  }

  const rawResetToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawResetToken);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        resetPasswordTokenHash: tokenHash,
        resetPasswordExpiresAt: expiresAt,
      },
    }
  );

  // Send real email if SMTP_* is configured; in non-production also return devResetToken for easy testing
  let emailSent = false;
  try {
    const mailRes = await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetToken: rawResetToken,
    });
    emailSent = Boolean(mailRes?.sent);
  } catch (err) {
    Logger.error(`Failed to send password reset email to ${user.email}: ${err.message}`);
  }

  Logger.info(`Password reset requested for userId=${user._id} (expires in 15m, emailSent=${emailSent})`);
  if (process.env.NODE_ENV !== "production" && !emailSent) {
    const devUrl = `${(process.env.FRONTEND_URL || process.env.CORS_ORIGIN || "http://localhost:5173").trim().replace(/\/$/, "")}/?resetToken=${rawResetToken}`;
    Logger.info(`[DEV ONLY] Password reset link: ${devUrl}`);
  }

  return genericResponse;
}

async function resetPassword({ token, newPassword }) {
  const tokenHash = hashToken(token);

  const user = await User.findOne({
    resetPasswordTokenHash: tokenHash,
    resetPasswordExpiresAt: { $gt: new Date() },
  });

  if (!user) {
    throw AppError.badRequest("Invalid or expired password reset token");
  }

  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);

  // Update password, consume reset token, and revoke any existing refresh session
  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordHash,
        resetPasswordTokenHash: null,
        resetPasswordExpiresAt: null,
        refreshTokenHash: null,
      },
    }
  );

  Logger.info(`Password reset completed for userId=${user._id}`);
  return { message: "Password has been reset successfully. Please log in again." };
}

function isGoogleOAuthConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

function getGoogleCallbackUrl(req) {
  if (process.env.GOOGLE_CALLBACK_URL?.trim()) {
    return process.env.GOOGLE_CALLBACK_URL.trim();
  }
  const proto = req.headers["x-forwarded-proto"] || req.protocol || "http";
  const host = req.get("host") || "localhost:4000";
  return `${proto}://${host}/api/v1/auth/google/callback`;
}

function buildGoogleAuthUrl({ state, redirectUri }) {
  if (!isGoogleOAuthConfigured()) {
    throw new AppError(503, "Google OAuth is not configured on the server");
  }
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID.trim(),
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

async function authenticateWithGoogleCode({ code, redirectUri }) {
  if (!isGoogleOAuthConfigured()) {
    throw new AppError(503, "Google OAuth is not configured on the server");
  }

  // 1. Exchange authorization code for Google OAuth tokens
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET.trim(),
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw AppError.unauthorized(
      tokenData.error_description || "Failed to exchange Google authorization code"
    );
  }

  // 2. Fetch verified user profile from Google OpenID Connect userinfo
  const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const profile = await profileRes.json().catch(() => ({}));

  if (!profileRes.ok || !profile.email || !profile.email_verified) {
    throw AppError.unauthorized("Google account email is missing or not verified");
  }

  const normalizedEmail = normalizeEmail(profile.email);
  const normalizedName = normalizeName(profile.name || normalizedEmail.split("@")[0]);

  let user = await User.findOne({
    $or: [{ googleId: profile.sub }, { email: normalizedEmail }],
  });

  if (!user) {
    // Always assign role='fan' on public OAuth signup
    user = await User.create({
      email: normalizedEmail,
      name: normalizedName,
      role: "fan",
      authProvider: "google",
      googleId: profile.sub,
      avatarUrl: profile.picture || null,
    });
  } else {
    const updates = {};
    if (!user.googleId) updates.googleId = profile.sub;
    if (!user.avatarUrl && profile.picture) updates.avatarUrl = profile.picture;
    if (Object.keys(updates).length > 0) {
      await User.updateOne({ _id: user._id }, { $set: updates });
      Object.assign(user, updates);
    }
  }

  Logger.info(`Google OAuth login succeeded for userId=${user._id}`);
  return await issueAuthTokens(user);
}

module.exports = {
  signup,
  login,
  refreshSession,
  logout,
  requestPasswordReset,
  resetPassword,
  isGoogleOAuthConfigured,
  getGoogleCallbackUrl,
  buildGoogleAuthUrl,
  authenticateWithGoogleCode,
  revokeToken,
  isTokenRevoked,
  normalizeEmail,
  normalizeName,
  signUserToken: signAccessToken,
  signAccessToken,
  signRefreshToken,
  serializeUser,
};
