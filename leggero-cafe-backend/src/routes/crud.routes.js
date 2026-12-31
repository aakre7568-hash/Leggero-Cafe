import { Router } from 'express';
import { TABLES } from '../config/tables.js';
import { createCrudService } from '../services/crud.service.js';
import { createCrudController } from '../controllers/crud.controller.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { requireRole } from '../middlewares/role.middleware.js';

function getItemPath(primaryKey) {
  if (Array.isArray(primaryKey)) {
    return `/${primaryKey.map((key) => `:${key}`).join('/')}`;
  }
  return `/:${primaryKey}`;
}

export function buildTableRouter(tableConfig) {
  const router = Router();
  const service = createCrudService(tableConfig);
  const controller = createCrudController(service, tableConfig);
  const itemPath = getItemPath(tableConfig.primaryKey);

  router.get('/', controller.list);
  router.post('/', controller.create);
  router.get(itemPath, controller.getById);
  router.patch(itemPath, controller.update);
  router.put(itemPath, controller.update);
  router.delete(itemPath, controller.remove);

  return router;
}

const router = Router();
router.use(requireAuth, requireRole('Admin', 'Super Admin'));

// List all registered tables and their endpoint paths
router.get('/tables', (_req, res) => {
  res.status(200).json({
    success: true,
    total: TABLES.length,
    tables: TABLES.map((t) => ({
      name: t.name,
      module: t.module,
      primaryKey: t.primaryKey,
      endpoint: `/api/${t.name}`,
    })),
  });
});

// Mount CRUD routes for all 76 tables
for (const tableConfig of TABLES) {
  router.use(`/${tableConfig.name}`, buildTableRouter(tableConfig));
}

export default router;
