// Mounted at /api/matches
const express = require("express");
const chatController = require("../controllers/controllerChat");
const { authenticateToken } = require("../middleware/middlewareAuth");

const router = express.Router();

router.get("/:id/chat", chatController.getChat);
router.post("/:id/chat", authenticateToken, chatController.postChat);

module.exports = router;
