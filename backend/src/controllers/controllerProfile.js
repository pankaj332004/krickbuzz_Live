// HTTP handlers for user profile, password change & avatar upload (delegates to serviceProfile)
const profileService = require("../services/serviceProfile");
const { asyncHandler } = require("../middleware/middlewareErrorHandler");
const { sendSuccess } = require("../utils/utilApiResponse");
const { setAuthCookies } = require("../utils/utilCookies");

const getProfile = asyncHandler(async (req, res) => {
  const user = await profileService.getProfile(req.user.userId);
  return sendSuccess(res, 200, { user });
});

const updateProfile = asyncHandler(async (req, res) => {
  const user = await profileService.updateProfile(req.user.userId, req.body);
  return sendSuccess(res, 200, { user });
});

const changePassword = asyncHandler(async (req, res) => {
  const result = await profileService.changePassword(req.user.userId, req.body);
  setAuthCookies(res, result);
  return sendSuccess(res, 200, result);
});

const uploadAvatar = asyncHandler(async (req, res) => {
  const user = await profileService.updateAvatar(req.user.userId, req.file);
  return sendSuccess(res, 200, {
    message: "Profile image updated successfully",
    avatarUrl: user.avatarUrl,
    user,
  });
});

module.exports = { getProfile, updateProfile, changePassword, uploadAvatar };
