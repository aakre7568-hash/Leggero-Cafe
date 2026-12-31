import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLoginAuditRunner,
  getClientIp,
  normalizeIpAddress,
} from '../src/services/login-security.service.js';

function createClient({ blockedIp = null, insertError = null } = {}) {
  const attempts = [];
  const blockedQuery = {
    select() {
      return this;
    },
    eq(column, value) {
      assert.equal(column, 'ip_address');
      assert.equal(value, '192.0.2.24');
      return this;
    },
    async maybeSingle() {
      return { data: blockedIp, error: null };
    },
  };
  return {
    attempts,
    from(table) {
      if (table === 'blocked_ips') return blockedQuery;
      return {
        async insert(attempt) {
          attempts.push(attempt);
          return { error: insertError };
        },
      };
    },
  };
}

test('normalizes IPv4-mapped client addresses and rejects malformed addresses', () => {
  assert.equal(normalizeIpAddress('::ffff:192.0.2.24'), '192.0.2.24');
  assert.equal(getClientIp({ ip: '2001:db8::5' }), '2001:db8::5');
  assert.throws(() => normalizeIpAddress('not-an-ip'), { statusCode: 400 });
});

test('records successful logins with the account, method, time source, and IP', async () => {
  const client = createClient();
  const runLoginAttempt = createLoginAuditRunner({
    auditClient: client,
    resolveClientIp: () => '192.0.2.24',
  });

  const result = await runLoginAttempt({}, 'staff_password', async ({ setUserId }) => {
    setUserId('user-1');
    return { token: 'signed-token' };
  });

  assert.deepEqual(result, { token: 'signed-token' });
  assert.deepEqual(client.attempts, [
    {
      user_id: 'user-1',
      customer_id: null,
      login_method: 'staff_password',
      success: true,
      outcome: 'success',
      ip_address: '192.0.2.24',
    },
  ]);
});

test('records failed credentials without issuing a token', async () => {
  const client = createClient();
  const runLoginAttempt = createLoginAuditRunner({
    auditClient: client,
    resolveClientIp: () => '192.0.2.24',
  });

  await assert.rejects(
    runLoginAttempt({}, 'customer_password', async () => {
      throw Object.assign(new Error('Invalid credentials'), { statusCode: 401 });
    }),
    { statusCode: 401 }
  );

  assert.equal(client.attempts[0].success, false);
  assert.equal(client.attempts[0].outcome, 'invalid_credentials');
  assert.equal(client.attempts[0].customer_id, null);
});

test('denies blocked IPs before authentication and records the denied attempt', async () => {
  const client = createClient({ blockedIp: { id: 'block-1' } });
  const runLoginAttempt = createLoginAuditRunner({
    auditClient: client,
    resolveClientIp: () => '192.0.2.24',
  });
  let authenticationStarted = false;

  await assert.rejects(
    runLoginAttempt({}, 'staff_pin', async () => {
      authenticationStarted = true;
    }),
    { statusCode: 403 }
  );

  assert.equal(authenticationStarted, false);
  assert.equal(client.attempts[0].outcome, 'blocked_ip');
  assert.equal(client.attempts[0].success, false);
});

