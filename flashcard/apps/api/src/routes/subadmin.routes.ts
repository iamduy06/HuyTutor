import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Router } from 'express';
import type { Request, Response } from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { requireRole } from '../middlewares/roleGuard.js';
import { getAdminClient } from '../config/supabase.js';
import { validate } from '../middlewares/validate.js';
import { memoryCache } from '../services/cacheService.js';
import { accessService } from '../services/accessService.js';
import { deckService } from '../services/deckService.js';
import { 
  generatePassword, 
  subadminCreateUserSchema, 
  subadminUpdateUserSchema, 
  subadminBrandingSchema,
  idParamSchema 
} from '@huytutor/shared';

const router = Router();
const GENERIC_SUBADMIN_ERROR =
  'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.';

// Middleware: must be SUBADMIN or ADMIN
router.use('/subadmin', requireAuth, requireRole('SUBADMIN', 'ADMIN'));

export async function canManage(me: any, targetId: string) {
  if (me.role === 'ADMIN') return true;
  if (targetId === me.id) return false;

  const admin = getAdminClient();

  // Subadmins cannot manage, modify, or delete users with ADMIN or SUBADMIN role
  const { data: targetUser } = await admin
    .from('users')
    .select('role')
    .eq('id', targetId)
    .maybeSingle();

  if (!targetUser || targetUser.role === 'ADMIN' || targetUser.role === 'SUBADMIN') {
    return false;
  }

  const { data } = await admin
    .from('group_users')
    .select('group_id')
    .eq('user_id', me.id)
    .eq('is_subadmin', true);

  const myGroupIds = (data ?? []).map(g => g.group_id);
  if (myGroupIds.length === 0) return false;

  const { data: targetInGroup } = await admin
    .from('group_users')
    .select('group_id')
    .eq('user_id', targetId)
    .in('group_id', myGroupIds)
    .limit(1)
    .maybeSingle();

  return !!targetInGroup;
}

async function resolveTargetMemberGroup(
  admin: ReturnType<typeof getAdminClient>,
  me: { id: string; role: string },
  targetUserId: string,
  requestedGroupId?: string
): Promise<{ group_id: string } | null> {
  if (me.role === 'ADMIN') {
    let query = admin
      .from('group_users')
      .select('group_id, group:groups!inner(is_system)')
      .eq('user_id', targetUserId)
      .eq('is_subadmin', false)
      .eq('group.is_system', false);
    if (requestedGroupId) {
      query = query.eq('group_id', requestedGroupId);
    }
    const { data } = await query.limit(1).maybeSingle();
    if (data) return { group_id: data.group_id };
    if (requestedGroupId) {
      const { data: fallback } = await admin
        .from('group_users')
        .select('group_id')
        .eq('user_id', targetUserId)
        .eq('group_id', requestedGroupId)
        .maybeSingle();
      return fallback ? { group_id: fallback.group_id } : null;
    }
    return null;
  }

  const { data: myGroups } = await admin
    .from('group_users')
    .select('group_id, group:groups!inner(is_system)')
    .eq('user_id', me.id)
    .eq('is_subadmin', true)
    .eq('group.is_system', false);

  const managedIds = (myGroups ?? []).map((g: any) => g.group_id).filter(Boolean);
  if (managedIds.length === 0) return null;

  if (requestedGroupId && !managedIds.includes(requestedGroupId)) {
    return null;
  }

  const targetIds = requestedGroupId ? [requestedGroupId] : managedIds;
  const { data: memberRow } = await admin
    .from('group_users')
    .select('group_id')
    .eq('user_id', targetUserId)
    .in('group_id', targetIds)
    .limit(1)
    .maybeSingle();

  return memberRow ? { group_id: memberRow.group_id } : null;
}

export interface SubadminDeleteAuthResult {
  allowed: boolean;
  status?: number;
  code?: 'NOT_FOUND' | 'FORBIDDEN';
  message?: string;
}

/**
 * Strict tenant boundary verification for member deletion:
 * 1. Target existence check (404 Not Found if missing).
 * 2. Prevent self-deletion (targetId === me.id => 403 Forbidden).
 * 3. Role immunity: Target must not be ADMIN or SUBADMIN in public.users (403 Forbidden).
 * 4. Group Subadmin immunity: Target must not have is_subadmin === true in any group_users record (403 Forbidden).
 * 5. Caller's managed groups: Caller must manage at least one group (403 Forbidden if not).
 * 6. Group jurisdiction: Target must belong to caller's managed groups (403 Forbidden if not).
 * 7. Cross-tenant guard: Target must NOT belong to any groups outside caller's managed groups (403 Forbidden if so).
 */
export async function canSubadminDeleteUser(
  me: any,
  targetId: string
): Promise<SubadminDeleteAuthResult> {
  // Prevent self-deletion
  if (targetId === me.id) {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Không thể tự xóa tài khoản của chính mình',
    };
  }

  const admin = getAdminClient();

  // 1. Fetch target user existence & role
  const { data: targetUser } = await admin
    .from('users')
    .select('id, role')
    .eq('id', targetId)
    .maybeSingle();

  if (!targetUser) {
    return {
      allowed: false,
      status: 404,
      code: 'NOT_FOUND',
      message: 'Không tìm thấy người dùng',
    };
  }

  // 2. Role immunity: Subadmin cannot delete ADMIN or SUBADMIN accounts
  const targetRole = String(targetUser.role || '').toUpperCase();
  if (targetRole === 'ADMIN' || targetRole === 'SUBADMIN') {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Không thể xóa tài khoản Quản trị viên hoặc Subadmin',
    };
  }

  // 3. Group Subadmin immunity: Cannot delete any user who has is_subadmin = true in any group
  const { data: subadminCheck } = await admin
    .from('group_users')
    .select('id')
    .eq('user_id', targetId)
    .eq('is_subadmin', true)
    .limit(1)
    .maybeSingle();

  if (subadminCheck) {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Không thể xóa tài khoản có quyền Subadmin nhóm',
    };
  }

  // 4. Super Admin bypasses group membership checks
  const callerRole = String(me.role || '').toUpperCase();
  if (callerRole === 'ADMIN') {
    return { allowed: true };
  }

  // 5. Verify caller's managed groups
  const { data: meGroups } = await admin
    .from('group_users')
    .select('group_id')
    .eq('user_id', me.id)
    .eq('is_subadmin', true);

  const myGroupIds = (meGroups ?? []).map((g: any) => g.group_id);
  if (myGroupIds.length === 0) {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Bạn không quản lý nhóm nào',
    };
  }

  // 6. Verify target user's group memberships
  const { data: targetGroups } = await admin
    .from('group_users')
    .select('group_id')
    .eq('user_id', targetId);

  const targetGroupIds = (targetGroups ?? []).map((g: any) => g.group_id);
  if (targetGroupIds.length === 0) {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Người dùng không thuộc nhóm do bạn quản lý',
    };
  }

  // Target must belong to at least one group managed by caller
  const belongsToMyGroup = targetGroupIds.some((gid: string) => myGroupIds.includes(gid));
  if (!belongsToMyGroup) {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Người dùng không thuộc nhóm do bạn quản lý',
    };
  }

  // Cross-tenant guard: Target must NOT belong to any foreign groups outside caller's managed groups
  const hasForeignGroup = targetGroupIds.some((gid: string) => !myGroupIds.includes(gid));
  if (hasForeignGroup) {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'Người dùng thuộc nhóm khác ngoài phạm vi quản lý của bạn',
    };
  }

  return { allowed: true };
}

// GET /subadmin/overview - Subadmin dashboard stats
router.get('/subadmin/overview', async (req: Request, res: Response) => {
  const me = req.user!;
  const admin = getAdminClient();

  const { data: managedGroups } = await admin
    .from('group_users')
    .select(
      'group_id, groups(id, name, max_users, student_capacity, word_member_quota, word_tier_upgraded, word_plan_expired_at, system_access_quota, system_access_expired_at, branding)'
    )
    .eq('user_id', me.id)
    .eq('is_subadmin', true);

  const groupIds = (managedGroups ?? []).map((g: any) => g.group_id);

  if (me.role !== 'ADMIN' && groupIds.length === 0) {
    return res.status(403).json({ error: 'No managed groups' });
  }

  let activeStudentsCount = 0;
  let pendingRequestsCount = 0;
  let activeSystemStudentsCount = 0;

  if (me.role === 'SUBADMIN') {
    const [{ count: activeStud }, { count: pendCount }, { count: sysStud }] = await Promise.all([
      admin
        .from('group_users')
        .select('*', { count: 'exact', head: true })
        .in('group_id', groupIds)
        .eq('is_subadmin', false),
      admin
        .from('group_join_requests')
        .select('*', { count: 'exact', head: true })
        .in('group_id', groupIds)
        .eq('status', 'pending'),
      admin
        .from('group_users')
        .select('*', { count: 'exact', head: true })
        .in('group_id', groupIds)
        .eq('is_subadmin', false)
        .eq('has_system_access', true),
    ]);
    activeStudentsCount = activeStud ?? 0;
    pendingRequestsCount = pendCount ?? 0;
    activeSystemStudentsCount = sysStud ?? 0;
  } else {
    const { count: allUsersCount } = await admin
      .from('users')
      .select('*', { count: 'exact', head: true });
    activeStudentsCount = allUsersCount ?? 0;
  }

  const managedCount = activeStudentsCount + pendingRequestsCount;

  let myDecks: any[] = [];
  if (me.role === 'SUBADMIN') {
    const { data: groupDecks } = await admin
      .from('group_decks')
      .select('group_id, deck_id, max_users, expired_at, deck:decks(id, title, description, level)')
      .in('group_id', groupIds);

    const { data: assignedRows } = await admin
      .from('group_user_decks')
      .select('group_id, deck_id')
      .in('group_id', groupIds);

    const usedSlotsMap: Record<string, number> = {};
    (assignedRows ?? []).forEach((row: any) => {
      const key = `${row.group_id}_${row.deck_id}`;
      usedSlotsMap[key] = (usedSlotsMap[key] ?? 0) + 1;
    });

    myDecks = (groupDecks ?? []).map((gd: any) => {
      const usedKey = `${gd.group_id}_${gd.deck_id}`;
      const used = usedSlotsMap[usedKey] ?? 0;
      const max = gd.max_users != null ? Number(gd.max_users) : 20;
      return {
        id: gd.deck_id,
        title: gd.deck?.title ?? 'Flashcard',
        description: gd.deck?.description,
        level: gd.deck?.level,
        group_id: gd.group_id,
        group_expired_at: gd.expired_at,
        max_users: max,
        used_slots: used,
        deck: gd.deck,
      };
    });
  } else {
    const { data: allDecks } = await admin.from('decks').select('id, title, description, level');
    myDecks = (allDecks ?? []).map((d: any) => ({
      id: d.id,
      title: d.title,
      description: d.description,
      level: d.level,
      max_users: 999999,
      used_slots: 0,
      deck: d,
    }));
  }

  const totalMaxUsers =
    me.role === 'SUBADMIN'
      ? (managedGroups ?? []).reduce((acc: number, g: any) => {
          const cap =
            g.groups?.student_capacity !== undefined && g.groups?.student_capacity !== null
              ? Number(g.groups.student_capacity)
              : Math.max(0, Number(g.groups?.max_users ?? 21) - 1);
          return acc + cap;
        }, 0)
      : 0;

  const totalSystemQuota = (managedGroups ?? []).reduce(
    (acc: number, g: any) => acc + Math.max(0, Number(g.groups?.system_access_quota ?? 0) - 1),
    0
  );

  const primaryGroupRaw = (managedGroups ?? [])[0]?.groups;
  const primaryGroup: any = Array.isArray(primaryGroupRaw) ? primaryGroupRaw[0] : primaryGroupRaw;
  const hasBrandingAccess =
    me.role === 'ADMIN' ||
    (managedGroups ?? []).some((g: any) => g.groups?.branding?.allow_custom_branding === true);

  return res.status(200).json({
    me,
    managedGroups: managedGroups ?? [],
    managedCount,
    activeStudentsCount,
    pendingRequestsCount,
    myDecks: myDecks ?? [],
    totalMaxUsers,
    systemAccessSummary: {
      studentSlotsMax: totalSystemQuota,
      activeSystemStudentsCount,
      expiredAt: primaryGroup?.system_access_expired_at || null,
    },
    wordPlanSummary: {
      wordMemberQuota: Number(primaryGroup?.word_member_quota || 0),
      wordPlanExpiredAt: primaryGroup?.word_plan_expired_at || null,
    },
    shopUrl: (process.env.SHOP_URL || '').replace(/\/+$/, ''),
    hasBrandingAccess,
  });
});

// GET /subadmin/users
router.get('/subadmin/users', async (req: Request, res: Response) => {
  const me = req.user!;
  const admin = getAdminClient();
  const { page, limit, search } = req.query;

  const { data: managedGroups } = await admin
    .from('group_users')
    .select(
      'group_id, groups(id, name, max_users, student_capacity, word_member_quota, word_tier_upgraded, word_plan_expired_at, system_access_quota, system_access_expired_at, max_device_per_user)'
    )
    .eq('user_id', me.id)
    .eq('is_subadmin', true);

  const groupIds = (managedGroups ?? []).map((g: any) => g.group_id);

  if (me.role !== 'ADMIN' && groupIds.length === 0) {
    return res.status(200).json({
      users: [],
      managed_groups: [],
      me: { ...me, current_managed: 0, max_managed_users: 0 },
      shopUrl: (process.env.SHOP_URL || '').replace(/\/+$/, ''),
      ...(page !== undefined || limit !== undefined
        ? {
            pagination: {
              page: 1,
              limit: 20,
              totalItems: 0,
              totalPages: 1,
              hasNextPage: false,
              hasPrevPage: false,
            },
          }
        : {}),
    });
  }

  const isPaginated = page !== undefined || limit !== undefined;
  const selectOpts = isPaginated ? { count: 'exact' as const } : undefined;
  const rawLimit = Number(limit);
  const limitNum = [10, 20, 30, 50, 100].includes(rawLimit) ? rawLimit : 20;
  const totalMax = (managedGroups ?? []).reduce((acc: number, g: any) => {
    const cap =
      g.groups?.student_capacity !== undefined && g.groups?.student_capacity !== null
        ? Number(g.groups.student_capacity)
        : Math.max(0, Number(g.groups?.max_users ?? 21) - 1);
    return acc + cap;
  }, 0);

  let pendingCount = 0;
  let activeStudentsCount = 0;
  let activeSystemStudentsCount = 0;
  const sysAccessMap = new Map<string, { group_id: string; has_system_access: boolean; is_subadmin: boolean }>();
  const activePerGroup = new Map<string, number>();
  const activeSysPerGroup = new Map<string, number>();
  const pendingPerGroup = new Map<string, number>();

  if (me.role !== 'ADMIN') {
    const [{ data: groupMembers }, { data: pendingReqs }] = await Promise.all([
      admin
        .from('group_users')
        .select('user_id, group_id, is_subadmin, has_system_access')
        .in('group_id', groupIds)
        .eq('is_subadmin', false),
      admin
        .from('group_join_requests')
        .select('group_id')
        .in('group_id', groupIds)
        .eq('status', 'pending'),
    ]);

    pendingCount = (pendingReqs ?? []).length;
    for (const pr of pendingReqs ?? []) {
      pendingPerGroup.set(pr.group_id, (pendingPerGroup.get(pr.group_id) ?? 0) + 1);
    }

    for (const gm of groupMembers ?? []) {
      sysAccessMap.set(gm.user_id, {
        group_id: gm.group_id,
        has_system_access: Boolean(gm.has_system_access),
        is_subadmin: Boolean(gm.is_subadmin),
      });
      activePerGroup.set(gm.group_id, (activePerGroup.get(gm.group_id) ?? 0) + 1);
      if (gm.has_system_access) {
        activeSystemStudentsCount++;
        activeSysPerGroup.set(gm.group_id, (activeSysPerGroup.get(gm.group_id) ?? 0) + 1);
      }
    }
    activeStudentsCount = (groupMembers ?? []).length;

    const perGroupQuotas: Record<string, any> = {};
    let totalSysQuota = 0;
    let totalSysStudentSlotsMax = 0;
    let totalWordMemberQuota = 0;
    let firstActiveSysGroup: any = null;
    let firstWordGroup: any = null;

    for (const mg of managedGroups ?? []) {
      const grpRaw = mg.groups;
      const grp: any = Array.isArray(grpRaw) ? grpRaw[0] : grpRaw;
      const gid = mg.group_id;
      const cap =
        grp?.student_capacity !== undefined && grp?.student_capacity !== null
          ? Number(grp.student_capacity)
          : Math.max(0, Number(grp?.max_users ?? 21) - 1);
      const sysQuota = Number(grp?.system_access_quota ?? 0);
      const sysSlotsMax = Math.max(0, sysQuota - 1);
      const wordQuota = Number(grp?.word_member_quota ?? 0);

      totalSysQuota += sysQuota;
      totalSysStudentSlotsMax += sysSlotsMax;
      totalWordMemberQuota += wordQuota;
      if (sysQuota > 0 && !firstActiveSysGroup) firstActiveSysGroup = grp;
      if (wordQuota > 0 && !firstWordGroup) firstWordGroup = grp;

      perGroupQuotas[gid] = {
        group_id: gid,
        group_name: grp?.name || '',
        student_capacity: cap,
        active_students: activePerGroup.get(gid) ?? 0,
        pending_requests: pendingPerGroup.get(gid) ?? 0,
        system_access_quota: sysQuota,
        system_student_slots_max: sysSlotsMax,
        active_system_students: activeSysPerGroup.get(gid) ?? 0,
        system_access_expired_at: grp?.system_access_expired_at || null,
        word_member_quota: wordQuota,
        word_plan_expired_at: grp?.word_plan_expired_at || null,
      };
    }

    const memberIds = Array.from(new Set((groupMembers ?? []).map((m: any) => m.user_id)));
    if (memberIds.length === 0) {
      const primaryGrpRaw = (managedGroups ?? [])[0]?.groups;
      const primaryGrp: any = Array.isArray(primaryGrpRaw) ? primaryGrpRaw[0] : primaryGrpRaw;
      return res.status(200).json({
        users: [],
        managed_groups: managedGroups ?? [],
        me: {
          id: me.id,
          email: me.email,
          role: me.role,
          max_managed_users: totalMax,
          current_managed: pendingCount,
          active_students: 0,
          pending_requests_count: pendingCount,
        },
        group_quotas: {
          student_capacity: totalMax,
          active_students: 0,
          pending_requests: pendingCount,
          system_access_quota: totalSysQuota,
          system_student_slots_max: totalSysStudentSlotsMax,
          active_system_students: 0,
          system_access_expired_at:
            firstActiveSysGroup?.system_access_expired_at || primaryGrp?.system_access_expired_at || null,
          word_member_quota: totalWordMemberQuota,
          word_plan_expired_at:
            firstWordGroup?.word_plan_expired_at || primaryGrp?.word_plan_expired_at || null,
        },
        per_group_quotas: perGroupQuotas,
        shopUrl: (process.env.SHOP_URL || '').replace(/\/+$/, ''),
        ...(isPaginated
          ? {
              pagination: {
                page: 1,
                limit: limitNum,
                totalItems: 0,
                totalPages: 1,
                hasNextPage: false,
                hasPrevPage: false,
              },
            }
          : {}),
      });
    }

    let userQuery = admin
      .from('users')
      .select(
        'id, email, role, created_at, max_devices, user_devices(id, device_id, device_name, ip_address, last_seen), user_decks(id, deck_id, expired_at, personal_expired_at, group_expired_at, is_lifetime, learned_count, progress_percent, streak, deck:decks(title))',
        selectOpts
      )
      .in('id', memberIds)
      .order('created_at', { ascending: false });

    if (search && typeof search === 'string' && search.trim()) {
      userQuery = userQuery.ilike('email', `%${search.trim()}%`);
    }

    let users: any[] | null = null;
    let totalCount = 0;
    let pageNum = 1;

    if (isPaginated) {
      pageNum = Math.max(1, parseInt((page as string) || '1', 10));
      const from = (pageNum - 1) * limitNum;
      const to = from + limitNum - 1;
      const { data, count, error } = await userQuery.range(from, to);
      if (error) {
        console.error('[subadmin] GET /subadmin/users paginated query error:', error);
        return res.status(500).json({ error: GENERIC_SUBADMIN_ERROR });
      }
      users = data;
      totalCount = count ?? 0;
    } else {
      const { data, error } = await userQuery;
      if (error) {
        console.error('[subadmin] GET /subadmin/users query error:', error);
        return res.status(500).json({ error: GENERIC_SUBADMIN_ERROR });
      }
      users = data;
      totalCount = users?.length || 0;
    }

    const enrichedUsers = (users ?? []).map((u: any) => ({
      ...u,
      has_system_access: sysAccessMap.get(u.id)?.has_system_access ?? false,
      group_id: sysAccessMap.get(u.id)?.group_id || null,
    }));

    const totalPages = Math.ceil(totalCount / limitNum) || 1;
    const primaryGrpRaw = (managedGroups ?? [])[0]?.groups;
    const primaryGrp: any = Array.isArray(primaryGrpRaw) ? primaryGrpRaw[0] : primaryGrpRaw;

    return res.status(200).json({
      users: enrichedUsers,
      managed_groups: managedGroups ?? [],
      me: {
        id: me.id,
        email: me.email,
        role: me.role,
        max_managed_users: totalMax,
        current_managed: activeStudentsCount + pendingCount,
        active_students: activeStudentsCount,
        pending_requests_count: pendingCount,
      },
      group_quotas: {
        student_capacity: totalMax,
        active_students: activeStudentsCount,
        pending_requests: pendingCount,
        system_access_quota: totalSysQuota,
        system_student_slots_max: totalSysStudentSlotsMax,
        active_system_students: activeSystemStudentsCount,
        system_access_expired_at:
          firstActiveSysGroup?.system_access_expired_at || primaryGrp?.system_access_expired_at || null,
        word_member_quota: totalWordMemberQuota,
        word_plan_expired_at:
          firstWordGroup?.word_plan_expired_at || primaryGrp?.word_plan_expired_at || null,
      },
      per_group_quotas: perGroupQuotas,
      shopUrl: (process.env.SHOP_URL || '').replace(/\/+$/, ''),
      ...(isPaginated
        ? {
            pagination: {
              page: pageNum,
              limit: limitNum,
              totalItems: totalCount,
              totalPages,
              hasNextPage: pageNum < totalPages,
              hasPrevPage: pageNum > 1,
            },
          }
        : {}),
    });
  }

  // ADMIN view of /subadmin/users
  let adminUserQuery = admin
    .from('users')
    .select(
      'id, email, role, created_at, max_devices, user_devices(id, device_id, device_name, ip_address, last_seen), user_decks(id, deck_id, expired_at, personal_expired_at, group_expired_at, is_lifetime, learned_count, progress_percent, streak, deck:decks(title))',
      selectOpts
    )
    .order('created_at', { ascending: false });

  if (search && typeof search === 'string' && search.trim()) {
    adminUserQuery = adminUserQuery.ilike('email', `%${search.trim()}%`);
  }

  let adminUsers: any[] | null = null;
  let adminTotal = 0;
  let adminPage = 1;

  if (isPaginated) {
    adminPage = Math.max(1, parseInt((page as string) || '1', 10));
    const from = (adminPage - 1) * limitNum;
    const to = from + limitNum - 1;
      const { data, count, error } = await adminUserQuery.range(from, to);
      if (error) {
        console.error('[subadmin] ADMIN paginated users query error:', error);
        return res.status(500).json({ error: GENERIC_SUBADMIN_ERROR });
      }
      adminUsers = data;
      adminTotal = count ?? 0;
    } else {
      const { data, error } = await adminUserQuery;
      if (error) {
        console.error('[subadmin] ADMIN users query error:', error);
        return res.status(500).json({ error: GENERIC_SUBADMIN_ERROR });
      }
    adminUsers = data;
    adminTotal = adminUsers?.length || 0;
  }

  const adminTotalPages = Math.ceil(adminTotal / limitNum) || 1;
  return res.status(200).json({
    users: adminUsers ?? [],
    managed_groups: managedGroups ?? [],
    me: {
      id: me.id,
      email: me.email,
      role: me.role,
      max_managed_users: 999999,
      current_managed: adminTotal,
    },
    shopUrl: (process.env.SHOP_URL || '').replace(/\/+$/, ''),
    ...(isPaginated
      ? {
          pagination: {
            page: adminPage,
            limit: limitNum,
            totalItems: adminTotal,
            totalPages: adminTotalPages,
            hasNextPage: adminPage < adminTotalPages,
            hasPrevPage: adminPage > 1,
          },
        }
      : {}),
  });
});

// GET /subadmin/join-requests - Danh sách yêu cầu thêm tài khoản đã tồn tại đang chờ Super Admin duyệt
router.get('/subadmin/join-requests', async (req: Request, res: Response) => {
  const me = req.user!;
  const admin = getAdminClient();

  let groupIds: string[] = [];
  if (me.role !== 'ADMIN') {
    const { data: managed } = await admin
      .from('group_users')
      .select('group_id')
      .eq('user_id', me.id)
      .eq('is_subadmin', true);
    groupIds = (managed ?? []).map((g: any) => g.group_id);
    if (groupIds.length === 0) {
      return res.status(200).json({ requests: [] });
    }
  }

  let query = admin
    .from('group_join_requests')
    .select(
      'id, group_id, target_user_id, assign_all_decks, custom_expired_at, status, reject_reason, created_at, reviewed_at, target_user:users!group_join_requests_target_user_id_fkey(id, email, full_name), group:groups(id, name)'
    )
    .order('created_at', { ascending: false });

  if (me.role !== 'ADMIN') {
    query = query.in('group_id', groupIds);
  }

  const { data, error } = await query;
  if (error) {
    console.error('[subadmin] GET /subadmin/join-requests error:', error);
    return res.status(500).json({ error: GENERIC_SUBADMIN_ERROR });
  }

  return res.status(200).json({ requests: data ?? [] });
});

// DELETE /subadmin/join-requests/:id - Group Admin hủy yêu cầu chờ duyệt để thu hồi slot tạm giữ
router.delete('/subadmin/join-requests/:id', validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  const me = req.user!;
  const id = req.params.id as string;
  const admin = getAdminClient();

  const { data: jr } = await admin
    .from('group_join_requests')
    .select('id, group_id, status')
    .eq('id', id)
    .maybeSingle();

  if (!jr) {
    return res.status(404).json({ error: 'Không tìm thấy yêu cầu.' });
  }
  if (jr.status !== 'pending') {
    return res.status(400).json({ error: 'Chỉ có thể hủy yêu cầu đang ở trạng thái chờ duyệt.' });
  }

  if (me.role !== 'ADMIN') {
    const { data: isManaged } = await admin
      .from('group_users')
      .select('id')
      .eq('user_id', me.id)
      .eq('group_id', jr.group_id)
      .eq('is_subadmin', true)
      .maybeSingle();
    if (!isManaged) {
      return res.status(403).json({ error: 'Bạn không có quyền hủy yêu cầu này.' });
    }
  }

  const { error } = await admin
    .from('group_join_requests')
    .update({ status: 'cancelled' })
    .eq('id', id)
    .eq('status', 'pending');

  if (error) {
    console.error('[subadmin] DELETE /subadmin/join-requests error:', error);
    return res.status(500).json({ error: GENERIC_SUBADMIN_ERROR });
  }
  return res.status(200).json({ success: true, message: 'Đã hủy yêu cầu và giải phóng slot.' });
});

// POST /subadmin/users
router.post('/subadmin/users', validate({ body: subadminCreateUserSchema }), async (req: Request, res: Response) => {
  const me = req.user!;
  const { email, role = 'USER', password: customPw, group_id, assign_all_decks, expired_at } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Vui lòng nhập Email học viên.' });
  }

  const admin = getAdminClient();

  let targetGroupId = group_id;
  if (!targetGroupId) {
    const { data: managed } = await admin
      .from('group_users')
      .select('group_id')
      .eq('user_id', me.id)
      .eq('is_subadmin', true)
      .limit(1);
    if (managed && managed.length > 0) targetGroupId = managed[0].group_id;
  }

  if (!targetGroupId && me.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Bạn không quản lý nhóm nào để thêm thành viên' });
  }

  let groupStudentCapacity = 20;
  if (me.role !== 'ADMIN') {
    const { data: isManaged } = await admin
      .from('group_users')
      .select('id')
      .eq('user_id', me.id)
      .eq('group_id', targetGroupId)
      .eq('is_subadmin', true)
      .maybeSingle();

    if (!isManaged) {
      return res.status(403).json({ error: 'Bạn không có quyền quản lý nhóm này' });
    }

    const [{ data: group }, { count: activeStud }, { count: pendCount }] = await Promise.all([
      admin.from('groups').select('max_users, student_capacity').eq('id', targetGroupId).single(),
      admin
        .from('group_users')
        .select('*', { count: 'exact', head: true })
        .eq('group_id', targetGroupId)
        .eq('is_subadmin', false),
      admin
        .from('group_join_requests')
        .select('*', { count: 'exact', head: true })
        .eq('group_id', targetGroupId)
        .eq('status', 'pending'),
    ]);

    groupStudentCapacity =
      group?.student_capacity !== undefined && group?.student_capacity !== null
        ? Number(group.student_capacity)
        : Math.max(0, Number(group?.max_users ?? 21) - 1);

    const usedTotal = (activeStud ?? 0) + (pendCount ?? 0);
    if (usedTotal >= groupStudentCapacity) {
      return res.status(403).json({
        error: 'Nhóm đã đạt giới hạn học viên tối đa (bao gồm các yêu cầu đang chờ Admin duyệt).',
      });
    }
  }

  const cleanEmail = email.trim().toLowerCase();

  // 1. Kiểm tra tài khoản đã tồn tại hay chưa
  const { data: existingUser } = await admin
    .from('users')
    .select('id, role')
    .eq('email', cleanEmail)
    .maybeSingle();

  if (existingUser) {
    // Chặn tìm kiếm/lộ thông tin nếu là ADMIN hoặc SUBADMIN
    const exRole = String(existingUser.role || '').toUpperCase();
    if (exRole === 'ADMIN' || exRole === 'SUBADMIN') {
      return res.status(400).json({
        error: 'Không tìm thấy tài khoản khả dụng để thêm vào nhóm.',
      });
    }

    // Kiểm tra nhóm hiện tại của user: Nếu đang thuộc bất kỳ nhóm thường nào (is_system = false) -> CHẶN
    const { data: exGroups } = await admin
      .from('group_users')
      .select('group_id, group:groups(is_system)')
      .eq('user_id', existingUser.id);

    const inRegularGroup = (exGroups ?? []).some(
      (g: any) => g.group && g.group.is_system === false
    );
    if (inRegularGroup) {
      return res.status(400).json({
        error: 'Không tìm thấy tài khoản khả dụng để thêm vào nhóm.',
      });
    }

    // Kiểm tra đã có yêu cầu pending ở nhóm nào chưa -> CHẶN
    const { data: existingPending } = await admin
      .from('group_join_requests')
      .select('id, group_id')
      .eq('target_user_id', existingUser.id)
      .eq('status', 'pending')
      .maybeSingle();

    if (existingPending) {
      return res.status(400).json({
        error: 'Tài khoản này đang có yêu cầu thêm vào nhóm chờ Super Admin duyệt.',
      });
    }

    if (!targetGroupId) {
      return res.status(400).json({ error: 'Vui lòng chọn nhóm để gửi yêu cầu.' });
    }

    // Tài khoản hợp lệ (chỉ ở nhóm hệ thống hoặc chưa có nhóm) -> Tạo yêu cầu hàng đợi chờ Super Admin duyệt
    const customExpiryIso = expired_at
      ? expired_at.includes('T')
        ? expired_at
        : `${expired_at}T23:59:59Z`
      : null;

    const { data: insertedReq, error: reqErr } = await admin
      .from('group_join_requests')
      .insert({
        group_id: targetGroupId,
        target_user_id: existingUser.id,
        requested_by: me.id,
        assign_all_decks: Boolean(assign_all_decks),
        custom_expired_at: customExpiryIso,
        status: 'pending',
      })
      .select('*')
      .single();

    if (reqErr) {
      if (reqErr.code === '23505') {
        return res.status(400).json({
        error: 'Tài khoản này đang có yêu cầu chờ duyệt ở nhóm khác.',
      });
    }
    console.error('[subadmin] Insert join request error:', reqErr);
    return res.status(400).json({ error: GENERIC_SUBADMIN_ERROR });
  }

    return res.status(200).json({
      queued: true,
      request: insertedReq,
      message:
        'Tài khoản đã tồn tại trên hệ thống. Yêu cầu đã được gửi tới Super Admin xét duyệt và tạm giữ 1 slot.',
    });
  }

  const password = customPw?.trim() || 'goidangkyflashcard';
  // CRITICAL SECURITY FIX: Subadmins can NEVER create accounts with ADMIN or SUBADMIN role
  const targetRole = me.role === 'ADMIN' ? role : 'USER';
  const hashedPassword = await bcrypt.hash(password, 10);
  const userId = crypto.randomUUID();

  // 2. Tạo tài khoản mới trong public.users với password_hash tự chủ
  const { data: newUser, error: insertErr } = await admin
    .from('users')
    .insert({
      id: userId,
      email: cleanEmail,
      password_hash: hashedPassword,
      role: targetRole,
      full_name: cleanEmail.split('@')[0],
      is_active: true,
    })
    .select()
    .single();

  if (insertErr) {
    console.error('[subadmin] Create student account error:', insertErr);
    return res.status(400).json({ error: GENERIC_SUBADMIN_ERROR });
  }

  // 3. Gán thành viên vào nhóm
  if (targetGroupId) {
    await admin.from('group_users').insert({
      group_id: targetGroupId,
      user_id: userId,
      is_subadmin: false,
      has_system_access: false,
    });

    // Race condition post-verification for student_capacity
    if (me.role !== 'ADMIN') {
      const [{ count: finalStud }, { count: finalPend }] = await Promise.all([
        admin
          .from('group_users')
          .select('*', { count: 'exact', head: true })
          .eq('group_id', targetGroupId)
          .eq('is_subadmin', false),
        admin
          .from('group_join_requests')
          .select('*', { count: 'exact', head: true })
          .eq('group_id', targetGroupId)
          .eq('status', 'pending'),
      ]);

      if ((finalStud ?? 0) + (finalPend ?? 0) > groupStudentCapacity) {
        await admin.from('group_users').delete().eq('group_id', targetGroupId).eq('user_id', userId);
        await admin.from('users').delete().eq('id', userId);
        return res.status(403).json({ error: 'Nhóm đã đạt giới hạn học viên tối đa' });
      }
    }
  }

  // 4. Tự động gán bộ đề của nhóm nếu yêu cầu
  if (assign_all_decks && targetGroupId) {
    const { data: groupDecks } = await admin
      .from('group_decks')
      .select('deck_id, max_users, expired_at')
      .eq('group_id', targetGroupId);

    if (groupDecks && groupDecks.length > 0) {
      const userDeckRows: any[] = [];
      const groupUserDeckRows: any[] = [];

      for (const gd of groupDecks) {
        const max = gd.max_users != null ? Number(gd.max_users) : 20;
        const { count: used } = await admin
          .from('group_user_decks')
          .select('*', { count: 'exact', head: true })
          .eq('group_id', targetGroupId)
          .eq('deck_id', gd.deck_id);

        if ((used ?? 0) < max) {
          let finalExpiry = gd.expired_at;
          if (expired_at) {
            const chosenTime = new Date(
              expired_at.includes('T') ? expired_at : expired_at + 'T23:59:59Z'
            ).getTime();
            if (gd.expired_at) {
              const groupTime = new Date(gd.expired_at).getTime();
              finalExpiry =
                chosenTime < groupTime ? new Date(chosenTime).toISOString() : gd.expired_at;
            } else {
              finalExpiry = new Date(chosenTime).toISOString();
            }
          }

          const effectiveGroupExpiry = finalExpiry || accessService.GROUP_UNLIMITED_EXPIRED_ISO;
          userDeckRows.push({
            user_id: userId,
            deck_id: gd.deck_id,
            group_expired_at: effectiveGroupExpiry,
            expired_at: accessService.computeEffectiveDeckExpiredAt(null, effectiveGroupExpiry, false),
            is_lifetime: false,
          });

          groupUserDeckRows.push({
            group_id: targetGroupId,
            user_id: userId,
            deck_id: gd.deck_id,
            assigned_by: me.id,
            assigned_at: new Date().toISOString(),
          });
        }
      }

      if (groupUserDeckRows.length > 0) {
        await admin
          .from('group_user_decks')
          .upsert(groupUserDeckRows, { onConflict: 'group_id,user_id,deck_id' });
      }
      if (userDeckRows.length > 0) {
        await admin.from('user_decks').upsert(userDeckRows, { onConflict: 'user_id,deck_id' });
      }
    }
  }

  return res.status(200).json({ user: newUser, tempPassword: password, queued: false });
});

// PATCH /subadmin/users/:id
const subadminUpdateUserHandler = async (req: Request, res: Response) => {
  const me = req.user!;
  const id = req.params.id as string;

  const allowed = await canManage(me, id);
  if (!allowed) {
    return res.status(403).json({ error: 'Forbidden: Bạn không quản lý người dùng này' });
  }

  const body = req.body;
  const admin = getAdminClient();

  if (body.action === 'reset_password') {
    if (me.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Chức năng Reset mật khẩu đã bị khóa đối với Quản trị viên nhóm.',
      });
    }
    const pw = generatePassword(8);
    const hashedPassword = await bcrypt.hash(pw, 10);
    const { error } = await admin.from('users').update({ password_hash: hashedPassword }).eq('id', id);
    if (error) {
      console.error('[subadmin] reset_password error:', error);
      return res.status(400).json({ error: GENERIC_SUBADMIN_ERROR });
    }
    await admin.from('user_sessions').update({ is_revoked: true }).eq('user_id', id);
    memoryCache.invalidateUserTokens(id);
    return res.status(200).json({ tempPassword: pw });
  }

  if (body.action === 'toggle_system_access') {
    const enableSystem = Boolean(body.has_system_access);
    let ugQuery = admin
      .from('group_users')
      .select('id, group_id, is_subadmin, has_system_access, group:groups(id, is_system, system_access_quota, system_access_expired_at)')
      .eq('user_id', id)
      .eq('is_subadmin', false);
    if (body.group_id) {
      ugQuery = ugQuery.eq('group_id', String(body.group_id));
    }
    const { data: userGroup } = await ugQuery.limit(1).maybeSingle();

    const grp = (userGroup as any)?.group;
    if (!userGroup || !grp || grp.is_system) {
      return res.status(400).json({ error: 'Học viên không thuộc nhóm thường hợp lệ.' });
    }

    const sysQuota = Number(grp.system_access_quota || 0);
    const studentSysMax = Math.max(0, sysQuota - 1);
    const sysExp = grp.system_access_expired_at ? new Date(grp.system_access_expired_at) : null;

    if (enableSystem) {
      if (studentSysMax <= 0 || !sysExp || sysExp <= new Date()) {
        return res.status(400).json({
          error: 'Nhóm chưa có gói Toàn hệ thống còn hạn hoặc không còn slot cho học viên.',
        });
      }

      if (!userGroup.has_system_access) {
        const { count: usedSys } = await admin
          .from('group_users')
          .select('*', { count: 'exact', head: true })
          .eq('group_id', userGroup.group_id)
          .eq('is_subadmin', false)
          .eq('has_system_access', true);

        if ((usedSys ?? 0) >= studentSysMax) {
          return res.status(400).json({
            error: `Đã hết slot Toàn hệ thống (${usedSys ?? 0}/${studentSysMax}).`,
          });
        }
      }
    }

    const { error: updErr } = await admin
      .from('group_users')
      .update({ has_system_access: enableSystem })
      .eq('id', userGroup.id);

    if (updErr) {
      console.error('[subadmin] toggle_system_access error:', updErr);
      return res.status(500).json({ error: GENERIC_SUBADMIN_ERROR });
    }
    return res.status(200).json({ success: true, has_system_access: enableSystem });
  }

  if (body.action === 'assign_deck') {
    const { deck_id, expired_at, group_id: requestedGroupId } = body;

    const userGroup = await resolveTargetMemberGroup(admin, me, id, requestedGroupId);

    if (!userGroup) {
      return res.status(400).json({ error: 'User không thuộc nhóm quản lý hợp lệ nào' });
    }

    const { data: groupDeck } = await admin
      .from('group_decks')
      .select('expired_at, max_users')
      .eq('group_id', userGroup.group_id)
      .eq('deck_id', deck_id)
      .maybeSingle();

    if (!groupDeck) {
      return res.status(403).json({ error: 'Flashcard này không thuộc kho tài nguyên của nhóm' });
    }

    // Check if student already holds this slot in group_user_decks
    const { data: existingGUD } = await admin
      .from('group_user_decks')
      .select('id')
      .eq('group_id', userGroup.group_id)
      .eq('user_id', id)
      .eq('deck_id', deck_id)
      .maybeSingle();

    const maxUsers = groupDeck.max_users != null ? Number(groupDeck.max_users) : 10;

    if (!existingGUD) {
      const { count: usedSlots } = await admin
        .from('group_user_decks')
        .select('*', { count: 'exact', head: true })
        .eq('group_id', userGroup.group_id)
        .eq('deck_id', deck_id);

      if ((usedSlots ?? 0) >= maxUsers) {
        return res.status(400).json({ error: 'Bộ thẻ này đã hết slot' });
      }
    }

    let finalExpiredAt: string | null =
      expired_at && String(expired_at).trim() ? String(expired_at).trim() : null;
    if (groupDeck.expired_at) {
      const gExp = new Date(groupDeck.expired_at);
      if (!finalExpiredAt) {
        finalExpiredAt = groupDeck.expired_at;
      } else {
        const uExp = new Date(finalExpiredAt);
        if (uExp > gExp) {
          return res.status(400).json({
            error: `Hạn dùng không được vượt quá hạn của nhóm (${gExp.toLocaleString()})`,
          });
        }
      }
    }

    // Insert slot assignment into group_user_decks
    const { error: gudErr } = await admin.from('group_user_decks').upsert(
      {
        group_id: userGroup.group_id,
        user_id: id,
        deck_id,
        assigned_by: me.id,
        assigned_at: new Date().toISOString(),
      },
      { onConflict: 'group_id,user_id,deck_id' }
    );

    if (gudErr) {
      console.error('[subadmin] group_user_decks upsert error:', gudErr);
      return res.status(500).json({ error: GENERIC_SUBADMIN_ERROR });
    }

    // Race condition guard: verify slot limit hasn't been exceeded
    if (!existingGUD) {
      const { count: finalSlots } = await admin
        .from('group_user_decks')
        .select('*', { count: 'exact', head: true })
        .eq('group_id', userGroup.group_id)
        .eq('deck_id', deck_id);

      if (finalSlots !== null && finalSlots > maxUsers) {
        await admin
          .from('group_user_decks')
          .delete()
          .eq('group_id', userGroup.group_id)
          .eq('user_id', id)
          .eq('deck_id', deck_id);
        return res.status(400).json({ error: 'Bộ thẻ này đã hết slot' });
      }
    }

    const { data: existingUD } = await admin
      .from('user_decks')
      .select('personal_expired_at, is_lifetime, progress_percent, learned_count, streak')
      .eq('user_id', id)
      .eq('deck_id', deck_id)
      .maybeSingle();

    const groupExp = finalExpiredAt || accessService.GROUP_UNLIMITED_EXPIRED_ISO;
    const effectiveExp = accessService.computeEffectiveDeckExpiredAt(
      existingUD?.personal_expired_at,
      groupExp,
      Boolean(existingUD?.is_lifetime)
    );

    const { error } = await admin.from('user_decks').upsert(
      {
        user_id: id,
        deck_id,
        group_expired_at: groupExp,
        expired_at: effectiveExp,
        progress_percent: existingUD?.progress_percent ?? 0,
        learned_count: existingUD?.learned_count ?? 0,
        streak: existingUD?.streak ?? 0,
      },
      { onConflict: 'user_id,deck_id' }
    );

    if (error) {
      console.error('[subadmin] assign_deck user_decks upsert error:', error);
      return res.status(400).json({ error: GENERIC_SUBADMIN_ERROR });
    }
    return res.status(200).json({ success: true });
  }

  if (body.action === 'revoke_deck' || body.action === 'unassign_deck') {
    const { deck_id, group_id: requestedGroupId } = body;

    const userGroup = await resolveTargetMemberGroup(admin, me, id, requestedGroupId);

    if (userGroup) {
      await admin
        .from('group_user_decks')
        .delete()
        .eq('group_id', userGroup.group_id)
        .eq('user_id', id)
        .eq('deck_id', deck_id);
    } else if (me.role === 'ADMIN') {
      await admin
        .from('group_user_decks')
        .delete()
        .eq('user_id', id)
        .eq('deck_id', deck_id);
    } else {
      return res.status(403).json({ error: 'Forbidden: Học viên không thuộc nhóm quản lý của bạn' });
    }

    // Bảo toàn user_decks (tiến độ học, streak, personal_expired_at): chỉ ngắt group_expired_at
    const { data: existingUD } = await admin
      .from('user_decks')
      .select('id, personal_expired_at, is_lifetime')
      .eq('user_id', id)
      .eq('deck_id', deck_id)
      .maybeSingle();

    if (existingUD) {
      const nextExp = accessService.computeEffectiveDeckExpiredAt(
        existingUD.personal_expired_at,
        null,
        Boolean(existingUD.is_lifetime)
      );
      const { error } = await admin
        .from('user_decks')
        .update({ group_expired_at: null, expired_at: nextExp })
        .eq('id', existingUD.id);
      if (error) {
        console.error('[subadmin] revoke_deck user_decks update error:', error);
        return res.status(400).json({ error: GENERIC_SUBADMIN_ERROR });
      }
    }
    return res.status(200).json({ success: true });
  }

  if (body.action === 'change_role') {
    if (me.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Quản trị viên nhóm không được phép phong hoặc thay đổi quyền SubAdmin.',
      });
    }
    const { role } = body;
    if (!role || !['USER', 'SUBADMIN'].includes(role)) {
      return res.status(403).json({ error: 'Forbidden: Bạn chỉ có thể phân quyền USER hoặc SUBADMIN' });
    }
    const { error: roleErr } = await admin.from('users').update({ role }).eq('id', id);
    if (roleErr) {
      console.error('[subadmin] change_role error:', roleErr);
      return res.status(400).json({ error: GENERIC_SUBADMIN_ERROR });
    }

    const { data: meGroups } = await admin
      .from('group_users')
      .select('group_id')
      .eq('user_id', me.id)
      .eq('is_subadmin', true);

    const myGIds = (meGroups ?? []).map((g: any) => g.group_id);

    await admin
      .from('group_users')
      .update({ is_subadmin: role === 'SUBADMIN' })
      .eq('user_id', id)
      .in('group_id', myGIds);

    memoryCache.invalidateUserTokens(id);
    return res.status(200).json({ success: true });
  }

  if (body.action === 'remove_device') {
    if (me.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ Super Admin mới có quyền xóa thiết bị phần cứng của người dùng.',
        },
      });
    }
    const { error } = await admin
      .from('user_devices')
      .delete()
      .eq('user_id', id)
      .eq('device_id', body.device_id);

    if (error) {
      console.error('[subadmin] revoke_device error:', error);
      return res.status(400).json({ error: GENERIC_SUBADMIN_ERROR });
    }
    await admin.from('user_sessions').update({ is_revoked: true }).eq('user_id', id).eq('device_id', body.device_id);
    memoryCache.invalidateUserTokens(id);
    return res.status(200).json({ success: true });
  }

  if (body.action === 'reset_devices') {
    if (me.role === 'ADMIN') {
      const { error } = await admin.from('user_devices').delete().eq('user_id', id);
      if (error) {
        console.error('[subadmin] reset_devices error:', error);
        return res.status(400).json({ error: GENERIC_SUBADMIN_ERROR });
      }
    }
    await admin.from('user_sessions').update({ is_revoked: true }).eq('user_id', id);
    memoryCache.invalidateUserTokens(id);
    return res.status(200).json({ success: true, message: 'Đã thu hồi phiên đăng nhập thiết bị của học viên' });
  }

  if (body.action === 'change_max_devices') {
    const { max_devices, group_id: requestedGroupId } = body;
    const gu = await resolveTargetMemberGroup(admin, me, id, requestedGroupId);

    if (gu) {
      const { data: g } = await admin
        .from('groups')
        .select('max_device_per_user')
        .eq('id', gu.group_id)
        .single();

      if (g && max_devices && max_devices > g.max_device_per_user) {
        return res.status(400).json({
          error: `Giới hạn nhóm chỉ cho phép tối đa ${g.max_device_per_user} thiết bị/user`,
        });
      }
    }

    const { error } = await admin
      .from('users')
      .update({ max_devices: max_devices || null })
      .eq('id', id);

    if (error) {
      console.error('[subadmin] change_max_devices error:', error);
      return res.status(400).json({ error: GENERIC_SUBADMIN_ERROR });
    }
    memoryCache.invalidateUserTokens(id);
    return res.status(200).json({ success: true });
  }

  return res.status(400).json({ error: 'Unknown action' });
};
router.patch('/subadmin/users/:id', validate({ params: idParamSchema, body: subadminUpdateUserSchema }), subadminUpdateUserHandler);
router.put('/subadmin/users/:id', validate({ params: idParamSchema, body: subadminUpdateUserSchema }), subadminUpdateUserHandler);

// DELETE /subadmin/users/:id - Gỡ học viên khỏi nhóm (KHÔNG xóa tài khoản public.users, bảo toàn tiến độ & personal_expired_at)
router.delete('/subadmin/users/:id', validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  const me = req.user!;
  const id = req.params.id as string;

  try {
    const authCheck = await canSubadminDeleteUser(me, id);
    if (!authCheck.allowed) {
      return res.status(authCheck.status || 403).json({
        success: false,
        error: {
          code: authCheck.code || 'FORBIDDEN',
          message: authCheck.message || 'Bạn không có quyền gỡ người dùng này khỏi nhóm',
        },
      });
    }

    const admin = getAdminClient();
    const requestedGroupId =
      (typeof req.query.group_id === 'string' && req.query.group_id.trim()) ||
      (typeof req.body?.group_id === 'string' && req.body.group_id.trim()) ||
      undefined;

    let targetGroupIds: string[] = [];
    if (me.role === 'ADMIN') {
      const { data: targetMemberships } = await admin
        .from('group_users')
        .select('group_id, group:groups!inner(is_system)')
        .eq('user_id', id)
        .eq('group.is_system', false);
      const nonSysIds = (targetMemberships ?? []).map((m: any) => m.group_id).filter(Boolean);
      targetGroupIds = requestedGroupId ? nonSysIds.filter((gid: string) => gid === requestedGroupId) : nonSysIds;
    } else {
      const { data: myGroups } = await admin
        .from('group_users')
        .select('group_id, group:groups!inner(is_system)')
        .eq('user_id', me.id)
        .eq('is_subadmin', true)
        .eq('group.is_system', false);
      const myManagedIds = (myGroups ?? []).map((g: any) => g.group_id).filter(Boolean);

      const { data: targetMemberships } = await admin
        .from('group_users')
        .select('group_id')
        .eq('user_id', id)
        .in('group_id', myManagedIds);
      const matchingIds = (targetMemberships ?? []).map((m: any) => m.group_id).filter(Boolean);
      targetGroupIds = requestedGroupId ? matchingIds.filter((gid: string) => gid === requestedGroupId) : matchingIds;
    }

    // 1. Gỡ các slot bộ thẻ nhóm trong group_user_decks thuộc phạm vi nhóm bị gỡ
    if (targetGroupIds.length > 0) {
      await admin
        .from('group_user_decks')
        .delete()
        .eq('user_id', id)
        .in('group_id', targetGroupIds);
    }

    // 2. Chỉ ngắt group_expired_at trên user_decks, BẢO TOÀN 100% personal_expired_at, learned_count, progress_percent, streak
    const { data: existingUserDecks, error: udFetchErr } = await admin
      .from('user_decks')
      .select('id, deck_id, personal_expired_at, group_expired_at, is_lifetime')
      .eq('user_id', id);

    if (udFetchErr) {
      return res.status(500).json({
        success: false,
        error: { code: 'DATABASE_ERROR', message: 'Đã có lỗi xảy ra trong quá trình xử lý' },
      });
    }

    let removedGroupDeckIds: Set<string> | null = null;
    if (targetGroupIds.length > 0) {
      const { data: gDecks } = await admin
        .from('group_decks')
        .select('deck_id')
        .in('group_id', targetGroupIds);
      removedGroupDeckIds = new Set((gDecks ?? []).map((gd: any) => gd.deck_id).filter(Boolean));
    }

    for (const ud of existingUserDecks ?? []) {
      const matchesGroup = !removedGroupDeckIds || removedGroupDeckIds.has(ud.deck_id);
      if (ud.group_expired_at !== null && matchesGroup) {
        const eff = accessService.computeEffectiveDeckExpiredAt(
          ud.personal_expired_at,
          null,
          Boolean(ud.is_lifetime)
        );
        await admin
          .from('user_decks')
          .update({ group_expired_at: null, expired_at: eff })
          .eq('id', ud.id);
      }
    }

    // 3. Xóa liên kết nhóm thường trong group_users (chỉ các nhóm thuộc phạm vi)
    if (targetGroupIds.length > 0) {
      const { error: guErr } = await admin
        .from('group_users')
        .delete()
        .eq('user_id', id)
        .in('group_id', targetGroupIds);
      if (guErr) {
        return res.status(500).json({
          success: false,
          error: { code: 'DATABASE_ERROR', message: 'Đã có lỗi xảy ra trong quá trình xử lý' },
        });
      }
    }

    // 4. Đưa tài khoản về nhóm hệ thống SYSTEM_REGISTERED nếu không còn nhóm thường nào
    const { data: remainingRegularGroups } = await admin
      .from('group_users')
      .select('group_id, group:groups!inner(is_system)')
      .eq('user_id', id)
      .eq('group.is_system', false)
      .limit(1);

    if (!remainingRegularGroups || remainingRegularGroups.length === 0) {
      await accessService.moveUserToRegisteredSystemGroup(admin, id);
    }

    // 5. Thu hồi cache phiên để cập nhật quyền ngay lập tức
    memoryCache.invalidateUserTokens(id);

    return res.status(200).json({
      success: true,
      message: 'Đã gỡ học viên khỏi nhóm và đưa về tài khoản tự do thành công.',
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Đã có lỗi xảy ra trong quá trình xử lý',
      },
    });
  }
});

// GET /subadmin/decks
router.get('/subadmin/decks', async (req: Request, res: Response) => {
  const me = req.user!;
  const admin = getAdminClient();

  if (me.role === 'ADMIN') {
    const [{ data }, wordMap] = await Promise.all([
      admin
        .from('decks')
        .select('id, title, description, level, access_level')
        .order('created_at', { ascending: true }),
      deckService.getWordCountMap(),
    ]);

    const formatted = (data ?? []).map((d: any) => ({
      ...d,
      word_count: wordMap[d.id] ?? 0,
      max_users: 999999,
      used_slots: 0,
    }));
    return res.status(200).json({ decks: formatted });
  }

  const { data: managedGroups } = await admin
    .from('group_users')
    .select('group_id')
    .eq('user_id', me.id)
    .eq('is_subadmin', true);

  const groupIds = (managedGroups ?? []).map((g: any) => g.group_id);
  if (groupIds.length === 0) return res.status(200).json({ decks: [] });

  const { data: groupDecks } = await admin
    .from('group_decks')
    .select('group_id, deck_id, max_users, expired_at, deck:decks(id, title, description, level, access_level)')
    .in('group_id', groupIds);

  const deckIds = Array.from(
    new Set((groupDecks ?? []).map((gd: any) => gd.deck?.id).filter(Boolean))
  );

  if (deckIds.length === 0) return res.status(200).json({ decks: [] });

  // Count active assigned slots used_slots from group_user_decks & fetch real word counts
  const [{ data: assignedRows }, wordMap] = await Promise.all([
    admin
      .from('group_user_decks')
      .select('group_id, deck_id')
      .in('group_id', groupIds),
    deckService.getWordCountMap(),
  ]);

  const usedSlotsMap: Record<string, number> = {};
  (assignedRows ?? []).forEach((row: any) => {
    const key = `${row.group_id}_${row.deck_id}`;
    usedSlotsMap[key] = (usedSlotsMap[key] ?? 0) + 1;
  });

  const decks = (groupDecks ?? []).map((gd: any) => {
    const usedKey = `${gd.group_id}_${gd.deck?.id}`;
    const used = usedSlotsMap[usedKey] ?? 0;
    const max = gd.max_users != null ? Number(gd.max_users) : 10;
    return {
      ...(gd.deck ?? {}),
      group_id: gd.group_id,
      word_count: wordMap[gd.deck?.id] ?? 0,
      group_expired_at: gd.expired_at,
      max_users: max,
      used_slots: used,
    };
  });

  return res.status(200).json({ decks });
});

// GET /subadmin/branding
router.get('/subadmin/branding', async (req: Request, res: Response) => {
  const me = req.user!;
  const admin = getAdminClient();

  let groupIds: string[] = [];
  if (me.role === 'ADMIN') {
    const { data: allGroups } = await admin.from('groups').select('id');
    groupIds = (allGroups ?? []).map((g: any) => g.id);
  } else {
    const { data: myGroups } = await admin
      .from('group_users')
      .select('group_id')
      .eq('user_id', me.id)
      .eq('is_subadmin', true);
    groupIds = (myGroups ?? []).map((g: any) => g.group_id);
  }

  if (groupIds.length === 0) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const { data: groups, error } = await admin
    .from('groups')
    .select('id, name, branding')
    .in('id', groupIds)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('[subadmin] GET /subadmin/branding error:', error);
    return res.status(500).json({ error: GENERIC_SUBADMIN_ERROR });
  }
  return res.status(200).json({ groups: groups ?? [], isAdmin: me.role === 'ADMIN' });
});

// PATCH /subadmin/branding
const subadminUpdateBrandingHandler = async (req: Request, res: Response) => {
  const me = req.user!;
  const admin = getAdminClient();
  const { group_id } = req.body;
  const brandingData = req.body.branding || {
    header_logo_text: req.body.header_logo_text ?? null,
    show_header: req.body.show_header ?? true,
    show_footer: req.body.show_footer ?? true,
  };

  if (!group_id) {
    return res.status(400).json({ error: 'group_id required' });
  }

  if (me.role !== 'ADMIN') {
    const { data: isManaged } = await admin
      .from('group_users')
      .select('id')
      .eq('user_id', me.id)
      .eq('group_id', group_id)
      .eq('is_subadmin', true)
      .maybeSingle();

    if (!isManaged) {
      return res.status(403).json({ error: 'Forbidden' });
    }
  }

  const { data: existingGroup } = await admin
    .from('groups')
    .select('branding')
    .eq('id', group_id)
    .single();

  const safeBranding = {
    ...brandingData,
    allow_custom_branding: existingGroup?.branding?.allow_custom_branding ?? (me.role === 'ADMIN'),
  };

  const { error } = await admin
    .from('groups')
    .update({ branding: safeBranding })
    .eq('id', group_id);

  if (error) {
    console.error('[subadmin] PATCH /subadmin/branding error:', error);
    return res.status(500).json({ error: GENERIC_SUBADMIN_ERROR });
  }
  return res.status(200).json({ success: true, branding: safeBranding });
};
router.patch('/subadmin/branding', validate({ body: subadminBrandingSchema }), subadminUpdateBrandingHandler);
router.put('/subadmin/branding', validate({ body: subadminBrandingSchema }), subadminUpdateBrandingHandler);

export default router;
