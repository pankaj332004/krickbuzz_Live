// Multer upload middleware using memoryStorage (supports Cloudinary cloud upload + local disk fallback)
const path = require("path");
const multer = require("multer");
const { AppError } = require("../utils/utilAppError");

const AVATARS_DIR = path.resolve(__dirname, "../../uploads/avatars");

const MIME_TO_EXT = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

function fileFilter(_req, file, cb) {
  if (!MIME_TO_EXT[file.mimetype]) {
    return cb(AppError.badRequest("Only JPEG, PNG, WebP, or GIF images are allowed"));
  }
  return cb(null, true);
}

const uploadAvatar = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: {
    fileSize: 2 * 1024 * 1024, // 2 MB max
    files: 1,
  },
}).single("avatar");

module.exports = { uploadAvatar, AVATARS_DIR, MIME_TO_EXT };
