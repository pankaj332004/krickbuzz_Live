// HTTP handlers for auth endpoints
const authService = require("../services/serviceAuth");
const { asyncHandler } = require("../middleware/middlewareErrorHandler");
const { AppError } = require("../utils/utilAppError");
const { sendSuccess } = require("../utils/utilApiResponse");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const signup = asyncHandler(async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";

  if (!email || !EMAIL_REGEX.test(email)) {
    throw AppError.badRequest("A valid email is required");
  }
  if (!password || password.length < 6) {
    throw AppError.badRequest("Password must be at least 6 characters");
  }
  if (!name || name.length > 80) {
    throw AppError.badRequest("Name is required (1-80 characters)");
  }

  const result = await authService.signup({ email, password, name });
  return sendSuccess(res, 201, result);
});

const login = asyncHandler(async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";

  if (!email || !password) {
    throw AppError.badRequest("Email and password are required");
  }

  const result = await authService.login({ email, password });
  return sendSuccess(res, 200, result);
});

const refresh = asyncHandler(async (req, res) => {
  const refreshToken =
    typeof req.body?.refreshToken === "string" ? req.body.refreshToken.trim() : "";

  if (!refreshToken) {
    throw AppError.badRequest("'refreshToken' is required");
  }

  const result = await authService.refreshSession({ refreshToken });
  return sendSuccess(res, 200, result);
});

const logout = asyncHandler(async (req, res) => {
  const result = await authService.logout({
    userId: req.user?.userId,
    token: req.token,
    exp: req.user?.exp,
  });

  if (typeof res.clearCookie === "function") {
    res.clearCookie("token");
    res.clearCookie("refreshToken");
  }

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

module.exports = { signup, login, refresh, logout, me };
