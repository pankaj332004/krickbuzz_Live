// Bearer JWT authentication and role guard middleware
const jwt = require("jsonwebtoken");
const Logger = require("../utils/utilLogger");
const { sendError } = require("../utils/utilApiResponse");
const { isTokenRevoked } = require("../services/serviceAuth");

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET environment variable is not configured");
  }
  return secret;
}

function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token || null;
}

function authenticateToken(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return sendError(res, 401, "Missing or invalid authorization header");
  }

  try {
    if (isTokenRevoked(token)) {
      return sendError(res, 401, "Token has been revoked");
    }
    const payload = jwt.verify(token, getJwtSecret());
    if (payload.type === "refresh") {
      return sendError(res, 401, "Refresh token cannot be used as an access token");
    }
    req.token = token;
    req.user = payload; // { type, userId, email, name, role, exp }
    return next();
  } catch (err) {
    Logger.error(`JWT verification failed: ${err.message}`);
    return sendError(res, 401, "Invalid or expired token");
  }
}

function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return next();
  }

  const token = extractBearerToken(req);
  if (!token) {
    return sendError(res, 401, "Invalid authorization header format");
  }

  try {
    if (isTokenRevoked(token)) {
      return sendError(res, 401, "Token has been revoked");
    }
    const payload = jwt.verify(token, getJwtSecret());
    if (payload.type === "refresh") {
      return sendError(res, 401, "Refresh token cannot be used as an access token");
    }
    req.token = token;
    req.user = payload;
    return next();
  } catch (err) {
    Logger.error(`Optional JWT verification failed: ${err.message}`);
    return sendError(res, 401, "Invalid or expired token");
  }
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.user || req.user.role !== role) {
      return sendError(res, 403, `${role} role required`);
    }
    return next();
  };
}

const requireAdmin = requireRole("admin");

module.exports = { authenticateToken, optionalAuth, requireRole, requireAdmin };
