// HTTP handlers for auth endpoints (inputs pre-validated by Joi middleware)
const crypto = require("crypto");
const authService = require("../services/serviceAuth");
const { asyncHandler } = require("../middleware/middlewareErrorHandler");
const { AppError } = require("../utils/utilAppError");
const { sendSuccess } = require("../utils/utilApiResponse");
const {
  parseCookies,
  setAuthCookies,
  clearAuthCookies,
  getBaseCookieOptions,
} = require("../utils/utilCookies");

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

function googleLogin(req, res) {
  const state = crypto.randomBytes(24).toString("hex");
  const redirectUri = authService.getGoogleCallbackUrl(req);
  const authUrl = authService.buildGoogleAuthUrl({ state, redirectUri });

  // Store state in HttpOnly cookie to prevent OAuth CSRF on callback
  res.cookie("oauthState", state, {
    ...getBaseCookieOptions(),
    sameSite: "lax", // Must be sent on cross-site GET redirect back from Google
    maxAge: 10 * 60 * 1000,
  });

  return res.redirect(authUrl);
}

const googleCallback = asyncHandler(async (req, res) => {
  const frontendBase = (
    process.env.FRONTEND_URL ||
    process.env.CORS_ORIGIN ||
    "http://localhost:5173"
  )
    .trim()
    .replace(/\/$/, "");

  const cookies = parseCookies(req);
  const expectedState = cookies.oauthState || "";
  const incomingState = typeof req.query.state === "string" ? req.query.state : "";
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const oauthError = typeof req.query.error === "string" ? req.query.error : "";

  res.clearCookie("oauthState", { ...getBaseCookieOptions(), sameSite: "lax" });

  if (oauthError) {
    return res.redirect(`${frontendBase}/?oauthError=${encodeURIComponent(oauthError)}`);
  }

  if (
    !expectedState ||
    !incomingState ||
    expectedState.length !== incomingState.length ||
    !crypto.timingSafeEqual(Buffer.from(expectedState), Buffer.from(incomingState))
  ) {
    return res.redirect(`${frontendBase}/?oauthError=${encodeURIComponent("Invalid OAuth state")}`);
  }

  if (!code) {
    return res.redirect(`${frontendBase}/?oauthError=${encodeURIComponent("Missing Google code")}`);
  }

  try {
    const redirectUri = authService.getGoogleCallbackUrl(req);
    const result = await authService.authenticateWithGoogleCode({ code, redirectUri });
    setAuthCookies(res, result);
    return res.redirect(`${frontendBase}/?oauth=success`);
  } catch (err) {
    return res.redirect(`${frontendBase}/?oauthError=${encodeURIComponent(err.message)}`);
  }
});

module.exports = {
  signup,
  login,
  refresh,
  logout,
  forgotPassword,
  resetPassword,
  googleLogin,
  googleCallback,
  me,
};
