// Mounted at /api/auth
const express = require("express");
const authController = require("../controllers/controllerAuth");
const { authenticateToken } = require("../middleware/middlewareAuth");

const router = express.Router();

router.post("/signup", authController.signup);
router.post("/login", authController.login);
router.post("/refresh", authController.refresh);
router.post("/logout", authenticateToken, authController.logout);
router.get("/me", authenticateToken, authController.me);

module.exports = router;
