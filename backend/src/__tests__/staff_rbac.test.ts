import 'dotenv/config';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { supabase } from '../db/supabase.js';
import { JWT_SECRET } from '../config/jwt.js';
import { hashPassword } from '../services/authStore.js';
import { provisionSignupSubscription } from '../services/subscriptionService.js';
import staffRoutes from '../routes/staff.js';
import roomRoutes from '../routes/rooms.js';
import tenantRoutes from '../routes/tenants.js';
import paymentRoutes from '../routes/payments.js';
import expenseRoutes from '../routes/expenses.js';
import { subscriptionRouter } from '../routes/subscriptions.js';

const hasLiveSupabase = Boolean(
  process.env.SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    !process.env.SUPABASE_URL.includes('placeholder') &&
    !process.env.SUPABASE_URL.includes('your-project')
);

describe.skipIf(!hasLiveSupabase)('Staff RBAC & Room Capacity Guard Suite', () => {
  const ts = Date.now();
  let ownerId = '';
  let staffUserId = '';
  let hostelId = '';
  let roomId = '';
  let ownerToken = '';
  let staffToken = '';

  const app = express();
  app.use(express.json());
  app.use('/api/staff', staffRoutes);
  app.use('/api/rooms', roomRoutes);
  app.use('/api/tenants', tenantRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/expenses', expenseRoutes);
  app.use('/api/subscription', subscriptionRouter);

  beforeAll(async () => {
    const pwHash = await hashPassword('OwnerPass123!');
    const { data: owner } = await supabase
      .from('users')
      .insert({
        email: `rbac_owner_${ts}@example.com`,
        password_hash: pwHash,
        full_name: 'RBAC Owner',
        global_role: 'owner',
      })
      .select('id')
      .single();

    ownerId = owner!.id;
    ownerToken = jwt.sign(
      { id: ownerId, email: `rbac_owner_${ts}@example.com`, name: 'RBAC Owner', global_role: 'owner' },
      JWT_SECRET
    );
    await provisionSignupSubscription(ownerId);

    const { data: hostel } = await supabase
      .from('hostels')
      .insert({
        owner_id: ownerId,
        name: 'RBAC Hostel',
        code: `RB${ts}`.slice(0, 14),
        type: 'Boys',
        fssai_registration_number: '13626011000444',
      })
      .select('id')
      .single();
    hostelId = hostel!.id;

    const { data: room } = await supabase
      .from('rooms')
      .insert({
        hostel_id: hostelId,
        room_number: 'R-101',
        type: 'Double',
        capacity: 2,
        occupied: 0,
        rent: 7000,
        floor: 1,
        status: 'available',
      })
      .select('id')
      .single();
    roomId = room!.id;
  });

  afterAll(async () => {
    if (hostelId) {
      await supabase.from('hostel_staff').delete().eq('hostel_id', hostelId);
      await supabase.from('rooms').delete().eq('hostel_id', hostelId);
      await supabase.from('hostels').delete().eq('id', hostelId);
    }
    if (staffUserId) await supabase.from('users').delete().eq('id', staffUserId);
    if (ownerId) {
      await supabase.from('subscriptions').delete().eq('owner_id', ownerId);
      await supabase.from('users').delete().eq('id', ownerId);
    }
  });

  it('allows owner to create staff login credentials and prevents PUT /api/rooms/:id bypassing bed limits', async () => {
    // Starter trial has max_staff = 1, max_beds = 30
    const createRes = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Ramesh Staff',
        email: `rbac_staff_${ts}@example.com`,
        phone: '9876543210',
        password: 'StaffPass123!',
        hostelIds: [hostelId],
      });
    expect(createRes.status).toBe(201);
    staffUserId = createRes.body.id;
    staffToken = jwt.sign(
      { id: staffUserId, email: `rbac_staff_${ts}@example.com`, name: 'Ramesh Staff', global_role: 'staff' },
      JWT_SECRET
    );

    // 2nd staff must hit 402 LIMIT_REACHED (Starter max_staff = 1)
    const secondRes = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Extra Staff',
        email: `rbac_staff2_${ts}@example.com`,
        password: 'StaffPass123!',
        hostelIds: [hostelId],
      });
    expect(secondRes.status).toBe(402);
    expect(secondRes.body.code).toBe('LIMIT_REACHED');

    // Editing room capacity to 40 beds on Starter (limit 30) must return 402 LIMIT_REACHED
    const bypassRes = await request(app)
      .put(`/api/rooms/${roomId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ capacity: 40 });
    expect(bypassRes.status).toBe(402);
    expect(bypassRes.body.code).toBe('LIMIT_REACHED');
  });

  it('restricts staff to reading Rooms and Tenants only (blocks Billing, Payments, Expenses, Staff, and mutations)', async () => {
    const roomsGet = await request(app).get('/api/rooms').set('Authorization', `Bearer ${staffToken}`);
    expect(roomsGet.status).toBe(200);
    expect(roomsGet.body).toHaveLength(1);

    const tenantsGet = await request(app).get('/api/tenants').set('Authorization', `Bearer ${staffToken}`);
    expect(tenantsGet.status).toBe(200);

    const paymentsGet = await request(app).get('/api/payments').set('Authorization', `Bearer ${staffToken}`);
    expect(paymentsGet.status).toBe(403);
    expect(paymentsGet.body.code).toBe('OWNER_ONLY');

    const expensesGet = await request(app).get('/api/expenses').set('Authorization', `Bearer ${staffToken}`);
    expect(expensesGet.status).toBe(403);
    expect(expensesGet.body.code).toBe('OWNER_ONLY');

    const billingGet = await request(app).get('/api/subscription').set('Authorization', `Bearer ${staffToken}`);
    expect(billingGet.status).toBe(403);
    expect(billingGet.body.code).toBe('OWNER_ONLY');

    const staffGet = await request(app).get('/api/staff').set('Authorization', `Bearer ${staffToken}`);
    expect(staffGet.status).toBe(403);

    const roomMutate = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ hostelId, number: 'R-999', capacity: 1, rent: 5000 });
    expect(roomMutate.status).toBe(403);
  });
});
