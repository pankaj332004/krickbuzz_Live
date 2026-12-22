// Mounted at /api/health
const express = require("express");
const healthController = require("../controllers/controllerHealth");

const router = express.Router();

router.get("/", healthController.getHealth);

module.exports = router;
