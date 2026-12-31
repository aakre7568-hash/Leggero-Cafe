import { randomUUID } from 'node:crypto';
import { supabaseAdmin } from '../config/supabase.js';
import { ApiError } from '../utils/ApiError.js';
import { addItemsToOrder, sendNewItemsToKitchen } from './pos.service.js';

const TABLE_SESSION_MAX_AGE_MS = 3 * 60 * 60 * 1000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getClient() {
  if (!supabaseAdmin) {
    throw new ApiError(503, 'Dine-in QR ordering is not configured on the server');
  }
  return supabaseAdmin;
}

function validateUuid(value, label) {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new ApiError(400, `${label} is invalid`);
  }
}

function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function isWithinDineInSessionWindow(openedAt, now = Date.now()) {
  const openedAtMs = Date.parse(openedAt);
  return (
    Number.isFinite(openedAtMs) &&
    openedAtMs <= now &&
    now < openedAtMs + TABLE_SESSION_MAX_AGE_MS
  );
}

async function loadTableSession(client, tableId) {
  validateUuid(tableId, 'Table ID');

  const { data: table, error: tableError } = await client
    .from('dining_tables')
    .select('id, table_number, branch_id')
    .eq('id', tableId)
    .maybeSingle();
  if (tableError) throw new ApiError(502, `Failed to load table: ${tableError.message}`, tableError);
  if (!table) throw new ApiError(404, 'Dining table not found');

  const { data: sessions, error: sessionError } = await client
    .from('table_sessions')
    .select('id, table_id, branch_id, opened_at, status')
    .eq('table_id', tableId)
    .eq('status', 'open')
    .order('opened_at', { ascending: false })
    .limit(1);
  if (sessionError) {
    throw new ApiError(502, `Failed to load table session: ${sessionError.message}`, sessionError);
  }

  const session = sessions?.[0] ?? null;
  if (!session) return { table, session: null, canOrder: false, expiresAt: null };

  const openedAt = Date.parse(session.opened_at);
  const expiresAt = openedAt + TABLE_SESSION_MAX_AGE_MS;
  const canOrder = isWithinDineInSessionWindow(session.opened_at);

  return {
    table,
    session,
    canOrder,
    expiresAt: Number.isFinite(expiresAt) ? new Date(expiresAt).toISOString() : null,
  };
}

export async function getDineInTableSession(tableId) {
  validateUuid(tableId, 'Table ID');
  const state = await loadTableSession(getClient(), tableId);
  return {
    table_id: state.table.id,
    table_number: state.table.table_number,
    can_order: state.canOrder,
    expires_at: state.expiresAt,
  };
}

export async function submitDineInOrder(tableId, requestItems) {
  validateUuid(tableId, 'Table ID');
  if (!Array.isArray(requestItems) || requestItems.length === 0 || requestItems.length > 30) {
    throw new ApiError(400, 'Add between 1 and 30 menu items');
  }

  const items = requestItems.map((item) => {
    if (!item || typeof item !== 'object') throw new ApiError(400, 'Invalid menu item');
    validateUuid(item.product_id, 'Product ID');
    if (item.variant_id) validateUuid(item.variant_id, 'Variant ID');
    if (item.temperature_variant_id) {
      validateUuid(item.temperature_variant_id, 'Temperature option');
    }
    if (item.addon_ids !== undefined && !Array.isArray(item.addon_ids)) {
      throw new ApiError(400, 'Add-on selections are invalid');
    }

    const addonIds = item.addon_ids || [];
    if (addonIds.length > 20 || new Set(addonIds).size !== addonIds.length) {
      throw new ApiError(400, 'Add-on selections are invalid');
    }
    addonIds.forEach((id) => validateUuid(id, 'Add-on ID'));

    const quantity = Number(item.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw new ApiError(400, 'Each item quantity must be between 1 and 20');
    }

    return {
      productId: item.product_id,
      variantId: item.variant_id || null,
      temperatureVariantId: item.temperature_variant_id || null,
      addonIds,
      quantity,
    };
  });
  if (items.reduce((sum, item) => sum + item.quantity, 0) > 100) {
    throw new ApiError(400, 'A table order cannot exceed 100 items');
  }

  const client = getClient();
  const tableState = await loadTableSession(client, tableId);
  if (!tableState.canOrder || !tableState.session) {
    throw new ApiError(409, 'This table has no active ordering session. Please ask staff to open the table.');
  }

  const productIds = [...new Set(items.map((item) => item.productId))];
  const variantIds = [
    ...new Set(
      items.flatMap((item) => [item.variantId, item.temperatureVariantId]).filter(Boolean)
    ),
  ];
  const addonIds = [...new Set(items.flatMap((item) => item.addonIds))];

  const [productsResult, variantsResult, addonsResult, groupsByProductResult, globalGroupsResult] =
    await Promise.all([
      client.from('products').select('id, name, base_price, is_available').in('id', productIds),
      variantIds.length
        ? client
            .from('product_variants')
            .select('id, product_id, name, price_adjustment, is_active')
            .in('id', variantIds)
        : Promise.resolve({ data: [], error: null }),
      addonIds.length
        ? client
            .from('product_addons')
            .select('id, group_id, name, price, is_available')
            .in('id', addonIds)
        : Promise.resolve({ data: [], error: null }),
      client
        .from('product_addon_groups')
        .select('id, product_id, name, min_select, max_select, is_required')
        .in('product_id', productIds),
      client
        .from('product_addon_groups')
        .select('id, product_id, name, min_select, max_select, is_required')
        .is('product_id', null),
    ]);

  const lookupErrors = [
    productsResult.error,
    variantsResult.error,
    addonsResult.error,
    groupsByProductResult.error,
    globalGroupsResult.error,
  ].filter(Boolean);
  if (lookupErrors.length) {
    throw new ApiError(502, `Failed to validate menu selections: ${lookupErrors[0].message}`, lookupErrors[0]);
  }

  const productsById = new Map((productsResult.data || []).map((product) => [product.id, product]));
  const variantsById = new Map((variantsResult.data || []).map((variant) => [variant.id, variant]));
  const addonsById = new Map((addonsResult.data || []).map((addon) => [addon.id, addon]));
  const groups = [...(groupsByProductResult.data || []), ...(globalGroupsResult.data || [])];
  const groupsById = new Map(groups.map((group) => [group.id, group]));
  const orderItems = items.map((item) => {
    const product = productsById.get(item.productId);
    if (!product || product.is_available === false) {
      throw new ApiError(400, 'A selected menu item is no longer available');
    }

    const sizeVariant = item.variantId ? variantsById.get(item.variantId) : null;
    const temperatureVariant = item.temperatureVariantId
      ? variantsById.get(item.temperatureVariantId)
      : null;
    for (const variant of [sizeVariant, temperatureVariant]) {
      if (variant && (variant.product_id !== product.id || variant.is_active === false)) {
        throw new ApiError(400, 'A selected product option is no longer available');
      }
    }
    if (item.variantId && !sizeVariant) {
      throw new ApiError(400, 'A selected product option is no longer available');
    }
    if (item.temperatureVariantId && !temperatureVariant) {
      throw new ApiError(400, 'A selected product option is no longer available');
    }

    const selectedAddons = item.addonIds.map((id) => {
      const addon = addonsById.get(id);
      if (!addon || addon.is_available === false) {
        throw new ApiError(400, 'A selected add-on is no longer available');
      }
      const group = groupsById.get(addon.group_id);
      if (!group || (group.product_id && group.product_id !== product.id)) {
        throw new ApiError(400, 'A selected add-on does not belong to this menu item');
      }
      return { addon, group };
    });

    const applicableGroups = groups.filter(
      (group) => !group.product_id || group.product_id === product.id
    );
    for (const group of applicableGroups) {
      const selectedCount = selectedAddons.filter(
        ({ group: selectedGroup }) => selectedGroup.id === group.id
      ).length;
      const minimum = Math.max(Number(group.min_select) || 0, group.is_required ? 1 : 0);
      const maximum = Math.max(1, Number(group.max_select) || 1);
      if (selectedCount < minimum || selectedCount > maximum) {
        throw new ApiError(400, `Please review the required options for ${product.name}`);
      }
    }

    const basePrice = Number(product.base_price) || 0;
    const variantAdjustment = Number(sizeVariant?.price_adjustment) || 0;
    const addonPrice = selectedAddons.reduce(
      (sum, { addon }) => sum + (Number(addon.price) || 0),
      0
    );
    const unitPrice = roundMoney(Math.max(0, basePrice + variantAdjustment + addonPrice));
    const productName = [
      product.name,
      sizeVariant?.name,
    ]
      .filter(Boolean)
      .join(' · ');
    const notes = [
      temperatureVariant?.name && `Option: ${temperatureVariant.name}`,
      selectedAddons.length > 0 &&
        `Add-ons: ${selectedAddons.map(({ addon }) => addon.name).join(', ')}`,
    ]
      .filter(Boolean)
      .join(' · ');

    return {
      product_id: product.id,
      variant_id: sizeVariant?.id || null,
      product_name: productName,
      quantity: item.quantity,
      unit_price: unitPrice,
      notes: notes || null,
    };
  });

  const { data: activeOrders, error: ordersError } = await client
    .from('orders')
    .select('id, order_number, status, table_session_id')
    .eq('table_session_id', tableState.session.id)
    .not('status', 'in', '("completed","cancelled")')
    .order('created_at', { ascending: false })
    .limit(1);
  if (ordersError) throw new ApiError(502, `Failed to load table order: ${ordersError.message}`, ordersError);

  let order = activeOrders?.[0] ?? null;
  if (!order) {
    const { data: createdOrder, error: createError } = await client
      .from('orders')
      .insert({
        order_number: `ORD-${randomUUID().slice(0, 8).toUpperCase()}`,
        branch_id: tableState.session.branch_id || tableState.table.branch_id || null,
        table_id: tableState.table.id,
        table_session_id: tableState.session.id,
        order_type: 'dine_in',
        status: 'pending',
        subtotal: 0,
        discount_amount: 0,
        tax_amount: 0,
        total_amount: 0,
      })
      .select('id, order_number, status, table_session_id')
      .single();
    if (createError) throw new ApiError(502, `Failed to create table order: ${createError.message}`, createError);
    order = createdOrder;
  }

  const updatedOrder = await addItemsToOrder(order.id, orderItems);
  await sendNewItemsToKitchen(order.id);

  return {
    order_number: order.order_number,
    table_number: tableState.table.table_number,
    total_amount: updatedOrder.order.total_amount,
    item_count: orderItems.reduce((sum, item) => sum + item.quantity, 0),
  };
}
