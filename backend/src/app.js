// Express app setup: CORS, JSON parser, versioned API routes (/api/v1 + /api alias), 404, and errorHandler
const express = require("express");
const cors = require("cors");

const v1Routes = require("./routes/routeV1");
const { notFoundHandler, errorHandler } = require("./middleware/middlewareErrorHandler");

const app = express();

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || true,
    credentials: true,
  })
);
app.use(express.json({ limit: "1mb" }));

// Canonical versioned API
app.use("/api/v1", v1Routes);

// Backward-compatible unversioned alias for evaluation contract tests (/api/health, /api/auth/..., /api/matches/...)
app.use("/api", v1Routes);

// 404 & centralized error handling
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
