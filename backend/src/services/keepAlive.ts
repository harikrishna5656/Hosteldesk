export interface KeepAliveStatus {
  enabled: boolean;
  intervalMinutes: number;
  targetUrl: string | null;
  startedAt: string | null;
  totalPings: number;
  lastPingAt: string | null;
  lastStatus: number | null;
  lastLatencyMs: number | null;
  lastError: string | null;
}

const KEEP_ALIVE_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

const state: KeepAliveStatus = {
  enabled: false,
  intervalMinutes: 5,
  targetUrl: null,
  startedAt: null,
  totalPings: 0,
  lastPingAt: null,
  lastStatus: null,
  lastLatencyMs: null,
  lastError: null,
};

let timer: NodeJS.Timeout | null = null;

export async function runKeepAlivePing(targetUrl: string): Promise<void> {
  const started = Date.now();
  const pingUrl = `${targetUrl.replace(/\/+$/, '')}/api/health/ping`;

  try {
    const res = await fetch(pingUrl, {
      method: 'GET',
      headers: { 'User-Agent': 'HostelDesk-KeepAlive/1.0' },
      signal: AbortSignal.timeout(15000),
    });
    state.totalPings += 1;
    state.lastPingAt = new Date().toISOString();
    state.lastStatus = res.status;
    state.lastLatencyMs = Date.now() - started;
    state.lastError = res.ok ? null : `HTTP ${res.status}`;
  } catch (err: any) {
    state.totalPings += 1;
    state.lastPingAt = new Date().toISOString();
    state.lastStatus = null;
    state.lastLatencyMs = Date.now() - started;
    state.lastError = err?.message || 'Keep-alive request failed';
    console.warn(`[KeepAlive] Ping failed (${pingUrl}): ${state.lastError}`);
  }
}

/**
 * Starts a 5-minute keep-alive interval targeting KEEP_ALIVE_URL or Render's RENDER_EXTERNAL_URL.
 * External monitors (e.g., GitHub Actions cron) complement this from outside Render's network.
 */
export function startKeepAliveScheduler(): void {
  if (timer) return;

  const rawTarget = (process.env.KEEP_ALIVE_URL || process.env.RENDER_EXTERNAL_URL || '').trim();
  if (!rawTarget) {
    state.enabled = false;
    state.targetUrl = null;
    return;
  }

  const cleanTarget = rawTarget.replace(/\/+$/, '');
  state.enabled = true;
  state.targetUrl = cleanTarget;
  state.startedAt = new Date().toISOString();

  timer = setInterval(() => {
    void runKeepAlivePing(cleanTarget);
  }, KEEP_ALIVE_INTERVAL_MS);

  // Allow graceful process exit on SIGTERM/SIGINT
  timer.unref();
  console.log(` [KeepAlive] 5-minute keep-alive active -> ${cleanTarget}/api/health/ping`);
}

export function getKeepAliveStatus(): KeepAliveStatus {
  return { ...state };
}
