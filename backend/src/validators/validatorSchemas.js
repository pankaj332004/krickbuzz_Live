// Centralized Joi validation schemas for all Krikbuzz Live backend endpoints
const Joi = require("joi");

const matchIdParamsSchema = Joi.object({
  id: Joi.string().trim().min(1).max(64).required(),
});

const createMatchSchema = Joi.object({
  id: Joi.string()
    .trim()
    .lowercase()
    .pattern(/^[a-z0-9-]+$/)
    .min(2)
    .max(40)
    .required()
    .messages({
      "string.pattern.base": "Match 'id' must contain only lowercase letters, numbers, and hyphens",
    }),
  title: Joi.string().trim().min(3).max(120).required(),
  teamA: Joi.string().trim().uppercase().min(2).max(10).required(),
  teamB: Joi.string().trim().uppercase().min(2).max(10).required(),
  oversLimit: Joi.number().integer().min(1).max(20).default(5),
});

const signupSchema = Joi.object({
  email: Joi.string().trim().lowercase().email().max(254).required().messages({
    "string.email": "A valid email is required",
    "any.required": "A valid email is required",
  }),
  password: Joi.string().min(6).max(72).required().messages({
    "string.min": "Password must be at least 6 characters",
    "string.max": "Password must be 72 characters or fewer",
    "any.required": "Password must be at least 6 characters",
  }),
  name: Joi.string().trim().min(1).max(80).required().messages({
    "string.empty": "Name is required (1-80 characters)",
    "string.max": "Name is required (1-80 characters)",
    "any.required": "Name is required (1-80 characters)",
  }),
});

const loginSchema = Joi.object({
  email: Joi.string().trim().lowercase().email().required().messages({
    "string.email": "A valid email is required",
    "any.required": "Email and password are required",
  }),
  password: Joi.string().min(1).max(72).required().messages({
    "string.empty": "Email and password are required",
    "any.required": "Email and password are required",
  }),
});

// Optional in body because browser clients authenticate via HttpOnly refreshToken cookie
const refreshSchema = Joi.object({
  refreshToken: Joi.string().trim().min(1).optional(),
});

const forgotPasswordSchema = Joi.object({
  email: Joi.string().trim().lowercase().email().max(254).required().messages({
    "string.email": "A valid email is required",
    "any.required": "A valid email is required",
  }),
});

const resetPasswordSchema = Joi.object({
  token: Joi.string().trim().min(16).required().messages({
    "string.empty": "Reset token is required",
    "any.required": "Reset token is required",
  }),
  newPassword: Joi.string().min(6).max(72).required().messages({
    "string.min": "New password must be at least 6 characters",
    "string.max": "New password must be 72 characters or fewer",
    "any.required": "New password is required",
  }),
});

const updateProfileSchema = Joi.object({
  name: Joi.string().trim().min(1).max(80).required().messages({
    "string.empty": "Name is required (1-80 characters)",
    "string.max": "Name is required (1-80 characters)",
    "any.required": "Name is required (1-80 characters)",
  }),
});

const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().min(1).max(72).required().messages({
    "string.empty": "Current password is required",
    "any.required": "Current password is required",
  }),
  newPassword: Joi.string().min(6).max(72).required().messages({
    "string.min": "New password must be at least 6 characters",
    "string.max": "New password must be 72 characters or fewer",
    "any.required": "New password is required",
  }),
});

const ballsQuerySchema = Joi.object({
  since: Joi.number().integer().min(0).default(0).messages({
    "number.base": "Query parameter 'since' must be a non-negative integer",
    "number.integer": "Query parameter 'since' must be a non-negative integer",
    "number.min": "Query parameter 'since' must be a non-negative integer",
  }),
  limit: Joi.number().integer().min(1).max(500).default(200).messages({
    "number.min": "Query parameter 'limit' must be an integer between 1 and 500",
    "number.max": "Query parameter 'limit' must be an integer between 1 and 500",
  }),
});

const simulateEventSchema = Joi.object({
  runs: Joi.number().integer().min(0).max(6).optional(),
  batterRuns: Joi.number().integer().min(0).max(6).optional(),
  extras: Joi.number().integer().min(0).max(6).optional(),
  extraType: Joi.string().valid("wide", "noball", "bye", "legbye", null).optional(),
  isLegal: Joi.boolean().optional(),
  isWicket: Joi.boolean().optional(),
  wicketType: Joi.string().valid("bowled", "caught", "lbw", "runout", "stumped", null).optional(),
});

const simulateSchema = Joi.object({
  count: Joi.number().integer().min(1).max(24).default(1).messages({
    "number.min": "'count' must be an integer between 1 and 24",
    "number.max": "'count' must be an integer between 1 and 24",
  }),
  event: simulateEventSchema.optional(),
}).custom((value, helpers) => {
  if (value.event && value.count > 1) {
    return helpers.message("Custom 'event' is only supported when count is 1");
  }
  return value;
});

const predictionSchema = Joi.object({
  innings: Joi.number().integer().valid(1, 2).required().messages({
    "any.only": "'innings' must be 1 or 2",
    "any.required": "'innings' must be 1 or 2",
  }),
  over: Joi.number().integer().min(1).required().messages({
    "number.min": "'over' must be a positive integer",
    "any.required": "'over' must be a positive integer",
  }),
  bucket: Joi.string().trim().valid("0-5", "6-10", "11+").required().messages({
    "any.only": "'bucket' must be one of: 0-5, 6-10, 11+",
    "any.required": "'bucket' must be one of: 0-5, 6-10, 11+",
  }),
});

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const listLimitQuerySchema = Joi.object({
  limit: Joi.number().integer().min(1).max(200).default(50).messages({
    "number.min": "Query parameter 'limit' must be an integer between 1 and 200",
    "number.max": "Query parameter 'limit' must be an integer between 1 and 200",
  }),
});

const chatQuerySchema = Joi.object({
  before: Joi.string().trim().pattern(OBJECT_ID_REGEX).optional().messages({
    "string.pattern.base": "Query parameter 'before' must be a valid message id",
  }),
  limit: Joi.number().integer().min(1).max(200).default(50).messages({
    "number.min": "Query parameter 'limit' must be an integer between 1 and 200",
    "number.max": "Query parameter 'limit' must be an integer between 1 and 200",
  }),
});

const leaderboardQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1).messages({
    "number.min": "Query parameter 'page' must be a positive integer",
    "number.integer": "Query parameter 'page' must be a positive integer",
  }),
  limit: Joi.number().integer().min(1).max(200).default(50).messages({
    "number.min": "Query parameter 'limit' must be an integer between 1 and 200",
    "number.max": "Query parameter 'limit' must be an integer between 1 and 200",
  }),
});

const chatMessageSchema = Joi.object({
  text: Joi.string().trim().min(1).max(500).required().messages({
    "string.empty": "Message 'text' is required",
    "string.max": "Message 'text' must be 500 characters or fewer",
    "any.required": "Message 'text' is required",
  }),
});

const askMatchSchema = Joi.object({
  question: Joi.string().trim().min(1).max(300).required().messages({
    "string.empty": "'question' is required",
    "string.max": "'question' must be 300 characters or fewer",
    "any.required": "'question' is required",
  }),
});

module.exports = {
  matchIdParamsSchema,
  createMatchSchema,
  signupSchema,
  loginSchema,
  refreshSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  updateProfileSchema,
  changePasswordSchema,
  ballsQuerySchema,
  simulateSchema,
  predictionSchema,
  listLimitQuerySchema,
  chatQuerySchema,
  leaderboardQuerySchema,
  chatMessageSchema,
  askMatchSchema,
};
