// Centralized error handling middleware (uses utils/appError and utils/apiResponse)
const Logger = require("../utils/utilLogger");
const { AppError, createHttpError } = require("../utils/utilAppError");
const { sendError } = require("../utils/utilApiResponse");

// Wrap async route/controller handlers so rejections go straight to errorHandler
function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function notFoundHandler(req, res) {
  return sendError(res, 404, `Route not found: ${req.method} ${req.originalUrl}`);
}

function errorHandler(err, req, res, _next) {
  // Malformed JSON request body
  if (err.type === "entity.parse.failed") {
    return sendError(res, 400, "Invalid JSON body");
  }

  // Multer file upload errors
  if (err.name === "MulterError") {
    if (err.code === "LIMIT_FILE_SIZE") {
      return sendError(res, 400, "Image file is too large (maximum 2MB allowed)");
    }
    return sendError(res, 400, err.message);
  }

  // MongoDB duplicate key error (e.g. duplicate email or prediction)
  if (err.code === 11000) {
    return sendError(res, 409, "Duplicate resource conflict");
  }

  // Mongoose validation / cast errors
  if (err.name === "ValidationError") {
    return sendError(res, 400, err.message);
  }
  if (err.name === "CastError") {
    return sendError(res, 400, `Invalid ${err.path}`);
  }

  // JWT errors
  if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
    return sendError(res, 401, "Invalid or expired token");
  }

  // Expected operational HTTP errors (AppError / statusCode < 500)
  if (err.statusCode && err.statusCode < 500) {
    const extra = {};
    if (err.reason) extra.reason = err.reason;
    if (err.details) extra.details = err.details;
    if (err.retryAfterSec) extra.retryAfterSec = err.retryAfterSec;
    return sendError(res, err.statusCode, err.message, extra);
  }

  // Unexpected server errors
  Logger.error(`[${req.method} ${req.originalUrl}] ${err.stack || err.message}`);
  const status = err.statusCode || 500;
  return sendError(res, status, status === 500 ? "Internal server error" : err.message);
}

module.exports = {
  AppError,
  createHttpError,
  asyncHandler,
  notFoundHandler,
  errorHandler,
};
