import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDeliveryPhoneNotBlocked } from '../src/services/crud.service.js';

function createClient(result) {
  const calls = [];
  const query = {
    select(columns) {
      calls.push(['select', columns]);
      return this;
    },
    eq(column, value) {
      calls.push(['eq', column, value]);
      return this;
    },
    maybeSingle() {
      return Promise.resolve(result);
    },
  };
  return {
    calls,
    from(table) {
      calls.push(['from', table]);
      return query;
    },
  };
}

test('delivery phone block lookup normalizes phone numbers from structured data', async () => {
  const client = createClient({ data: { phone: '9647700000000', reason: 'spam' }, error: null });

  await assert.rejects(
    assertDeliveryPhoneNotBlocked(client, {
      order_type: 'delivery',
      customer_phone: '+964 770-000-0000',
    }),
    (error) => error.statusCode === 409 && /spam/.test(error.message)
  );

  assert.deepEqual(client.calls, [
    ['from', 'blocked_phones'],
    ['select', 'phone, reason'],
    ['eq', 'phone', '9647700000000'],
  ]);
});

test('delivery phone block lookup also checks legacy phone notes', async () => {
  const client = createClient({ data: null, error: null });

  await assertDeliveryPhoneNotBlocked(client, {
    order_type: 'delivery',
    notes: 'Customer: Guest · Phone: 0770 000 0000 · Address: Main St',
  });

  assert.deepEqual(client.calls[2], ['eq', 'phone', '07700000000']);
});

test('non-delivery orders skip phone block lookup', async () => {
  const client = createClient({ data: null, error: null });

  await assertDeliveryPhoneNotBlocked(client, {
    order_type: 'dine_in',
    customer_phone: '0770 000 0000',
  });

  assert.deepEqual(client.calls, []);
});

test('delivery order creation fails closed when blocked-phone storage is unavailable', async () => {
  const client = createClient({ data: null, error: { message: 'table missing' } });

  await assert.rejects(
    assertDeliveryPhoneNotBlocked(client, {
      order_type: 'delivery',
      customer_phone: '0770 000 0000',
    }),
    (error) => error.statusCode === 503 && /verify delivery phone/.test(error.message)
  );
});
