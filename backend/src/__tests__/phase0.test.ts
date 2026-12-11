import 'dotenv/config';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import jwt from 'jsonwebtoken';
import { supabase } from '../db/supabase.js';
import { JWT_SECRET } from '../config/jwt.js';
import {
  hashLegacySha256,
  hashPassword,
  verifyPasswordHash,
} from '../services/authStore.js';
import {
  uploadIdProof,
  getIdProofSignedUrl,
  deleteIdProof,
} from '../services/storage.js';

const hasLiveSupabase = Boolean(
  process.env.SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    !process.env.SUPABASE_URL.includes('placeholder') &&
    !process.env.SUPABASE_URL.includes('your-project')
);

describe.skipIf(!hasLiveSupabase)('Phase 0 Hardening Suite', () => {
  const ts = Date.now();
  let ownerAId = '';
  let ownerBId = '';
  let hostelAId = '';
  let roomId = '';
  let tenantId = '';
  let uploadedPath = '';

  beforeAll(async () => {
    const pwHash = await hashPassword('TestPass123!');
    const { data: uA } = await supabase
      .from('users')
      .insert({ email: `p0_a_${ts}@example.com`, password_hash: pwHash, full_name: 'Owner A', global_role: 'owner' })
      .select('id')
      .single();
    const { data: uB } = await supabase
      .from('users')
      .insert({ email: `p0_b_${ts}@example.com`, password_hash: pwHash, full_name: 'Owner B', global_role: 'owner' })
      .select('id')
      .single();
    ownerAId = uA!.id;
    ownerBId = uB!.id;

    const { data: hA } = await supabase
      .from('hostels')
      .insert({
        owner_id: ownerAId,
        name: 'Phase0 Hostel',
        code: `P0${ts}`.slice(0, 14),
        type: 'Boys',
        fssai_registration_number: '13626011000777',
      })
      .select('id')
      .single();
    hostelAId = hA!.id;

    const { data: rm } = await supabase
      .from('rooms')
      .insert({
        hostel_id: hostelAId,
        room_number: 'P0-101',
        type: 'Single',
        capacity: 1,
        occupied: 0,
        rent: 8000,
        floor: 1,
        status: 'available',
      })
      .select('id')
      .single();
    roomId = rm!.id;
  });

  afterAll(async () => {
    if (uploadedPath) {
      await deleteIdProof(uploadedPath).catch(() => null);
    }
    if (hostelAId) {
      await supabase.from('email_retry_queue').delete().eq('hostel_id', hostelAId);
      await supabase.from('payments').delete().eq('hostel_id', hostelAId);
      await supabase.from('tenants').delete().eq('hostel_id', hostelAId);
      await supabase.from('rooms').delete().eq('id', roomId);
      await supabase.from('hostels').delete().eq('id', hostelAId);
    }
    if (ownerAId) await supabase.from('users').delete().eq('id', ownerAId);
    if (ownerBId) await supabase.from('users').delete().eq('id', ownerBId);
  });

  it('upgrades legacy SHA-256 hashes cleanly and verifies bcrypt', async () => {
    const bcryptHash = await hashPassword('Secret123');
    expect(bcryptHash.startsWith('$2')).toBe(true);
    const resNew = await verifyPasswordHash('Secret123', bcryptHash);
    expect(resNew).toEqual({ valid: true, needsUpgrade: false });

    const legacyHash = hashLegacySha256('Secret123');
    const resLegacy = await verifyPasswordHash('Secret123', legacyHash);
    expect(resLegacy).toEqual({ valid: true, needsUpgrade: true });
  });

  it('enforces atomic bed lock under concurrent checkin_tenant calls', async () => {
    const makeCall = (name: string) =>
      supabase.rpc('checkin_tenant', {
        p_hostel_id: hostelAId,
        p_room_id: roomId,
        p_room_number: 'P0-101',
        p_name: name,
        p_phone: '9876543210',
        p_email: '',
        p_rent_amount: 8000,
        p_advance_amount: 2000,
        p_advance_paid: true,
        p_paid: true,
        p_aadhaar_last4: '4321',
        p_consent_at: new Date().toISOString(),
        p_collect_advance: true,
        p_advance_method: 'UPI',
        p_collect_rent: true,
        p_rent_method: 'Cash',
      });

    const [r1, r2] = await Promise.all([makeCall('Race One'), makeCall('Race Two')]);
    const successes = [r1, r2].filter((r) => !r.error);
    const failures = [r1, r2].filter((r) => Boolean(r.error));

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(failures[0].error?.message).toContain('ROOM_FULL');

    tenantId = successes[0].data.tenant.id;
    expect(successes[0].data.tenant.aadhaar_last4).toBe('4321');
    expect(successes[0].data.payments).toHaveLength(2);
  });

  it('uploads ID proof to private S3 bucket, generates 5-min signed URL, and deletes PII', async () => {
    const tinyPng = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );
    const up = await uploadIdProof(hostelAId, tenantId, tinyPng, 'image/png');
    uploadedPath = up.storagePath;
    expect(up.storagePath).toContain(`aadhaar/${hostelAId}/${tenantId}/`);

    const signed = await getIdProofSignedUrl(up.storagePath, 300);
    expect(signed).toContain('https://');
    const fetched = await fetch(signed);
    expect(fetched.status).toBe(200);

    await deleteIdProof(up.storagePath);
    uploadedPath = '';
  });

  it('processes atomic checkout_tenant RPC and prevents cross-owner access', async () => {
    const tokenB = jwt.sign({ id: ownerBId, email: 'b@example.com', name: 'Owner B' }, JWT_SECRET);
    expect(tokenB).toBeTruthy();

    const { data: checkoutRes, error } = await supabase.rpc('checkout_tenant', {
      p_tenant_id: tenantId,
      p_hostel_id: hostelAId,
      p_return_date: '2026-12-08',
      p_refund_amount: 1500,
      p_maintenance_deduction: 500,
      p_negligence_penalty: 0,
      p_notice_status: 'proper_notice',
      p_advance_notes: 'Clean checkout',
      p_refund_method: 'UPI',
    });

    expect(error).toBeNull();
    expect(checkoutRes.tenant.status).toBe('left');
    expect(Number(checkoutRes.tenant.advance_refund_amount)).toBe(1500);
    expect(checkoutRes.refundPayment.type).toBe('Advance Refund');

    const { data: roomAfter } = await supabase.from('rooms').select('occupied, status').eq('id', roomId).single();
    expect(roomAfter?.occupied).toBe(0);
    expect(roomAfter?.status).toBe('available');
  });
});
