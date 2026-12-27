// HTTP handlers for auth endpoints (inputs pre-validated by Joi middleware)
const authService = require("../services/serviceAuth");
const { asyncHandler } = require("../middleware/middlewareErrorHandler");
const { AppError } = require("../utils/utilAppError");
const { sendSuccess } = require("../utils/utilApiResponse");
const { parseCookies, setAuthCookies, clearAuthCookies } = require("../utils/utilCookies");

const signup = asyncHandler(async (req, res) => {
  const result = await authService.signup(req.body);
  setAuthCookies(res, result);
  return sendSuccess(res, 201, result);
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body);
  setAuthCookies(res, result);
  return sendSuccess(res, 200, result);
});

const refresh = asyncHandler(async (req, res) => {
  const refreshToken = req.body.refreshToken || parseCookies(req).refreshToken || "";
  if (!refreshToken) {
    throw AppError.badRequest("'refreshToken' is required");
  }

  const result = await authService.refreshSession({ refreshToken });
  setAuthCookies(res, result);
  return sendSuccess(res, 200, result);
});

const logout = asyncHandler(async (req, res) => {
  const cookies = parseCookies(req);
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  const result = await authService.logout({
    userId: req.user?.userId || null,
    token: bearerToken || cookies.token || "",
    exp: req.user?.exp || null,
    refreshToken: req.body?.refreshToken || cookies.refreshToken || "",
  });

  clearAuthCookies(res);
  return sendSuccess(res, 200, result);
});

function me(req, res) {
  return sendSuccess(res, 200, {
    user: {
      id: req.user.userId,
      email: req.user.email,
      name: req.user.name,
      role: req.user.role,
    },
  });
}

const forgotPassword = asyncHandler(async (req, res) => {
  const result = await authService.requestPasswordReset(req.body);
  return sendSuccess(res, 200, result);
});

const resetPassword = asyncHandler(async (req, res) => {
  const result = await authService.resetPassword(req.body);
  clearAuthCookies(res);
  return sendSuccess(res, 200, result);
});

module.exports = { signup, login, refresh, logout, forgotPassword, resetPassword, me };
