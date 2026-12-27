// Express app setup: security headers, CORS, CSRF guard, versioned API routes (/api/v1 + /api), errorHandler
const express = require("express");
const path = require("path");
const cors = require("cors");

const v1Routes = require("./routes/routeV1");
const docsRoutes = require("./routes/routeDocs");
const { securityHeaders, verifyCsrfForCookies } = require("./middleware/middlewareSecurity");
const { notFoundHandler, errorHandler } = require("./middleware/middlewareErrorHandler");

const app = express();

const corsOrigin = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.trim().replace(/\/+$/, "")
  : true;

app.use(securityHeaders);
app.use(
  cors({
    origin: corsOrigin,
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token"],
    exposedHeaders: ["X-API-Version", "X-CSRF-Token"],
  })
);
app.use(express.json({ limit: "1mb" }));

// Serve uploaded profile avatars statically (cross-origin allowed for frontend <img> tags)
app.use(
  "/uploads",
  (req, res, next) => {
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    next();
  },
  express.static(path.resolve(__dirname, "../uploads"))
);

app.use("/api", verifyCsrfForCookies);

// Interactive Swagger UI (/api/docs) and OpenAPI JSON (/api/docs.json)
app.use("/api", docsRoutes);

// Canonical versioned API
app.use("/api/v1", v1Routes);

// Backward-compatible unversioned alias for evaluation contract tests (/api/health, /api/auth/..., /api/matches/...)
app.use("/api", v1Routes);

// 404 & centralized error handling
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
