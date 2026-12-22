// HTTP handlers for predictions & leaderboard
const predictionService = require("../services/servicePrediction");
const { asyncHandler } = require("../middleware/middlewareErrorHandler");
const { AppError } = require("../utils/utilAppError");
const { sendSuccess } = require("../utils/utilApiResponse");

const submitPrediction = asyncHandler(async (req, res) => {
  const innings = Number(req.body?.innings);
  const over = Number(req.body?.over);
  const bucket = typeof req.body?.bucket === "string" ? req.body.bucket.trim() : "";

  if (![1, 2].includes(innings)) {
    throw AppError.badRequest("'innings' must be 1 or 2");
  }
  if (!Number.isInteger(over) || over < 1) {
    throw AppError.badRequest("'over' must be a positive integer");
  }
  if (!predictionService.VALID_BUCKETS.includes(bucket)) {
    throw AppError.badRequest("'bucket' must be one of: 0-5, 6-10, 11+");
  }

  const prediction = await predictionService.createPrediction({
    matchId: req.params.id,
    userId: req.user.userId,
    innings,
    over,
    bucket,
  });
  return sendSuccess(res, 201, { prediction });
});

const getMyPredictions = asyncHandler(async (req, res) => {
  const predictions = await predictionService.getUserPredictions(
    req.params.id,
    req.user.userId
  );
  return sendSuccess(res, 200, { predictions });
});

const getLeaderboard = asyncHandler(async (req, res) => {
  const rawLimit = req.query.limit;
  let limit = 50;
  if (rawLimit !== undefined) {
    limit = Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
      throw AppError.badRequest("Query parameter 'limit' must be an integer between 1 and 200");
    }
  }

  const leaderboard = await predictionService.getLeaderboard(req.params.id, limit, {
    verifyMatch: true,
  });
  return sendSuccess(res, 200, { leaderboard });
});

module.exports = { submitPrediction, getMyPredictions, getLeaderboard };
