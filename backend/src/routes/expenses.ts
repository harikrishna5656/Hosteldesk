import { Router, Request, Response } from 'express';
import { supabase } from '../db/supabase.js';
import { isUUID } from '../utils/uuid.js';
import { authMiddleware, requireOwnerRole } from '../middleware/auth.js';
import { getUserHostelIds } from '../utils/hostelScope.js';

const router = Router();

// Enforce owner-only authentication on all expense routes
router.use(authMiddleware, requireOwnerRole);

// GET expenses (strictly scoped to authenticated user's hostels)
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
      .from('expenses')
      .select('id, hostel_id, date, category, amount, note')
      .order('date', { ascending: false });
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

    const formatted = (data || []).map((e) => ({
      id: e.id,
      hostelId: e.hostel_id,
      date: e.date,
      category: e.category,
      amount: Number(e.amount),
      note: e.note || '',
    }));

    res.json(formatted);
  } catch (error: any) {
    console.error('[Expenses GET error]:', error.message || error);
    res.status(500).json({ error: 'Failed to fetch expenses from database' });
  }
});

// POST record expense (strictly in an owned hostel)
router.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const ownedHostelIds = await getUserHostelIds(userId);
    if (ownedHostelIds.length === 0) {
      res.status(400).json({ error: 'You must register a hostel property before recording expenses.' });
      return;
    }

    const { hostelId, date, category, amount, note } = req.body;

    if (!category || amount === undefined) {
      res.status(400).json({ error: 'category and amount are required' });
      return;
    }

    const targetHostelId = isUUID(hostelId) && ownedHostelIds.includes(String(hostelId))
      ? String(hostelId)
      : ownedHostelIds[0];

    const { data: expense, error } = await supabase
      .from('expenses')
      .insert({
        hostel_id: targetHostelId,
        date: date || new Date().toISOString().split('T')[0],
        category: category,
        amount: Number(amount),
        note: note || '',
      })
      .select()
      .single();

    if (error) throw error;

    console.log(`✅ [Supabase DB] Expense Recorded: ₹${expense.amount} under '${expense.category}'`);
    res.status(201).json({
      id: expense.id,
      hostelId: expense.hostel_id,
      date: expense.date,
      category: expense.category,
      amount: Number(expense.amount),
      note: expense.note || '',
    });
  } catch (error: any) {
    console.error('[Expenses POST error]:', error.message || error);
    res.status(500).json({ error: error.message || 'Failed to record expense' });
  }
});

export default router;
