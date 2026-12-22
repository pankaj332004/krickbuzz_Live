// Mounted at /api/v1/matches (and aliased at /api/matches)
const express = require("express");
const askController = require("../controllers/controllerAsk");
const { optionalAuth } = require("../middleware/middlewareAuth");
const { validate } = require("../middleware/middlewareValidate");
const { matchIdParamsSchema, askMatchSchema } = require("../validators/validatorSchemas");

const router = express.Router();

router.post(
  "/:id/ask",
  optionalAuth,
  validate({ params: matchIdParamsSchema, body: askMatchSchema }),
  askController.askMatch
);

module.exports = router;
