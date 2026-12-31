import { ApiError } from '../utils/ApiError.js';

function normalizeRole(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

export function requireRole(...allowedRoles) {
  const allowed = new Set(allowedRoles.map(normalizeRole));

  return (req, _res, next) => {
    const roleName = normalizeRole(req.auth?.role_name);
    if (!roleName || !allowed.has(roleName)) {
      return next(new ApiError(403, 'You do not have permission to perform this action'));
    }
    return next();
  };
}

