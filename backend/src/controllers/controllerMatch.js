// HTTP handlers for match endpoints (inputs pre-validated by Joi middleware)
const matchService = require("../services/serviceMatch");
const { asyncHandler } = require("../middleware/middlewareErrorHandler");
const { AppError } = require("../utils/utilAppError");
const { sendSuccess } = require("../utils/utilApiResponse");

const listMatches = asyncHandler(async (req, res) => {
  const matches = await matchService.listMatches();
  return sendSuccess(res, 200, { matches });
});

const getMatch = asyncHandler(async (req, res) => {
  const details = await matchService.getMatchDetails(req.params.id);
  if (!details) {
    throw AppError.notFound("Match not found");
  }
  return sendSuccess(res, 200, details);
});

const getBalls = asyncHandler(async (req, res) => {
  const { since, limit } = req.query;
  const result = await matchService.getBallsSince(req.params.id, since, limit);
  if (!result) {
    throw AppError.notFound("Match not found");
  }
  return sendSuccess(res, 200, result);
});

const simulate = asyncHandler(async (req, res) => {
  const { count, event = null } = req.body;
  const result = await matchService.simulateMatchBalls(req.params.id, count, event);
  if (!result) {
    throw AppError.notFound("Match not found");
  }
  return sendSuccess(res, 200, result);
});

module.exports = { listMatches, getMatch, getBalls, simulate };
