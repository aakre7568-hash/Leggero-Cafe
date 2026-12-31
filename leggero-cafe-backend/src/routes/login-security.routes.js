import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { requireRole } from '../middlewares/role.middleware.js';
import { supabaseAdmin } from '../config/supabase.js';
import { normalizeIpAddress } from '../services/login-security.service.js';
import { ApiError } from '../utils/ApiError.js';

const router = Router();
const ipBlockSchema = z.object({
  ip_address: z.string().trim().min(1).max(64),
  reason: z.string().trim().max(500).optional().default(''),
});

function getServiceClient() {
  if (!supabaseAdmin) {
    throw new ApiError(503, 'Login security requires the Supabase service role');
  }
  return supabaseAdmin;
}

function handleStorageError(error, action) {
  if (error.code === '23505') {
    throw new ApiError(409, 'This IP address is already blocked');
  }
  if (error.code === 'P0002') {
    throw new ApiError(404, 'Blocked IP address not found');
  }
  if (error.code === 'PGRST202' || error.code === 'PGRST205') {
    throw new ApiError(503, 'Login security is not installed. Apply migration 015_login_history_and_ip_blocks.sql.');
  }
  throw new ApiError(502, `Could not ${action} login security data: ${error.message}`, error);
}

function formatIpAddress(row) {
  const address = String(row.ip_address ?? '');
  return {
    ...row,
    ip_address: address.replace(/\/(?:32|128)$/, ''),
  };
}

router.get('/login_history', requireAuth, requireRole('Admin', 'Super Admin'), async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 100, 1), 500);
    const offset = Math.max(Number.parseInt(req.query.offset, 10) || 0, 0);
    const { data, error, count } = await getServiceClient()
      .from('login_history')
      .select(
        'id, user_id, customer_id, login_method, success, outcome, ip_address, created_at, user:users(username, full_name), customer:customers(full_name)',
        { count: 'exact' }
      )
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) handleStorageError(error, 'load');
    const rows = (data || []).map(formatIpAddress);
    res.status(200).json({
      success: true,
      table: 'login_history',
      data: rows,
      meta: { total: count, limit, offset },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/blocked_ips', requireAuth, requireRole('Admin', 'Super Admin'), async (_req, res, next) => {
  try {
    const { data, error, count } = await getServiceClient()
      .from('blocked_ips')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false });

    if (error) handleStorageError(error, 'load');
    const rows = (data || []).map(formatIpAddress);
    res.status(200).json({
      success: true,
      table: 'blocked_ips',
      data: rows,
      meta: { total: count, limit: rows.length, offset: 0 },
    });
  } catch (error) {
    next(error);
  }
});

router.post('/blocked_ips', requireAuth, requireRole('Admin', 'Super Admin'), async (req, res, next) => {
  try {
    const parsed = ipBlockSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, 'Enter a valid IP address and a reason of 500 characters or fewer');
    }

    const ipAddress = normalizeIpAddress(parsed.data.ip_address);
    const { data, error } = await getServiceClient().rpc('block_ip_with_audit', {
      p_ip_address: ipAddress,
      p_reason: parsed.data.reason,
      p_user_id: req.auth.sub,
    });
    if (error) handleStorageError(error, 'block IP');

    res.status(201).json({
      success: true,
      table: 'blocked_ips',
      data: Array.isArray(data) ? data[0] : data,
    });
  } catch (error) {
    next(error);
  }
});

router.delete('/blocked_ips/:id', requireAuth, requireRole('Admin', 'Super Admin'), async (req, res, next) => {
  try {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) throw new ApiError(400, 'Blocked IP ID is invalid');

    const { data, error } = await getServiceClient().rpc('unblock_ip_with_audit', {
      p_block_id: id.data,
      p_user_id: req.auth.sub,
    });
    if (error) handleStorageError(error, 'unblock IP');

    res.status(200).json({
      success: true,
      table: 'blocked_ips',
      message: 'IP unblocked and recorded in audit log',
      data: Array.isArray(data) ? data[0] : data,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
