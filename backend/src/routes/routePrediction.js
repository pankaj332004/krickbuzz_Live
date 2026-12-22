// Mounted at /api/v1/matches (and aliased at /api/matches)
const express = require("express");
const predictionController = require("../controllers/controllerPrediction");
const { authenticateToken } = require("../middleware/middlewareAuth");
const { validate } = require("../middleware/middlewareValidate");
const {
  matchIdParamsSchema,
  predictionSchema,
  leaderboardQuerySchema,
} = require("../validators/validatorSchemas");

const router = express.Router();

router.post(
  "/:id/predictions",
  authenticateToken,
  validate({ params: matchIdParamsSchema, body: predictionSchema }),
  predictionController.submitPrediction
);
router.get(
  "/:id/predictions/me",
  authenticateToken,
  validate({ params: matchIdParamsSchema }),
  predictionController.getMyPredictions
);
router.get(
  "/:id/leaderboard",
  validate({ params: matchIdParamsSchema, query: leaderboardQuerySchema }),
  predictionController.getLeaderboard
);

module.exports = router;
