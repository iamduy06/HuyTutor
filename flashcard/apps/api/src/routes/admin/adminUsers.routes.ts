import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Router } from 'express';
import type { Request, Response } from 'express';
import { requireAuth } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/roleGuard.js';
import { getAdminClient } from '../../config/supabase.js';
import { validate } from '../../middlewares/validate.js';
import { memoryCache } from '../../services/cacheService.js';
import { accessService } from '../../services/accessService.js';
import { generatePassword, adminCreateUserSchema, adminUpdateUserSchema, idParamSchema } from '@huytutor/shared';

const router = Router();
router.use('/admin', requireAuth, requireRole('ADMIN'));

// GET /admin/users
router.get('/admin/users', async (req: Request, res: Response) => {
  const supabase = getAdminClient();
  const { page, limit, search, role } = req.query;

  // If pagination requested
  if (page !== undefined || limit !== undefined) {
    const pageNum = Math.max(1, parseInt((page as string) || '1', 10));
    const rawLimit = Number(limit);
    const limitNum = [10, 20, 30, 50, 100].includes(rawLimit) ? rawLimit : 20;
    const from = (pageNum - 1) * limitNum;
    const to = from + limitNum - 1;

    let query = supabase
      .from('users')
      .select(`
        *, 
        user_decks(id, deck_id, expired_at, progress_percent, learned_count, deck:decks(title)), 
        group_users(group_id, is_subadmin, group:groups(name)),
        user_devices(id, device_id, device_name, ip_address, last_seen)
      `, { count: 'exact' });

    if (search && typeof search === 'string' && search.trim()) {
      query = query.ilike('email', `%${search.trim()}%`);
    }

    if (role && typeof role === 'string' && role !== 'ALL') {
      query = query.eq('role', role);
    }

    const { data: users, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) return res.status(500).json({ error: error.message });

    const totalItems = count ?? 0;
    const totalPages = Math.ceil(totalItems / limitNum) || 1;

    return res.status(200).json({
      users: users ?? [],
      pagination: {
        page: pageNum,
        limit: limitNum,
        totalItems,
        totalPages,
        hasNextPage: pageNum < totalPages,
        hasPrevPage: pageNum > 1,
      },
    });
  }

  // Non-paginated fallback (for CSV export or internal caller)
  const { data: users, error } = await supabase
    .from('users')
    .select(`
      *, 
      user_decks(id, deck_id, expired_at, progress_percent, learned_count, deck:decks(title)), 
      group_users(group_id, is_subadmin, group:groups(name)),
      user_devices(id, device_id, device_name, ip_address, last_seen)
    `)
    .order('created_at', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  return res.status(200).json({ users });
});

// POST /admin/users
router.post('/admin/users', validate({ body: adminCreateUserSchema }), async (req: Request, res: Response) => {
  const body = req.body;
  const { email, role = 'USER', max_devices, group_id, auto_assign_group_decks, auto_assign_group_decks_expiry } = body;
  if (!email) return res.status(400).json({ error: 'Email required' });

  const cleanEmail = email.trim().toLowerCase();
  const supabase = getAdminClient();

  // 1. Kiểm tra tài khoản đã tồn tại hay chưa
  const { data: existingUser } = await supabase
    .from('users')
    .select('id')
    .eq('email', cleanEmail)
    .maybeSingle();

  if (existingUser) {
    return res.status(400).json({ error: 'Email này đã tồn tại trên hệ thống' });
  }

  const password = body.password?.trim() || 'goidangkyflashcard';
  const hashedPassword = await bcrypt.hash(password, 10);
  const userId = crypto.randomUUID();

  // 2. Thêm mới vào public.users với password_hash tự chủ
  const { data: insertedUser, error: insertErr } = await supabase.from('users').insert({
    id: userId,
    email: cleanEmail,
    password_hash: hashedPassword,
    role,
    full_name: cleanEmail.split('@')[0],
    is_active: true,
    max_devices: max_devices !== undefined && max_devices !== null && max_devices !== '' ? Number(max_devices) : null,
  }).select().single();

  if (insertErr) return res.status(400).json({ error: insertErr.message });

  // 3. Gán nhóm và bộ đề nếu có
  if (group_id && group_id !== 'none') {
    await supabase.from('group_users').insert({
      group_id,
      user_id: userId,
      is_subadmin: role === 'SUBADMIN',
    });

    if (auto_assign_group_decks) {
      const { data: groupDecks } = await supabase
        .from('group_decks')
        .select('deck_id, expired_at')
        .eq('group_id', group_id);

      if (groupDecks && groupDecks.length > 0) {
        const finalExpiry = auto_assign_group_decks_expiry || null;
        await accessService.assignGroupDecksToUser(supabase, {
          groupId: group_id,
          userId,
          assignedBy: req.user?.id ?? null,
          items: groupDecks.map((gd: any) => ({
            deck_id: gd.deck_id,
            expired_at: finalExpiry || gd.expired_at || null,
          })),
        });
      }
    }
  }

  return res.status(200).json({ user: insertedUser, tempPassword: password });
});

// PATCH /admin/users/:id
const adminUpdateUserHandler = async (req: Request, res: Response) => {
  const admin = req.user!;
  const id = req.params.id as string;
  const body = req.body;
  const supabase = getAdminClient();

  // Reset password
  if (body.action === 'reset_password') {
    const newPassword = generatePassword(8);
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await supabase.from('users').update({ password_hash: hashedPassword }).eq('id', id);
    // Thu hồi các phiên đăng nhập cũ
    await supabase.from('user_sessions').update({ is_revoked: true }).eq('user_id', id);
    memoryCache.invalidateUserTokens(id);
    return res.status(200).json({ tempPassword: newPassword });
  }

  // Change info (role, max_devices)
  if (body.action === 'change_info') {
    const { role, max_devices } = body;
    if (id === admin.id && role && role !== 'ADMIN') {
      return res.status(400).json({ error: 'Không thể tự xoá quyền Admin của chính mình' });
    }
    const updateData: any = {};
    if (role) {
      if (!['USER', 'SUBADMIN', 'ADMIN'].includes(role)) {
        return res.status(400).json({ error: 'Invalid role' });
      }
      updateData.role = role;
    }
    if (max_devices !== undefined) updateData.max_devices = max_devices;

    const { error: dbErr } = await supabase.from('users').update(updateData).eq('id', id);
    if (dbErr) return res.status(500).json({ error: dbErr.message });

    if (role === 'SUBADMIN') {
      await supabase.from('group_users').update({ is_subadmin: true }).eq('user_id', id);
    } else if (role === 'USER') {
      await supabase.from('group_users').update({ is_subadmin: false }).eq('user_id', id);
    }

    memoryCache.invalidateUserTokens(id);
    return res.status(200).json({ success: true, updateData });
  }

  // Assign Group
  if (body.action === 'assign_group') {
    const { group_id, revoke_old_decks, assign_new_decks, assign_new_decks_expiry } = body;

    const { data: oldGroups } = await supabase
      .from('group_users')
      .select('group_id')
      .eq('user_id', id);
    const oldGroupIds: string[] = (oldGroups ?? []).map((g: any) => g.group_id).filter(Boolean);

    await supabase.from('group_users').delete().eq('user_id', id);

    if (group_id && group_id !== 'none') {
      const { data: targetUser } = await supabase.from('users').select('role').eq('id', id).single();
      await supabase.from('group_users').insert({
        group_id,
        user_id: id,
        is_subadmin: targetUser?.role === 'SUBADMIN',
      });
    } else {
      await accessService.moveUserToRegisteredSystemGroup(supabase, id);
    }

    // Always clean orphaned group_user_decks slots for removed groups (preventing slot inflation)
    const groupsToCleanSlots = revoke_old_decks
      ? oldGroupIds
      : oldGroupIds.filter((gid: string) => gid !== group_id);

    if (groupsToCleanSlots.length > 0) {
      await supabase
        .from('group_user_decks')
        .delete()
        .eq('user_id', id)
        .in('group_id', groupsToCleanSlots);
    }

    if (revoke_old_decks && oldGroupIds.length > 0) {
      const { data: oldDecks } = await supabase
        .from('group_decks')
        .select('deck_id')
        .in('group_id', oldGroupIds);

      if (oldDecks && oldDecks.length > 0) {
        const oldDeckIds = Array.from(new Set(oldDecks.map((d: any) => d.deck_id)));
        await accessService.clearGroupDeckExpirationForUser(supabase, id, oldDeckIds);
      }
    }

    if (assign_new_decks && group_id && group_id !== 'none') {
      const { data: newDecks } = await supabase
        .from('group_decks')
        .select('deck_id, expired_at')
        .eq('group_id', group_id);

      if (newDecks && newDecks.length > 0) {
        const finalExpiry = assign_new_decks_expiry || null;
        await accessService.assignGroupDecksToUser(supabase, {
          groupId: group_id,
          userId: id,
          assignedBy: admin.id,
          items: newDecks.map((gd: any) => ({
            deck_id: gd.deck_id,
            expired_at: finalExpiry || gd.expired_at || null,
          })),
        });
      }
    }

    memoryCache.invalidateUserTokens(id);
    return res.status(200).json({ success: true });
  }

  // Remove from group
  if (body.action === 'remove_from_group') {
    await accessService.removeUserFromGroupCleanly(supabase, id, { moveToRegistered: true });
    return res.status(200).json({ success: true });
  }

  // Assign Deck
  if (body.action === 'assign_deck') {
    const { deck_id, expired_at } = body;
    const { error } = await accessService.assignPersonalDeck(supabase, id, deck_id, expired_at ?? null);
    if (error) return res.status(400).json({ error: error.message });
    return res.status(200).json({ success: true });
  }

  // Revoke Deck
  if (body.action === 'revoke_deck') {
    const { deck_id } = body;
    const { error } = await supabase
      .from('user_decks')
      .delete()
      .eq('user_id', id)
      .eq('deck_id', deck_id);
    if (error) return res.status(400).json({ error: error.message });
    return res.status(200).json({ success: true });
  }

  // Update Deck Progress
  if (body.action === 'update_deck_progress') {
    const { deck_id, progress_percent, learned_count, expired_at } = body;
    const { error } = await accessService.updatePersonalDeckProgress(supabase, id, deck_id, {
      progress_percent,
      learned_count,
      expired_at,
    });

    if (error) return res.status(400).json({ error: error.message });
    return res.status(200).json({ success: true });
  }

  // Bulk Update Expiry
  if (body.action === 'bulk_update_expiry') {
    const { error } = await accessService.bulkUpdatePersonalExpiry(
      supabase,
      id,
      body.expired_at ?? null
    );
    if (error) return res.status(400).json({ error: error.message });
    memoryCache.invalidateUserTokens(id);
    return res.status(200).json({ success: true });
  }

  // Remove Device
  if (body.action === 'remove_device') {
    const { error } = await supabase
      .from('user_devices')
      .delete()
      .eq('user_id', id)
      .eq('device_id', body.device_id);
    if (error) return res.status(400).json({ error: error.message });
    await supabase
      .from('user_sessions')
      .update({ is_revoked: true })
      .eq('user_id', id)
      .eq('device_id', body.device_id);
    memoryCache.invalidateUserTokens(id);
    return res.status(200).json({ success: true });
  }

  // Reset Devices
  if (body.action === 'reset_devices') {
    const { error } = await supabase.from('user_devices').delete().eq('user_id', id);
    if (error) return res.status(400).json({ error: error.message });
    await supabase.from('user_sessions').update({ is_revoked: true }).eq('user_id', id);
    memoryCache.invalidateUserTokens(id);
    return res.status(200).json({ success: true });
  }

  return res.status(400).json({ error: 'Unknown action' });
};
router.patch('/admin/users/:id', validate({ params: idParamSchema, body: adminUpdateUserSchema }), adminUpdateUserHandler);
router.put('/admin/users/:id', validate({ params: idParamSchema, body: adminUpdateUserSchema }), adminUpdateUserHandler);

// DELETE /admin/users/:id
router.delete('/admin/users/:id', validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  const admin = req.user!;
  const id = req.params.id as string;

  if (id === admin.id) {
    return res.status(400).json({ error: 'Không thể xoá chính tài khoản của bạn' });
  }

  const supabase = getAdminClient();
  await supabase.from('users').delete().eq('id', id);
  await supabase.from('user_sessions').update({ is_revoked: true }).eq('user_id', id);
  memoryCache.invalidateUserTokens(id);
  return res.status(200).json({ success: true });
});

export default router;
