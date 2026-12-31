import { Router } from 'express';
import healthRoutes from './health.routes.js';
import testRoutes from './test.routes.js';
import posRoutes from './pos.routes.js';
import ttsRoutes from './tts.routes.js';
import authRoutes from './auth.routes.js';
import crudRoutes from './crud.routes.js';
import publicRoutes from './public.routes.js';
import blockedPhonesRoutes from './blocked-phones.routes.js';
import loginSecurityRoutes from './login-security.routes.js';
import appLockRoutes from './app-lock.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/test', testRoutes);
router.use('/auth', authRoutes);
router.use('/pos', posRoutes);
router.use('/tts', ttsRoutes);
router.use('/blocked_phones', blockedPhonesRoutes);
router.use('/', appLockRoutes);
router.use('/', loginSecurityRoutes);
router.use('/', publicRoutes);
router.use('/', crudRoutes);

export default router;
