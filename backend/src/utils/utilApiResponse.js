// Standardized API response helpers
// Keeps `success: true/false` consistent while preserving top-level contract fields
// (e.g. status, token, user, balls, answer, leaderboard, message).

function sendSuccess(res, statusCode = 200, payload = {}) {
  return res.status(statusCode).json({
    success: true,
    ...payload,
  });
}

function sendError(res, statusCode = 500, message = "Internal server error", extra = {}) {
  return res.status(statusCode).json({
    success: false,
    error: message,
    ...extra,
  });
}

module.exports = { sendSuccess, sendError };
