// Mounted at /api/v1/matches (and aliased at /api/matches)
const express = require("express");
const chatController = require("../controllers/controllerChat");
const { authenticateToken } = require("../middleware/middlewareAuth");
const { validate } = require("../middleware/middlewareValidate");
const {
  matchIdParamsSchema,
  chatQuerySchema,
  chatMessageSchema,
} = require("../validators/validatorSchemas");

const router = express.Router();

router.get(
  "/:id/chat",
  validate({ params: matchIdParamsSchema, query: chatQuerySchema }),
  chatController.getChat
);
router.post(
  "/:id/chat",
  authenticateToken,
  validate({ params: matchIdParamsSchema, body: chatMessageSchema }),
  chatController.postChat
);

module.exports = router;
