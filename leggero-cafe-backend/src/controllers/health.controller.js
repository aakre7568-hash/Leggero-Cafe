import { isSupabaseConfigured } from '../config/supabase.js';

export function getHealth(_req, res) {
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'leggero-cafe-backend',
    supabaseConfigured: isSupabaseConfigured(),
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
}
