import { Router, Request, Response } from 'express';
import { supabase } from '../db/supabase.js';
import { getKeepAliveStatus } from '../services/keepAlive.js';

const router = Router();

function isMockDatabase(): boolean {
  const url = process.env.SUPABASE_URL || '';
  return !url || url.includes('your-project') || url.includes('placeholder');
}

async function checkDatabaseWarmth(): Promise<{ status: 'connected' | 'mock' | 'degraded'; latencyMs: number }> {
  if (isMockDatabase()) {
    return { status: 'mock', latencyMs: 0 };
  }

  const start = Date.now();
  try {
    const { error } = await supabase.from('hostels').select('id').limit(1);
    const latencyMs = Date.now() - start;
    if (error) {
      return { status: 'degraded', latencyMs };
    }
    return { status: 'connected', latencyMs };
  } catch {
    return { status: 'degraded', latencyMs: Date.now() - start };
  }
}

// Fast HEAD handler for external uptime monitors (UptimeRobot / Render)
router.head('/', (_req: Request, res: Response) => {
  res.status(200).end();
});

router.head('/ping', (_req: Request, res: Response) => {
  res.status(200).end();
});

// Lightweight 5-minute keep-alive target endpoint (keeps Render + Supabase warm)
router.get('/ping', async (_req: Request, res: Response) => {
  const db = await checkDatabaseWarmth();
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.status(200).json({
    ok: true,
    db: db.status,
    dbLatencyMs: db.latencyMs,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// Full health check endpoint with DB readiness & keep-alive telemetry
router.get('/', async (_req: Request, res: Response) => {
  const db = await checkDatabaseWarmth();
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.status(200).json({
    status: db.status === 'degraded' ? 'degraded' : 'ok',
    service: 'HostelPMS Backend API',
    database: {
      engine: 'Supabase PostgreSQL',
      status: db.status,
      latencyMs: db.latencyMs,
    },
    keepAlive: getKeepAliveStatus(),
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

export default router;
