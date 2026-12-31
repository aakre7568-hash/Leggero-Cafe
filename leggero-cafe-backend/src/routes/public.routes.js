import { Router } from 'express';
import { TABLES } from '../config/tables.js';
import { createCrudService } from '../services/crud.service.js';
import { createCrudController } from '../controllers/crud.controller.js';
import {
  createDineInOrder,
  getDineInSession,
} from '../controllers/dine-in.controller.js';
import { z } from 'zod';
import { supabaseAdmin, supabase } from '../config/supabase.js';
import { ApiError } from '../utils/ApiError.js';

const router = Router();

const feedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional().default(''),
});

router.post('/feedback', async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      throw new ApiError(400, 'Rating and comment must be submitted as a JSON object');
    }

    const parsed = feedbackSchema.safeParse({
      rating: req.body.rating,
      comment: typeof req.body.comment === 'string' ? req.body.comment : '',
    });

    if (!parsed.success) {
      throw new ApiError(400, 'Invalid feedback: rating must be 1–5 and comment must be 1000 characters or fewer');
    }

    const client = supabaseAdmin || supabase;
    if (!client) {
      throw new ApiError(500, 'Feedback storage is not configured');
    }

    const { data, error } = await client
      .from('customer_feedback')
      .insert([{ rating: parsed.data.rating, comment: parsed.data.comment, status: 'open' }])
      .select('id')
      .single();

    if (error) {
      throw new ApiError(502, `Could not save feedback: ${error.message}`, error);
    }

    let notificationSent = false;
    let notificationWarning;
    try {
      if (!supabaseAdmin) {
        throw new Error('Supabase service role is not configured');
      }

      const { data: roles, error: rolesError } = await supabaseAdmin
        .from('roles')
        .select('id, name');
      if (rolesError) throw rolesError;

      const adminRoleIds = (roles || [])
        .filter((role) => {
          const normalized = String(role.name || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
          return normalized === 'admin' || normalized === 'superadmin';
        })
        .map((role) => role.id)
        .filter(Boolean);

      if (adminRoleIds.length === 0) {
        throw new Error('No administrator roles are configured');
      }

      const { data: admins, error: adminsError } = await supabaseAdmin
        .from('users')
        .select('id')
        .eq('is_active', true)
        .in('role_id', adminRoleIds);
      if (adminsError) throw adminsError;
      if (!admins?.length) throw new Error('No active administrator accounts were found');

      const { error: notificationError } = await supabaseAdmin
        .from('notifications')
        .insert(
          admins.map((admin) => ({
            user_id: admin.id,
            title: 'New customer rating',
            message: `A new ${parsed.data.rating}-star customer rating was received.`,
            notification_type: 'info',
            metadata: {
              source: 'customer_feedback',
              feedback_id: data.id,
              rating: parsed.data.rating,
            },
          }))
        );
      if (notificationError) throw notificationError;
      notificationSent = true;
    } catch (notificationError) {
      notificationWarning = 'Feedback was saved, but administrators could not be notified.';
      console.error('Failed to notify administrators about customer feedback:', notificationError);
    }

    res.status(201).json({
      success: true,
      message: 'Thank you for your feedback',
      data: { id: data.id, notificationSent, notificationWarning },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/theme', async (_req, res, next) => {
  try {
    const client = supabaseAdmin || supabase;
    if (!client) throw new ApiError(500, 'Supabase client is not configured');
    const { data, error } = await client
      .from('app_settings')
      .select('setting_value')
      .eq('app_name', 'leggero-cafe')
      .eq('setting_key', 'public_theme')
      .eq('is_public', true)
      .maybeSingle();
    if (error) throw new ApiError(502, `Could not load public theme: ${error.message}`, error);
    const value = data?.setting_value || {};
    res.status(200).json({
      success: true,
      theme: typeof value.theme === 'string' ? value.theme : 'espresso',
      darkMode: value.darkMode === true,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/dine-in/tables/:tableId/session', getDineInSession);
router.post('/dine-in/tables/:tableId/orders', createDineInOrder);

const PUBLIC_TABLES = [
  'categories',
  'products',
  'product_variants',
  'product_addon_groups',
  'product_addons',
  'product_images',
  'dining_tables',
  'dining_areas',
  'branches',
];

for (const tableName of PUBLIC_TABLES) {
  const tableConfig = TABLES.find((table) => table.name === tableName);
  if (!tableConfig) continue;

  const controller = createCrudController(createCrudService(tableConfig), tableConfig);
  router.get(`/${tableName}`, controller.list);
}

const reservationsConfig = TABLES.find((table) => table.name === 'table_reservations');
if (reservationsConfig) {
  const controller = createCrudController(createCrudService(reservationsConfig), reservationsConfig);
  router.post('/table_reservations', controller.create);
  router.get('/table_reservations', controller.list);
}

export default router;
