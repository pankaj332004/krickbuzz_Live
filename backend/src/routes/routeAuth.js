// Mounted at /api/v1/auth (and aliased at /api/auth)
const express = require("express");
const authController = require("../controllers/controllerAuth");
const { authenticateToken } = require("../middleware/middlewareAuth");
const { validate } = require("../middleware/middlewareValidate");
const { signupSchema, loginSchema, refreshSchema } = require("../validators/validatorSchemas");

const router = express.Router();

router.post("/signup", validate({ body: signupSchema }), authController.signup);
router.post("/login", validate({ body: loginSchema }), authController.login);
router.post("/refresh", validate({ body: refreshSchema }), authController.refresh);
// Logout accepts either a valid access token OR a refresh token (body/cookie)
router.post("/logout", authController.logout);
router.get("/me", authenticateToken, authController.me);

module.exports = router;
