import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import { createAuthToken } from '../src/services/auth-token.service.js';
import { shouldCancelActiveOrderOnTableStatus } from '../src/services/pos.service.js';

const adminHeaders = {
  Authorization: `Bearer ${createAuthToken('test-admin', { role_name: 'Admin' })}`,
};
const waiterHeaders = {
  Authorization: `Bearer ${createAuthToken('test-waiter', { role_name: 'Waiter' })}`,
};

describe('Leggero Cafe Backend API', () => {
  let server;
  let baseUrl;

  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('GET / returns API status message', async () => {
    const res = await fetch(`${baseUrl}/`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.message, 'Leggero Cafe API is running');
  });

  it('GET /test returns test response', async () => {
    const res = await fetch(`${baseUrl}/test`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.message, 'Test endpoint is working');
  });

  it('GET /api/health returns health status', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.status, 'ok');
  });

  it('GET /unknown-route returns 404 JSON error', async () => {
    const res = await fetch(`${baseUrl}/unknown-route`);
    const body = await res.json();
    assert.equal(res.status, 404);
    assert.equal(body.success, false);
  });

  it('closing a table without an active session summary does not cancel its order', () => {
    assert.equal(
      shouldCancelActiveOrderOnTableStatus({
        nextStatus: 'available',
        cancelActiveOrder: false,
        summary: null,
      }),
      false
    );
    assert.equal(
      shouldCancelActiveOrderOnTableStatus({
        nextStatus: 'cleaning',
        cancelActiveOrder: false,
        summary: { item_count: 2, paid_amount: 0 },
      }),
      false
    );
    assert.equal(
      shouldCancelActiveOrderOnTableStatus({
        nextStatus: 'available',
        cancelActiveOrder: true,
        summary: { item_count: 2, paid_amount: 0 },
      }),
      true
    );
  });

  it('rejects POS tokens that do not belong to an active employee account', async () => {
    const res = await fetch(`${baseUrl}/api/pos/order-history`, {
      headers: waiterHeaders,
    });
    const body = await res.json();
    assert.equal(res.status, 401);
    assert.equal(body.success, false);
  });

  it('requires authentication before reading or changing shared phone blocks', async () => {
    const getRes = await fetch(`${baseUrl}/api/blocked_phones`);
    const postRes = await fetch(`${baseUrl}/api/blocked_phones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '07700000000' }),
    });

    assert.equal(getRes.status, 401);
    assert.equal(postRes.status, 401);
  });

  it('requires admin authentication for login history and IP block management', async () => {
    const historyRes = await fetch(`${baseUrl}/api/login_history`);
    const blockedIpsRes = await fetch(`${baseUrl}/api/blocked_ips`);
    const blockIpRes = await fetch(`${baseUrl}/api/blocked_ips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ip_address: '192.0.2.1' }),
    });

    assert.equal(historyRes.status, 401);
    assert.equal(blockedIpsRes.status, 401);
    assert.equal(blockIpRes.status, 401);
  });

  it('rejects stale or unknown employee tokens before POS mutations', async () => {
    const itemRes = await fetch(
      `${baseUrl}/api/pos/order-history/order-id/items/item-id`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...waiterHeaders },
        body: JSON.stringify({ quantity: 2 }),
      }
    );
    assert.equal(itemRes.status, 401);
    assert.equal((await itemRes.json()).success, false);

    const statusRes = await fetch(`${baseUrl}/api/pos/orders/order-id/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...waiterHeaders },
      body: JSON.stringify({ status: 'ready' }),
    });
    assert.equal(statusRes.status, 401);
    assert.equal((await statusRes.json()).success, false);
  });

  it('POST /api/test validates required name field', async () => {
    const res = await fetch(`${baseUrl}/api/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.success, false);
    assert.equal(body.message, 'Validation failed');
  });

  it('public dine-in routes validate requests without authentication', async () => {
    const invalidTableRes = await fetch(
      `${baseUrl}/api/dine-in/tables/not-a-uuid/session`
    );
    const invalidTableBody = await invalidTableRes.json();
    assert.equal(invalidTableRes.status, 400);
    assert.equal(invalidTableBody.success, false);

    const emptyOrderRes = await fetch(
      `${baseUrl}/api/dine-in/tables/00000000-0000-4000-8000-000000000001/orders`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [] }),
      }
    );
    const emptyOrderBody = await emptyOrderRes.json();
    assert.equal(emptyOrderRes.status, 400);
    assert.equal(emptyOrderBody.success, false);
  });

  it('public feedback endpoint validates rating and comment', async () => {
    const invalidRatingRes = await fetch(`${baseUrl}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating: 6, comment: 'Too high' }),
    });
    assert.equal(invalidRatingRes.status, 400);
    assert.equal((await invalidRatingRes.json()).success, false);

    const invalidCommentRes = await fetch(`${baseUrl}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating: 5, comment: 'x'.repeat(1001) }),
    });
    assert.equal(invalidCommentRes.status, 400);
    assert.equal((await invalidCommentRes.json()).success, false);

    const missingRatingRes = await fetch(`${baseUrl}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ comment: 'Missing rating' }),
    });
    assert.equal(missingRatingRes.status, 400);
  });

  it('protects the CRUD table registry from unknown employee tokens', async () => {
    const res = await fetch(`${baseUrl}/api/tables`, { headers: adminHeaders });
    const body = await res.json();
    assert.equal(res.status, 401);
    assert.equal(body.success, false);
  });

  it('rejects CRUD mutations from unknown employee tokens', async () => {
    const postRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...adminHeaders },
      body: JSON.stringify({}),
    });
    assert.equal(postRes.status, 401);

    const patchRes = await fetch(`${baseUrl}/api/products/test-id`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...adminHeaders },
      body: JSON.stringify({}),
    });
    assert.equal(patchRes.status, 401);
  });
});
