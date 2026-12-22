// HTTP handler for health check endpoint
const mongoose = require("mongoose");
const { sendSuccess, sendError } = require("../utils/utilApiResponse");

function getHealth(req, res) {
  const dbReady = mongoose.connection.readyState === 1;
  if (!dbReady) {
    return sendError(res, 503, "Database disconnected", { status: "error", db: "disconnected" });
  }
  return sendSuccess(res, 200, { status: "ok" });
}

module.exports = { getHealth };
