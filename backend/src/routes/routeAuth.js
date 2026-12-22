// Mounted at /api/auth
const express = require("express");
const authController = require("../controllers/controllerAuth");
const { authenticateToken } = require("../middleware/middlewareAuth");

const router = express.Router();

router.post("/signup", authController.signup);
router.post("/login", authController.login);
router.post("/refresh", authController.refresh);
// Logout accepts either a valid access token OR a refresh token (body/cookie)
// so users can always clear refreshTokenHash even if their 15m access token expired
router.post("/logout", authController.logout);
router.get("/me", authenticateToken, authController.me);

module.exports = router;
