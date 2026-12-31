import { Router } from 'express';
import { z } from 'zod';
import { supabaseAdmin } from '../config/supabase.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { requireRole } from '../middlewares/role.middleware.js';
import { ApiError } from '../utils/ApiError.js';

const router = Router();

const deviceSchema = z.object({
  device_id: z.string().trim().min(12).max(128),
});

const pinSchema = deviceSchema.extend({
  pin_hash: z.string().trim().regex(/^[a-f0-9]{64}$/),
});

function getClient() {
  if (!supabaseAdmin) {
    throw new ApiError(503, 'Device security requires the Supabase service role');
  }
  return supabaseAdmin;
}

function storageError(error) {
  if (error?.code === 'PGRST205' || error?.code === 'PGRST202') {
    throw new ApiError(503, 'Device security is not installed. Apply migration 016_app_lock_devices.sql.');
  }
  throw new ApiError(502, `Could not access device security data: ${error?.message || 'Unknown error'}`, error);
}

router.post('/app_lock/status', async (req, res, next) => {
  try {
    const parsed = deviceSchema.safeParse(req.body);
    if (!parsed.success) throw new ApiError(400, 'Invalid device identifier');

    const { data, error } = await getClient()
      .from('app_lock_devices')
      .select('device_id,pin_hash,failed_attempts,blocked,blocked_at,updated_at')
      .eq('device_id', parsed.data.device_id)
      .maybeSingle();
    if (error) storageError(error);

    res.status(200).json({
      success: true,
      configured: Boolean(data?.pin_hash),
      blocked: Boolean(data?.blocked),
      failed_attempts: data?.failed_attempts || 0,
    });
  } catch (error) {
    next(error);
  }
});

router.post('/app_lock/setup', async (req, res, next) => {
  try {
    const parsed = pinSchema.safeParse(req.body);
    if (!parsed.success) throw new ApiError(400, 'Enter a valid 6-digit PIN');

    const client = getClient();
    const { data: existing, error: lookupError } = await client
      .from('app_lock_devices')
      .select('device_id,pin_hash')
      .eq('device_id', parsed.data.device_id)
      .maybeSingle();
    if (lookupError) storageError(lookupError);
    if (existing?.pin_hash) {
      return res.status(200).json({ success: true, configured: true });
    }

    const { error } = await client.from('app_lock_devices').upsert({
      device_id: parsed.data.device_id,
      pin_hash: parsed.data.pin_hash,
      failed_attempts: 0,
      blocked: false,
    }, { onConflict: 'device_id' });
    if (error) storageError(error);
    return res.status(200).json({ success: true, configured: true });
  } catch (error) {
    next(error);
  }
});

router.post('/app_lock/verify', async (req, res, next) => {
  try {
    const parsed = pinSchema.safeParse(req.body);
    if (!parsed.success) throw new ApiError(400, 'Enter a valid 6-digit PIN');

    const client = getClient();
    const { data, error } = await client.rpc('verify_app_lock_pin', {
      p_device_id: parsed.data.device_id,
      p_pin_hash: parsed.data.pin_hash,
    });
    if (error) {
      const rpcUnavailable =
        error.code === 'PGRST202' ||
        error.code === 'PGRST205' ||
        /verify_app_lock_pin|schema cache/i.test(error.message || '');
      if (!rpcUnavailable) storageError(error);

      const { data: device, error: lookupError } = await client
        .from('app_lock_devices')
        .select('device_id,pin_hash,failed_attempts,blocked')
        .eq('device_id', parsed.data.device_id)
        .maybeSingle();
      if (lookupError) storageError(lookupError);
      if (!device) return res.status(404).json({ success: false, configured: false });
      if (device.blocked) return res.status(423).json({ success: false, blocked: true, failed_attempts: 3, attempts_remaining: 0 });

      if (device.pin_hash === parsed.data.pin_hash) {
        const { error: resetError } = await client
          .from('app_lock_devices')
          .update({ failed_attempts: 0, last_attempt_at: new Date().toISOString() })
          .eq('device_id', parsed.data.device_id);
        if (resetError) storageError(resetError);
        return res.status(200).json({ success: true, blocked: false });
      }

      const failedAttempts = Math.min(Number(device.failed_attempts || 0) + 1, 3);
      const blocked = failedAttempts >= 3;
      const { error: updateError } = await client
        .from('app_lock_devices')
        .update({
          failed_attempts: failedAttempts,
          blocked,
          blocked_at: blocked ? new Date().toISOString() : null,
          last_attempt_at: new Date().toISOString(),
        })
        .eq('device_id', parsed.data.device_id);
      if (updateError) storageError(updateError);
      return res.status(blocked ? 423 : 401).json({
        success: false,
        blocked,
        failed_attempts: failedAttempts,
        attempts_remaining: Math.max(0, 3 - failedAttempts),
      });
    }

    const result = data || {};
    if (result.result === 'not_configured') {
      return res.status(404).json({ success: false, configured: false });
    }
    if (result.result === 'blocked') {
      return res.status(423).json({
        success: false,
        blocked: true,
        failed_attempts: result.failed_attempts || 3,
        attempts_remaining: 0,
      });
    }
    if (result.result === 'incorrect') {
      return res.status(401).json({
        success: false,
        blocked: false,
        failed_attempts: result.failed_attempts,
        attempts_remaining: result.attempts_remaining,
      });
    }
    return res.status(200).json({ success: true, blocked: false });
  } catch (error) {
    next(error);
  }
});

router.get('/app_lock/devices', requireAuth, requireRole('Super Admin'), async (_req, res, next) => {
  try {
    const { data, error } = await getClient()
      .from('app_lock_devices')
      .select('device_id,failed_attempts,blocked,blocked_at,unblocked_at,last_attempt_at,created_at,updated_at')
      .order('updated_at', { ascending: false });
    if (error) storageError(error);
    res.status(200).json({ success: true, data: data || [] });
  } catch (error) {
    next(error);
  }
});

router.post('/app_lock/devices/:deviceId/unblock', requireAuth, requireRole('Super Admin'), async (req, res, next) => {
  try {
    const deviceId = String(req.params.deviceId || '').trim();
    if (deviceId.length < 12 || deviceId.length > 128) throw new ApiError(400, 'Invalid device identifier');
    const { data, error } = await getClient()
      .from('app_lock_devices')
      .update({
        blocked: false,
        blocked_at: null,
        failed_attempts: 0,
        unblocked_at: new Date().toISOString(),
        unblocked_by: req.auth.sub,
      })
      .eq('device_id', deviceId)
      .select('device_id')
      .maybeSingle();
    if (error) storageError(error);
    if (!data) throw new ApiError(404, 'Device not found');
    res.status(200).json({ success: true, device_id: data.device_id });
  } catch (error) {
    next(error);
  }
});

export default router;
