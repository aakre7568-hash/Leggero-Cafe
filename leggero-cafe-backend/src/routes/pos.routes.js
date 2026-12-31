import { Router } from 'express';
import {
  tablesOverview,
  getSession,
  openSession,
  releaseTable,
  setTableStatus,
  addItems,
  editItem,
  deleteItem,
  sendKitchen,
  saveTotals,
  payOrder,
  financeSummary,
  readyOrders,
  orderHistory,
  serveOrder,
  changeOrderStatus,
  editHistoryItem,
  cancelOrderById,
  posReport,
} from '../controllers/pos.controller.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { requireRole } from '../middlewares/role.middleware.js';

const router = Router();
router.use(requireAuth, requireRole('Admin', 'Super Admin', 'Manager', 'Cashier', 'Waiter'));

router.get('/tables-overview', tablesOverview);
router.get('/ready-orders', requireRole('Admin', 'Super Admin', 'Cashier', 'Waiter'), readyOrders);
router.get('/order-history', requireRole('Admin', 'Super Admin', 'Cashier'), orderHistory);
router.patch(
  '/order-history/:orderId/items/:itemId',
  requireRole('Admin', 'Super Admin', 'Cashier'),
  editHistoryItem
);
router.patch(
  '/orders/:orderId/status',
  requireRole('Admin', 'Super Admin'),
  changeOrderStatus
);
router.post(
  '/orders/:orderId/cancel',
  requireRole('Admin', 'Super Admin', 'Manager', 'Cashier', 'Waiter'),
  cancelOrderById
);
router.patch(
  '/orders/:orderId/served',
  requireRole('Admin', 'Super Admin', 'Cashier', 'Waiter'),
  serveOrder
);
router.get('/finance-summary', financeSummary);
router.get('/report', requireRole('Admin', 'Super Admin', 'Manager'), posReport);
router.get('/tables/:tableId/session', getSession);
router.post('/tables/:tableId/session', openSession);
router.post('/tables/:tableId/release', releaseTable);
router.patch('/tables/:tableId/status', setTableStatus);

router.post('/orders/:orderId/items', addItems);
router.patch('/orders/:orderId/items/:itemId', editItem);
router.delete('/orders/:orderId/items/:itemId', deleteItem);
router.post('/orders/:orderId/send-kitchen', sendKitchen);
router.patch('/orders/:orderId/totals', saveTotals);
router.post('/orders/:orderId/pay', payOrder);

export default router;
