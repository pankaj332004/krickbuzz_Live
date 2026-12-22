// Dedicated operational error class with HTTP statusCode support
class AppError extends Error {
  constructor(statusCode, message, extra = {}) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.isOperational = true;
    Object.assign(this, extra);
    Error.captureStackTrace?.(this, this.constructor);
  }

  static badRequest(message, extra) {
    return new AppError(400, message, extra);
  }

  static unauthorized(message = "Unauthorized", extra) {
    return new AppError(401, message, extra);
  }

  static forbidden(message = "Forbidden", extra) {
    return new AppError(403, message, extra);
  }

  static notFound(message = "Resource not found", extra) {
    return new AppError(404, message, extra);
  }

  static conflict(message = "Resource conflict", extra) {
    return new AppError(409, message, extra);
  }

  static unprocessable(message = "Unprocessable entity", extra) {
    return new AppError(422, message, extra);
  }

  static tooManyRequests(message = "Too many requests", extra) {
    return new AppError(429, message, extra);
  }
}

function createHttpError(statusCode, message, extra = {}) {
  return new AppError(statusCode, message, extra);
}

module.exports = { AppError, createHttpError };
