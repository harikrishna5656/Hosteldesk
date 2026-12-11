import { supabase } from '../db/supabase.js';

export interface UserAccessScope {
  role: 'owner' | 'staff';
  hostelIds: string[];
}

/**
 * Resolves accessible hostel IDs for either a property owner (from `hostels`)
 * or a staff member (from `hostel_staff`).
 */
export async function getUserAccessScope(userId: string): Promise<UserAccessScope> {
  if (!userId) return { role: 'owner', hostelIds: [] };

  try {
    const { data: userRow } = await supabase
      .from('users')
      .select('global_role')
      .eq('id', userId)
      .maybeSingle();

    if (userRow?.global_role === 'staff') {
      const { data: assignments } = await supabase
        .from('hostel_staff')
        .select('hostel_id')
        .eq('user_id', userId);
      const ids = Array.from(new Set((assignments || []).map((a) => a.hostel_id).filter(Boolean)));
      return { role: 'staff', hostelIds: ids };
    }

    const { data: owned, error } = await supabase
      .from('hostels')
      .select('id')
      .eq('owner_id', userId);

    if (error || !owned) return { role: 'owner', hostelIds: [] };
    return { role: 'owner', hostelIds: owned.map((h) => h.id) };
  } catch {
    return { role: 'owner', hostelIds: [] };
  }
}

/**
 * Returns an array of hostel IDs accessible to the specified user.
 * Guarantees multitenancy data isolation for owners and assigned staff.
 */
export async function getUserHostelIds(userId: string): Promise<string[]> {
  const scope = await getUserAccessScope(userId);
  return scope.hostelIds;
}
