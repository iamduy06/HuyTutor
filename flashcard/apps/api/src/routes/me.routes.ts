import { Router } from 'express';
import type { Request, Response } from 'express';
import { requireAuth, optionalAuth } from '../middlewares/auth.js';
import { getAdminClient } from '../config/supabase.js';
import { accessService } from '../services/accessService.js';

const router = Router();

// GET /me/branding
router.get('/me/branding', optionalAuth, async (req: Request, res: Response) => {
  if (!req.user) {
    return res.status(200).json({ branding: null });
  }

  const admin = getAdminClient();
  const { data: groupUsers } = await admin
    .from('group_users')
    .select('group_id')
    .eq('user_id', req.user.id);

  if (!groupUsers || groupUsers.length === 0) {
    return res.status(200).json({ branding: null });
  }

  const groupIds = groupUsers.map((g: any) => g.group_id);

  const { data: groups } = await admin
    .from('groups')
    .select('branding')
    .in('id', groupIds);

  if (!groups) {
    return res.status(200).json({ branding: null });
  }

  const activeBranding = groups
    .map((g: any) => g.branding)
    .find((b: any) => b && b.allow_custom_branding === true);

  return res.status(200).json({ branding: activeBranding ?? null });
});

// GET /me/profile - Current user profile with subadmin status
router.get('/me/profile', requireAuth, async (req: Request, res: Response) => {
  const user = req.user!;
  const admin = getAdminClient();

  const [{ data: groupSub }, { data: dbUser }] = await Promise.all([
    admin
      .from('group_users')
      .select('id')
      .eq('user_id', user.id)
      .eq('is_subadmin', true)
      .limit(1)
      .maybeSingle(),
    admin
      .from('users')
      .select('full_name, created_at')
      .eq('id', user.id)
      .maybeSingle(),
  ]);

  return res.status(200).json({
    user: {
      ...user,
      full_name: dbUser?.full_name ?? '',
      created_at: dbUser?.created_at ?? null,
      is_subadmin: !!groupSub,
    },
  });
});

// GET /me/dashboard - Full dashboard data for current user
router.get('/me/dashboard', requireAuth, async (req: Request, res: Response) => {
  const user = req.user!;
  const admin = getAdminClient();

  const [
    { data: profile },
    { data: userDecks },
    { data: publicDecks },
    systemAccess,
    { data: pendingActivations },
    { data: memberships },
  ] = await Promise.all([
    admin.from('users').select('id, email, role, max_devices, created_at').eq('id', user.id).single(),
    admin
      .from('user_decks')
      .select('id, deck_id, progress_percent, learned_count, streak, expired_at, personal_expired_at, group_expired_at, is_lifetime, deck:decks(id, title, description, level, access_level)')
      .eq('user_id', user.id)
      .order('deck_id'),
    admin
      .from('decks')
      .select('id, title, description, level, access_level')
      .or('access_level->>public.eq.true,access_level->>auth.eq.true')
      .order('created_at', { ascending: true }),
    accessService.getUserSystemAccess(admin, user.id),
    admin
      .from('flashcard_pending_activations')
      .select('id, order_id, activation_type, payload, status, paid_at, created_at')
      .eq('user_id', user.id)
      .eq('status', 'pending_confirm')
      .order('created_at', { ascending: false }),
    admin
      .from('group_users')
      .select('group_id, is_subadmin, has_system_access, group:groups(id, name, is_system)')
      .eq('user_id', user.id),
  ]);

  const studentMembershipRow = (memberships ?? []).find(
    (m: any) => m.group && m.group.is_system === false && !m.is_subadmin
  );

  const filteredUserDecks = (userDecks ?? [])
    .filter((ud: any) => {
      const levels = ud.deck?.access_level ?? {};
      return levels.public === true || levels.auth === true || levels.paid === true;
    })
    .map((ud: any) => ({
      ...ud,
      is_lifetime: Boolean(ud.is_lifetime) || user.role === 'ADMIN',
      unlocked_by_system:
        systemAccess.hasAccess && ud.deck?.access_level?.paid === true,
      system_expired_at: systemAccess.hasAccess ? systemAccess.expiredAt : null,
    }));

  const assignedDeckIds = new Set(filteredUserDecks.map((ud: any) => ud.deck_id as string));

  // Nếu có gói Toàn hệ thống A.I hoặc A.II còn hạn (hoặc ADMIN), tự động mở khóa toàn bộ deck trả phí hiện có
  let extraSystemDecks: any[] = [];
  if (systemAccess.hasAccess || user.role === 'ADMIN') {
    const { data: paidDecks } = await admin
      .from('decks')
      .select('id, title, description, level, access_level')
      .eq('access_level->>paid', 'true')
      .order('created_at', { ascending: true });

    extraSystemDecks = (paidDecks ?? [])
      .filter((d: any) => !assignedDeckIds.has(d.id))
      .map((d: any) => {
        assignedDeckIds.add(d.id);
        return {
          id: `sys-${d.id}`,
          deck_id: d.id,
          progress_percent: 0,
          learned_count: 0,
          streak: 0,
          expired_at: systemAccess.expiredAt,
          personal_expired_at: null,
          group_expired_at: null,
          is_lifetime: user.role === 'ADMIN',
          unlocked_by_system: true,
          system_expired_at: systemAccess.expiredAt,
          deck: d,
        };
      });
  }

  const allUserDecks = [...filteredUserDecks, ...extraSystemDecks];
  const extraPublicDecks = (publicDecks ?? []).filter((d) => !assignedDeckIds.has(d.id));

  // Word counts
  const allDeckIds = [
    ...allUserDecks.map((ud: any) => ud.deck_id as string),
    ...extraPublicDecks.map((d) => d.id as string),
  ];

  const { data: flashcardRows } =
    allDeckIds.length > 0
      ? await admin.from('flashcards').select('deck_id, content').in('deck_id', allDeckIds)
      : { data: [] };

  const { extractTabs } = await import('@huytutor/shared');
  const wordCountMap: Record<string, number> = {};
  (flashcardRows ?? []).forEach((r: any) => {
    const tabs = extractTabs(r.content);
    const count = tabs.reduce((s: number, t: any) => s + (t.vocabulary?.length ?? 0), 0);
    wordCountMap[r.deck_id] = (wordCountMap[r.deck_id] ?? 0) + count;
  });

  return res.status(200).json({
    profile,
    userDecks: allUserDecks,
    extraPublicDecks,
    wordCountMap,
    systemAccess,
    pendingActivations: pendingActivations ?? [],
    studentGroupMembership: studentMembershipRow
      ? {
          group_id: studentMembershipRow.group_id,
          group_name: (studentMembershipRow as any).group?.name || 'Nhóm học tập',
        }
      : null,
    shopUrl: (process.env.SHOP_URL || '').replace(/\/+$/, ''),
  });
});

// POST /me/pending-activations/:id/confirm - Cách B: Học viên xác nhận rời nhóm cũ để kích hoạt gói mới
router.post('/me/pending-activations/:id/confirm', requireAuth, async (req: Request, res: Response) => {
  const user = req.user!;
  const activationId = String(req.params.id || '').trim();
  if (!activationId) {
    return res.status(400).json({ error: 'Thiếu mã gói chờ kích hoạt.' });
  }

  const admin = getAdminClient();
  const result = await accessService.confirmPendingActivationInFlashcard(admin, user.id, activationId);
  if (!result.ok) {
    return res.status(400).json({ error: result.error || 'Không thể kích hoạt gói.' });
  }

  return res.status(200).json({
    success: true,
    message: 'Đã xác nhận rời nhóm cũ và kích hoạt gói mới thành công!',
    activation: result.activation,
  });
});

export default router;
