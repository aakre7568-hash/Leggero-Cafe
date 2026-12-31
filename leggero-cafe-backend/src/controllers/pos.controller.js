import {
  getTablesOverview,
  getReadyOrders,
  getOrderHistory,
  markOrderServed,
  setOrderStatus,
  updateOrderHistoryItem,
  getTableActiveSession,
  openOrGetTableSession,
  releaseEmptyTableSession,
  updateTableStatus,
  addItemsToOrder,
  updateOrderItem,
  removeOrderItem,
  sendNewItemsToKitchen,
  updateOrderTotals,
  processOrderPayment,
  getFinanceSummary,
  getPosReport,
  cancelOrder,
} from '../services/pos.service.js';

export async function tablesOverview(_req, res, next) {
  try {
    const data = await getTablesOverview();
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function readyOrders(_req, res, next) {
  try {
    const data = await getReadyOrders();
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function orderHistory(req, res, next) {
  try {
    const data = await getOrderHistory(req.auth, {
      page: req.query.page,
      pageSize: req.query.pageSize,
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function serveOrder(req, res, next) {
  try {
    const data = await markOrderServed(req.params.orderId, req.auth?.sub);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function changeOrderStatus(req, res, next) {
  try {
    const data = await setOrderStatus(
      req.params.orderId,
      String(req.body?.status || '').trim().toLowerCase(),
      req.auth?.sub
    );
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function cancelOrderById(req, res, next) {
  try {
    const data = await cancelOrder(
      req.params.orderId,
      req.auth?.sub,
      req.body?.reason || 'Order cancelled'
    );
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function editHistoryItem(req, res, next) {
  try {
    const data = await updateOrderHistoryItem(
      req.params.orderId,
      req.params.itemId,
      req.body || {},
      req.auth
    );
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getSession(req, res, next) {
  try {
    const data = await getTableActiveSession(req.params.tableId);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function openSession(req, res, next) {
  try {
    const data = await openOrGetTableSession(req.params.tableId, {
      ...(req.body || {}),
      opened_by: req.auth?.sub || null,
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function releaseTable(req, res, next) {
  try {
    const data = await releaseEmptyTableSession(req.params.tableId, req.auth?.sub);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function setTableStatus(req, res, next) {
  try {
    const data = await updateTableStatus(req.params.tableId, req.body || {}, req.auth?.sub);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function addItems(req, res, next) {
  try {
    const data = await addItemsToOrder(req.params.orderId, req.body?.items || []);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function editItem(req, res, next) {
  try {
    const data = await updateOrderItem(req.params.orderId, req.params.itemId, req.body || {});
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function deleteItem(req, res, next) {
  try {
    const reason = req.query?.reason || req.body?.reason || '';
    const data = await removeOrderItem(req.params.orderId, req.params.itemId, String(reason));
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function sendKitchen(req, res, next) {
  try {
    const data = await sendNewItemsToKitchen(req.params.orderId, req.auth?.sub);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function saveTotals(req, res, next) {
  try {
    const data = await updateOrderTotals(req.params.orderId, req.body || {});
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function payOrder(req, res, next) {
  try {
    const data = await processOrderPayment(req.params.orderId, req.body || {}, req.auth?.sub);
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function financeSummary(req, res, next) {
  try {
    const { from, to } = req.query || {};
    const data = await getFinanceSummary({
      from: from ? String(from) : undefined,
      to: to ? String(to) : undefined,
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function posReport(req, res, next) {
  try {
    const data = await getPosReport({
      from: req.query.from ? String(req.query.from) : undefined,
      to: req.query.to ? String(req.query.to) : undefined,
      granularity: req.query.granularity ? String(req.query.granularity) : undefined,
      page: req.query.page ? String(req.query.page) : undefined,
      pageSize: req.query.pageSize ? String(req.query.pageSize) : undefined,
      search: req.query.search ? String(req.query.search) : undefined,
      status: req.query.status ? String(req.query.status) : undefined,
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
