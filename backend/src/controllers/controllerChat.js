// HTTP handlers for fan chat
const chatService = require("../services/serviceChat");
const { asyncHandler } = require("../middleware/middlewareErrorHandler");
const { AppError } = require("../utils/utilAppError");
const { sendSuccess } = require("../utils/utilApiResponse");

const getChat = asyncHandler(async (req, res) => {
  const rawLimit = req.query.limit;
  let limit = 50;
  if (rawLimit !== undefined) {
    limit = Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
      throw AppError.badRequest("Query parameter 'limit' must be an integer between 1 and 200");
    }
  }

  const messages = await chatService.getMatchChat(req.params.id, limit);
  return sendSuccess(res, 200, { messages });
});

const postChat = asyncHandler(async (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text) {
    throw AppError.badRequest("Message 'text' is required");
  }
  if (text.length > 500) {
    throw AppError.badRequest("Message 'text' must be 500 characters or fewer");
  }

  const message = await chatService.postChatMessage({
    matchId: req.params.id,
    userId: req.user.userId,
    userName: req.user.name || req.user.email || "Fan",
    text,
  });
  return sendSuccess(res, 201, { message });
});

module.exports = { getChat, postChat };
