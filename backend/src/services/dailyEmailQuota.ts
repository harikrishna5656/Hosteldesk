import { supabase } from '../db/supabase.js';

export const DAILY_EMAIL_LIMIT = Math.max(1, Number(process.env.DAILY_EMAIL_LIMIT || 1000));

interface QuotaBucket {
  dateKey: string;
  count: number;
  syncedFromDb: boolean;
}

const bucket: QuotaBucket = {
  dateKey: '',
  count: 0,
  syncedFromDb: false,
};

function getTodayDateKey(now: Date = new Date()): string {
  // Use UTC YYYY-MM-DD consistently
  return now.toISOString().slice(0, 10);
}

function resetIfNewDay(now: Date = new Date()): void {
  const key = getTodayDateKey(now);
  if (bucket.dateKey !== key) {
    bucket.dateKey = key;
    bucket.count = 0;
    bucket.syncedFromDb = false;
  }
}

async function syncFromDatabaseOnce(now: Date = new Date()): Promise<void> {
  resetIfNewDay(now);
  if (bucket.syncedFromDb) return;
  bucket.syncedFromDb = true;

  try {
    const startOfDayIso = `${bucket.dateKey}T00:00:00.000Z`;
    const { count, error } = await supabase
      .from('email_retry_queue')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'sent')
      .gte('created_at', startOfDayIso);

    if (!error && typeof count === 'number' && count > bucket.count) {
      bucket.count = count;
    }
  } catch {
    // Non-fatal fallback to in-memory counter if DB check fails
  }
}

export async function getDailyEmailQuotaStatus(
  limitOverride?: number
): Promise<{
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  dateKey: string;
}> {
  const limit = Math.max(1, limitOverride ?? DAILY_EMAIL_LIMIT);
  await syncFromDatabaseOnce();
  const used = bucket.count;
  const remaining = Math.max(0, limit - used);
  return {
    allowed: used < limit,
    used,
    limit,
    remaining,
    dateKey: bucket.dateKey,
  };
}

export function incrementDailyEmailCount(by: number = 1, now: Date = new Date()): number {
  resetIfNewDay(now);
  bucket.count = Math.max(0, bucket.count + by);
  return bucket.count;
}

export function resetDailyEmailCountForTests(initialCount: number = 0): void {
  bucket.dateKey = getTodayDateKey();
  bucket.count = initialCount;
  bucket.syncedFromDb = true;
}
