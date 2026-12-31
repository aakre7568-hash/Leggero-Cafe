import { supabase, supabaseAdmin } from '../config/supabase.js';
import { ApiError } from '../utils/ApiError.js';

function getClient() {
  const client = supabaseAdmin || supabase;
  if (!client) {
    throw new ApiError(500, 'Supabase client is not configured');
  }
  return client;
}

function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function normalizePosReportOptions(options = {}) {
  const isDate = (value) =>
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) &&
    new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
  const from = options.from || null;
  const to = options.to || null;
  if ((from && !isDate(from)) || (to && !isDate(to))) {
    throw new ApiError(400, 'Report dates must use YYYY-MM-DD format');
  }
  if (from && to && from > to) {
    throw new ApiError(400, 'Report start date must be on or before the end date');
  }

  const page = Number(options.page ?? 1);
  const pageSize = Number(options.pageSize ?? 25);
  const granularity = options.granularity || 'day';
  const status = options.status || 'all';
  if (!Number.isInteger(page) || page < 1) throw new ApiError(400, 'Invalid report page');
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new ApiError(400, 'Report page size must be between 1 and 100');
  }
  if (!['day', 'month'].includes(granularity)) {
    throw new ApiError(400, 'Report granularity must be day or month');
  }
  if (!['all', 'active', 'cancelled'].includes(status)) {
    throw new ApiError(400, 'Invalid report order status filter');
  }

  return {
    from,
    to,
    page,
    pageSize,
    granularity,
    status,
    search: String(options.search || '').trim().slice(0, 100),
  };
}

export function mapCancellationError(error) {
  const reason = String(error?.message || '');
  if (reason.includes('ORDER_NOT_FOUND')) return new ApiError(404, 'Order not found');
  if (reason.includes('ORDER_ALREADY_COMPLETED')) {
    return new ApiError(409, 'Completed orders cannot be cancelled. Use the refund workflow if needed.');
  }
  if (reason.includes('ORDER_HAS_PAYMENTS')) {
    return new ApiError(409, 'Orders with completed payments cannot be cancelled. Use the refund workflow if needed.');
  }
  return new ApiError(502, `Failed to cancel order: ${reason || 'database operation failed'}`, error);
}

export async function cancelOrderWithClient(client, orderId, actorId = null, reason = 'Order cancelled') {
  if (!orderId) throw new ApiError(400, 'Order ID is required');
  const args = {
    p_order_id: orderId,
    p_actor_id: actorId || null,
    p_reason: String(reason || 'Order cancelled').trim().slice(0, 500),
  };
  const { data, error } = await client.rpc('cancel_pos_order', args);
  if (!error) return data;
  if (String(error.message || '').includes('ORDER_HAS_PAYMENTS')) {
    const refundResult = await client.rpc('cancel_pos_order_with_refund', args);
    if (refundResult.error) throw mapCancellationError(refundResult.error);
    return refundResult.data;
  }
  throw mapCancellationError(error);
}

export async function cancelOrder(orderId, actorId = null, reason = 'Order cancelled') {
  return cancelOrderWithClient(getClient(), orderId, actorId, reason);
}

async function fetchAllRows(buildQuery) {
  const rows = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await buildQuery().range(offset, offset + pageSize - 1);
    if (error) return { data: null, error };
    rows.push(...(data || []));
    if (!data || data.length < pageSize) return { data: rows, error: null };
  }
}

async function getCashierOrderOwnership(client, cashierId) {
  const [salesResult, paymentsResult, sessionsResult] = await Promise.all([
    fetchAllRows(() =>
      client
        .from('sales')
        .select('id, order_id, sale_number, cashier_id, payment_status, status, paid_amount, sold_at')
        .eq('cashier_id', cashierId)
        .not('order_id', 'is', null)
    ),
    fetchAllRows(() => client.from('payments').select('sale_id').eq('received_by', cashierId)),
    fetchAllRows(() =>
      client.from('table_sessions').select('id').eq('opened_by', cashierId)
    ),
  ]);
  for (const result of [salesResult, paymentsResult, sessionsResult]) {
    if (result.error) {
      throw new ApiError(502, `Failed to load cashier order ownership: ${result.error.message}`, result.error);
    }
  }

  const salesById = new Map((salesResult.data || []).map((sale) => [sale.id, sale]));
  const paymentSaleIds = [...new Set(
    (paymentsResult.data || [])
      .map((payment) => payment.sale_id)
      .filter((saleId) => saleId && !salesById.has(saleId))
  )];
  for (let offset = 0; offset < paymentSaleIds.length; offset += 200) {
    const { data, error } = await client
      .from('sales')
      .select('id, order_id, sale_number, cashier_id, payment_status, status, paid_amount, sold_at')
      .in('id', paymentSaleIds.slice(offset, offset + 200))
      .not('order_id', 'is', null);
    if (error) {
      throw new ApiError(502, `Failed to load cashier payment orders: ${error.message}`, error);
    }
    for (const sale of data || []) salesById.set(sale.id, sale);
  }

  const ownedOrderIds = new Set(
    [...salesById.values()].map((sale) => sale.order_id).filter(Boolean)
  );
  const sessionIds = (sessionsResult.data || []).map((session) => session.id).filter(Boolean);
  for (let offset = 0; offset < sessionIds.length; offset += 200) {
    const { data, error } = await client
      .from('orders')
      .select('id')
      .in('table_session_id', sessionIds.slice(offset, offset + 200));
    if (error) {
      throw new ApiError(502, `Failed to load cashier session orders: ${error.message}`, error);
    }
    for (const order of data || []) ownedOrderIds.add(order.id);
  }

  return { sales: [...salesById.values()], orderIds: ownedOrderIds };
}

async function logActivity(client, { action, entity_type, entity_id, description, branch_id }) {
  await client
    .from('activity_logs')
    .insert([
      {
        action,
        entity_type,
        entity_id: entity_id || null,
        description,
        branch_id: branch_id || null,
      },
    ])
    .then(() => null, () => null);
}

async function getOrderFinancials(client, orderId) {
  const { data: order, error: orderErr } = await client
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .single();
  if (orderErr || !order) {
    throw new ApiError(404, 'Active order not found');
  }

  const [{ data: items }, { data: sales }] = await Promise.all([
    client.from('order_items').select('*').eq('order_id', orderId).order('created_at', { ascending: true }),
    client.from('sales').select('*').eq('order_id', orderId).order('created_at', { ascending: false }).limit(1),
  ]);

  const activeItems = (items || []).filter((i) => i.status !== 'cancelled');
  const subtotal = roundMoney(
    activeItems.reduce((sum, i) => sum + (Number(i.total_price) || 0), 0)
  );
  const discountAmount = roundMoney(order.discount_amount || 0);
  const taxAmount = roundMoney(order.tax_amount || 0);
  const totalAmount = roundMoney(Math.max(0, subtotal - discountAmount + taxAmount));

  let paidAmount = 0;
  const activeSale = sales && sales[0] ? sales[0] : null;
  let salePayments = [];
  if (activeSale) {
    const { data: payments } = await client
      .from('payments')
      .select('*')
      .eq('sale_id', activeSale.id)
      .order('created_at', { ascending: true });
    salePayments = (payments || []).filter((p) => p.status === 'completed');
    paidAmount = roundMoney(
      salePayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    );
  }

  const remainingBalance = roundMoney(Math.max(0, totalAmount - paidAmount));

  // Sync calculated subtotal/total back to order if drifted
  if (
    roundMoney(order.subtotal) !== subtotal ||
    roundMoney(order.total_amount) !== totalAmount
  ) {
    await client
      .from('orders')
      .update({ subtotal, total_amount: totalAmount })
      .eq('id', orderId);
    order.subtotal = subtotal;
    order.total_amount = totalAmount;
  }

  // Attach kitchen submission status to each order_item
  const { data: kitchenOrders } = await client
    .from('kitchen_orders')
    .select('*')
    .eq('order_id', orderId)
    .order('created_at', { ascending: true });

  const koIds = (kitchenOrders || []).map((k) => k.id);
  let kitchenItems = [];
  if (koIds.length > 0) {
    const { data: ki } = await client
      .from('kitchen_order_items')
      .select('*')
      .in('kitchen_order_id', koIds);
    kitchenItems = ki || [];
  }

  const kitchenByOrderItem = new Map();
  for (const ki of kitchenItems) {
    if (ki.order_item_id) kitchenByOrderItem.set(ki.order_item_id, ki);
  }

  const enrichedItems = (items || []).map((item) => {
    const ki = kitchenByOrderItem.get(item.id);
    return {
      ...item,
      kitchen_submitted: Boolean(ki),
      kitchen_item_id: ki ? ki.id : null,
      kitchen_order_id: ki ? ki.kitchen_order_id : null,
    };
  });

  const unsentCount = enrichedItems.filter(
    (i) => i.status !== 'cancelled' && !i.kitchen_submitted
  ).length;

  return {
    order,
    items: enrichedItems,
    kitchenOrders: kitchenOrders || [],
    sale: activeSale,
    payments: salePayments,
    summary: {
      subtotal,
      discount_amount: discountAmount,
      tax_amount: taxAmount,
      total_amount: totalAmount,
      paid_amount: paidAmount,
      remaining_balance: remainingBalance,
      unsent_count: unsentCount,
      item_count: activeItems.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0),
    },
  };
}

export async function getTablesOverview() {
  const client = getClient();
  const [{ data: tables, error: tErr }, { data: areas }, { data: sessions }, { data: orders }] =
    await Promise.all([
      client.from('dining_tables').select('*').order('table_number', { ascending: true }),
      client.from('dining_areas').select('*'),
      client.from('table_sessions').select('*').eq('status', 'open'),
      client.from('orders').select('*').not('status', 'in', '("completed","cancelled")'),
    ]);

  if (tErr) throw new ApiError(502, `Failed to load dining tables: ${tErr.message}`, tErr);

  const areaMap = new Map((areas || []).map((a) => [a.id, a.name]));
  const sessionByTable = new Map();
  for (const s of sessions || []) {
    if (!sessionByTable.has(s.table_id)) {
      sessionByTable.set(s.table_id, s);
    }
  }

  const orderBySession = new Map();
  const orderByTable = new Map();
  for (const o of orders || []) {
    if (o.table_session_id && !orderBySession.has(o.table_session_id)) {
      orderBySession.set(o.table_session_id, o);
    }
    if (o.table_id && !orderByTable.has(o.table_id)) {
      orderByTable.set(o.table_id, o);
    }
  }

  const activeOrderIds = (orders || []).map((o) => o.id);
  const itemCounts = new Map();
  const paidByOrder = new Map();
  if (activeOrderIds.length > 0) {
    const [{ data: items }, { data: sales }] = await Promise.all([
      client
        .from('order_items')
        .select('order_id, quantity, status')
        .in('order_id', activeOrderIds),
      client.from('sales').select('id, order_id, paid_amount').in('order_id', activeOrderIds),
    ]);
    for (const item of items || []) {
      if (item.status === 'cancelled') continue;
      itemCounts.set(
        item.order_id,
        (itemCounts.get(item.order_id) || 0) + (Number(item.quantity) || 0)
      );
    }
    for (const s of sales || []) {
      paidByOrder.set(s.order_id, roundMoney(s.paid_amount || 0));
    }
  }

  return (tables || []).map((table) => {
    const session = sessionByTable.get(table.id) || null;
    const order =
      (session && orderBySession.get(session.id)) || orderByTable.get(table.id) || null;
    const orderItemCount = order ? itemCounts.get(order.id) || 0 : 0;
    const totalAmount = order ? roundMoney(order.total_amount) : 0;
    const paidAmount = order ? roundMoney(paidByOrder.get(order.id) || 0) : 0;
    const hasRealActivity = orderItemCount > 0 || paidAmount > 0;
    const effectiveStatus =
      table.status === 'occupied' && order && !hasRealActivity ? 'available' : table.status;

    return {
      ...table,
      status: effectiveStatus,
      area_name: areaMap.get(table.area_id) || 'Main Floor',
      active_session: session
        ? {
            id: session.id,
            opened_at: session.opened_at,
            guest_count: session.guest_count,
          }
        : null,
      active_order:
        order && hasRealActivity
          ? {
              id: order.id,
              order_number: order.order_number,
              status: order.status,
              item_count: orderItemCount,
              total_amount: totalAmount,
              paid_amount: paidAmount,
              remaining_balance: roundMoney(Math.max(0, totalAmount - paidAmount)),
            }
          : null,
    };
  });
}

export async function getReadyOrders() {
  const client = getClient();
  const { data, error } = await client
    .from('orders')
    .select('id, order_number, status, order_type, table_id, table_session_id, created_at, total_amount, notes')
    .eq('status', 'ready')
    .order('created_at', { ascending: true })
    .limit(100);

  if (error) throw new ApiError(502, `Failed to load ready orders: ${error.message}`, error);
  return data || [];
}

export async function markOrderServed(orderId, actorId = null) {
  const client = getClient();
  const { data, error } = await client
    .from('orders')
    .update({ status: 'served' })
    .eq('id', orderId)
    .eq('status', 'ready')
    .select('id, order_number, table_id, status')
    .maybeSingle();

  if (error) throw new ApiError(502, `Failed to mark order served: ${error.message}`, error);
  if (!data) throw new ApiError(409, 'Order is no longer ready to be served');
  const { error: historyError } = await client.from('order_status_history').insert([
    {
      order_id: orderId,
      previous_status: 'ready',
      new_status: 'served',
      changed_by: actorId,
      notes: 'Order served',
    },
  ]);
  if (historyError) {
    throw new ApiError(502, `Failed to record served status: ${historyError.message}`, historyError);
  }
  return data;
}

export async function setOrderStatus(orderId, nextStatus, actorId = null) {
  const allowedStatuses = ['pending', 'confirmed', 'preparing', 'ready', 'served', 'completed', 'cancelled'];
  if (!allowedStatuses.includes(nextStatus)) {
    throw new ApiError(400, `Invalid order status "${nextStatus}"`);
  }
  if (nextStatus === 'cancelled') {
    return cancelOrder(orderId, actorId, 'Order status changed to cancelled');
  }

  const client = getClient();
  const { data: current, error: currentError } = await client
    .from('orders')
    .select('id, order_number, status')
    .eq('id', orderId)
    .maybeSingle();
  if (currentError) throw new ApiError(502, `Failed to load order: ${currentError.message}`, currentError);
  if (!current) throw new ApiError(404, 'Order not found');
  if (current.status === nextStatus) return current;

  const { data: updated, error: updateError } = await client
    .from('orders')
    .update({ status: nextStatus })
    .eq('id', orderId)
    .select('id, order_number, status')
    .single();
  if (updateError) throw new ApiError(502, `Failed to update order status: ${updateError.message}`, updateError);

  const { error: historyError } = await client.from('order_status_history').insert([
    {
      order_id: orderId,
      previous_status: current.status,
      new_status: nextStatus,
      changed_by: actorId,
      notes: `Order status changed to ${nextStatus}`,
    },
  ]);
  if (historyError) {
    throw new ApiError(502, `Failed to record order status: ${historyError.message}`, historyError);
  }
  return updated;
}

async function cashierOwnsOrder(client, order, cashierId) {
  if (order.waiter_id === cashierId) return true;

  if (order.table_session_id) {
    const { data: session, error } = await client
      .from('table_sessions')
      .select('opened_by')
      .eq('id', order.table_session_id)
      .maybeSingle();
    if (error) throw new ApiError(502, `Failed to verify session owner: ${error.message}`, error);
    if (session?.opened_by === cashierId) return true;
  }

  const { data: ownedSales, error: salesError } = await client
    .from('sales')
    .select('id')
    .eq('order_id', order.id)
    .eq('cashier_id', cashierId)
    .limit(1);
  if (salesError) throw new ApiError(502, `Failed to verify cashier order: ${salesError.message}`, salesError);
  if (ownedSales?.length) return true;

  const { data: orderSales, error: orderSalesError } = await client
    .from('sales')
    .select('id')
    .eq('order_id', order.id);
  if (orderSalesError) throw new ApiError(502, `Failed to verify order sales: ${orderSalesError.message}`, orderSalesError);
  const saleIds = (orderSales || []).map((sale) => sale.id);
  if (saleIds.length === 0) return false;

  const { data: payments, error: paymentsError } = await client
    .from('payments')
    .select('id')
    .eq('received_by', cashierId)
    .in('sale_id', saleIds);
  if (paymentsError) throw new ApiError(502, `Failed to verify cashier payments: ${paymentsError.message}`, paymentsError);
  return Boolean(payments?.length);
}

export async function updateOrderHistoryItem(orderId, itemId, patch, auth = {}) {
  const roleName = String(auth.role_name || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
  const isAdmin = roleName === 'admin' || roleName === 'superadmin';
  const isCashier = roleName === 'cashier';
  if (!isAdmin && !isCashier) throw new ApiError(403, 'You do not have permission to edit orders');
  if (isCashier && !auth.sub) throw new ApiError(401, 'Cashier identity is missing');

  const client = getClient();
  const { data: order, error: orderError } = await client
    .from('orders')
    .select('id, status, waiter_id, table_session_id')
    .eq('id', orderId)
    .maybeSingle();
  if (orderError) throw new ApiError(502, `Failed to load order: ${orderError.message}`, orderError);
  if (!order) throw new ApiError(404, 'Order not found');
  if (order.status === 'completed' || order.status === 'cancelled') {
    throw new ApiError(409, 'Only open orders can be edited');
  }
  if (isCashier && !(await cashierOwnsOrder(client, order, auth.sub))) {
    throw new ApiError(403, 'You can only edit orders assigned to your cashier account');
  }

  const { data: orderSales, error: salesError } = await client
    .from('sales')
    .select('id')
    .eq('order_id', orderId);
  if (salesError) throw new ApiError(502, `Failed to verify order payments: ${salesError.message}`, salesError);
  const saleIds = (orderSales || []).map((sale) => sale.id);
  const paymentsResult = saleIds.length
    ? await client
        .from('payments')
        .select('amount, status')
        .in('sale_id', saleIds)
    : { data: [], error: null };
  if (paymentsResult.error) {
    throw new ApiError(502, `Failed to verify order payments: ${paymentsResult.error.message}`, paymentsResult.error);
  }
  const paidAmount = (paymentsResult.data || [])
    .filter((payment) => payment.status === 'completed')
    .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  if (paidAmount > 0.01) {
    throw new ApiError(409, 'Orders with payments cannot be edited');
  }

  await getOrderFinancials(client, orderId);
  const safePatch = {};
  if (patch.quantity !== undefined) {
    const quantity = Number(patch.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      throw new ApiError(400, 'Quantity must be an integer between 1 and 100');
    }
    safePatch.quantity = quantity;
  }
  if (patch.notes !== undefined) {
    if (typeof patch.notes !== 'string' || patch.notes.length > 1000) {
      throw new ApiError(400, 'Item notes must be 1000 characters or fewer');
    }
    safePatch.notes = patch.notes;
  }
  if (Object.keys(safePatch).length === 0) {
    throw new ApiError(400, 'Provide quantity or notes to update');
  }
  const updated = await updateOrderItem(orderId, itemId, safePatch);
  const updatedItem = updated.items.find((item) => item.id === itemId);
  if (!updatedItem) throw new ApiError(500, 'Updated order item was not returned');
  return updatedItem;
}

export async function getOrderHistory(auth = {}, options = {}) {
  const page = Number(options.page ?? 1);
  const pageSize = Number(options.pageSize ?? 50);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new ApiError(400, 'Invalid order history page');
  }
  const roleName = String(auth.role_name || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
  const isAdmin = roleName === 'admin' || roleName === 'superadmin';
  const isCashier = roleName === 'cashier';

  if (!isAdmin && !isCashier) {
    throw new ApiError(403, 'You do not have permission to view order history');
  }
  if (isCashier && !auth.sub) {
    throw new ApiError(401, 'Cashier identity is missing');
  }

  const client = getClient();
  let cashierOwnedOrderIds = null;
  let ordersQuery = client
    .from('orders')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (isCashier) {
    const ownership = await getCashierOrderOwnership(client, auth.sub);
    cashierOwnedOrderIds = ownership.orderIds;
    const ownedOrderIds = [...cashierOwnedOrderIds];
    if (ownedOrderIds.length === 0) {
      return { orders: [], page, pageSize, total: 0, totalPages: 0 };
    }
    ordersQuery = ordersQuery.in('id', ownedOrderIds);
  }

  const { data: orders, error: ordersError, count } = await ordersQuery;
  if (ordersError) {
    throw new ApiError(502, `Failed to load order history: ${ordersError.message}`, ordersError);
  }

  const orderIds = (orders || []).map((order) => order.id);
  if (orderIds.length === 0) {
    return { orders: [], page, pageSize, total: count || 0, totalPages: Math.ceil((count || 0) / pageSize) };
  }

  const tableIds = [...new Set((orders || []).map((order) => order.table_id).filter(Boolean))];
  const [itemsResult, tablesResult, salesResult, historyResult] = await Promise.all([
    fetchAllRows(() =>
      client
        .from('order_items')
        .select('*')
        .in('order_id', orderIds)
        .order('created_at', { ascending: true })
    ),
    tableIds.length
      ? client.from('dining_tables').select('id, table_number').in('id', tableIds)
      : Promise.resolve({ data: [], error: null }),
    fetchAllRows(() => client
      .from('sales')
      .select('id, order_id, sale_number, cashier_id, payment_status, status, paid_amount, sold_at')
      .in('order_id', orderIds)
      .order('sold_at', { ascending: false })),
    fetchAllRows(() => client
      .from('order_status_history')
      .select('id, order_id, previous_status, new_status, changed_by, notes, created_at')
      .in('order_id', orderIds)
      .order('created_at', { ascending: true })),
  ]);

  for (const result of [itemsResult, tablesResult, salesResult, historyResult]) {
    if (result.error) {
      throw new ApiError(502, `Failed to load order history details: ${result.error.message}`, result.error);
    }
  }

  const itemsByOrder = new Map();
  for (const item of itemsResult.data || []) {
    const items = itemsByOrder.get(item.order_id) || [];
    items.push(item);
    itemsByOrder.set(item.order_id, items);
  }

  const tablesById = new Map((tablesResult.data || []).map((table) => [table.id, table]));
  const salesByOrder = new Map();
  for (const sale of salesResult.data || []) {
    if (!salesByOrder.has(sale.order_id)) salesByOrder.set(sale.order_id, []);
    salesByOrder.get(sale.order_id).push(sale);
  }
  const statusHistoryByOrder = new Map();
  for (const event of historyResult.data || []) {
    if (!statusHistoryByOrder.has(event.order_id)) statusHistoryByOrder.set(event.order_id, []);
    statusHistoryByOrder.get(event.order_id).push(event);
  }

  const total = count || 0;
  return {
    orders: (orders || []).map((order) => ({
      ...order,
      table_number: tablesById.get(order.table_id)?.table_number ?? null,
      items: itemsByOrder.get(order.id) || [],
      sales: salesByOrder.get(order.id) || [],
      status_history: statusHistoryByOrder.get(order.id) || [],
      can_edit: (
        order.status !== 'completed' &&
        order.status !== 'cancelled' &&
        (salesByOrder.get(order.id) || []).reduce((sum, sale) => sum + (Number(sale.paid_amount) || 0), 0) <= 0.01 &&
        (!isCashier || cashierOwnedOrderIds.has(order.id))
      ),
    })),
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  };
}

export async function getTableActiveSession(tableId) {
  const client = getClient();
  const { data: table, error: tErr } = await client
    .from('dining_tables')
    .select('*')
    .eq('id', tableId)
    .single();
  if (tErr || !table) {
    throw new ApiError(404, 'Dining table not found');
  }

  const { data: openSessions } = await client
    .from('table_sessions')
    .select('*')
    .eq('table_id', tableId)
    .eq('status', 'open')
    .order('opened_at', { ascending: false })
    .limit(1);

  const session = openSessions && openSessions[0] ? openSessions[0] : null;
  if (!session) {
    return { table, session: null, order: null, items: [], kitchenOrders: [], payments: [], summary: null };
  }

  const { data: orders } = await client
    .from('orders')
    .select('*')
    .eq('table_session_id', session.id)
    .not('status', 'in', '("completed","cancelled")')
    .order('created_at', { ascending: false })
    .limit(1);

  let order = orders && orders[0] ? orders[0] : null;
  if (!order) {
    const { data: fallbackOrders } = await client
      .from('orders')
      .select('*')
      .eq('table_id', tableId)
      .not('status', 'in', '("completed","cancelled")')
      .order('created_at', { ascending: false })
      .limit(1);
    order = fallbackOrders && fallbackOrders[0] ? fallbackOrders[0] : null;
  }

  if (!order) {
    return { table, session, order: null, items: [], kitchenOrders: [], payments: [], summary: null };
  }

  const financials = await getOrderFinancials(client, order.id);
  return { table, session, ...financials };
}

export async function openOrGetTableSession(tableId, options = {}) {
  const client = getClient();
  const existing = await getTableActiveSession(tableId);

  if (existing.session && existing.order) {
    return existing;
  }

  const { table } = existing;
  let session = existing.session;

  if (!session) {
    const { data: createdSession, error: sErr } = await client
      .from('table_sessions')
      .insert([
        {
          table_id: tableId,
          branch_id: options.branch_id || table.branch_id || null,
          customer_id: options.customer_id || null,
          opened_by: options.opened_by || null,
          guest_count: Number(options.guest_count) || 1,
          status: 'open',
          notes: options.notes || null,
        },
      ])
      .select()
      .single();
    if (sErr) throw new ApiError(502, `Failed to open table session: ${sErr.message}`, sErr);
    session = createdSession;
  } else if (options.opened_by && !session.opened_by) {
    const { data: attributedSession, error: attributionError } = await client
      .from('table_sessions')
      .update({ opened_by: options.opened_by })
      .eq('id', session.id)
      .is('opened_by', null)
      .select()
      .maybeSingle();
    if (attributionError) {
      throw new ApiError(502, `Failed to assign table session owner: ${attributionError.message}`, attributionError);
    }
    if (attributedSession) session = attributedSession;
  }

  const orderNumber = `ORD-${Date.now().toString().slice(-6)}`;
  const { data: createdOrder, error: oErr } = await client
    .from('orders')
    .insert([
      {
        order_number: orderNumber,
        branch_id: options.branch_id || table.branch_id || null,
        table_id: tableId,
        table_session_id: session.id,
        customer_id: options.customer_id || null,
        order_type: 'dine_in',
        status: 'pending',
        subtotal: 0,
        discount_amount: 0,
        tax_amount: 0,
        total_amount: 0,
      },
    ])
    .select()
    .single();
  if (oErr) throw new ApiError(502, `Failed to create active order: ${oErr.message}`, oErr);

  const { error: historyError } = await client.from('order_status_history').insert([
    {
      order_id: createdOrder.id,
      new_status: 'pending',
      changed_by: options.opened_by || null,
      notes: 'Order created',
    },
  ]);
  if (historyError) {
    throw new ApiError(502, `Failed to record order creation: ${historyError.message}`, historyError);
  }

  await logActivity(client, {
    action: 'table_session.open',
    entity_type: 'table_sessions',
    entity_id: session.id,
    branch_id: table.branch_id,
    description: `Opened session for Table ${table.table_number} (${orderNumber})`,
  });

  // Table stays 'available' until the first item is actually added to the order.
  const financials = await getOrderFinancials(client, createdOrder.id);
  return {
    table,
    session,
    ...financials,
  };
}

export async function releaseEmptyTableSession(tableId, actorId = null) {
  const client = getClient();
  const state = await getTableActiveSession(tableId);
  const { table, session, order, summary } = state;

  if (summary && (summary.item_count > 0 || summary.paid_amount > 0)) {
    throw new ApiError(409, 'Cannot release a table with active ordered items or payments.');
  }

  if (order) {
    await cancelOrder(order.id, actorId, 'Released empty table session');
  }
  if (session) {
    const { error } = await client
      .from('table_sessions')
      .update({
        status: 'cancelled',
        closed_at: new Date().toISOString(),
        closed_by: actorId || null,
      })
      .eq('id', session.id);
    if (error) throw new ApiError(502, `Failed to close table session: ${error.message}`, error);
  }

  if (table.status === 'occupied') {
    const { error: tableError } = await client
      .from('dining_tables')
      .update({ status: 'available' })
      .eq('id', tableId);
    if (tableError) {
      throw new ApiError(502, `Failed to release dining table: ${tableError.message}`, tableError);
    }
    const { error: historyError } = await client.from('table_status_history').insert([
      {
        table_id: tableId,
        previous_status: 'occupied',
        new_status: 'available',
        reason: 'Released empty table session',
      },
    ]);
    if (historyError) {
      throw new ApiError(502, `Failed to record released table status: ${historyError.message}`, historyError);
    }
  }

  return { released: true, table: { ...table, status: 'available' } };
}

const ALLOWED_TABLE_STATUSES = [
  'available',
  'occupied',
  'reserved',
  'cleaning',
  'maintenance',
  'out_of_service',
];

export function shouldCancelActiveOrderOnTableStatus({ nextStatus, cancelActiveOrder, summary }) {
  if (!['available', 'cleaning'].includes(nextStatus)) return false;
  if (cancelActiveOrder === true) return true;
  return Boolean(
    summary &&
      Number(summary.item_count) === 0 &&
      Number(summary.paid_amount) === 0
  );
}

export async function updateTableStatus(tableId, payload = {}, actorId = null) {
  const client = getClient();
  const nextStatus = String(payload.status || '').trim().toLowerCase();
  if (!ALLOWED_TABLE_STATUSES.includes(nextStatus)) {
    throw new ApiError(
      400,
      `Invalid table status "${nextStatus}". Allowed: ${ALLOWED_TABLE_STATUSES.join(', ')}`
    );
  }

  const state = await getTableActiveSession(tableId);
  const { table, session, order, summary } = state;
  const previousStatus = String(table.status || 'available');
  const reason =
    payload.reason?.trim() || `Status changed from ${previousStatus} to ${nextStatus}`;
  const shouldCancelActive = shouldCancelActiveOrderOnTableStatus({
    nextStatus,
    cancelActiveOrder: payload.cancelActiveOrder,
    summary,
  });

  let closedEmptySession = false;
  let cancelledOrdersCount = 0;

  if (shouldCancelActive) {
    const orderIdsToCancel = new Set(order?.id ? [order.id] : []);
    if (payload.cancelActiveOrder === true && orderIdsToCancel.size === 0) {
      const { data: tableOpenOrders, error: openOrdersError } = await client
        .from('orders')
        .select('id')
        .eq('table_id', tableId)
        .not('status', 'in', '("completed","cancelled")')
        .order('created_at', { ascending: false })
        .limit(1);
      if (openOrdersError) {
        throw new ApiError(502, `Failed to load table orders: ${openOrdersError.message}`, openOrdersError);
      }
      if (tableOpenOrders?.[0]?.id) orderIdsToCancel.add(tableOpenOrders[0].id);
    }

    for (const oid of orderIdsToCancel) {
      await cancelOrder(oid, actorId, reason);
      cancelledOrdersCount += 1;
    }

    // Close ALL open sessions for this table
    const { data: openSessions, error: sessionsError } = await client
      .from('table_sessions')
      .select('id')
      .eq('table_id', tableId)
      .eq('status', 'open');
    if (sessionsError) {
      throw new ApiError(502, `Failed to load open table sessions: ${sessionsError.message}`, sessionsError);
    }

    const sessionIdsToClose = new Set();
    if (session?.id) sessionIdsToClose.add(session.id);
    for (const s of openSessions || []) {
      if (s?.id) sessionIdsToClose.add(s.id);
    }

    const closedAt = new Date().toISOString();
    for (const sid of sessionIdsToClose) {
      const { error: closeError } = await client
        .from('table_sessions')
        .update({ status: 'cancelled', closed_at: closedAt, closed_by: actorId || null })
        .eq('id', sid);
      if (closeError) {
        throw new ApiError(502, `Failed to close table session: ${closeError.message}`, closeError);
      }
    }

    closedEmptySession = sessionIdsToClose.size > 0 || cancelledOrdersCount > 0;
  }

  const { data: updatedTable, error: uErr } = await client
    .from('dining_tables')
    .update({ status: nextStatus })
    .eq('id', tableId)
    .select()
    .single();
  if (uErr) {
    throw new ApiError(502, `Failed to update table status: ${uErr.message}`, uErr);
  }

  if (previousStatus !== nextStatus || cancelledOrdersCount > 0) {
    await client.from('table_status_history').insert([
      {
        table_id: tableId,
        previous_status: previousStatus,
        new_status: nextStatus,
        reason:
          cancelledOrdersCount > 0
            ? `${reason} (cancelled ${cancelledOrdersCount} order(s))`
            : reason,
      },
    ]);
  }

  await logActivity(client, {
    action: 'dining_tables.status_change',
    entity_type: 'dining_tables',
    entity_id: tableId,
    branch_id: table.branch_id,
    description:
      cancelledOrdersCount > 0
        ? `Table ${table.table_number} reset: ${previousStatus} → ${nextStatus} (cancelled ${cancelledOrdersCount} order(s))`
        : `Table ${table.table_number} status changed: ${previousStatus} → ${nextStatus}`,
  });

  return {
    table: updatedTable,
    previousStatus,
    closedEmptySession,
    cancelledOrdersCount,
  };
}

export async function addItemsToOrder(orderId, items) {
  const client = getClient();
  if (!Array.isArray(items) || items.length === 0) {
    throw new ApiError(400, 'At least one item is required');
  }

  const { data: order, error: oErr } = await client
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .single();
  if (oErr || !order) throw new ApiError(404, 'Order not found');
  if (order.status === 'completed' || order.status === 'cancelled') {
    throw new ApiError(409, 'Cannot modify a closed or cancelled order');
  }

  const rowsToInsert = items.map((item) => {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const unitPrice = roundMoney(item.unit_price || 0);
    return {
      order_id: orderId,
      product_id: item.product_id || null,
      variant_id: item.variant_id || null,
      product_name: String(item.product_name || 'Item'),
      quantity: qty,
      unit_price: unitPrice,
      discount_amount: roundMoney(item.discount_amount || 0),
      total_price: roundMoney(qty * unitPrice - roundMoney(item.discount_amount || 0)),
      status: 'pending',
      notes: item.notes ? String(item.notes).trim() : null,
    };
  });

  const { error: iErr } = await client.from('order_items').insert(rowsToInsert);
  if (iErr) throw new ApiError(502, `Failed to add order items: ${iErr.message}`, iErr);

  // If the order was already marked ready or served, reopen it to 'pending' so new items appear in Kitchen Pending.
  if (order.status === 'ready' || order.status === 'served') {
    await client.from('orders').update({ status: 'pending' }).eq('id', orderId);
    await client.from('order_status_history').insert([
      {
        order_id: orderId,
        previous_status: order.status,
        new_status: 'pending',
        notes: `New item(s) added to ${order.order_number}`,
      },
    ]);
  }

  // Now that real items exist, ensure the linked dining table is marked occupied.
  if (order.table_id) {
    const { data: tbl } = await client
      .from('dining_tables')
      .select('status')
      .eq('id', order.table_id)
      .single();
    if (tbl && tbl.status !== 'occupied') {
      await client.from('dining_tables').update({ status: 'occupied' }).eq('id', order.table_id);
      await client.from('table_status_history').insert([
        {
          table_id: order.table_id,
          previous_status: tbl.status || 'available',
          new_status: 'occupied',
          reason: `First item added to ${order.order_number}`,
        },
      ]);
    }
  }

  await logActivity(client, {
    action: 'order.items_added',
    entity_type: 'orders',
    entity_id: orderId,
    branch_id: order.branch_id,
    description: `Added ${rowsToInsert.length} item(s) to order ${order.order_number}`,
  });

  return getOrderFinancials(client, orderId);
}

export async function updateOrderItem(orderId, itemId, patch) {
  const client = getClient();
  const { data: existing, error: eErr } = await client
    .from('order_items')
    .select('*')
    .eq('id', itemId)
    .eq('order_id', orderId)
    .single();
  if (eErr || !existing) throw new ApiError(404, 'Order item not found');
  if (existing.status === 'served') {
    throw new ApiError(409, 'Served items cannot be modified');
  }
  if (existing.status === 'cancelled') {
    throw new ApiError(409, 'Cancelled items cannot be modified');
  }

  const nextQty =
    patch.quantity !== undefined ? Math.max(1, Number(patch.quantity) || 1) : existing.quantity;
  const nextUnitPrice =
    patch.unit_price !== undefined ? roundMoney(patch.unit_price) : roundMoney(existing.unit_price);
  const nextDiscount =
    patch.discount_amount !== undefined
      ? roundMoney(patch.discount_amount)
      : roundMoney(existing.discount_amount || 0);

  const updates = {
    quantity: nextQty,
    unit_price: nextUnitPrice,
    discount_amount: nextDiscount,
    total_price: roundMoney(Math.max(0, nextQty * nextUnitPrice - nextDiscount)),
  };
  if (patch.product_name !== undefined) updates.product_name = String(patch.product_name);
  if (patch.variant_id !== undefined) updates.variant_id = patch.variant_id || null;
  if (patch.notes !== undefined) updates.notes = patch.notes ? String(patch.notes).trim() : null;
  if (patch.status !== undefined) updates.status = patch.status;

  const { error: uErr } = await client
    .from('order_items')
    .update(updates)
    .eq('id', itemId);
  if (uErr) throw new ApiError(502, `Failed to update order item: ${uErr.message}`, uErr);

  // Sync quantity/notes changes to any existing kitchen ticket item
  const { data: ki } = await client
    .from('kitchen_order_items')
    .select('id')
    .eq('order_item_id', itemId)
    .limit(1);
  if (ki && ki[0]) {
    await client
      .from('kitchen_order_items')
      .update({
        quantity: nextQty,
        notes: updates.notes !== undefined ? updates.notes : existing.notes,
        item_name: updates.product_name || existing.product_name,
      })
      .eq('id', ki[0].id);
  }

  await logActivity(client, {
    action: 'order_item.updated',
    entity_type: 'order_items',
    entity_id: itemId,
    description: `Updated ${existing.product_name} (qty: ${nextQty})`,
  });

  return getOrderFinancials(client, orderId);
}

export async function removeOrderItem(orderId, itemId, reason) {
  const client = getClient();
  const { data: existing, error: eErr } = await client
    .from('order_items')
    .select('*')
    .eq('id', itemId)
    .eq('order_id', orderId)
    .single();
  if (eErr || !existing) throw new ApiError(404, 'Order item not found');
  if (existing.status === 'served') {
    throw new ApiError(409, 'Served items cannot be removed');
  }

  const { data: ki } = await client
    .from('kitchen_order_items')
    .select('*')
    .eq('order_item_id', itemId)
    .limit(1);

  const wasSentToKitchen = Boolean(ki && ki[0]);

  if (!wasSentToKitchen) {
    // Unsent item: remove cleanly
    await client.from('order_items').delete().eq('id', itemId);
  } else {
    // Already submitted to kitchen: cancel instead of deleting & notify kitchen
    await client
      .from('order_items')
      .update({ status: 'cancelled', notes: reason ? `CANCELLED: ${reason}` : existing.notes })
      .eq('id', itemId);

    await client
      .from('kitchen_order_items')
      .update({
        notes: `CANCELLED${reason ? `: ${reason}` : ''}`,
      })
      .eq('id', ki[0].id);

    await client.from('notifications').insert([
      {
        title: 'Kitchen Item Cancelled',
        message: `Cancelled ${existing.quantity}x ${existing.product_name}${reason ? ` (${reason})` : ''}`,
        notification_type: 'warning',
        metadata: { order_id: orderId, order_item_id: itemId },
      },
    ]);
  }

  await logActivity(client, {
    action: wasSentToKitchen ? 'order_item.cancelled' : 'order_item.deleted',
    entity_type: 'order_items',
    entity_id: itemId,
    description: `${wasSentToKitchen ? 'Cancelled' : 'Removed'} ${existing.quantity}x ${existing.product_name}`,
  });

  const updated = await getOrderFinancials(client, orderId);

  // If the order now has 0 active items and 0 paid, release the table automatically.
  if (
    updated.order.table_id &&
    updated.summary.item_count === 0 &&
    updated.summary.paid_amount === 0
  ) {
    await client
      .from('dining_tables')
      .update({ status: 'available' })
      .eq('id', updated.order.table_id);
    await client.from('table_status_history').insert([
      {
        table_id: updated.order.table_id,
        previous_status: 'occupied',
        new_status: 'available',
        reason: `All items removed from ${updated.order.order_number}`,
      },
    ]);
  }

  return updated;
}

export async function sendNewItemsToKitchen(orderId, actorId = null) {
  const client = getClient();
  const state = await getOrderFinancials(client, orderId);
  const unsentItems = state.items.filter(
    (i) => i.status !== 'cancelled' && !i.kitchen_submitted
  );

  if (unsentItems.length === 0) {
    return { ticket: null, sentCount: 0, ...state };
  }

  const { data: pendingStatus } = await client
    .from('kitchen_item_status')
    .select('id')
    .eq('code', 'pending')
    .limit(1);
  const statusId = pendingStatus && pendingStatus[0] ? pendingStatus[0].id : null;

  const ticketNumber = `KDS-${Date.now().toString().slice(-6)}`;
  const { data: ticket, error: kErr } = await client
    .from('kitchen_orders')
    .insert([
      {
        ticket_number: ticketNumber,
        order_id: orderId,
        branch_id: state.order.branch_id || null,
        status: 'pending',
        notes: `Round #${state.kitchenOrders.length + 1} (${unsentItems.length} item(s))`,
      },
    ])
    .select()
    .single();
  if (kErr) throw new ApiError(502, `Failed to create kitchen ticket: ${kErr.message}`, kErr);

  const kitchenRows = unsentItems.map((item) => ({
    kitchen_order_id: ticket.id,
    order_item_id: item.id,
    status_id: statusId,
    item_name: item.product_name,
    quantity: item.quantity,
    notes: item.notes || null,
  }));
  const { error: kiErr } = await client.from('kitchen_order_items').insert(kitchenRows);
  if (kiErr) throw new ApiError(502, `Failed to add kitchen items: ${kiErr.message}`, kiErr);

  // Move order items to 'preparing' so UI visually distinguishes sent vs new items
  await client
    .from('order_items')
    .update({ status: 'preparing' })
    .in('id', unsentItems.map((i) => i.id));

  if (
    state.order.status === 'pending' ||
    state.order.status === 'ready' ||
    state.order.status === 'served'
  ) {
    await client.from('orders').update({ status: 'preparing' }).eq('id', orderId);
    await client.from('order_status_history').insert([
      {
        order_id: orderId,
        previous_status: state.order.status,
        new_status: 'preparing',
        changed_by: actorId,
        notes: `Sent ${ticketNumber} to kitchen`,
      },
    ]);
  }

  await logActivity(client, {
    action: 'kitchen.ticket_sent',
    entity_type: 'kitchen_orders',
    entity_id: ticket.id,
    branch_id: state.order.branch_id,
    description: `Sent ${unsentItems.length} new item(s) on ${ticketNumber}`,
  });

  const updated = await getOrderFinancials(client, orderId);
  return { ticket, sentCount: unsentItems.length, ...updated };
}

export async function updateOrderTotals(orderId, { discount_amount, tax_amount, customer_id, notes }) {
  const client = getClient();
  const updates = {};
  if (discount_amount !== undefined) updates.discount_amount = roundMoney(Math.max(0, Number(discount_amount) || 0));
  if (tax_amount !== undefined) updates.tax_amount = roundMoney(Math.max(0, Number(tax_amount) || 0));
  if (customer_id !== undefined) updates.customer_id = customer_id || null;
  if (notes !== undefined) updates.notes = notes ? String(notes).trim() : null;

  if (Object.keys(updates).length > 0) {
    const { error } = await client.from('orders').update(updates).eq('id', orderId);
    if (error) throw new ApiError(502, `Failed to update order: ${error.message}`, error);
  }
  return getOrderFinancials(client, orderId);
}

export async function processOrderPayment(orderId, body = {}, cashierId = null) {
  const client = getClient();

  // Apply any final discount/tax/customer/note updates before locking totals
  if (
    body.discount_amount !== undefined ||
    body.tax_amount !== undefined ||
    body.customer_id !== undefined ||
    body.notes !== undefined
  ) {
    await updateOrderTotals(orderId, body);
  }

  const state = await getOrderFinancials(client, orderId);
  if (state.order.status === 'cancelled') {
    throw new ApiError(409, 'Cancelled orders cannot accept payments');
  }
  const activeItems = state.items.filter((i) => i.status !== 'cancelled');
  if (activeItems.length === 0) {
    throw new ApiError(400, 'Cannot process payment for an empty order');
  }

  const incomingPayments = Array.isArray(body.payments) ? body.payments : [];
  if (incomingPayments.length === 0) {
    throw new ApiError(400, 'At least one payment entry is required');
  }

  // Ensure a single sale row per order (prevents duplicate sales on split/partial payments)
  let sale = state.sale;
  if (!sale) {
    const saleNumber = `POS-${Date.now().toString().slice(-6)}`;
    const { data: createdSale, error: sErr } = await client
      .from('sales')
      .insert([
        {
          sale_number: saleNumber,
          branch_id: state.order.branch_id || null,
          order_id: orderId,
          customer_id: state.order.customer_id || null,
          cashier_id: cashierId || null,
          sale_type: state.order.order_type || 'dine_in',
          subtotal: state.summary.subtotal,
          discount_amount: state.summary.discount_amount,
          tax_amount: state.summary.tax_amount,
          total_amount: state.summary.total_amount,
          paid_amount: 0,
          change_amount: 0,
          payment_status: 'unpaid',
          status: 'draft',
          notes: state.order.notes || null,
        },
      ])
      .select()
      .single();
    if (sErr?.message?.includes('ORDER_IS_CANCELLED')) {
      throw new ApiError(409, 'Cancelled orders cannot accept payments');
    }
    if (sErr) throw new ApiError(502, `Failed to create sale record: ${sErr.message}`, sErr);
    sale = createdSale;

    const saleItems = activeItems.map((item) => ({
      sale_id: sale.id,
      product_id: item.product_id || null,
      variant_id: item.variant_id || null,
      product_name: item.product_name,
      quantity: item.quantity,
      unit_price: item.unit_price,
      discount_amount: item.discount_amount || 0,
      total_price: item.total_price,
      notes: item.notes || null,
    }));
    await client.from('sale_items').insert(saleItems);
  } else {
    // Keep sale totals synchronized if items were added before final settlement
    const { error: saleUpdateError } = await client
      .from('sales')
      .update({
        subtotal: state.summary.subtotal,
        discount_amount: state.summary.discount_amount,
        tax_amount: state.summary.tax_amount,
        total_amount: state.summary.total_amount,
        ...(sale.cashier_id || !cashierId ? {} : { cashier_id: cashierId }),
      })
      .eq('id', sale.id);
    if (saleUpdateError?.message?.includes('ORDER_IS_CANCELLED')) {
      throw new ApiError(409, 'Cancelled orders cannot accept payments');
    }
    if (saleUpdateError) {
      throw new ApiError(502, `Failed to update sale totals: ${saleUpdateError.message}`, saleUpdateError);
    }
  }

  // Record each payment leg (supports Cash + Card split & partial payments)
  const validPayments = incomingPayments
    .map((p) => ({
      sale_id: sale.id,
      payment_method_id: p.payment_method_id || null,
      amount: roundMoney(p.amount),
      reference_number: p.reference_number || null,
      received_by: cashierId || null,
      status: 'completed',
      notes: p.notes || null,
    }))
    .filter((p) => p.amount > 0);

  if (validPayments.length === 0) {
    throw new ApiError(400, 'Payment amount must be greater than zero');
  }

  const { error: stockCheckError } = await client.rpc('check_order_recipe_stock', {
    p_order_id: orderId,
  });
  if (stockCheckError) {
    const message = stockCheckError.message || '';
    if (message.includes('INSUFFICIENT_STOCK')) {
      throw new ApiError(409, message.replace('INSUFFICIENT_STOCK:', '').trim());
    }
    throw new ApiError(502, `Failed to check recipe stock: ${message}`, stockCheckError);
  }

  const { error: pErr } = await client.from('payments').insert(validPayments);
  if (pErr?.message?.includes('ORDER_IS_CANCELLED')) {
    throw new ApiError(409, 'Cancelled orders cannot accept payments');
  }
  if (pErr) throw new ApiError(502, `Failed to record payment: ${pErr.message}`, pErr);

  const { error: stockError } = await client.rpc('deduct_order_recipe_stock', {
    p_order_id: orderId,
    p_sale_id: sale.id,
    p_cashier_id: cashierId || null,
  });
  if (stockError) {
    throw new ApiError(502, `Payment recorded but stock deduction failed: ${stockError.message}`, stockError);
  }

  const refreshed = await getOrderFinancials(client, orderId);
  const { total_amount, paid_amount, remaining_balance } = refreshed.summary;
  const isFullyPaid = remaining_balance <= 0.01;
  const changeAmount = roundMoney(Math.max(0, paid_amount - total_amount));

  await client
    .from('sales')
    .update({
      paid_amount,
      change_amount: changeAmount,
      payment_status: isFullyPaid ? 'paid' : 'partial',
      status: isFullyPaid ? 'completed' : 'draft',
    })
    .eq('id', sale.id);

  let sessionClosed = false;
  if (isFullyPaid) {
    await client.from('orders').update({ status: 'completed' }).eq('id', orderId);
    await client.from('order_status_history').insert([
      {
        order_id: orderId,
        previous_status: state.order.status,
        new_status: 'completed',
        changed_by: cashierId || null,
        notes: `Fully paid via ${sale.sale_number}`,
      },
    ]);

    if (state.order.table_session_id) {
      await client
        .from('table_sessions')
        .update({ status: 'closed', closed_at: new Date().toISOString() })
        .eq('id', state.order.table_session_id);
      sessionClosed = true;
    }

    if (state.order.table_id) {
      const { data: tbl } = await client
        .from('dining_tables')
        .select('status')
        .eq('id', state.order.table_id)
        .single();
      await client
        .from('dining_tables')
        .update({ status: 'available' })
        .eq('id', state.order.table_id);
      await client.from('table_status_history').insert([
        {
          table_id: state.order.table_id,
          previous_status: tbl?.status || 'occupied',
          new_status: 'available',
          reason: `Paid and closed (${sale.sale_number})`,
        },
      ]);
    }
  }

  await logActivity(client, {
    action: isFullyPaid ? 'order.paid_closed' : 'order.partial_payment',
    entity_type: 'orders',
    entity_id: orderId,
    branch_id: state.order.branch_id,
    description: `${isFullyPaid ? 'Full' : 'Partial'} payment on ${state.order.order_number} (paid ${paid_amount} IQD / ${total_amount} IQD)`,
  });

  const finalState = await getOrderFinancials(client, orderId);
  return {
    fullyPaid: isFullyPaid,
    sessionClosed,
    changeAmount,
    ...finalState,
  };
}

function inDateRange(value, fromIso, toIso) {
  if (!fromIso && !toIso) return true;
  if (!value) return false;
  const ms = new Date(value).getTime();
  if (Number.isNaN(ms)) return false;
  if (fromIso && ms < new Date(fromIso).getTime()) return false;
  if (toIso && ms > new Date(toIso).getTime()) return false;
  return true;
}

export async function getFinanceSummary({ from, to } = {}) {
  const client = getClient();
  const fromIso = from ? `${from}T00:00:00.000Z` : null;
  const toIso = to ? `${to}T23:59:59.999Z` : null;

  const [
    salesRes,
    paymentsRes,
    paymentMethodsRes,
    refundsRes,
    expensesRes,
    expenseCatsRes,
    incomeRes,
    salariesRes,
    employeesRes,
    cashMovementsRes,
    purchasesRes,
    tablesRes,
    areasRes,
    ordersRes,
  ] = await Promise.all([
    client.from('sales').select('*').order('sold_at', { ascending: false }).limit(1000),
    client.from('payments').select('*').order('paid_at', { ascending: false }).limit(1000),
    client.from('payment_methods').select('*'),
    client.from('refunds').select('*').order('refunded_at', { ascending: false }).limit(500),
    client.from('expenses').select('*').order('expense_date', { ascending: false }).limit(1000),
    client.from('expense_categories').select('*'),
    client.from('income_records').select('*').order('income_date', { ascending: false }).limit(1000),
    client.from('employee_salaries').select('*').order('created_at', { ascending: false }).limit(1000),
    client.from('employees').select('id, first_name, last_name, employee_code, job_title, base_salary, employment_status'),
    client.from('cash_movements').select('*').order('created_at', { ascending: false }).limit(1000),
    client.from('purchase_orders').select('*').order('order_date', { ascending: false }).limit(500),
    client.from('dining_tables').select('*').order('table_number', { ascending: true }),
    client.from('dining_areas').select('*'),
    client.from('orders').select('*').order('created_at', { ascending: false }).limit(1000),
  ]);

  const sales = (salesRes.data || []).filter(
    (s) => s.status !== 'voided' && inDateRange(s.sold_at || s.created_at, fromIso, toIso)
  );
  const payments = (paymentsRes.data || []).filter(
    (p) => p.status === 'completed' && inDateRange(p.paid_at || p.created_at, fromIso, toIso)
  );
  const refunds = (refundsRes.data || []).filter(
    (r) => r.status !== 'rejected' && inDateRange(r.refunded_at || r.created_at, fromIso, toIso)
  );
  const expenses = (expensesRes.data || []).filter(
    (e) => e.status !== 'voided' && inDateRange(e.expense_date || e.created_at, fromIso, toIso)
  );
  const otherIncome = (incomeRes.data || []).filter((i) =>
    inDateRange(i.income_date || i.created_at, fromIso, toIso)
  );
  const salaries = (salariesRes.data || []).filter(
    (s) => s.status !== 'cancelled' && inDateRange(s.paid_at || s.period_end || s.created_at, fromIso, toIso)
  );
  const cashMovements = (cashMovementsRes.data || []).filter((m) =>
    inDateRange(m.created_at, fromIso, toIso)
  );
  const purchases = (purchasesRes.data || []).filter(
    (p) =>
      p.status !== 'cancelled' &&
      p.status !== 'draft' &&
      inDateRange(p.order_date || p.created_at, fromIso, toIso)
  );

  // 1. Income totals
  const completedSales = sales.filter(
    (s) => s.status === 'completed' && s.payment_status !== 'refunded'
  );
  const salesTotal = roundMoney(completedSales.reduce((sum, s) => sum + (Number(s.total_amount) || 0), 0));
  const salesPaid = roundMoney(completedSales.reduce((sum, s) => sum + (Number(s.paid_amount) || 0), 0));
  const salesDiscounts = roundMoney(completedSales.reduce((sum, s) => sum + (Number(s.discount_amount) || 0), 0));
  const salesTax = roundMoney(completedSales.reduce((sum, s) => sum + (Number(s.tax_amount) || 0), 0));
  const otherIncomeTotal = roundMoney(otherIncome.reduce((sum, i) => sum + (Number(i.amount) || 0), 0));
  const cashInTotal = roundMoney(
    cashMovements
      .filter((m) => m.movement_type === 'cash_in' || m.movement_type === 'float')
      .reduce((sum, m) => sum + (Number(m.amount) || 0), 0)
  );
  const totalIncome = roundMoney(salesPaid + otherIncomeTotal + cashInTotal);

  // Breakdown by payment method
  const pmMap = new Map((paymentMethodsRes.data || []).map((pm) => [pm.id, pm.name]));
  const pmTotals = new Map();
  for (const p of payments) {
    const label = pmMap.get(p.payment_method_id) || 'Other';
    pmTotals.set(label, roundMoney((pmTotals.get(label) || 0) + (Number(p.amount) || 0)));
  }
  const byPaymentMethod = Array.from(pmTotals.entries()).map(([method, amount]) => ({
    method,
    amount,
  }));

  // 2. Outflows / Expenses totals
  const expensesTotal = roundMoney(expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0));
  const salariesTotal = roundMoney(salaries.reduce((sum, s) => sum + (Number(s.net_amount) || 0), 0));
  const salariesPaid = roundMoney(
    salaries.filter((s) => s.status === 'paid').reduce((sum, s) => sum + (Number(s.net_amount) || 0), 0)
  );
  const salariesPending = roundMoney(
    salaries.filter((s) => s.status !== 'paid').reduce((sum, s) => sum + (Number(s.net_amount) || 0), 0)
  );
  const refundsTotal = roundMoney(refunds.reduce((sum, r) => sum + (Number(r.total_amount) || 0), 0));
  const purchasesTotal = roundMoney(purchases.reduce((sum, p) => sum + (Number(p.total_amount) || 0), 0));
  const cashOutTotal = roundMoney(
    cashMovements
      .filter((m) => m.movement_type === 'cash_out' || m.movement_type === 'drop')
      .reduce((sum, m) => sum + (Number(m.amount) || 0), 0)
  );
  const totalOutflow = roundMoney(
    expensesTotal + salariesTotal + refundsTotal + purchasesTotal + cashOutTotal
  );

  // Expenses by category
  const expCatMap = new Map((expenseCatsRes.data || []).map((c) => [c.id, c.name]));
  const expByCatTotals = new Map();
  for (const e of expenses) {
    const label = expCatMap.get(e.category_id) || 'Uncategorized';
    expByCatTotals.set(label, roundMoney((expByCatTotals.get(label) || 0) + (Number(e.amount) || 0)));
  }
  const expensesByCategory = Array.from(expByCatTotals.entries()).map(([category, amount]) => ({
    category,
    amount,
  }));

  // 3. Tables Revenue & Active Balances
  const areaMap = new Map((areasRes.data || []).map((a) => [a.id, a.name]));
  const allOrders = ordersRes.data || [];
  const salePaidByOrder = new Map();
  for (const s of salesRes.data || []) {
    if (s.order_id && s.status !== 'voided') {
      salePaidByOrder.set(s.order_id, roundMoney((salePaidByOrder.get(s.order_id) || 0) + (Number(s.paid_amount) || 0)));
    }
  }

  let activeTablesOpenBalance = 0;
  let activeTablesCount = 0;
  const tablesBreakdown = (tablesRes.data || []).map((tbl) => {
    const tblOrders = allOrders.filter((o) => o.table_id === tbl.id && o.status !== 'cancelled');
    const rangedCompleted = tblOrders.filter(
      (o) => o.status === 'completed' && inDateRange(o.updated_at || o.created_at, fromIso, toIso)
    );
    const activeOrders = tblOrders.filter((o) => o.status !== 'completed');

    const completedRevenue = roundMoney(
      rangedCompleted.reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0)
    );
    const openBalance = roundMoney(
      activeOrders.reduce((sum, o) => {
        const paid = salePaidByOrder.get(o.id) || 0;
        return sum + Math.max(0, (Number(o.total_amount) || 0) - paid);
      }, 0)
    );
    if (openBalance > 0 || tbl.status === 'occupied') activeTablesCount += 1;
    activeTablesOpenBalance = roundMoney(activeTablesOpenBalance + openBalance);

    return {
      id: tbl.id,
      table_number: tbl.table_number,
      area_name: areaMap.get(tbl.area_id) || 'Main Floor',
      status: tbl.status,
      completed_orders: rangedCompleted.length,
      completed_revenue: completedRevenue,
      active_orders: activeOrders.length,
      open_balance: openBalance,
    };
  });

  // Employee monthly payroll base estimate
  const activeEmployees = (employeesRes.data || []).filter((e) => e.employment_status === 'active');
  const monthlyBasePayroll = roundMoney(
    activeEmployees.reduce((sum, e) => sum + (Number(e.base_salary) || 0), 0)
  );
  const empMap = new Map(
    (employeesRes.data || []).map((e) => [e.id, `${e.first_name || ''} ${e.last_name || ''}`.trim() || e.employee_code])
  );

  // Recent combined ledger (newest first)
  const ledger = [
    ...completedSales.map((s) => ({
      id: `sale-${s.id}`,
      kind: 'income',
      category: 'POS Sale',
      label: s.sale_number,
      amount: roundMoney(s.paid_amount || s.total_amount),
      date: s.sold_at || s.created_at,
      status: s.payment_status,
    })),
    ...otherIncome.map((i) => ({
      id: `inc-${i.id}`,
      kind: 'income',
      category: 'Other Income',
      label: i.source,
      amount: roundMoney(i.amount),
      date: i.income_date || i.created_at,
      status: 'received',
    })),
    ...cashMovements.map((m) => ({
      id: `cm-${m.id}`,
      kind: m.movement_type === 'cash_in' || m.movement_type === 'float' ? 'income' : 'outflow',
      category: m.movement_type,
      label: m.reason || m.movement_type,
      amount: roundMoney(m.amount),
      date: m.created_at,
      status: 'completed',
    })),
    ...expenses.map((e) => ({
      id: `exp-${e.id}`,
      kind: 'outflow',
      category: expCatMap.get(e.category_id) || 'Expense',
      label: e.title,
      amount: roundMoney(e.amount),
      date: e.expense_date || e.created_at,
      status: e.status,
    })),
    ...salaries.map((s) => ({
      id: `sal-${s.id}`,
      kind: 'outflow',
      category: 'Salary',
      label: empMap.get(s.employee_id) || 'Employee Salary',
      amount: roundMoney(s.net_amount),
      date: s.paid_at || s.period_end || s.created_at,
      status: s.status,
    })),
    ...refunds.map((r) => ({
      id: `ref-${r.id}`,
      kind: 'outflow',
      category: 'Refund',
      label: r.refund_number,
      amount: roundMoney(r.total_amount),
      date: r.refunded_at || r.created_at,
      status: r.status,
    })),
    ...purchases.map((p) => ({
      id: `po-${p.id}`,
      kind: 'outflow',
      category: 'Purchase Order',
      label: p.po_number,
      amount: roundMoney(p.total_amount),
      date: p.order_date || p.created_at,
      status: p.status,
    })),
  ]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 60);

  return {
    range: { from: from || null, to: to || null },
    totals: {
      total_income: totalIncome,
      total_outflow: totalOutflow,
      net_profit: roundMoney(totalIncome - totalOutflow),
      active_tables_open_balance: activeTablesOpenBalance,
      active_tables_count: activeTablesCount,
      sales_total: salesTotal,
      sales_paid: salesPaid,
      sales_count: completedSales.length,
      sales_discounts: salesDiscounts,
      sales_tax: salesTax,
      other_income_total: otherIncomeTotal,
      cash_in_total: cashInTotal,
      expenses_total: expensesTotal,
      salaries_total: salariesTotal,
      salaries_paid: salariesPaid,
      salaries_pending: salariesPending,
      monthly_base_payroll: monthlyBasePayroll,
      active_employees_count: activeEmployees.length,
      refunds_total: refundsTotal,
      purchases_total: purchasesTotal,
      cash_out_total: cashOutTotal,
    },
    by_payment_method: byPaymentMethod,
    expenses_by_category: expensesByCategory,
    tables_breakdown: tablesBreakdown,
    ledger,
  };
}

export async function getPosReport(options = {}) {
  const normalized = normalizePosReportOptions(options);
  const client = getClient();
  const { data, error } = await client.rpc('get_pos_report', {
    p_from_date: normalized.from,
    p_to_date: normalized.to,
    p_granularity: normalized.granularity,
    p_page: normalized.page,
    p_page_size: normalized.pageSize,
    p_search: normalized.search || null,
    p_status: normalized.status,
  });
  if (error) {
    throw new ApiError(502, `Failed to load POS report: ${error.message}`, error);
  }
  return data;
}
