// Mounted at /api/v1/profile (and aliased at /api/profile)
const express = require("express");
const profileController = require("../controllers/controllerProfile");
const { authenticateToken } = require("../middleware/middlewareAuth");
const { validate } = require("../middleware/middlewareValidate");
const { uploadAvatar } = require("../middleware/middlewareUpload");
const {
  updateProfileSchema,
  changePasswordSchema,
} = require("../validators/validatorSchemas");

const router = express.Router();

router.get("/", authenticateToken, profileController.getProfile);
router.patch(
  "/",
  authenticateToken,
  validate({ body: updateProfileSchema }),
  profileController.updateProfile
);
router.patch(
  "/password",
  authenticateToken,
  validate({ body: changePasswordSchema }),
  profileController.changePassword
);
router.post(
  "/avatar",
  authenticateToken,
  uploadAvatar,
  profileController.uploadAvatar
);

module.exports = router;
