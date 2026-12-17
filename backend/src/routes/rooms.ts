import { Router, Request, Response } from 'express';
import { supabase } from '../db/supabase.js';
import { isUUID } from '../utils/uuid.js';
import { authMiddleware, requireOwnerRole } from '../middleware/auth.js';
import { enforceLimit } from '../middleware/planGuard.js';
import { getOwnerSubscriptionSummary } from '../services/subscriptionService.js';
import { getUserHostelIds } from '../utils/hostelScope.js';

const router = Router();

// Enforce authentication on all room routes
router.use(authMiddleware);

function formatRoom(r: any) {
  return {
    id: r.id,
    hostelId: r.hostel_id,
    number: r.room_number,
    type: r.type,
    capacity: r.capacity,
    occupied: r.occupied,
    rent: Number(r.rent),
    floor: r.floor,
    status: r.status,
  };
}

function normalizeRoomType(rawType: unknown, capacity: number): 'Single' | 'Double' | 'Triple' | 'Sharing' {
  if (rawType === 'Single' || rawType === 'Double' || rawType === 'Triple' || rawType === 'Sharing') {
    return rawType;
  }
  if (capacity === 1) return 'Single';
  if (capacity === 2) return 'Double';
  if (capacity === 3) return 'Triple';
  return 'Sharing';
}

// GET all rooms (strictly scoped to authenticated user's hostels)
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const ownedHostelIds = await getUserHostelIds(userId);
    if (ownedHostelIds.length === 0) {
      res.json([]);
      return;
    }

    const { hostelId, limit, offset } = req.query;

    let query = supabase
      .from('rooms')
      .select('id, hostel_id, room_number, type, capacity, occupied, rent, floor, status')
      .order('room_number', { ascending: true });
    
    // Scoped filtering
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

    // Map to frontend naming conventions
    const formatted = (data || []).map(formatRoom);

    res.json(formatted);
  } catch (error: any) {
    console.error('[Rooms GET error]:', error.message || error);
    res.status(500).json({ error: 'Failed to fetch rooms from database' });
  }
});

// POST create room (strictly in an owned hostel)
router.post(
  '/',
  requireOwnerRole,
  enforceLimit('beds', (req) => Math.max(1, Number(req.body?.capacity) || 1)),
  async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const ownedHostelIds = await getUserHostelIds(userId);
    if (ownedHostelIds.length === 0) {
      res.status(400).json({ error: 'You must register a hostel property before adding rooms.' });
      return;
    }

    const { hostelId, number, type, capacity, rent, floor, status } = req.body;

    if (!number || rent === undefined) {
      res.status(400).json({ error: 'room number and rent are required' });
      return;
    }

    const targetHostelId = isUUID(hostelId) && ownedHostelIds.includes(String(hostelId))
      ? String(hostelId)
      : ownedHostelIds[0];

    const parsedCapacity = Math.max(1, Number(capacity) || 1);

    const { data, error } = await supabase
      .from('rooms')
      .insert({
        hostel_id: targetHostelId,
        room_number: String(number).trim(),
        type: normalizeRoomType(type, parsedCapacity),
        capacity: parsedCapacity,
        occupied: 0,
        rent: Number(rent),
        floor: Number(floor) ?? 1,
        status: status || 'available',
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        res.status(409).json({ error: `Room ${String(number).trim()} already exists in this hostel branch.` });
        return;
      }
      throw error;
    }

    console.log(`✅ [Supabase DB] Created Room ${data.room_number} in Hostel ${data.hostel_id}`);
    res.status(201).json(formatRoom(data));
  } catch (error: any) {
    console.error('[Rooms POST error]:', error.message || error);
    res.status(500).json({ error: error.message || 'Failed to create room' });
  }
});

// POST bulk create multiple rooms (strictly in an owned hostel)
router.post(
  '/bulk',
  requireOwnerRole,
  async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const ownedHostelIds = await getUserHostelIds(userId);
    if (ownedHostelIds.length === 0) {
      res.status(400).json({ error: 'You must register a hostel property before adding rooms.' });
      return;
    }

    const { hostelId, rooms: roomsInput, skipDuplicates = true } = req.body || {};
    if (!Array.isArray(roomsInput) || roomsInput.length === 0) {
      res.status(400).json({ error: 'At least one room entry is required' });
      return;
    }
    if (roomsInput.length > 100) {
      res.status(400).json({ error: 'Cannot create more than 100 rooms in a single batch' });
      return;
    }

    const defaultHostelId = isUUID(hostelId) && ownedHostelIds.includes(String(hostelId))
      ? String(hostelId)
      : ownedHostelIds[0];

    // Validate and normalize incoming entries, tracking intra-batch duplicates
    const seenKeys = new Set<string>();
    const skippedNumbers: string[] = [];
    const normalizedEntries: Array<{
      hostel_id: string;
      room_number: string;
      type: 'Single' | 'Double' | 'Triple' | 'Sharing';
      capacity: number;
      occupied: number;
      rent: number;
      floor: number;
      status: string;
    }> = [];

    for (let i = 0; i < roomsInput.length; i++) {
      const item = roomsInput[i] || {};
      const roomNum = String(item.number ?? '').trim();
      const cap = Number(item.capacity);
      const rentVal = Number(item.rent);
      const floorVal = item.floor !== undefined ? Number(item.floor) : 1;
      const itemHostelId = isUUID(item.hostelId) && ownedHostelIds.includes(String(item.hostelId))
        ? String(item.hostelId)
        : defaultHostelId;

      if (!roomNum) {
        res.status(400).json({ error: `Room #${i + 1} is missing a room number` });
        return;
      }
      if (!Number.isFinite(cap) || cap < 1) {
        res.status(400).json({ error: `Room ${roomNum} must have capacity >= 1` });
        return;
      }
      if (!Number.isFinite(rentVal) || rentVal <= 0) {
        res.status(400).json({ error: `Room ${roomNum} must have monthly rent > 0` });
        return;
      }
      if (!Number.isFinite(floorVal) || floorVal < 0) {
        res.status(400).json({ error: `Room ${roomNum} must have floor >= 0` });
        return;
      }

      const dedupeKey = `${itemHostelId}:${roomNum.toLowerCase()}`;
      if (seenKeys.has(dedupeKey)) {
        if (skipDuplicates) {
          skippedNumbers.push(roomNum);
          continue;
        }
        res.status(409).json({ error: `Duplicate room number "${roomNum}" in batch` });
        return;
      }
      seenKeys.add(dedupeKey);

      normalizedEntries.push({
        hostel_id: itemHostelId,
        room_number: roomNum,
        type: normalizeRoomType(item.type, cap),
        capacity: cap,
        occupied: 0,
        rent: rentVal,
        floor: floorVal,
        status: item.status === 'maintenance' ? 'maintenance' : 'available',
      });
    }

    // Check against existing rooms in DB for involved hostels
    const involvedHostelIds = Array.from(new Set(normalizedEntries.map((r) => r.hostel_id)));
    const { data: existingRooms, error: existingErr } = await supabase
      .from('rooms')
      .select('hostel_id, room_number')
      .in('hostel_id', involvedHostelIds);

    if (existingErr) throw existingErr;

    const existingSet = new Set(
      (existingRooms || []).map((r) => `${r.hostel_id}:${String(r.room_number).trim().toLowerCase()}`)
    );

    const rowsToInsert = normalizedEntries.filter((entry) => {
      const key = `${entry.hostel_id}:${entry.room_number.toLowerCase()}`;
      if (existingSet.has(key)) {
        skippedNumbers.push(entry.room_number);
        return false;
      }
      return true;
    });

    if (!skipDuplicates && skippedNumbers.length > 0) {
      res.status(409).json({
        error: `Rooms already exist: ${skippedNumbers.join(', ')}`,
        conflicts: skippedNumbers,
      });
      return;
    }

    if (rowsToInsert.length === 0) {
      res.status(409).json({
        error: `All specified room numbers already exist (${skippedNumbers.join(', ')})`,
        conflicts: skippedNumbers,
      });
      return;
    }

    // Enforce plan bed limit on exact net-new capacity to be created
    const netNewBeds = rowsToInsert.reduce((sum, r) => sum + r.capacity, 0);
    const subSummary = await getOwnerSubscriptionSummary(userId);
    if (subSummary.usage.beds + netNewBeds > subSummary.limits.beds) {
      const upgradeOrder: Record<string, string> = {
        free: 'starter',
        starter: 'growth',
        growth: 'pro',
        pro: 'extra_property',
      };
      res.status(402).json({
        error: `Adding ${netNewBeds} bed(s) exceeds your ${subSummary.plan.name} plan limit (${subSummary.usage.beds}/${subSummary.limits.beds} beds used). Please upgrade to continue.`,
        code: 'LIMIT_REACHED',
        resource: 'beds',
        limit: subSummary.limits.beds,
        used: subSummary.usage.beds,
        upgradeTo: upgradeOrder[subSummary.plan.code] || 'pro',
        currentPlan: subSummary.plan.code,
      });
      return;
    }

    const { data: inserted, error: insertErr } = await supabase
      .from('rooms')
      .insert(rowsToInsert)
      .select();

    if (insertErr) throw insertErr;

    const created = (inserted || []).map(formatRoom);
    console.log(`✅ [Supabase DB] Bulk Created ${created.length} room(s) (skipped ${skippedNumbers.length})`);
    res.status(201).json({ created, skippedNumbers });
  } catch (error: any) {
    console.error('[Rooms BULK POST error]:', error.message || error);
    res.status(500).json({ error: error.message || 'Failed to bulk create rooms' });
  }
});

// PUT update room (ensure ownership & bed limit on capacity increase)
router.put('/:id', requireOwnerRole, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!isUUID(id) || !userId) {
      res.status(400).json({ error: 'Invalid room UUID or unauthorized' });
      return;
    }

    const ownedHostelIds = await getUserHostelIds(userId);
    if (ownedHostelIds.length === 0) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const { number, type, capacity, occupied, rent, floor, status } = req.body;

    if (capacity !== undefined) {
      const nextCap = Math.max(1, Number(capacity) || 1);
      const { data: existingRoom } = await supabase
        .from('rooms')
        .select('capacity')
        .eq('id', id)
        .in('hostel_id', ownedHostelIds)
        .maybeSingle();

      if (existingRoom && nextCap > Number(existingRoom.capacity || 0)) {
        const delta = nextCap - Number(existingRoom.capacity || 0);
        const subSummary = await getOwnerSubscriptionSummary(userId);
        if (subSummary.usage.beds + delta > subSummary.limits.beds) {
          res.status(402).json({
            error: `Increasing capacity by ${delta} bed(s) exceeds your ${subSummary.plan.name} plan limit (${subSummary.usage.beds}/${subSummary.limits.beds} beds used).`,
            code: 'LIMIT_REACHED',
            resource: 'beds',
            limit: subSummary.limits.beds,
            used: subSummary.usage.beds,
            upgradeTo: subSummary.plan.code === 'free' ? 'starter' : subSummary.plan.code === 'starter' ? 'growth' : 'pro',
            currentPlan: subSummary.plan.code,
          });
          return;
        }
      }
    }

    const updates: Record<string, any> = {};
    if (number !== undefined) updates.room_number = String(number);
    if (type !== undefined) updates.type = type;
    if (capacity !== undefined) updates.capacity = Number(capacity);
    if (occupied !== undefined) updates.occupied = Number(occupied);
    if (rent !== undefined) updates.rent = Number(rent);
    if (floor !== undefined) updates.floor = Number(floor);
    if (status !== undefined) updates.status = status;

    const { data, error } = await supabase
      .from('rooms')
      .update(updates)
      .eq('id', id)
      .in('hostel_id', ownedHostelIds)
      .select()
      .single();

    if (error) throw error;

    res.json(formatRoom(data));
  } catch (error: any) {
    console.error('[Rooms PUT error]:', error.message || error);
    res.status(500).json({ error: error.message || 'Failed to update room' });
  }
});

// DELETE room (ensure ownership)
router.delete('/:id', requireOwnerRole, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!isUUID(id) || !userId) {
      res.status(400).json({ error: 'Invalid room UUID or unauthorized' });
      return;
    }

    const ownedHostelIds = await getUserHostelIds(userId);
    if (ownedHostelIds.length === 0) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    // Check if active tenants exist in this room
    const { data: activeTenants } = await supabase
      .from('tenants')
      .select('id')
      .eq('room_id', id)
      .eq('status', 'active');

    if (activeTenants && activeTenants.length > 0) {
      res.status(400).json({ error: `Cannot delete room. ${activeTenants.length} active tenant(s) are currently occupying this room.` });
      return;
    }

    const { error } = await supabase
      .from('rooms')
      .delete()
      .eq('id', id)
      .in('hostel_id', ownedHostelIds);

    if (error) throw error;

    console.log(`🗑️ [Supabase DB] Deleted Room ID: ${id}`);
    res.json({ success: true, message: 'Room deleted successfully' });
  } catch (error: any) {
    console.error('[Rooms DELETE error]:', error.message || error);
    res.status(500).json({ error: error.message || 'Failed to delete room' });
  }
});

export default router;
