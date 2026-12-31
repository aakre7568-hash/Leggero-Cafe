import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middlewares/validate.middleware.js';
import { createTestEntry, getTestEntries } from '../controllers/test.controller.js';

const router = Router();

const createTestSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
});

router.get('/', getTestEntries);
router.post('/', validate(createTestSchema), createTestEntry);

export default router;
