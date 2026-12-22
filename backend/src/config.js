// Environment variable loading and validation
require("dotenv").config();

function parsePositiveInt(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

const config = {
  port: parsePositiveInt(process.env.PORT, 4000),
  nodeEnv: process.env.NODE_ENV || "development",
  instanceId: process.env.INSTANCE_ID || "api-1",
  corsOrigin: process.env.CORS_ORIGIN || "http://localhost:5173",
  mongodbUri: process.env.MONGODB_URI || "",
  redisUrl: process.env.REDIS_URL || "",
  jwtSecret: process.env.JWT_SECRET || "",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "15m",
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || "",
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
  enableSimulator: String(process.env.ENABLE_SIMULATOR || "true").toLowerCase() !== "false",
  simIntervalMs: Math.min(3000, Math.max(500, parsePositiveInt(process.env.SIM_INTERVAL_MS, 2500))),
  demoOversLimit: parsePositiveInt(process.env.DEMO_OVERS_LIMIT, 5),
};

function validateConfig() {
  const missing = [];
  if (!config.mongodbUri) missing.push("MONGODB_URI");
  if (!config.jwtSecret) missing.push("JWT_SECRET");
  if (!config.jwtRefreshSecret) missing.push("JWT_REFRESH_SECRET");

  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(", ")}`);
  }
}

module.exports = { config, validateConfig };
