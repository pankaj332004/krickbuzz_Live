// API v1 router aggregator (mounted at /api/v1 and aliased at /api for contract compatibility)
const express = require("express");

const healthRoutes = require("./routeHealth");
const authRoutes = require("./routeAuth");
const profileRoutes = require("./routeProfile");
const matchRoutes = require("./routeMatch");
const predictionRoutes = require("./routePrediction");
const chatRoutes = require("./routeChat");
const askRoutes = require("./routeAsk");

const v1Router = express.Router();

// Tag every response with the active API version
v1Router.use((req, res, next) => {
  res.setHeader("X-API-Version", "v1");
  next();
});

v1Router.use("/health", healthRoutes);
v1Router.use("/auth", authRoutes);
v1Router.use("/profile", profileRoutes);
v1Router.use("/matches", matchRoutes);
v1Router.use("/matches", predictionRoutes);
v1Router.use("/matches", chatRoutes);
v1Router.use("/matches", askRoutes);

module.exports = v1Router;
