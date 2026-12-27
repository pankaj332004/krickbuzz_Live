// Mounted at /api/v1/matches (and aliased at /api/matches)
const express = require("express");
const matchController = require("../controllers/controllerMatch");
const { authenticateToken, requireAdmin } = require("../middleware/middlewareAuth");
const { validate } = require("../middleware/middlewareValidate");
const {
  matchIdParamsSchema,
  createMatchSchema,
  ballsQuerySchema,
  simulateSchema,
} = require("../validators/validatorSchemas");

const router = express.Router();

router.get("/", matchController.listMatches);
router.post(
  "/",
  authenticateToken,
  requireAdmin,
  validate({ body: createMatchSchema }),
  matchController.createMatch
);
router.get("/:id", validate({ params: matchIdParamsSchema }), matchController.getMatch);
router.get("/:id/scorecard", validate({ params: matchIdParamsSchema }), matchController.getScorecard);
router.get(
  "/:id/balls",
  validate({ params: matchIdParamsSchema, query: ballsQuerySchema }),
  matchController.getBalls
);
router.post(
  "/:id/simulate",
  authenticateToken,
  requireAdmin,
  validate({ params: matchIdParamsSchema, body: simulateSchema }),
  matchController.simulate
);

module.exports = router;
