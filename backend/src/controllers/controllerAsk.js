// HTTP handler for grounded Ask-the-Match Q&A (inputs pre-validated by Joi middleware)
const { askMatchQuestion } = require("../services/serviceAskMatch");
const { asyncHandler } = require("../middleware/middlewareErrorHandler");
const { sendSuccess } = require("../utils/utilApiResponse");

const askMatch = asyncHandler(async (req, res) => {
  const { question } = req.body;
  const result = await askMatchQuestion(req.params.id, question);
  return sendSuccess(res, 200, {
    answer: result.answer,
    grounded: true,
    refused: Boolean(result.refused),
    intent: result.intent,
  });
});

module.exports = { askMatch };
