// HTTP handlers for predictions & leaderboard (inputs pre-validated by Joi middleware)
const predictionService = require("../services/servicePrediction");
const { asyncHandler } = require("../middleware/middlewareErrorHandler");
const { sendSuccess } = require("../utils/utilApiResponse");

const submitPrediction = asyncHandler(async (req, res) => {
  const { innings, over, bucket } = req.body;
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
  const { page, limit } = req.query;
  const result = await predictionService.getLeaderboardPage(req.params.id, {
    page,
    limit,
    verifyMatch: true,
  });
  return sendSuccess(res, 200, result);
});

module.exports = { submitPrediction, getMyPredictions, getLeaderboard };
