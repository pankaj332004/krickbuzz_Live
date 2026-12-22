// HTTP handler for grounded Ask-the-Match Q&A
const { askMatchQuestion } = require("../services/serviceAskMatch");
const { asyncHandler } = require("../middleware/middlewareErrorHandler");
const { AppError } = require("../utils/utilAppError");
const { sendSuccess } = require("../utils/utilApiResponse");

const askMatch = asyncHandler(async (req, res) => {
  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  if (!question) {
    throw AppError.badRequest("'question' is required");
  }
  if (question.length > 300) {
    throw AppError.badRequest("'question' must be 300 characters or fewer");
  }

  const result = await askMatchQuestion(req.params.id, question);
  return sendSuccess(res, 200, {
    answer: result.answer,
    grounded: true,
    refused: Boolean(result.refused),
    intent: result.intent,
  });
});

module.exports = { askMatch };
