import { Router, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { isUUID } from '../utils/uuid.js';
import { authMiddleware, requireOwnerRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { getUserHostelIds } from '../utils/hostelScope.js';
import { buildCheckinWelcomePayload, sendCheckinWelcome } from '../services/email.js';
import { enqueueEmailRetry } from '../services/emailQueue.js';
import { deleteIdProof, getIdProofSignedUrl, uploadIdProof } from '../services/storage.js';

const router = Router();
router.use(authMiddleware);

const ALLOWED_ID_MIMES = new Set(['image/jpeg', 'image/png', 'image/jpg', 'application/pdf']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_ID_MIMES.has(file.mimetype.toLowerCase())) {
      cb(new Error('Only JPG, PNG, or PDF files up to 5 MB are allowed'));
      return;
    }
    cb(null, true);
  },
});

const createTenantSchema = z.object({
  hostelId: z.string().optional(),
  roomId: z.string().optional().nullable(),
  roomNumber: z.string().trim().min(1, 'roomNumber is required'),
  name: z.string().trim().min(2, 'name must be at least 2 characters'),
  phone: z.string().trim().min(7, 'phone is required'),
  email: z.string().trim().optional().default(''),
  checkIn: z.string().optional(),
  rentDue: z.string().optional(),
  rentAmount: z.coerce.number().min(0).default(0),
  cycleStartDate: z.string().optional().nullable(),
  cycleEndDate: z.string().optional().nullable(),
  advanceAmount: z.coerce.number().min(0).default(0),
  advancePaid: z.boolean().optional().default(false),
  status: z.enum(['active', 'checkout-pending', 'left']).optional().default('active'),
  paid: z.boolean().optional().default(false),
  aadhaarLast4: z.string().regex(/^\d{4}$/).optional().nullable(),
  aadhaarNumber: z.string().optional().nullable(),
  consentAccepted: z.boolean().optional().default(false),
  sendWelcomeEmail: z.boolean().optional().default(true),
  collectAdvance: z.boolean().optional().default(false),
  advanceMethod: z.enum(['UPI', 'Cash', 'Bank Transfer']).optional().default('UPI'),
  collectRent: z.boolean().optional().default(false),
  rentMethod: z.enum(['UPI', 'Cash', 'Bank Transfer']).optional().default('UPI'),
});

function extractAadhaarLast4(last4?: string | null, fullOrMasked?: string | null): string | null {
  if (last4 && /^\d{4}$/.test(last4.trim())) return last4.trim();
  if (fullOrMasked) {
    const digits = fullOrMasked.replace(/\D/g, '');
    if (digits.length >= 4) return digits.slice(-4);
  }
  return null;
}

function formatTenantRow(t: any) {
  return {
    id: t.id,
    hostelId: t.hostel_id,
    roomId: t.room_id,
    roomNumber: t.room_number,
    name: t.name,
    phone: t.phone,
    email: t.email || '',
    checkIn: t.check_in,
    rentDue: t.rent_due,
    rentAmount: Number(t.rent_amount),
    cycleStartDate: t.cycle_start_date,
    cycleEndDate: t.cycle_end_date,
    remindersSent: t.reminders_sent || 0,
    advanceAmount: Number(t.advance_amount || 0),
    advancePaid: Boolean(t.advance_paid),
    advanceReturned: Boolean(t.advance_returned),
    advanceReturnDate: t.advance_return_date,
    advanceRefundAmount:
      t.advance_refund_amount !== null && t.advance_refund_amount !== undefined
        ? Number(t.advance_refund_amount)
        : undefined,
    advanceNotes: t.advance_notes,
    maintenanceDeduction: Number(t.maintenance_deduction || 0),
    negligencePenalty: Number(t.negligence_penalty || 0),
    noticeStatus: t.notice_status,
    status: t.status,
    paid: Boolean(t.paid),
    avatar: t.avatar,
    aadhaarLast4: t.aadhaar_last4 || null,
    hasAadhaarDocument: Boolean(t.aadhaar_storage_path),
    consentAt: t.consent_at || null,
  };
}

function formatPaymentRow(p: any) {
  return {
    id: p.id,
    hostelId: p.hostel_id,
    tenantId: p.tenant_id,
    tenantName: p.tenant_name,
    roomNumber: p.room_number,
    amount: Number(p.amount),
    method: p.method,
    type: p.type || 'Rent',
    notes: p.notes,
    date: p.date,
  };
}

// GET tenants (strictly scoped to authenticated user's hostels)
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
      return;
    }

    const ownedHostelIds = await getUserHostelIds(userId);
    if (ownedHostelIds.length === 0) {
      res.json([]);
      return;
    }

    const { hostelId, limit, offset } = req.query;
    let query = supabase
      .from('tenants')
      .select(
        'id, hostel_id, room_id, room_number, name, phone, email, check_in, rent_due, rent_amount, cycle_start_date, cycle_end_date, reminders_sent, advance_amount, advance_paid, advance_returned, advance_return_date, advance_refund_amount, advance_notes, maintenance_deduction, negligence_penalty, notice_status, status, paid, avatar, aadhaar_last4, aadhaar_storage_path, consent_at'
      )
      .order('created_at', { ascending: false });
    if (hostelId && hostelId !== 'all' && isUUID(hostelId)) {
      if (!ownedHostelIds.includes(String(hostelId))) {
        res.json([]);
        return;
      }
      query = query.eq('hostel_id', hostelId);
    } else {
      query = query.in('hostel_id', ownedHostelIds);
    }

    const parsedLimit = Number(limit);
    const parsedOffset = Math.max(0, Number(offset) || 0);
    if (Number.isInteger(parsedLimit) && parsedLimit > 0) {
      query = query.range(parsedOffset, parsedOffset + Math.min(500, parsedLimit) - 1);
    }

    const { data, error } = await query;
    if (error) throw error;

    const isStaff = req.user?.global_role === 'staff';
    const rows = (data || []).map((row) => {
      const formatted = formatTenantRow(row);
      if (isStaff) {
        return {
          ...formatted,
          aadhaarLast4: null,
          hasAadhaarDocument: false,
          consentAt: null,
        };
      }
      return formatted;
    });
    res.json(rows);
  } catch (error: any) {
    console.error('[Tenants GET error]:', error.message || error);
    res.status(500).json({ error: 'Failed to fetch tenants from database', code: 'FETCH_ERROR' });
  }
});

// POST atomic check-in tenant via Postgres RPC + non-blocking welcome email
router.post(
  '/',
  requireOwnerRole,
  validateBody(createTenantSchema),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
        return;
      }

      const ownedHostelIds = await getUserHostelIds(userId);
      if (ownedHostelIds.length === 0) {
        res.status(400).json({
          error: 'You must register a hostel property before checking in tenants.',
          code: 'NO_HOSTEL',
        });
        return;
      }

      const body = req.body as z.infer<typeof createTenantSchema>;
      const targetHostelId =
        body.hostelId && isUUID(body.hostelId) && ownedHostelIds.includes(String(body.hostelId))
          ? String(body.hostelId)
          : ownedHostelIds[0];

      const today = new Date().toISOString().split('T')[0];
      const cleanEmail = (body.email || '').trim().toLowerCase();
      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Invalid email format', code: 'INVALID_EMAIL' });
        return;
      }

      const aadhaarLast4 = extractAadhaarLast4(body.aadhaarLast4, body.aadhaarNumber);
      const consentAt = body.consentAccepted ? new Date().toISOString() : null;

      const { data: rpcResult, error: rpcError } = await supabase.rpc('checkin_tenant', {
        p_hostel_id: targetHostelId,
        p_room_id: body.roomId && isUUID(body.roomId) ? body.roomId : null,
        p_room_number: body.roomNumber.trim(),
        p_name: body.name.trim(),
        p_phone: body.phone.trim(),
        p_email: cleanEmail,
        p_check_in: body.checkIn || today,
        p_rent_due: body.rentDue || today,
        p_rent_amount: Number(body.rentAmount) || 0,
        p_cycle_start_date: body.cycleStartDate || null,
        p_cycle_end_date: body.cycleEndDate || null,
        p_advance_amount: Number(body.advanceAmount) || 0,
        p_advance_paid: Boolean(body.advancePaid || body.collectAdvance),
        p_status: body.status || 'active',
        p_paid: Boolean(body.paid || body.collectRent),
        p_aadhaar_last4: aadhaarLast4,
        p_consent_at: consentAt,
        p_collect_advance: Boolean(body.collectAdvance),
        p_advance_method: body.advanceMethod || 'UPI',
        p_collect_rent: Boolean(body.collectRent),
        p_rent_method: body.rentMethod || 'UPI',
      });

      if (rpcError) {
        const msg = rpcError.message || 'Failed to check in tenant';
        if (msg.includes('ROOM_FULL')) {
          res.status(409).json({ error: msg, code: 'ROOM_FULL' });
          return;
        }
        if (msg.includes('ROOM_MAINTENANCE')) {
          res.status(409).json({ error: msg, code: 'ROOM_MAINTENANCE' });
          return;
        }
        if (msg.includes('ROOM_NOT_FOUND')) {
          res.status(404).json({ error: msg, code: 'ROOM_NOT_FOUND' });
          return;
        }
        throw rpcError;
      }

      const tenant = rpcResult?.tenant;
      const room = rpcResult?.room;
      const createdPayments = Array.isArray(rpcResult?.payments)
        ? rpcResult.payments.map(formatPaymentRow)
        : [];

      console.log(`✅ [Atomic RPC] Check-in Tenant: ${tenant.name} -> Room ${tenant.room_number}`);

      // Non-blocking welcome email (Spec 2.1: never block/rollback check-in on SMTP failure)
      let welcomeEmailSent = false;
      if (body.sendWelcomeEmail !== false && cleanEmail) {
        try {
          const { data: hostelRow } = await supabase
            .from('hostels')
            .select(
              'name, type, address, city, state, pincode, contact_phone, contact_email, hostel_registration_number, fssai_registration_number, gst_number, fire_noc_number'
            )
            .eq('id', targetHostelId)
            .single();

          if (!hostelRow) {
            throw new Error('Could not load hostel details for welcome email');
          }

          const emailPayload = buildCheckinWelcomePayload(tenant, hostelRow, room, {
            collectAdvance: Boolean(body.collectAdvance),
            advanceMethod: body.advanceMethod,
            collectRent: Boolean(body.collectRent),
            rentMethod: body.rentMethod,
          });
          await sendCheckinWelcome(emailPayload);
          welcomeEmailSent = true;
          console.log(`📧 [Email] Check-in welcome email sent to ${cleanEmail}`);
        } catch (emailErr: any) {
          console.warn(
            `[Tenants POST] Welcome email failed for ${cleanEmail} (queued retry):`,
            emailErr?.message || emailErr
          );
          const { data: hostelFallback } = await supabase
            .from('hostels')
            .select('name, type, address, city, state, pincode, contact_phone, contact_email')
            .eq('id', targetHostelId)
            .maybeSingle();

          await enqueueEmailRetry({
            hostelId: targetHostelId,
            tenantId: tenant.id,
            recipientEmail: cleanEmail,
            payload: buildCheckinWelcomePayload(tenant, hostelFallback || { name: 'HostelDesk' }, room, {
              collectAdvance: Boolean(body.collectAdvance),
              advanceMethod: body.advanceMethod,
              collectRent: Boolean(body.collectRent),
              rentMethod: body.rentMethod,
            }),
            errorMessage: emailErr?.message || 'SMTP delivery failed',
          });
        }
      }

      res.status(201).json({
        ...formatTenantRow(tenant),
        welcomeEmailSent,
        createdPayments,
      });
    } catch (error: any) {
      console.error('[Tenants POST error]:', error.message || error);
      res.status(500).json({ error: error.message || 'Failed to check-in tenant', code: 'CHECKIN_ERROR' });
    }
  }
);

// POST upload Aadhaar / ID proof to private S3 bucket
router.post(
  '/:id/aadhaar',
  requireOwnerRole,
  (req: Request, res: Response, next) => {
    upload.single('file')(req, res, (err: any) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Invalid ID proof upload', code: 'UPLOAD_ERROR' });
        return;
      }
      next();
    });
  },
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const userId = req.user?.id;
      if (!isUUID(id) || !userId) {
        res.status(400).json({ error: 'Invalid tenant UUID or unauthorized', code: 'INVALID_REQUEST' });
        return;
      }

      const ownedHostelIds = await getUserHostelIds(userId);
      const { data: tenant } = await supabase
        .from('tenants')
        .select('id, hostel_id, aadhaar_storage_path, aadhaar_last4')
        .eq('id', id)
        .in('hostel_id', ownedHostelIds)
        .maybeSingle();

      if (!tenant) {
        res.status(404).json({ error: 'Tenant not found in your branches', code: 'TENANT_NOT_FOUND' });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'No ID proof file attached', code: 'FILE_REQUIRED' });
        return;
      }

      const previousPath = tenant.aadhaar_storage_path;
      const { storagePath, mimeType } = await uploadIdProof(
        tenant.hostel_id,
        tenant.id,
        req.file.buffer,
        req.file.mimetype
      );

      const last4 =
        extractAadhaarLast4(req.body?.aadhaarLast4, req.body?.aadhaarNumber) || tenant.aadhaar_last4;
      const consentAt =
        req.body?.consentAccepted === 'true' || req.body?.consentAccepted === true
          ? new Date().toISOString()
          : undefined;

      const updates: Record<string, any> = {
        aadhaar_storage_path: storagePath,
        aadhaar_mime_type: mimeType,
      };
      if (last4) updates.aadhaar_last4 = last4;
      if (consentAt) updates.consent_at = consentAt;

      const { data: updated, error: updateErr } = await supabase
        .from('tenants')
        .update(updates)
        .eq('id', tenant.id)
        .select()
        .single();

      if (updateErr) throw updateErr;

      if (previousPath && previousPath !== storagePath) {
        await deleteIdProof(previousPath).catch(() => null);
      }

      res.json({
        success: true,
        tenant: formatTenantRow(updated),
      });
    } catch (error: any) {
      console.error('[Tenants Aadhaar upload error]:', error.message || error);
      res.status(500).json({ error: error.message || 'Failed to upload ID proof', code: 'S3_UPLOAD_ERROR' });
    }
  }
);

// GET 5-minute short-lived signed URL for private Aadhaar document
router.get('/:id/aadhaar-url', requireOwnerRole, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!isUUID(id) || !userId) {
      res.status(400).json({ error: 'Invalid tenant UUID or unauthorized', code: 'INVALID_REQUEST' });
      return;
    }

    const ownedHostelIds = await getUserHostelIds(userId);
    const { data: tenant } = await supabase
      .from('tenants')
      .select('id, aadhaar_storage_path, aadhaar_mime_type, aadhaar_last4')
      .eq('id', id)
      .in('hostel_id', ownedHostelIds)
      .maybeSingle();

    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found', code: 'TENANT_NOT_FOUND' });
      return;
    }
    if (!tenant.aadhaar_storage_path) {
      res.status(404).json({ error: 'No Aadhaar document stored for this resident', code: 'DOCUMENT_NOT_FOUND' });
      return;
    }

    const signedUrl = await getIdProofSignedUrl(tenant.aadhaar_storage_path, 300);
    res.json({
      signedUrl,
      expiresIn: 300,
      mimeType: tenant.aadhaar_mime_type || 'image/jpeg',
      aadhaarLast4: tenant.aadhaar_last4 || null,
    });
  } catch (error: any) {
    console.error('[Tenants Aadhaar URL error]:', error.message || error);
    res.status(500).json({ error: error.message || 'Failed to sign ID proof URL', code: 'SIGNED_URL_ERROR' });
  }
});

// DELETE PII Aadhaar document & metadata from S3 + DB
router.delete('/:id/aadhaar', requireOwnerRole, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!isUUID(id) || !userId) {
      res.status(400).json({ error: 'Invalid tenant UUID or unauthorized', code: 'INVALID_REQUEST' });
      return;
    }

    const ownedHostelIds = await getUserHostelIds(userId);
    const { data: tenant } = await supabase
      .from('tenants')
      .select('id, aadhaar_storage_path')
      .eq('id', id)
      .in('hostel_id', ownedHostelIds)
      .maybeSingle();

    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found', code: 'TENANT_NOT_FOUND' });
      return;
    }

    if (tenant.aadhaar_storage_path) {
      await deleteIdProof(tenant.aadhaar_storage_path);
    }

    const { data: updated, error } = await supabase
      .from('tenants')
      .update({
        aadhaar_storage_path: null,
        aadhaar_mime_type: null,
        aadhaar_last4: null,
        consent_at: null,
      })
      .eq('id', tenant.id)
      .select()
      .single();

    if (error) throw error;

    res.json({
      success: true,
      tenant: formatTenantRow(updated),
    });
  } catch (error: any) {
    console.error('[Tenants Aadhaar DELETE error]:', error.message || error);
    res.status(500).json({ error: error.message || 'Failed to delete Aadhaar PII', code: 'PII_DELETE_ERROR' });
  }
});

// PUT update tenant (uses atomic checkout_tenant RPC when vacating)
router.put('/:id', requireOwnerRole, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!isUUID(id) || !userId) {
      res.status(400).json({ error: 'Invalid tenant UUID or unauthorized', code: 'INVALID_REQUEST' });
      return;
    }

    const ownedHostelIds = await getUserHostelIds(userId);
    if (ownedHostelIds.length === 0) {
      res.status(403).json({ error: 'Access denied', code: 'FORBIDDEN' });
      return;
    }

    const body = req.body;

    if (body.status === 'left') {
      const { data: existing } = await supabase
        .from('tenants')
        .select('id, hostel_id')
        .eq('id', id)
        .in('hostel_id', ownedHostelIds)
        .maybeSingle();

      if (!existing) {
        res.status(404).json({ error: 'Tenant not found in owned hostels', code: 'TENANT_NOT_FOUND' });
        return;
      }

      const { data: rpcOut, error: rpcErr } = await supabase.rpc('checkout_tenant', {
        p_tenant_id: id,
        p_hostel_id: existing.hostel_id,
        p_return_date: body.advanceReturnDate || new Date().toISOString().split('T')[0],
        p_refund_amount: Number(body.advanceRefundAmount || 0),
        p_maintenance_deduction: Number(body.maintenanceDeduction || 0),
        p_negligence_penalty: Number(body.negligencePenalty || 0),
        p_notice_status: body.noticeStatus || 'proper_notice',
        p_advance_notes: body.advanceNotes || null,
        p_refund_method: body.refundMethod || 'UPI',
      });

      if (rpcErr) throw rpcErr;
      res.json({
        ...formatTenantRow(rpcOut.tenant),
        refundPayment: rpcOut.refundPayment ? formatPaymentRow(rpcOut.refundPayment) : null,
      });
      return;
    }

    const updates: Record<string, any> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.phone !== undefined) updates.phone = body.phone;
    if (body.email !== undefined) updates.email = body.email;
    if (body.roomNumber !== undefined) updates.room_number = body.roomNumber;
    if (body.rentDue !== undefined) updates.rent_due = body.rentDue;
    if (body.rentAmount !== undefined) updates.rent_amount = Number(body.rentAmount);
    if (body.cycleStartDate !== undefined) updates.cycle_start_date = body.cycleStartDate;
    if (body.cycleEndDate !== undefined) updates.cycle_end_date = body.cycleEndDate;
    if (body.remindersSent !== undefined) updates.reminders_sent = Number(body.remindersSent);
    if (body.advanceReturned !== undefined) updates.advance_returned = Boolean(body.advanceReturned);
    if (body.advanceReturnDate !== undefined) updates.advance_return_date = body.advanceReturnDate;
    if (body.advanceRefundAmount !== undefined) updates.advance_refund_amount = Number(body.advanceRefundAmount);
    if (body.advanceNotes !== undefined) updates.advance_notes = body.advanceNotes;
    if (body.maintenanceDeduction !== undefined) updates.maintenance_deduction = Number(body.maintenanceDeduction);
    if (body.negligencePenalty !== undefined) updates.negligence_penalty = Number(body.negligencePenalty);
    if (body.noticeStatus !== undefined) updates.notice_status = body.noticeStatus;
    if (body.status !== undefined) updates.status = body.status;
    if (body.paid !== undefined) updates.paid = Boolean(body.paid);

    const { data: tenant, error } = await supabase
      .from('tenants')
      .update(updates)
      .eq('id', id)
      .in('hostel_id', ownedHostelIds)
      .select()
      .single();

    if (error) throw error;
    res.json(formatTenantRow(tenant));
  } catch (error: any) {
    console.error('[Tenants PUT error]:', error.message || error);
    res.status(500).json({ error: error.message || 'Failed to update tenant', code: 'UPDATE_ERROR' });
  }
});

// DELETE tenant (scoped to owned hostels + deletes S3 Aadhaar object)
router.delete('/:id', requireOwnerRole, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!isUUID(id) || !userId) {
      res.status(400).json({ error: 'Invalid tenant UUID or unauthorized', code: 'INVALID_REQUEST' });
      return;
    }

    const ownedHostelIds = await getUserHostelIds(userId);
    if (ownedHostelIds.length === 0) {
      res.status(403).json({ error: 'Access denied', code: 'FORBIDDEN' });
      return;
    }

    const { data: tenant } = await supabase
      .from('tenants')
      .select('room_id, hostel_id, room_number, status, aadhaar_storage_path')
      .eq('id', id)
      .in('hostel_id', ownedHostelIds)
      .maybeSingle();

    if (tenant?.aadhaar_storage_path) {
      await deleteIdProof(tenant.aadhaar_storage_path).catch(() => null);
    }

    if (tenant && tenant.status !== 'left') {
      let targetRoomId = tenant.room_id && isUUID(tenant.room_id) ? tenant.room_id : null;
      if (!targetRoomId && tenant.hostel_id && tenant.room_number) {
        const { data: matchedRoom } = await supabase
          .from('rooms')
          .select('id')
          .eq('hostel_id', tenant.hostel_id)
          .eq('room_number', String(tenant.room_number))
          .maybeSingle();
        targetRoomId = matchedRoom?.id || null;
      }
      if (targetRoomId) {
        const { data: room } = await supabase
          .from('rooms')
          .select('occupied, capacity, status')
          .eq('id', targetRoomId)
          .single();
        if (room && room.occupied > 0) {
          const newOccupied = Math.max(0, room.occupied - 1);
          const newStatus =
            room.status === 'maintenance'
              ? 'maintenance'
              : newOccupied >= room.capacity
              ? 'occupied'
              : 'available';
          await supabase.from('rooms').update({ occupied: newOccupied, status: newStatus }).eq('id', targetRoomId);
        }
      }
    }

    const { error } = await supabase.from('tenants').delete().eq('id', id).in('hostel_id', ownedHostelIds);
    if (error) throw error;

    console.log(`🗑️ [Supabase DB] Deleted Tenant ID: ${id}`);
    res.json({ success: true, message: 'Tenant deleted successfully' });
  } catch (error: any) {
    console.error('[Tenants DELETE error]:', error.message || error);
    res.status(500).json({ error: error.message || 'Failed to delete tenant', code: 'DELETE_ERROR' });
  }
});

export default router;
