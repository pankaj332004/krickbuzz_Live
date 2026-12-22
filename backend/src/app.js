// Express app setup: CORS, JSON parser, API routes, 404, and centralized errorHandler
const express = require("express");
const cors = require("cors");

const healthRoutes = require("./routes/routeHealth");
const authRoutes = require("./routes/routeAuth");
const matchRoutes = require("./routes/routeMatch");
const predictionRoutes = require("./routes/routePrediction");
const chatRoutes = require("./routes/routeChat");
const askRoutes = require("./routes/routeAsk");
const { notFoundHandler, errorHandler } = require("./middleware/middlewareErrorHandler");

const app = express();

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || true,
    credentials: true,
  })
);
app.use(express.json({ limit: "1mb" }));

// Contract routes
app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/matches", matchRoutes);
app.use("/api/matches", predictionRoutes);
app.use("/api/matches", chatRoutes);
app.use("/api/matches", askRoutes);

// 404 & centralized error handling
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
