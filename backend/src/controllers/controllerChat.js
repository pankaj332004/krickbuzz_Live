// HTTP handlers for fan chat (inputs pre-validated by Joi middleware)
const chatService = require("../services/serviceChat");
const { asyncHandler } = require("../middleware/middlewareErrorHandler");
const { sendSuccess } = require("../utils/utilApiResponse");

const getChat = asyncHandler(async (req, res) => {
  const { before, limit } = req.query;
  const result = await chatService.getMatchChat(req.params.id, { before, limit });
  return sendSuccess(res, 200, result);
});

const postChat = asyncHandler(async (req, res) => {
  const { text } = req.body;
  const message = await chatService.postChatMessage({
    matchId: req.params.id,
    userId: req.user.userId,
    userName: req.user.name || req.user.email || "Fan",
    text,
  });
  return sendSuccess(res, 201, { message });
});

module.exports = { getChat, postChat };
