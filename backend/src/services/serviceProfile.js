// Profile management: fetch profile, update name, change password, and upload avatar (Cloudinary or local disk)
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const bcrypt = require("bcrypt");
const User = require("../models/modelUser");
const { serializeUser, normalizeName, signAccessToken, signRefreshToken } = require("./serviceAuth");
const { AVATARS_DIR, MIME_TO_EXT } = require("../middleware/middlewareUpload");
const { AppError } = require("../utils/utilAppError");
const Logger = require("../utils/utilLogger");

const SALT_ROUNDS = 10;

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
  );
}

function deleteOldAvatarIfLocal(avatarUrl) {
  if (!avatarUrl || typeof avatarUrl !== "string") return;
  if (!avatarUrl.startsWith("/uploads/avatars/")) return;

  const filename = path.basename(avatarUrl);
  const fullPath = path.join(AVATARS_DIR, filename);
  if (fs.existsSync(fullPath)) {
    fs.unlink(fullPath, () => {});
  }
}

async function uploadToCloudinary(file, userId) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET.trim();

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = "krikbuzz_live/avatars";
  const publicId = `user_${userId}`;

  // Cloudinary signature: sorted params + apiSecret hashed with SHA-1
  const toSign = `folder=${folder}&overwrite=true&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash("sha1").update(toSign).digest("hex");

  const dataUri = `data:${file.mimetype};base64,${file.buffer.toString("base64")}`;
  const form = new FormData();
  form.append("file", dataUri);
  form.append("api_key", apiKey);
  form.append("timestamp", String(timestamp));
  form.append("folder", folder);
  form.append("public_id", publicId);
  form.append("overwrite", "true");
  form.append("signature", signature);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
    {
      method: "POST",
      body: form,
    }
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.secure_url) {
    const detail = data?.error?.message || `HTTP ${res.status}`;
    Logger.error(`Cloudinary upload failed for userId=${userId}: ${detail}`);
    throw new AppError(502, `Image upload failed: ${detail}`);
  }

  return data.secure_url;
}

function saveToLocalDisk(file) {
  fs.mkdirSync(AVATARS_DIR, { recursive: true });
  const ext = MIME_TO_EXT[file.mimetype] || ".png";
  const filename = `${crypto.randomUUID()}${ext}`;
  fs.writeFileSync(path.join(AVATARS_DIR, filename), file.buffer);
  return `/uploads/avatars/${filename}`;
}

async function getProfile(userId) {
  const user = await User.findById(userId).lean();
  if (!user) {
    throw AppError.notFound("User not found");
  }
  return serializeUser(user);
}

async function updateProfile(userId, { name }) {
  const normalizedName = normalizeName(name);
  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { name: normalizedName } },
    { new: true }
  ).lean();

  if (!user) {
    throw AppError.notFound("User not found");
  }
  return serializeUser(user);
}

async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await User.findById(userId);
  if (!user) {
    throw AppError.notFound("User not found");
  }
  if (!user.passwordHash) {
    throw AppError.badRequest(
      "This account uses Google Sign-In. Use 'Reset via Email' to set a local password."
    );
  }

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) {
    throw AppError.badRequest("Current password is incorrect");
  }

  if (currentPassword === newPassword) {
    throw AppError.badRequest("New password must be different from your current password");
  }

  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  const token = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  const refreshTokenHash = crypto.createHash("sha256").update(refreshToken).digest("hex");

  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordHash,
        refreshTokenHash,
        resetPasswordTokenHash: null,
        resetPasswordExpiresAt: null,
      },
    }
  );

  Logger.info(`Password updated for userId=${userId}`);
  return {
    message: "Password updated successfully",
    token,
    refreshToken,
    user: serializeUser(user),
  };
}

async function updateAvatar(userId, file) {
  if (!file || !file.buffer) {
    throw AppError.badRequest("Please attach an image file under field name 'avatar'");
  }

  const existing = await User.findById(userId).select("avatarUrl").lean();
  if (!existing) {
    throw AppError.notFound("User not found");
  }

  let avatarUrl;
  if (isCloudinaryConfigured()) {
    avatarUrl = await uploadToCloudinary(file, userId);
    Logger.info(`Uploaded avatar to Cloudinary for userId=${userId}`);
  } else {
    avatarUrl = saveToLocalDisk(file);
  }

  const updated = await User.findByIdAndUpdate(
    userId,
    { $set: { avatarUrl } },
    { new: true }
  ).lean();

  if (existing.avatarUrl && existing.avatarUrl !== avatarUrl) {
    deleteOldAvatarIfLocal(existing.avatarUrl);
  }

  return serializeUser(updated);
}

module.exports = { getProfile, updateProfile, changePassword, updateAvatar };
