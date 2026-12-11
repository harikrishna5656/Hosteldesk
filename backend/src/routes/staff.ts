import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { authMiddleware, requireOwnerRole } from '../middleware/auth.js';
import { enforceLimit } from '../middleware/planGuard.js';
import { validateBody } from '../middleware/validate.js';
import { hashPassword } from '../services/authStore.js';
import { getUserHostelIds } from '../utils/hostelScope.js';
import { isUUID } from '../utils/uuid.js';

const router = Router();
router.use(authMiddleware, requireOwnerRole);

const createStaffSchema = z.object({
  name: z.string().trim().min(2, 'Staff name must be at least 2 characters'),
  email: z.string().trim().email('Valid email address is required'),
  phone: z.string().trim().optional().default(''),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  branchRole: z.enum(['warden', 'manager', 'accountant', 'cleaner']).optional().default('warden'),
  hostelIds: z.array(z.string()).min(1, 'Select at least one hostel branch'),
});

const resetPasswordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

// GET /api/staff — List all staff accounts assigned to owner's hostel branches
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

    const { data: mappings, error: mapErr } = await supabase
      .from('hostel_staff')
      .select('id, hostel_id, user_id, branch_role, assigned_at')
      .in('hostel_id', ownedHostelIds);

    if (mapErr) throw mapErr;
    if (!mappings || mappings.length === 0) {
      res.json([]);
      return;
    }

    const staffUserIds = Array.from(new Set(mappings.map((m) => m.user_id)));
    const [{ data: staffUsers }, { data: hostels }] = await Promise.all([
      supabase
        .from('users')
        .select('id, full_name, email, phone, global_role, created_at')
        .in('id', staffUserIds),
      supabase.from('hostels').select('id, name, code').in('id', ownedHostelIds),
    ]);

    const hostelMap = new Map((hostels || []).map((h) => [h.id, h]));
    const userMap = new Map((staffUsers || []).map((u) => [u.id, u]));

    const grouped = new Map<string, any>();
    for (const m of mappings) {
      const u = userMap.get(m.user_id);
      if (!u) continue;
      const branch = hostelMap.get(m.hostel_id);
      if (!grouped.has(m.user_id)) {
        grouped.set(m.user_id, {
          id: u.id,
          name: u.full_name,
          email: u.email,
          phone: u.phone || '',
          branchRole: m.branch_role,
          hostelIds: [],
          hostelNames: [],
          createdAt: m.assigned_at || u.created_at,
        });
      }
      const entry = grouped.get(m.user_id);
      entry.hostelIds.push(m.hostel_id);
      if (branch) entry.hostelNames.push(`${branch.name} (${branch.code})`);
    }

    res.json(Array.from(grouped.values()));
  } catch (err: any) {
    console.error('[Staff GET error]:', err?.message || err);
    res.status(500).json({ error: 'Failed to load staff members', code: 'STAFF_FETCH_ERROR' });
  }
});

// POST /api/staff — Owner creates login credentials for a staff member (scoped to owned branches)
router.post(
  '/',
  enforceLimit('staff', () => 1),
  validateBody(createStaffSchema),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const ownerId = req.user?.id;
      if (!ownerId) {
        res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
        return;
      }

      const body = req.body as z.infer<typeof createStaffSchema>;
      const ownedHostelIds = await getUserHostelIds(ownerId);
      const validHostelIds = body.hostelIds.filter((id) => isUUID(id) && ownedHostelIds.includes(id));

      if (validHostelIds.length === 0) {
        res.status(400).json({ error: 'Selected hostel branches are invalid', code: 'INVALID_HOSTELS' });
        return;
      }

      const cleanEmail = body.email.trim().toLowerCase();
      const { data: existingUser } = await supabase
        .from('users')
        .select('id, global_role')
        .eq('email', cleanEmail)
        .maybeSingle();

      if (existingUser) {
        res.status(409).json({
          error: 'An account with this email already exists. Use a unique email for each staff login.',
          code: 'EMAIL_EXISTS',
        });
        return;
      }

      const passwordHash = await hashPassword(body.password);
      const { data: createdStaff, error: userErr } = await supabase
        .from('users')
        .insert({
          email: cleanEmail,
          password_hash: passwordHash,
          full_name: body.name.trim(),
          phone: body.phone.trim() || null,
          global_role: 'staff',
          failed_login_attempts: 0,
        })
        .select('id, full_name, email, phone, global_role, created_at')
        .single();

      if (userErr || !createdStaff) throw userErr || new Error('Failed to create staff user');

      const staffRows = validHostelIds.map((hostelId) => ({
        hostel_id: hostelId,
        user_id: createdStaff.id,
        branch_role: body.branchRole || 'warden',
        permissions: ['rooms.read', 'tenants.read'],
      }));

      const { error: mapErr } = await supabase.from('hostel_staff').insert(staffRows);
      if (mapErr) {
        await supabase.from('users').delete().eq('id', createdStaff.id);
        throw mapErr;
      }

      const { data: hostels } = await supabase
        .from('hostels')
        .select('id, name, code')
        .in('id', validHostelIds);

      res.status(201).json({
        id: createdStaff.id,
        name: createdStaff.full_name,
        email: createdStaff.email,
        phone: createdStaff.phone || '',
        branchRole: body.branchRole || 'warden',
        hostelIds: validHostelIds,
        hostelNames: (hostels || []).map((h) => `${h.name} (${h.code})`),
        createdAt: createdStaff.created_at,
      });
    } catch (err: any) {
      console.error('[Staff POST error]:', err?.message || err);
      res.status(500).json({ error: err?.message || 'Failed to create staff account', code: 'STAFF_CREATE_ERROR' });
    }
  }
);

// POST /api/staff/:id/reset-password — Owner updates staff password
router.post(
  '/:id/reset-password',
  validateBody(resetPasswordSchema),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const ownerId = req.user?.id;
      const { id } = req.params;
      if (!ownerId || !isUUID(id)) {
        res.status(400).json({ error: 'Invalid staff ID', code: 'INVALID_REQUEST' });
        return;
      }

      const ownedHostelIds = await getUserHostelIds(ownerId);
      const { data: mapping } = await supabase
        .from('hostel_staff')
        .select('id')
        .eq('user_id', id)
        .in('hostel_id', ownedHostelIds)
        .limit(1)
        .maybeSingle();

      if (!mapping) {
        res.status(404).json({ error: 'Staff member not found in your branches', code: 'STAFF_NOT_FOUND' });
        return;
      }

      const nextHash = await hashPassword(req.body.password);
      await supabase
        .from('users')
        .update({ password_hash: nextHash, failed_login_attempts: 0, locked_until: null })
        .eq('id', id)
        .eq('global_role', 'staff');

      res.json({ success: true, message: 'Staff password updated' });
    } catch (err: any) {
      console.error('[Staff reset-password error]:', err?.message || err);
      res.status(500).json({ error: 'Failed to update staff password', code: 'PASSWORD_RESET_ERROR' });
    }
  }
);

// DELETE /api/staff/:id — Remove staff access from owner's branches
router.delete('/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const ownerId = req.user?.id;
    const { id } = req.params;
    if (!ownerId || !isUUID(id)) {
      res.status(400).json({ error: 'Invalid staff ID', code: 'INVALID_REQUEST' });
      return;
    }

    const ownedHostelIds = await getUserHostelIds(ownerId);
    if (ownedHostelIds.length === 0) {
      res.status(403).json({ error: 'Access denied', code: 'FORBIDDEN' });
      return;
    }

    const { data: deletedRows, error } = await supabase
      .from('hostel_staff')
      .delete()
      .eq('user_id', id)
      .in('hostel_id', ownedHostelIds)
      .select('id');

    if (error) throw error;
    if (!deletedRows || deletedRows.length === 0) {
      res.status(404).json({ error: 'Staff member not found in your branches', code: 'STAFF_NOT_FOUND' });
      return;
    }

    const { count } = await supabase
      .from('hostel_staff')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', id);

    if ((count || 0) === 0) {
      await supabase.from('users').delete().eq('id', id).eq('global_role', 'staff');
    }

    res.json({ success: true });
  } catch (err: any) {
    console.error('[Staff DELETE error]:', err?.message || err);
    res.status(500).json({ error: 'Failed to remove staff member', code: 'STAFF_DELETE_ERROR' });
  }
});

export default router;
