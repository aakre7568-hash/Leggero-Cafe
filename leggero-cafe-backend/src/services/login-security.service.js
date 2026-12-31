import { isIP } from 'node:net';
import { supabase, supabaseAdmin } from '../config/supabase.js';
import { ApiError } from '../utils/ApiError.js';

export function normalizeIpAddress(rawAddress) {
  const address = String(rawAddress ?? '').trim();
  const mappedIpv4 = address.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mappedIpv4 && isIP(mappedIpv4[1]) === 4) return mappedIpv4[1];
  if (isIP(address) === 0) throw new ApiError(400, 'A valid IPv4 or IPv6 address is required');
  return address.toLowerCase();
}

export function getClientIp(req) {
  const address = req.ip || req.socket?.remoteAddress;
  try {
    return normalizeIpAddress(address);
  } catch {
    throw new ApiError(503, 'Could not determine the client IP address');
  }
}

function outcomeFor(error) {
  if (error?.statusCode === 400) return 'invalid_request';
  if (error?.statusCode === 401) {
    return String(error.message).startsWith('No password') ? 'password_not_set' : 'invalid_credentials';
  }
  if (error?.statusCode === 409) return 'account_already_exists';
  if (error?.statusCode === 403) return 'account_inactive';
  return 'service_error';
}

export function createLoginAuditRunner({
  auditClient,
  authClient = auditClient,
  resolveClientIp = getClientIp,
}) {
  return async function runLoginAttempt(req, loginMethod, authenticate) {
    if (!auditClient) {
      throw new ApiError(503, 'Login history and IP blocking require the Supabase service role');
    }

    const ipAddress = resolveClientIp(req);
    const { data: blockedIp, error: blockLookupError } = await auditClient
      .from('blocked_ips')
      .select('id')
      .eq('ip_address', ipAddress)
      .maybeSingle();

    if (blockLookupError) {
      console.error('Blocked IP lookup failed', blockLookupError);
      const message = ['PGRST202', 'PGRST205'].includes(blockLookupError.code)
        ? 'Login security is not installed. Apply migration 015_login_history_and_ip_blocks.sql.'
        : 'IP security service is unavailable';
      throw new ApiError(503, message);
    }

    let userId = null;
    let customerId = null;
    let recorded = false;
    const record = async (success, outcome) => {
      const { error } = await auditClient.from('login_history').insert({
        user_id: userId,
        customer_id: customerId,
        login_method: loginMethod,
        success,
        outcome,
        ip_address: ipAddress,
      });
      if (error) {
        console.error('Login history write failed', error);
        throw new ApiError(503, 'Could not record the login attempt');
      }
      recorded = true;
    };

    if (blockedIp) {
      await record(false, 'blocked_ip');
      throw new ApiError(403, 'Sign-in is blocked from this IP address');
    }

    try {
      const result = await authenticate({
        client: authClient || supabaseAdmin || supabase,
        setUserId: (id) => {
          userId = id || null;
          customerId = null;
        },
        setCustomerId: (id) => {
          customerId = id || null;
          userId = null;
        },
      });
      await record(true, 'success');
      return result;
    } catch (error) {
      if (!recorded) await record(false, outcomeFor(error));
      throw error;
    }
  };
}

export const runLoginAttempt = createLoginAuditRunner({
  auditClient: supabaseAdmin,
  authClient: supabaseAdmin || supabase,
});
