import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { supabase } from '../db/supabase.js';
import { authMiddleware, requireOwnerRole } from '../middleware/auth.js';
import { enforceLimit } from '../middleware/planGuard.js';
import { getUserHostelIds } from '../utils/hostelScope.js';
import { isUUID } from '../utils/uuid.js';
import { Hostel, HostelPortfolioSummary } from '../types/hostel.js';

const router = Router();

// Enforce authentication on all hostel management routes
router.use(authMiddleware);

// In-memory store fallback when Supabase is in local/mock mode (starts clean)
let demoHostels: Hostel[] = [];

function formatHostel(h: any) {
  return {
    id: h.id,
    owner_id: h.owner_id,
    name: h.name,
    code: h.code,
    type: h.type,
    address: h.address,
    city: h.city,
    state: h.state || '',
    pincode: h.pincode || '',
    contactPhone: h.contact_phone || '',
    contactEmail: h.contact_email || '',
    hostelRegistrationNumber: h.hostel_registration_number || '',
    fssaiRegistrationNumber: h.fssai_registration_number || '',
    fssaiValidUpto: h.fssai_valid_upto || '',
    gstNumber: h.gst_number || '',
    fireNocNumber: h.fire_noc_number || '',
    monthly_target_revenue: Number(h.monthly_target_revenue || 0),
    created_at: h.created_at,
  };
}

// 1. Get Portfolio Aggregated Summary (all hostels for owner)
router.get('/portfolio/summary', requireOwnerRole, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;

    // Check if live Supabase is active
    const isMock = !process.env.SUPABASE_URL || process.env.SUPABASE_URL.includes('your-project') || process.env.SUPABASE_URL.includes('placeholder');

    if (isMock) {
      const summary: HostelPortfolioSummary = {
        totalHostels: demoHostels.length,
        totalRooms: 0,
        totalBeds: 0,
        occupiedBeds: 0,
        availableBeds: 0,
        occupancyPercentage: 0,
        totalMonthlyRevenue: 0,
        totalMonthlyExpenses: 0,
        totalPendingDues: 0,
        branches: demoHostels.map((h) => ({
          id: h.id,
          name: h.name,
          code: h.code,
          type: h.type,
          city: h.city,
          totalRooms: 0,
          totalBeds: 0,
          occupiedBeds: 0,
          occupancyPercentage: 0,
          monthlyRevenue: 0,
          pendingDues: 0,
        })),
      };
      res.json(summary);
      return;
    }

    // Live Supabase query
    const { data: hostels, error: hError } = await supabase
      .from('hostels')
      .select('id, name, code, type, city')
      .eq('owner_id', userId);

    if (hError) throw hError;

    // Aggregate statistics from database
    const hostelIds = (hostels || []).map((h) => h.id);
    const { data: rooms } = await supabase
      .from('rooms')
      .select('hostel_id, capacity, occupied')
      .in('hostel_id', hostelIds);

    const totalRooms = (rooms || []).length;
    const totalBeds = (rooms || []).reduce((acc, r) => acc + (r.capacity || 0), 0);
    const occupiedBeds = (rooms || []).reduce((acc, r) => acc + (r.occupied || 0), 0);

    const summary: HostelPortfolioSummary = {
      totalHostels: hostelIds.length,
      totalRooms,
      totalBeds,
      occupiedBeds,
      availableBeds: totalBeds - occupiedBeds,
      occupancyPercentage: totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0,
      totalMonthlyRevenue: 0,
      totalMonthlyExpenses: 0,
      totalPendingDues: 0,
      branches: (hostels || []).map((h) => {
        const branchRooms = (rooms || []).filter((r) => r.hostel_id === h.id);
        const bBeds = branchRooms.reduce((acc, r) => acc + (r.capacity || 0), 0);
        const bOcc = branchRooms.reduce((acc, r) => acc + (r.occupied || 0), 0);
        return {
          id: h.id,
          name: h.name,
          code: h.code,
          type: h.type,
          city: h.city,
          totalRooms: branchRooms.length,
          totalBeds: bBeds,
          occupiedBeds: bOcc,
          occupancyPercentage: bBeds > 0 ? Math.round((bOcc / bBeds) * 100) : 0,
          monthlyRevenue: 0,
          pendingDues: 0,
        };
      }),
    };

    res.json(summary);
  } catch (error) {
    console.error('Error fetching portfolio summary:', error);
    res.status(500).json({ error: 'Failed to fetch portfolio summary' });
  }
});

// 2. List all hostels owned by the authenticated user
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const isMock = !process.env.SUPABASE_URL || process.env.SUPABASE_URL.includes('your-project') || process.env.SUPABASE_URL.includes('placeholder');
    if (isMock) {
      res.json(demoHostels.filter((h) => h.owner_id === userId).map(formatHostel));
      return;
    }

    const accessibleIds = await getUserHostelIds(userId);
    if (accessibleIds.length === 0) {
      res.json([]);
      return;
    }

    const { data, error } = await supabase
      .from('hostels')
      .select(
        'id, owner_id, name, code, type, address, city, state, pincode, contact_phone, contact_email, hostel_registration_number, fssai_registration_number, fssai_valid_upto, gst_number, fire_noc_number, monthly_target_revenue, created_at'
      )
      .in('id', accessibleIds)
      .order('created_at', { ascending: true });

    if (error) throw error;
    res.json((data || []).map(formatHostel));
  } catch (error) {
    console.error('Error listing hostels:', error);
    res.status(500).json({ error: 'Failed to list hostels' });
  }
});

// 3. Create a new hostel branch for authenticated user
router.post('/', requireOwnerRole, enforceLimit('hostels', () => 1), async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized: User authentication required' });
      return;
    }

    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    const type = body.type || 'Boys';
    const address = typeof body.address === 'string' ? body.address.trim() : '';
    const city = typeof body.city === 'string' ? body.city.trim() : '';
    const state = typeof body.state === 'string' ? body.state.trim() : '';
    const pincode = typeof body.pincode === 'string' ? body.pincode.trim() : '';
    const contact_phone = String(body.contact_phone ?? body.contactPhone ?? '').trim();
    const contact_email = String(body.contact_email ?? body.contactEmail ?? '').trim();
    const hostel_registration_number = String(
      body.hostel_registration_number ?? body.hostelRegistrationNumber ?? ''
    ).trim();
    const fssai_registration_number = String(
      body.fssai_registration_number ?? body.fssaiRegistrationNumber ?? ''
    ).trim();
    const rawFssaiValidUpto = String(
      body.fssai_valid_upto ?? body.fssaiValidUpto ?? ''
    ).trim();
    const fssai_valid_upto = rawFssaiValidUpto ? rawFssaiValidUpto : null;
    const gst_number = String(body.gst_number ?? body.gstNumber ?? '').trim().toUpperCase();
    const fire_noc_number = String(
      body.fire_noc_number ?? body.fireNocNumber ?? body.Fire_NOC_Number ?? ''
    ).trim().toUpperCase();
    const monthly_target_revenue = body.monthly_target_revenue ?? body.monthlyTargetRevenue;

    if (!name || !code || !type || !address || !city) {
      res.status(400).json({ error: 'Missing required hostel fields (name, code, type, address, city)' });
      return;
    }

    if (!fssai_registration_number) {
      res.status(400).json({ error: 'FSSAI Registration Number is required' });
      return;
    }

    const isMock = !process.env.SUPABASE_URL || process.env.SUPABASE_URL.includes('your-project') || process.env.SUPABASE_URL.includes('placeholder');

    const generatedId = crypto.randomUUID();

    const newHostel: Hostel = {
      id: generatedId,
      owner_id: userId,
      name,
      code,
      type,
      address,
      city,
      state,
      pincode,
      contact_phone,
      contact_email,
      hostel_registration_number,
      fssai_registration_number,
      fssai_valid_upto,
      gst_number,
      fire_noc_number,
      monthly_target_revenue: Number(monthly_target_revenue) || 0,
      created_at: new Date().toISOString(),
    };

    if (isMock) {
      demoHostels.push(newHostel);
      res.status(201).json(formatHostel(newHostel));
      return;
    }

    const { data, error } = await supabase
      .from('hostels')
      .insert([newHostel])
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        res.status(409).json({ error: `Branch code "${code}" is already registered. Please use a unique code.` });
        return;
      }
      throw error;
    }
    res.status(201).json(formatHostel(data));
  } catch (error: any) {
    console.error('Error creating hostel:', error?.message || error);
    res.status(500).json({ error: error?.message || 'Failed to create hostel branch' });
  }
});

// 4. Get a specific hostel by ID (scoped to owner)
router.get('/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!isUUID(id)) {
      res.status(404).json({ error: 'Hostel not found' });
      return;
    }
    const isMock = !process.env.SUPABASE_URL || process.env.SUPABASE_URL.includes('your-project') || process.env.SUPABASE_URL.includes('placeholder');

    if (isMock) {
      const found = demoHostels.find((h) => h.id === id && h.owner_id === userId);
      if (!found) {
        res.status(404).json({ error: 'Hostel not found' });
        return;
      }
      res.json(formatHostel(found));
      return;
    }

    const { data, error } = await supabase
      .from('hostels')
      .select('*')
      .eq('id', id)
      .eq('owner_id', userId)
      .single();

    if (error || !data) {
      res.status(404).json({ error: 'Hostel not found' });
      return;
    }

    res.json(formatHostel(data));
  } catch (error) {
    console.error('Error fetching hostel:', error);
    res.status(500).json({ error: 'Failed to fetch hostel' });
  }
});

// 5. Update a hostel branch (scoped to owner)
router.put('/:id', requireOwnerRole, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    const body = req.body || {};

    const updates: Record<string, any> = {};
    if (body.name !== undefined) updates.name = String(body.name).trim();
    if (body.code !== undefined) updates.code = String(body.code).trim().toUpperCase();
    if (body.type !== undefined) updates.type = body.type;
    if (body.address !== undefined) updates.address = String(body.address).trim();
    if (body.city !== undefined) updates.city = String(body.city).trim();
    if (body.state !== undefined) updates.state = String(body.state).trim();
    if (body.pincode !== undefined) updates.pincode = String(body.pincode).trim();
    if (body.contact_phone !== undefined || body.contactPhone !== undefined) {
      updates.contact_phone = String(body.contact_phone ?? body.contactPhone ?? '').trim();
    }
    if (body.contact_email !== undefined || body.contactEmail !== undefined) {
      updates.contact_email = String(body.contact_email ?? body.contactEmail ?? '').trim();
    }
    if (body.hostel_registration_number !== undefined || body.hostelRegistrationNumber !== undefined) {
      updates.hostel_registration_number = String(body.hostel_registration_number ?? body.hostelRegistrationNumber ?? '').trim();
    }
    if (body.fssai_registration_number !== undefined || body.fssaiRegistrationNumber !== undefined) {
      const fssai = String(body.fssai_registration_number ?? body.fssaiRegistrationNumber ?? '').trim();
      if (!fssai) {
        res.status(400).json({ error: 'FSSAI Registration Number cannot be empty' });
        return;
      }
      updates.fssai_registration_number = fssai;
    }
    if (body.fssai_valid_upto !== undefined || body.fssaiValidUpto !== undefined) {
      const val = String(body.fssai_valid_upto ?? body.fssaiValidUpto ?? '').trim();
      updates.fssai_valid_upto = val || null;
    }
    if (body.gst_number !== undefined || body.gstNumber !== undefined) {
      updates.gst_number = String(body.gst_number ?? body.gstNumber ?? '').trim().toUpperCase();
    }
    if (body.fire_noc_number !== undefined || body.fireNocNumber !== undefined || body.Fire_NOC_Number !== undefined) {
      updates.fire_noc_number = String(
        body.fire_noc_number ?? body.fireNocNumber ?? body.Fire_NOC_Number ?? ''
      ).trim().toUpperCase();
    }

    const isMock = !process.env.SUPABASE_URL || process.env.SUPABASE_URL.includes('your-project') || process.env.SUPABASE_URL.includes('placeholder');

    if (isMock) {
      const idx = demoHostels.findIndex((h) => h.id === id && h.owner_id === userId);
      if (idx === -1) {
        res.status(404).json({ error: 'Hostel not found' });
        return;
      }
      demoHostels[idx] = { ...demoHostels[idx], ...updates };
      res.json(formatHostel(demoHostels[idx]));
      return;
    }

    const { data, error } = await supabase
      .from('hostels')
      .update(updates)
      .eq('id', id)
      .eq('owner_id', userId)
      .select()
      .single();

    if (error) throw error;
    res.json(formatHostel(data));
  } catch (error) {
    console.error('Error updating hostel:', error);
    res.status(500).json({ error: 'Failed to update hostel' });
  }
});

// 6. Delete a hostel branch (scoped to owner)
router.delete('/:id', requireOwnerRole, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!isUUID(id)) {
      res.status(404).json({ error: 'Hostel not found' });
      return;
    }
    const isMock = !process.env.SUPABASE_URL || process.env.SUPABASE_URL.includes('your-project') || process.env.SUPABASE_URL.includes('placeholder');

    if (isMock) {
      demoHostels = demoHostels.filter((h) => !(h.id === id && h.owner_id === userId));
      res.json({ success: true, message: 'Hostel deleted successfully' });
      return;
    }

    const { data: deletedRows, error } = await supabase
      .from('hostels')
      .delete()
      .eq('id', id)
      .eq('owner_id', userId)
      .select('id');

    if (error) throw error;
    if (!deletedRows || deletedRows.length === 0) {
      res.status(404).json({ error: 'Hostel not found' });
      return;
    }

    res.json({ success: true, message: 'Hostel deleted successfully' });
  } catch (error) {
    console.error('Error deleting hostel:', error);
    res.status(500).json({ error: 'Failed to delete hostel' });
  }
});

export default router;
