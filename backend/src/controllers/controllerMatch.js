// HTTP handlers for match endpoints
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
  const rawSince = req.query.since;
  const since = rawSince === undefined ? 0 : Number(rawSince);
  if (!Number.isInteger(since) || since < 0) {
    throw AppError.badRequest("Query parameter 'since' must be a non-negative integer");
  }

  const rawLimit = req.query.limit;
  let limit = 200;
  if (rawLimit !== undefined) {
    limit = Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
      throw AppError.badRequest("Query parameter 'limit' must be an integer between 1 and 500");
    }
  }

  const balls = await matchService.getBallsSince(req.params.id, since, limit);
  if (!balls) {
    throw AppError.notFound("Match not found");
  }
  return sendSuccess(res, 200, { balls });
});

const simulate = asyncHandler(async (req, res) => {
  const rawCount = req.body?.count;
  const count = rawCount === undefined ? 1 : Number(rawCount);
  if (!Number.isInteger(count) || count < 1 || count > 24) {
    throw AppError.badRequest("'count' must be an integer between 1 and 24");
  }

  const customEvent =
    req.body?.event && typeof req.body.event === "object" ? req.body.event : null;
  if (customEvent && count > 1) {
    throw AppError.badRequest("Custom 'event' is only supported when count is 1");
  }

  const result = await matchService.simulateMatchBalls(req.params.id, count, customEvent);
  if (!result) {
    throw AppError.notFound("Match not found");
  }
  return sendSuccess(res, 200, result);
});

module.exports = { listMatches, getMatch, getBalls, simulate };
