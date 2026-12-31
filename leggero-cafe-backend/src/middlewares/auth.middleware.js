import { ApiError } from '../utils/ApiError.js';
import { supabase, supabaseAdmin } from '../config/supabase.js';
import { verifyAuthToken } from '../services/auth-token.service.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createRequireAuth(client = supabaseAdmin || supabase) {
  return async function requireAuth(req, _res, next) {
    const authorization = req.get('authorization') || '';
    const [scheme, token, ...extra] = authorization.split(/\s+/);

    if (scheme?.toLowerCase() !== 'bearer' || !token || extra.length) {
      return next(new ApiError(401, 'Authentication required'));
    }

    const auth = verifyAuthToken(token);
    if (!auth) {
      return next(new ApiError(401, 'Invalid or expired authentication token'));
    }

    try {
      if (!client) {
        throw new ApiError(503, 'Authentication service unavailable');
      }

      if (auth.customer_id) {
        if (
          !UUID_PATTERN.test(auth.customer_id) ||
          auth.sub !== `customer:${auth.customer_id}`
        ) {
          throw new ApiError(401, 'Invalid or expired authentication token');
        }

        const { data: customer, error } = await client
          .from('customers')
          .select('id, is_active')
          .eq('id', auth.customer_id)
          .maybeSingle();

        if (error) {
          console.error('Customer authentication lookup failed', error);
          throw new ApiError(503, 'Authentication service unavailable');
        }
        if (!customer || customer.is_active === false) {
          throw new ApiError(401, 'Invalid or expired authentication token');
        }

        req.auth = { ...auth, customer_id: customer.id, role_id: null, role_name: null };
        return next();
      }

      if (!UUID_PATTERN.test(auth.sub)) {
        throw new ApiError(401, 'Invalid or expired authentication token');
      }

      const { data: user, error } = await client
        .from('users')
        .select('id, is_active, role_id')
        .eq('id', auth.sub)
        .maybeSingle();

      if (error) {
        console.error('User authentication lookup failed', error);
        throw new ApiError(503, 'Authentication service unavailable');
      }
      if (!user || user.is_active === false) {
        throw new ApiError(401, 'Invalid or expired authentication token');
      }

      let roleName = null;
      if (user.role_id) {
        const { data: role, error: roleError } = await client
          .from('roles')
          .select('name')
          .eq('id', user.role_id)
          .maybeSingle();

        if (roleError) {
          console.error('User role lookup failed', roleError);
          throw new ApiError(503, 'Authentication service unavailable');
        }
        roleName = role?.name || null;
      }

      req.auth = { ...auth, role_id: user.role_id || null, role_name: roleName };
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export const requireAuth = createRequireAuth();
