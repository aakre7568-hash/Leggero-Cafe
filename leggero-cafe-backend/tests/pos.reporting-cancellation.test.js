import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cancelOrderWithClient,
  normalizePosReportOptions,
} from '../src/services/pos.service.js';
import { createCrudService } from '../src/services/crud.service.js';

describe('POS cancellation service', () => {
  it('uses the atomic cancellation RPC and returns its idempotent result', async () => {
    const expected = {
      id: 'order-id',
      order_number: 'ORD-123',
      status: 'cancelled',
      already_cancelled: true,
    };
    let rpcArguments;
    const client = {
      async rpc(name, args) {
        rpcArguments = { name, args };
        return { data: expected, error: null };
      },
    };

    const result = await cancelOrderWithClient(client, 'order-id', 'user-id', 'Reset table');

    assert.deepEqual(result, expected);
    assert.equal(rpcArguments.name, 'cancel_pos_order');
    assert.deepEqual(rpcArguments.args, {
      p_order_id: 'order-id',
      p_actor_id: 'user-id',
      p_reason: 'Reset table',
    });
  });

  it('turns a paid-order cancellation conflict into an HTTP 409', async () => {
    const client = {
      async rpc() {
        return { data: null, error: { message: 'ORDER_HAS_PAYMENTS', code: 'P0001' } };
      },
    };

    await assert.rejects(
      cancelOrderWithClient(client, 'order-id'),
      (error) => error.statusCode === 409 && /refund workflow/i.test(error.message)
    );
  });

  it('falls back to the paid-order refund cancellation RPC', async () => {
    const calls = [];
    const expected = {
      id: 'order-id',
      order_number: '#-9438',
      status: 'cancelled',
      already_cancelled: false,
      refund_created: true,
    };
    const client = {
      async rpc(name, args) {
        calls.push({ name, args });
        if (name === 'cancel_pos_order') {
          return { data: null, error: { message: 'ORDER_HAS_PAYMENTS', code: 'P0001' } };
        }
        return { data: expected, error: null };
      },
    };

    const result = await cancelOrderWithClient(client, 'order-id', 'user-id', 'Customer refund');

    assert.deepEqual(result, expected);
    assert.deepEqual(calls.map((call) => call.name), [
      'cancel_pos_order',
      'cancel_pos_order_with_refund',
    ]);
    assert.deepEqual(calls[1].args, {
      p_order_id: 'order-id',
      p_actor_id: 'user-id',
      p_reason: 'Customer refund',
    });
  });

  it('rejects cancellation through generic CRUD updates', async () => {
    const orders = createCrudService({ name: 'orders', primaryKey: 'id' });
    await assert.rejects(
      orders.update({ id: 'order-id' }, { status: ' CANCELLED ' }),
      { statusCode: 409 }
    );
  });
});

describe('POS report query validation', () => {
  it('normalizes valid filters and bounds page size', () => {
    assert.deepEqual(
      normalizePosReportOptions({
        from: '2026-12-01',
        to: '2026-12-27',
        granularity: 'month',
        page: '2',
        pageSize: '100',
        search: '  latte  ',
        status: 'cancelled',
      }),
      {
        from: '2026-12-01',
        to: '2026-12-27',
        granularity: 'month',
        page: 2,
        pageSize: 100,
        search: 'latte',
        status: 'cancelled',
      }
    );
  });

  it('rejects invalid dates, reversed ranges, and oversized pages', () => {
    assert.throws(() => normalizePosReportOptions({ from: '2026-02-30' }), { statusCode: 400 });
    assert.throws(
      () => normalizePosReportOptions({ from: '2026-12-27', to: '2026-12-01' }),
      { statusCode: 400 }
    );
    assert.throws(() => normalizePosReportOptions({ pageSize: 101 }), { statusCode: 400 });
  });
});
