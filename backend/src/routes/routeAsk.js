// Mounted at /api/matches
const express = require("express");
const askController = require("../controllers/controllerAsk");
const { optionalAuth } = require("../middleware/middlewareAuth");

const router = express.Router();

router.post("/:id/ask", optionalAuth, askController.askMatch);

module.exports = router;
