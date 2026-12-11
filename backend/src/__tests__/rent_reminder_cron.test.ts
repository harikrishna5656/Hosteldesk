import 'dotenv/config';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { supabase } from '../db/supabase.js';
import { JWT_SECRET } from '../config/jwt.js';
import { provisionSignupSubscription } from '../services/subscriptionService.js';
import {
  addOneMonthUtc,
  evaluateTenantRentDue,
  runRentReminderSweep,
  toDateOnlyIso,
} from '../services/rentReminderCron.js';
import { processPendingEmailRetries } from '../services/emailQueue.js';
import { formatFloorRoomLabel } from '../services/email.js';
import { resetDailyEmailCountForTests } from '../services/dailyEmailQuota.js';
import emailRoutes from '../routes/email.js';

const hasLiveSupabase = Boolean(
  process.env.SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    !process.env.SUPABASE_URL.includes('placeholder') &&
    !process.env.SUPABASE_URL.includes('your-project')
);

describe('Automated Monthly Rent Reminder Cycle Math', () => {
  it('flags paid tenants for next-month rent once 1 month completes and handles Jan 31 rollover', () => {
    const tenant = {
      status: 'active',
      paid: true,
      check_in: '2026-11-11',
      cycle_start_date: '2026-11-11',
      cycle_end_date: '2026-12-11',
      rent_amount: 8500,
    };

    expect(evaluateTenantRentDue(tenant, new Date('2026-12-10T10:00:00Z'))).toBeNull();

    const due = evaluateTenantRentDue(tenant, new Date('2026-12-11T08:00:00Z'));
    expect(due).not.toBeNull();
    expect(due?.isDue).toBe(true);
    expect(due?.cycleKey).toBe('2026-12-11_2027-01-11');

    const jan31Next = addOneMonthUtc(new Date(Date.UTC(2026, 0, 31)));
    expect(toDateOnlyIso(jan31Next)).toBe('2026-02-28');

    expect(formatFloorRoomLabel('101', 0)).toBe('Ground Floor, Room 101');
    expect(formatFloorRoomLabel('204', 2)).toBe('Floor 2, Room 204');
  });
});

describe.skipIf(!hasLiveSupabase)('Automated Rent Reminder Cron Integration', () => {
  const ts = Date.now();
  let starterOwnerId = '';
  let freeOwnerId = '';
  let starterHostelId = '';
  let freeHostelId = '';
  let starterRoomId = '';
  let freeRoomId = '';
  let starterTenantId = '';
  let freeTenantId = '';
  let retryTenantId = '';

  beforeAll(async () => {
    const { data: uStarter } = await supabase
      .from('users')
      .insert({
        email: `auto_rent_starter_${ts}@example.com`,
        password_hash: 'h',
        full_name: 'Starter Auto Owner',
        global_role: 'owner',
      })
      .select('id')
      .single();

    const { data: uFree } = await supabase
      .from('users')
      .insert({
        email: `auto_rent_free_${ts}@example.com`,
        password_hash: 'h',
        full_name: 'Free Auto Owner',
        global_role: 'owner',
      })
      .select('id')
      .single();

    starterOwnerId = uStarter!.id;
    freeOwnerId = uFree!.id;

    // Provision 14-day Starter trial (includes email_reminders)
    await provisionSignupSubscription(starterOwnerId);

    // Explicitly assign Free plan (no email_reminders)
    const { data: freePlan } = await supabase.from('plans').select('id').eq('code', 'free').single();
    await supabase.from('subscriptions').insert({
      owner_id: freeOwnerId,
      plan_id: freePlan!.id,
      status: 'active',
      billing_cycle: 'monthly',
      current_period_start: new Date().toISOString(),
      current_period_end: new Date(Date.now() + 365 * 86400 * 1000).toISOString(),
    });

    const { data: hStarter } = await supabase
      .from('hostels')
      .insert({
        owner_id: starterOwnerId,
        name: 'Starter Auto Hostel',
        code: `AS${ts}`.slice(0, 14),
        type: 'Boys',
        contact_phone: '9876500000',
        fssai_registration_number: '13626011000111',
      })
      .select('id')
      .single();

    const { data: hFree } = await supabase
      .from('hostels')
      .insert({
        owner_id: freeOwnerId,
        name: 'Free Auto Hostel',
        code: `AF${ts}`.slice(0, 14),
        type: 'Girls',
        fssai_registration_number: '13626011000222',
      })
      .select('id')
      .single();

    starterHostelId = hStarter!.id;
    freeHostelId = hFree!.id;

    const { data: rStarter } = await supabase
      .from('rooms')
      .insert({
        hostel_id: starterHostelId,
        room_number: 'A101',
        type: 'Double',
        capacity: 2,
        occupied: 2,
        rent: 8000,
        floor: 1,
      })
      .select('id')
      .single();

    const { data: rFree } = await supabase
      .from('rooms')
      .insert({
        hostel_id: freeHostelId,
        room_number: 'F101',
        type: 'Single',
        capacity: 1,
        occupied: 1,
        rent: 7000,
        floor: 1,
      })
      .select('id')
      .single();

    starterRoomId = rStarter!.id;
    freeRoomId = rFree!.id;

    const { data: tStarter } = await supabase
      .from('tenants')
      .insert({
        hostel_id: starterHostelId,
        room_id: starterRoomId,
        room_number: 'A101',
        name: 'Starter Resident',
        phone: '9876543210',
        email: `resident_starter_${ts}@example.com`,
        check_in: '2026-11-11',
        rent_due: '2026-12-11',
        cycle_start_date: '2026-11-11',
        cycle_end_date: '2026-12-11',
        rent_amount: 8000,
        status: 'active',
        paid: true,
        reminders_sent: 0,
      })
      .select('id')
      .single();

    const { data: tFree } = await supabase
      .from('tenants')
      .insert({
        hostel_id: freeHostelId,
        room_id: freeRoomId,
        room_number: 'F101',
        name: 'Free Resident',
        phone: '9876543211',
        email: `resident_free_${ts}@example.com`,
        check_in: '2026-11-11',
        rent_due: '2026-12-11',
        cycle_start_date: '2026-11-11',
        cycle_end_date: '2026-12-11',
        rent_amount: 7000,
        status: 'active',
        paid: true,
        reminders_sent: 0,
      })
      .select('id')
      .single();

    starterTenantId = tStarter!.id;
    freeTenantId = tFree!.id;
  });

  afterAll(async () => {
    const tIds = [starterTenantId, freeTenantId, retryTenantId].filter(Boolean);
    if (tIds.length > 0) {
      await supabase.from('email_retry_queue').delete().in('tenant_id', tIds);
      await supabase.from('tenants').delete().in('id', tIds);
    }
    if (starterRoomId) await supabase.from('rooms').delete().eq('id', starterRoomId);
    if (freeRoomId) await supabase.from('rooms').delete().eq('id', freeRoomId);
    if (starterHostelId) await supabase.from('hostels').delete().eq('id', starterHostelId);
    if (freeHostelId) await supabase.from('hostels').delete().eq('id', freeHostelId);
    for (const uid of [starterOwnerId, freeOwnerId].filter(Boolean)) {
      await supabase.from('subscriptions').delete().eq('owner_id', uid);
      await supabase.from('users').delete().eq('id', uid);
    }
  });

  it('sends automatic monthly rent reminders for both Starter and Free plans, deduplicates, retries failures, and enforces 1000/day free cap', async () => {
    resetDailyEmailCountForTests(0);
    const sendSpy = vi.fn(async () => {});
    const refDate = new Date('2026-12-11T09:00:00Z');

    // First sweep: BOTH Starter-trial and Free-plan tenants receive automated monthly reminders (no subscription lock!)
    const first = await runRentReminderSweep({
      referenceDate: refDate,
      hostelIds: [starterHostelId, freeHostelId],
      sendFn: sendSpy,
    });
    expect(first.sentCount).toBe(2);
    expect(first.skippedDailyLimit).toBe(0);
    expect(sendSpy).toHaveBeenCalledTimes(2);
    expect(sendSpy).toHaveBeenCalledWith(
      `resident_starter_${ts}@example.com`,
      'Starter Resident',
      8000,
      expect.any(String),
      'A101',
      'Starter Auto Hostel',
      expect.stringContaining('Dec'),
      { floor: 1, ownerWhatsapp: '9876500000' }
    );
    expect(sendSpy).toHaveBeenCalledWith(
      `resident_free_${ts}@example.com`,
      'Free Resident',
      7000,
      expect.any(String),
      'F101',
      'Free Auto Hostel',
      expect.stringContaining('Dec'),
      { floor: 1, ownerWhatsapp: null }
    );

    const { data: updatedTenant } = await supabase
      .from('tenants')
      .select('reminders_sent')
      .eq('id', starterTenantId)
      .single();
    expect(updatedTenant?.reminders_sent).toBe(1);

    // Second sweep on same cycle: strictly deduplicated
    const second = await runRentReminderSweep({
      referenceDate: refDate,
      hostelIds: [starterHostelId, freeHostelId],
      sendFn: sendSpy,
    });
    expect(second.sentCount).toBe(0);
    expect(second.skippedDuplicate).toBe(2);
    expect(sendSpy).toHaveBeenCalledTimes(2);

    // Failure -> retry queue -> processPendingEmailRetries
    const { data: tRetry } = await supabase
      .from('tenants')
      .insert({
        hostel_id: starterHostelId,
        room_id: starterRoomId,
        room_number: 'A101',
        name: 'Retry Resident',
        phone: '9876543219',
        email: `resident_retry_${ts}@example.com`,
        check_in: '2026-11-11',
        rent_due: '2026-12-11',
        cycle_start_date: '2026-11-11',
        cycle_end_date: '2026-12-11',
        rent_amount: 8000,
        status: 'active',
        paid: true,
      })
      .select('id')
      .single();
    retryTenantId = tRetry!.id;

    const failSpy = vi.fn(async () => {
      throw new Error('Temporary SMTP failure');
    });
    const failedSweep = await runRentReminderSweep({
      referenceDate: refDate,
      hostelIds: [starterHostelId],
      sendFn: failSpy,
    });
    expect(failedSweep.queuedRetryCount).toBe(1);

    // Force retry row ready immediately
    await supabase
      .from('email_retry_queue')
      .update({ next_retry_at: new Date(Date.now() - 1000).toISOString() })
      .eq('tenant_id', retryTenantId);

    const retrySender = vi.fn(async () => {});
    const retried = await processPendingEmailRetries({
      tenantIds: [retryTenantId],
      sendRentReminderFn: retrySender,
    });
    expect(retried).toBe(1);
    expect(retrySender).toHaveBeenCalledTimes(1);

    // Daily 1,000 email limit guard on manual endpoint (for Free owner!)
    resetDailyEmailCountForTests(1000);
    const app = express();
    app.use(express.json());
    app.use('/api/email', emailRoutes);

    const freeToken = jwt.sign(
      { id: freeOwnerId, email: `auto_rent_free_${ts}@example.com`, name: 'Free Auto Owner', global_role: 'owner' },
      JWT_SECRET
    );
    const limitRes = await request(app)
      .post('/api/email/rent-reminder')
      .set('Authorization', `Bearer ${freeToken}`)
      .send({
        hostelId: freeHostelId,
        tenantEmail: `resident_free_${ts}@example.com`,
        tenantName: 'Free Resident',
        amount: 7000,
        dueDate: '11 Dec 2026',
        roomNumber: 'F101',
        hostelName: 'Free Auto Hostel',
      });

    expect(limitRes.status).toBe(429);
    expect(limitRes.body.code).toBe('DAILY_EMAIL_LIMIT_EXCEEDED');
    expect(limitRes.body.error).toMatch(/tomorrow/i);

    resetDailyEmailCountForTests(0);
  });
});
