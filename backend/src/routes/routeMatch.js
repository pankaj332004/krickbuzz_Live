// Mounted at /api/matches
const express = require("express");
const matchController = require("../controllers/controllerMatch");
const { authenticateToken, requireAdmin } = require("../middleware/middlewareAuth");

const router = express.Router();

router.get("/", matchController.listMatches);
router.get("/:id", matchController.getMatch);
router.get("/:id/balls", matchController.getBalls);
router.post("/:id/simulate", authenticateToken, requireAdmin, matchController.simulate);

module.exports = router;
