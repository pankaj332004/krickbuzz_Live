// Mounted at /api/matches
const express = require("express");
const predictionController = require("../controllers/controllerPrediction");
const { authenticateToken } = require("../middleware/middlewareAuth");

const router = express.Router();

router.post("/:id/predictions", authenticateToken, predictionController.submitPrediction);
router.get("/:id/predictions/me", authenticateToken, predictionController.getMyPredictions);
router.get("/:id/leaderboard", predictionController.getLeaderboard);

module.exports = router;
