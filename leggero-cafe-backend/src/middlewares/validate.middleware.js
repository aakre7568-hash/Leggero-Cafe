import { ApiError } from '../utils/ApiError.js';

/**
 * Middleware factory for validating req.body, req.query, or req.params using a Zod schema.
 */
export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      return next(
        new ApiError(400, 'Validation failed', result.error.flatten().fieldErrors)
      );
    }
    req[source] = result.data;
    next();
  };
}
