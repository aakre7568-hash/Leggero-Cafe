import { ApiError } from '../utils/ApiError.js';

function ensureNonEmptyBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length === 0) {
    throw new ApiError(400, 'Request body must be a non-empty JSON object');
  }
  return body;
}

/**
 * Factory returning Express handlers for list, getById, create, update, and remove.
 */
export function createCrudController(service, tableConfig) {
  const { name } = tableConfig;

  return {
    async list(req, res, next) {
      try {
        const result = await service.list(req.query);
        res.status(200).json({
          success: true,
          table: name,
          data: result.data,
          meta: {
            total: result.count,
            limit: result.limit,
            offset: result.offset,
          },
        });
      } catch (err) {
        next(err);
      }
    },

    async getById(req, res, next) {
      try {
        const data = await service.getById(req.params);
        res.status(200).json({
          success: true,
          table: name,
          data,
        });
      } catch (err) {
        next(err);
      }
    },

    async create(req, res, next) {
      try {
        const payload = ensureNonEmptyBody(req.body);
        const data = await service.create(payload);
        res.status(201).json({
          success: true,
          table: name,
          data,
        });
      } catch (err) {
        next(err);
      }
    },

    async update(req, res, next) {
      try {
        const payload = ensureNonEmptyBody(req.body);
        const data = await service.update(req.params, payload);
        res.status(200).json({
          success: true,
          table: name,
          data,
        });
      } catch (err) {
        next(err);
      }
    },

    async remove(req, res, next) {
      try {
        const data = await service.remove(req.params);
        res.status(200).json({
          success: true,
          table: name,
          message: 'Deleted successfully',
          data,
        });
      } catch (err) {
        next(err);
      }
    },
  };
}
