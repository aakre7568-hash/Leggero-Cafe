import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { requireRole } from '../middlewares/role.middleware.js';
import { supabaseAdmin } from '../config/supabase.js';
import { ApiError } from '../utils/ApiError.js';

const router = Router();
const employeeRoles = ['Admin', 'Super Admin', 'Manager', 'Cashier', 'Waiter'];
const managementRoles = ['Admin', 'Super Admin'];

const blockSchema = z.object({
  phone: z.string().trim().min(1).max(40),
  reason: z.string().trim().max(500).optional().default(''),
});

function getServiceClient() {
  if (!supabaseAdmin) {
    throw new ApiError(503, 'Global phone blocking requires the Supabase service role');
  }
  return supabaseAdmin;
}

function handleStorageError(error, action) {
  if (error.code === '23505') {
    throw new ApiError(409, 'This phone number is already blocked');
  }
  if (error.code === '22023') {
    throw new ApiError(400, error.message);
  }
  if (error.code === 'P0002') {
    throw new ApiError(404, 'Blocked phone not found');
  }
  if (error.code === 'PGRST202' || error.code === 'PGRST205') {
    throw new ApiError(503, 'Global phone blocking is not installed. Apply migration 014_global_blocked_phones.sql.');
  }
  throw new ApiError(502, `Could not ${action} blocked phone: ${error.message}`, error);
}

router.use(requireAuth);

router.get('/', requireRole(...employeeRoles), async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 500);
    const offset = Math.max(Number.parseInt(req.query.offset, 10) || 0, 0);
    const orderBy = req.query.orderBy === 'phone' ? 'phone' : 'created_at';
    const ascending = String(req.query.order || 'desc').toLowerCase() === 'asc';
    const { data, error, count } = await getServiceClient()
      .from('blocked_phones')
      .select('*', { count: 'exact' })
      .order(orderBy, { ascending })
      .range(offset, offset + limit - 1);

    if (error) handleStorageError(error, 'load');
    res.status(200).json({
      success: true,
      table: 'blocked_phones',
      data,
      meta: { total: count, limit, offset },
    });
  } catch (error) {
    next(error);
  }
});

router.post('/', requireRole(...managementRoles), async (req, res, next) => {
  try {
    const parsed = blockSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, 'Enter a phone number and a reason of 500 characters or fewer');
    }

    const { data, error } = await getServiceClient().rpc('block_phone_with_audit', {
      p_phone: parsed.data.phone,
      p_reason: parsed.data.reason,
      p_user_id: req.auth.sub,
    });
    if (error) handleStorageError(error, 'block');

    res.status(201).json({
      success: true,
      table: 'blocked_phones',
      data: Array.isArray(data) ? data[0] : data,
    });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', requireRole(...managementRoles), async (req, res, next) => {
  try {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) throw new ApiError(400, 'Blocked phone ID is invalid');

    const { data, error } = await getServiceClient().rpc('unblock_phone_with_audit', {
      p_block_id: id.data,
      p_user_id: req.auth.sub,
    });
    if (error) handleStorageError(error, 'unblock');

    res.status(200).json({
      success: true,
      table: 'blocked_phones',
      message: 'Phone unblocked and recorded in audit log',
      data: Array.isArray(data) ? data[0] : data,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
