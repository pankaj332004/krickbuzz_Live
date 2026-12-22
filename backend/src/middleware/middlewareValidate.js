// Reusable Joi request validation middleware for body, query, and params
const { AppError } = require("../utils/utilAppError");

const JOI_OPTIONS = {
  abortEarly: false,  // Return all validation issues together
  stripUnknown: true, // Strip unexpected fields (e.g. client-supplied role='admin')
  convert: true,      // Coerce numeric query params like ?since=10 -> 10
};

function validate({ body, query, params } = {}) {
  return (req, res, next) => {
    const errors = [];

    if (params) {
      const { error, value } = params.validate(req.params, JOI_OPTIONS);
      if (error) errors.push(...error.details);
      else req.params = value;
    }

    if (query) {
      const { error, value } = query.validate(req.query, JOI_OPTIONS);
      if (error) errors.push(...error.details);
      else req.query = value;
    }

    if (body) {
      const { error, value } = body.validate(req.body || {}, JOI_OPTIONS);
      if (error) errors.push(...error.details);
      else req.body = value;
    }

    if (errors.length > 0) {
      const details = errors.map((d) => ({
        field: d.path.join("."),
        message: d.message.replace(/"/g, "'"),
      }));
      const summary = details.map((d) => d.message).join("; ");
      return next(AppError.badRequest(summary, { details }));
    }

    return next();
  };
}

module.exports = { validate };
